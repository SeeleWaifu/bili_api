import { fileURLToPath } from 'node:url';
import * as ort from 'onnxruntime-node';
import sharp from 'sharp';

import type { GeetestClickPosition } from '../click.js';

export type OnnxGeetestPictureSolverOptions = {
    yoloConfidenceThreshold?: number;
    yoloIouThreshold?: number;
    siameseThreshold?: number;
};

export interface GeetestPictureSolver {
    solve(image: Buffer): Promise<GeetestClickPosition[]>;
}

const geetestAssetDirectoryUrl = new URL('./onnx/', import.meta.url);
const yoloModelPath = fileURLToPath(new URL('yolov8s.onnx', geetestAssetDirectoryUrl));
const siameseModelPath = fileURLToPath(new URL('siamese.onnx', geetestAssetDirectoryUrl));
const geetestPanelEdge = 344;
const geetestImageHeight = 384;
const rgbChannels = 3;
const yoloInputEdge = 384;
const yoloOutputFeatures = 6;
const siameseInputEdge = 105;

type RawImage = {
    data: Uint8Array;
    width: number;
    height: number;
};

type DetectionBox = {
    left: number;
    top: number;
    width: number;
    height: number;
    mid: [number, number];
    score: number;
};

type RawDetectionBox = Omit<DetectionBox, 'mid'>;

type DetectionMatch = {
    small: DetectionBox;
    big: DetectionBox;
};

export class OnnxGeetestPictureSolver implements GeetestPictureSolver {
    readonly yoloConfidenceThreshold: number;
    readonly yoloIouThreshold: number;
    readonly siameseThreshold: number;

    private yoloSessionPromise?: Promise<ort.InferenceSession>;
    private siameseSessionPromise?: Promise<ort.InferenceSession>;

    constructor(options: OnnxGeetestPictureSolverOptions = {}) {
        this.yoloConfidenceThreshold = options.yoloConfidenceThreshold ?? 0.8;
        this.yoloIouThreshold = options.yoloIouThreshold ?? 0.8;
        this.siameseThreshold = options.siameseThreshold ?? 0.1;
    }

    async solve(image: Buffer): Promise<GeetestClickPosition[]> {
        const decoded = await decodeRgbImage(image);
        const detection = await this.detect(decoded);

        if (detection.smalls.length === 0 || detection.bigs.length === 0) {
            return [];
        }

        const matches = await this.match(decoded, detection.smalls, detection.bigs);
        return matches
            .sort((left, right) => left.small.mid[0] - right.small.mid[0])
            .map<GeetestClickPosition>(({ big }) => [
                clamp(big.mid[0] / geetestPanelEdge, 0, 1),
                clamp(big.mid[1] / geetestPanelEdge, 0, 1),
            ]);
    }

    private getYoloSession(): Promise<ort.InferenceSession> {
        this.yoloSessionPromise ??= ort.InferenceSession.create(yoloModelPath);
        return this.yoloSessionPromise;
    }

    private getSiameseSession(): Promise<ort.InferenceSession> {
        this.siameseSessionPromise ??= ort.InferenceSession.create(siameseModelPath);
        return this.siameseSessionPromise;
    }

    private async detect(image: RawImage): Promise<{
        smalls: DetectionBox[];
        bigs: DetectionBox[];
    }> {
        const session = await this.getYoloSession();
        const inputName = session.inputNames[0];
        if (!inputName) {
            throw new Error('YOLO model has no inputs.');
        }

        const resized = await resizeRgbImage(image, yoloInputEdge, yoloInputEdge);
        const tensor = new ort.Tensor(
            'float32',
            interleavedRgbToChwFloat32(resized.data, resized.width, resized.height),
            [1, 3, yoloInputEdge, yoloInputEdge],
        );

        const outputs = await session.run({ [inputName]: tensor });
        const outputName = session.outputNames[0];
        if (!outputName) {
            throw new Error('YOLO model has no outputs.');
        }

        const outputTensor = outputs[outputName];
        const yoloOutput = readYoloFeatureMajorOutput(outputTensor);
        const xFactor = geetestPanelEdge / yoloInputEdge;
        const yFactor = geetestImageHeight / yoloInputEdge;

        const boxes: DetectionBox[] = [];
        for (let row = 0; row < yoloOutput.rows; row += 1) {
            const maxScore = Math.max(
                readYoloFeature(yoloOutput, 4, row),
                readYoloFeature(yoloOutput, 5, row),
            );
            if (maxScore < this.yoloConfidenceThreshold) {
                continue;
            }

            const x = readYoloFeature(yoloOutput, 0, row);
            const y = readYoloFeature(yoloOutput, 1, row);
            const width = readYoloFeature(yoloOutput, 2, row);
            const height = readYoloFeature(yoloOutput, 3, row);
            const box = clampBox({
                left: Math.trunc((x - width / 2) * xFactor),
                top: Math.trunc((y - height / 2) * yFactor),
                width: Math.trunc(width * xFactor),
                height: Math.trunc(height * yFactor),
                score: maxScore,
            });

            if (box.width > 0 && box.height > 0) {
                boxes.push(box);
            }
        }

        const retained = nonMaximumSuppression(boxes, this.yoloIouThreshold);
        const smalls: DetectionBox[] = [];
        const bigs: DetectionBox[] = [];

        for (const box of retained) {
            if (isInChallengePanel(box)) {
                bigs.push(box);
            } else {
                smalls.push(box);
            }
        }

        return { smalls, bigs };
    }

    private async match(
        image: RawImage,
        smalls: DetectionBox[],
        bigs: DetectionBox[],
    ): Promise<DetectionMatch[]> {
        const session = await this.getSiameseSession();
        const [firstInputName, secondInputName] = session.inputNames;
        if (!firstInputName || !secondInputName) {
            throw new Error('Siamese model must expose exactly two image inputs.');
        }

        const outputName = session.outputNames[0];
        if (!outputName) {
            throw new Error('Siamese model has no outputs.');
        }

        const preprocessedSmalls = await Promise.all(
            smalls.map(async (box) =>
                createImageTensor(cropRgbImage(image, box), siameseInputEdge, siameseInputEdge),
            ),
        );
        const preprocessedBigs = await Promise.all(
            bigs.map(async (box) =>
                createImageTensor(cropRgbImage(image, box), siameseInputEdge, siameseInputEdge),
            ),
        );

        const matches: DetectionMatch[] = [];
        const usedIndices = new Set<number>();

        for (const [smallIndex, smallTensor] of preprocessedSmalls.entries()) {
            for (const [index, bigBox] of bigs.entries()) {
                if (usedIndices.has(index)) {
                    continue;
                }

                const outputs = await session.run({
                    [firstInputName]: smallTensor,
                    [secondInputName]: preprocessedBigs[index]!,
                });
                const outputTensor = outputs[outputName];
                const score = sigmoid(readFirstNumber(outputTensor.data));

                if (score < this.siameseThreshold) {
                    continue;
                }

                usedIndices.add(index);
                matches.push({ small: smalls[smallIndex]!, big: bigBox });
                break;
            }
        }
        return matches;
    }
}

async function decodeRgbImage(image: Buffer): Promise<RawImage> {
    const { data, info } = await sharp(image)
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

    if (info.width !== geetestPanelEdge || info.height !== geetestImageHeight) {
        throw new Error(
            `Expected Geetest image ${geetestPanelEdge}x${geetestImageHeight} but received ${info.width}x${info.height}.`,
        );
    }

    if (info.channels !== rgbChannels) {
        throw new Error(`Expected 3 RGB channels but received ${info.channels}.`);
    }

    return {
        data,
        width: info.width,
        height: info.height,
    };
}

async function resizeRgbImage(image: RawImage, width: number, height: number): Promise<RawImage> {
    const { data, info } = await sharp(image.data, {
        raw: {
            width: image.width,
            height: image.height,
            channels: rgbChannels,
        },
    })
        .resize(width, height, {
            fit: 'fill',
        })
        .raw()
        .toBuffer({ resolveWithObject: true });

    return {
        data,
        width: info.width,
        height: info.height,
    };
}

async function createImageTensor(
    image: RawImage,
    width: number,
    height: number,
): Promise<ort.Tensor> {
    const resized = await resizeRgbImage(image, width, height);
    return new ort.Tensor(
        'float32',
        interleavedRgbToChwFloat32(resized.data, resized.width, resized.height),
        [1, 3, resized.height, resized.width],
    );
}

function cropRgbImage(image: RawImage, box: DetectionBox): RawImage {
    const clamped = clampBox(box);
    const data = new Uint8Array(clamped.width * clamped.height * rgbChannels);

    for (let row = 0; row < clamped.height; row += 1) {
        const sourceStart = ((clamped.top + row) * image.width + clamped.left) * rgbChannels;
        const sourceEnd = sourceStart + clamped.width * rgbChannels;
        const targetStart = row * clamped.width * rgbChannels;
        data.set(image.data.subarray(sourceStart, sourceEnd), targetStart);
    }

    return {
        data,
        width: clamped.width,
        height: clamped.height,
    };
}

function interleavedRgbToChwFloat32(data: Uint8Array, width: number, height: number): Float32Array {
    const plane = width * height;
    const tensor = new Float32Array(plane * rgbChannels);

    for (let index = 0; index < plane; index += 1) {
        const sourceOffset = index * rgbChannels;
        tensor[index] = data[sourceOffset]! / 255;
        tensor[plane + index] = data[sourceOffset + 1]! / 255;
        tensor[2 * plane + index] = data[sourceOffset + 2]! / 255;
    }

    return tensor;
}

type YoloFeatureMajorOutput = {
    data: ArrayLike<number>;
    rows: number;
};

function readYoloFeatureMajorOutput(tensor: ort.Tensor): YoloFeatureMajorOutput {
    if (tensor.dims.length !== 3) {
        throw new Error(`Unsupported YOLO output dimensions: ${tensor.dims.join('x')}`);
    }

    const [batch, features, rows] = tensor.dims as [number, number, number];
    if (batch !== 1 || features !== yoloOutputFeatures || rows <= 0) {
        throw new Error(`Unsupported YOLO output dimensions: ${tensor.dims.join('x')}`);
    }

    return {
        data: tensor.data as ArrayLike<number>,
        rows,
    };
}

function readYoloFeature(output: YoloFeatureMajorOutput, feature: number, row: number): number {
    return output.data[feature * output.rows + row] ?? 0;
}

function isInChallengePanel(box: DetectionBox): boolean {
    return box.mid[1] < geetestPanelEdge;
}

function clampBox(box: RawDetectionBox): DetectionBox {
    const left = clamp(Math.trunc(box.left), 0, geetestPanelEdge);
    const top = clamp(Math.trunc(box.top), 0, geetestImageHeight);
    const right = clamp(Math.trunc(box.left + box.width), left, geetestPanelEdge);
    const bottom = clamp(Math.trunc(box.top + box.height), top, geetestImageHeight);

    return {
        ...box,
        left,
        top,
        width: right - left,
        height: bottom - top,
        mid: [(left + right) / 2, (top + bottom) / 2],
    };
}

function nonMaximumSuppression(boxes: DetectionBox[], iouThreshold: number): DetectionBox[] {
    const candidates = [...boxes].sort((left, right) => right.score - left.score);
    const retained: DetectionBox[] = [];

    while (candidates.length > 0) {
        const current = candidates.shift()!;
        retained.push(current);

        for (let index = candidates.length - 1; index >= 0; index -= 1) {
            if (intersectionOverUnion(current, candidates[index]!) > iouThreshold) {
                candidates.splice(index, 1);
            }
        }
    }

    return retained;
}

function intersectionOverUnion(left: DetectionBox, right: DetectionBox): number {
    const x1 = Math.max(left.left, right.left);
    const y1 = Math.max(left.top, right.top);
    const x2 = Math.min(left.left + left.width, right.left + right.width);
    const y2 = Math.min(left.top + left.height, right.top + right.height);

    const intersectionWidth = Math.max(0, x2 - x1);
    const intersectionHeight = Math.max(0, y2 - y1);
    const intersection = intersectionWidth * intersectionHeight;
    const union = left.width * left.height + right.width * right.height - intersection;

    return union <= 0 ? 0 : intersection / union;
}

function readFirstNumber(values: ort.Tensor['data']): number {
    const value = (values as ArrayLike<number>)[0];
    if (typeof value !== 'number') {
        throw new Error('Model output is empty.');
    }

    return value;
}

function sigmoid(value: number): number {
    return 1 / (1 + Math.exp(-value));
}

function clamp(value: number, low: number, high: number): number {
    return Math.max(low, Math.min(high, value));
}
