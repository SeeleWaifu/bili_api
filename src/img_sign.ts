import { got } from 'got';

import { randomFloat, randomIntInclusive as randomInt } from './random.js';
import { copyGotBoundProperties, type GotChain, type GotX, type GrandGot } from './types.js';

type Point = {
    x: number;
    y: number;
    timestamp: number;
};

type WebDom = {
    top: number;
    left: number;
    width: number;
    height: number;
    domType: number;
    className: string;
};

type WebUserFingerprint = {
    scrollLeft: number;
    scrollTop: number;
    winWidth: number;
    winHeight: number;
    webglStr: string;
    webglVendorAndRenderer: string;
};

export type ImgSignResult = {
    dm_img_list: string;
    dm_img_str: string;
    dm_cover_img_str: string;
    dm_img_inter: string;
};

const WEBGL_STRINGS = [
    'WebGL 1.0 (OpenGL ES 2.0 Chromium)',
    'WebGL 2.0 (OpenGL ES 3.0 Chromium)',
    'WebGL 1.0 (OpenGL ES 2.0)',
] as const;

const WEBGL_VENDORS = [
    'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)Google Inc. (Intel)',
    'NVIDIA Corporation, NVIDIA GeForce RTX 3080/PCIe/SSE2',
    'Mesa OffScreen (AMD Radeon RX 6700 XT)',
] as const;

const DOM_CLASS_NAMES = [
    'space-dynamic',
    'space-dynamic__left',
    'space-dynamic__content',
    'win',
] as const;

function randomItem<T>(items: readonly T[]): T {
    return items[randomInt(0, items.length - 1)];
}

function base64Encode(input: string): string {
    return Buffer.from(input, 'utf8').toString('base64').slice(0, -2);
}

function obfuscateShort(a: number, b: number): [number, number, number] {
    const r = randomInt(0, 114);
    return [2 * (a + b) + 3 * r, 4 * a - b + r, r];
}

function obfuscateLong(a: number, b: number): [number, number, number] {
    const r = randomInt(0, 514);
    return [2 * (a + b) + 3 * r, 4 * a - b + r, r];
}

function encodeMouseEvent(x: number | null, y: number | null, timestamp: number, index: number) {
    const r = Math.trunc(114 * index * randomFloat(0, 1));
    const encodedX = x != null && y != null ? 3 * x + 2 * y + r : 6 * r;
    const encodedY = x != null && y != null ? 4 * x - 5 * y + r : -r;

    return {
        x: encodedX,
        y: encodedY,
        z: r,
        timestamp,
        k: 60 + Math.trunc(67 * randomFloat(0, 1)),
        type: 0,
    };
}

function dmImgInter(targetDom: WebDom, userFp: WebUserFingerprint): string {
    const position = obfuscateShort(targetDom.top, targetDom.left);
    const size = obfuscateShort(targetDom.width, targetDom.height);

    return JSON.stringify({
        ds: [
            {
                t: targetDom.domType,
                c: base64Encode(targetDom.className),
                p: [position[0], position[2], position[1]],
                s: [size[2], size[0], size[1]],
            },
        ],
        wh: obfuscateShort(userFp.winWidth, userFp.winHeight),
        of: obfuscateLong(userFp.scrollTop, userFp.scrollLeft),
    });
}

function genScroll(winWidth: number, winHeight: number): [number, number] {
    const maxScrollX = randomInt(2000, 5000) - winWidth;
    const maxScrollY = randomInt(2000, 5000) - winHeight;
    return [randomInt(0, Math.max(0, maxScrollX)), randomInt(0, Math.max(0, maxScrollY))];
}

function genDomPosition(
    scrollLeft: number,
    scrollTop: number,
    winWidth: number,
    winHeight: number,
): [number, number, number, number] {
    const domWidth = randomInt(50, 300);
    const domHeight = randomInt(20, 100);

    return [
        scrollLeft + randomInt(0, Math.max(0, winWidth - domWidth)),
        scrollTop + randomInt(0, Math.max(0, winHeight - domHeight)),
        domWidth,
        domHeight,
    ];
}

function genDomFingerprint(
    winWidth: number,
    winHeight: number,
): {
    scrollLeft: number;
    scrollTop: number;
    targetDom: WebDom;
} {
    const [scrollLeft, scrollTop] = genScroll(winWidth, winHeight);
    const [domLeft, domTop, domWidth, domHeight] = genDomPosition(
        scrollLeft,
        scrollTop,
        winWidth,
        winHeight,
    );

    return {
        scrollLeft,
        scrollTop,
        targetDom: {
            top: domTop,
            left: domLeft,
            width: domWidth,
            height: domHeight,
            domType: 0,
            className: randomItem(DOM_CLASS_NAMES),
        },
    };
}

function simulateCursorMove(
    currentPos: [number, number],
    targetPos: [number, number],
    currentTimestamp: number,
): Point[] {
    const [startX, startY] = currentPos;
    const [targetX, targetY] = targetPos;
    const distance = Math.hypot(targetX - startX, targetY - startY);
    const steps = Math.max(12, Math.min(40, Math.round(distance / 18) + randomInt(0, 4)));
    const duration = randomInt(180, 360) + Math.round(distance * randomInt(1, 3));
    const points: Point[] = [];

    for (let index = 1; index <= steps; index += 1) {
        const progress = index / steps;
        const eased = 1 - (1 - progress) * (1 - progress);
        const jitterX = index === steps ? 0 : randomInt(-2, 2);
        const jitterY = index === steps ? 0 : randomInt(-2, 2);

        points.push({
            x: Math.round(startX + (targetX - startX) * eased + jitterX),
            y: Math.round(startY + (targetY - startY) * eased + jitterY),
            timestamp: currentTimestamp + Math.round(duration * progress) + randomInt(0, 8),
        });
    }

    if (points.length > 0) {
        points[points.length - 1] = {
            x: targetX,
            y: targetY,
            timestamp: Math.max(points[points.length - 1].timestamp, currentTimestamp + duration),
        };
    }

    return points;
}

export class ImgSigner {
    #userFingerprint: WebUserFingerprint;
    #mouseEvents: Point[] = [];

    constructor() {
        this.#userFingerprint = {
            scrollLeft: 0,
            scrollTop: 0,
            winWidth: 1920,
            winHeight: 1080,
            webglStr: randomItem(WEBGL_STRINGS),
            webglVendorAndRenderer: randomItem(WEBGL_VENDORS),
        };
    }

    sign(): ImgSignResult {
        const { scrollLeft, scrollTop, targetDom } = genDomFingerprint(
            this.#userFingerprint.winWidth,
            this.#userFingerprint.winHeight,
        );
        this.#userFingerprint.scrollLeft = scrollLeft;
        this.#userFingerprint.scrollTop = scrollTop;

        const lastEvent = this.#mouseEvents.at(-1);
        const lastX = lastEvent?.x ?? randomInt(0, this.#userFingerprint.winWidth);
        const lastY = lastEvent?.y ?? randomInt(0, this.#userFingerprint.winHeight);
        const lastTimestamp = lastEvent?.timestamp ?? 0;
        const targetX = targetDom.left + randomInt(0, targetDom.width);
        const targetY = targetDom.top + randomInt(0, targetDom.height);

        this.#mouseEvents.push(
            ...simulateCursorMove([lastX, lastY], [targetX, targetY], lastTimestamp),
        );

        if (this.#mouseEvents.length > 50) {
            this.#mouseEvents.splice(0, this.#mouseEvents.length - 50);
        }

        return {
            dm_img_list: JSON.stringify(
                this.#mouseEvents.map((event, index) =>
                    encodeMouseEvent(event.x, event.y, event.timestamp, index),
                ),
            ),
            dm_img_str: base64Encode(this.#userFingerprint.webglStr),
            dm_cover_img_str: base64Encode(this.#userFingerprint.webglVendorAndRenderer),
            dm_img_inter: dmImgInter(targetDom, this.#userFingerprint),
        };
    }
}

export function imgSign(imgSigner: ImgSigner = new ImgSigner()): ImgSignResult {
    return imgSigner.sign();
}

const imgSignBrand: unique symbol = Symbol('imgSignGot');

export interface ImgSignGotBound {
    getImgSigner(): ImgSigner;
}

export type ImgSignGot = GrandGot<ImgSignGotBound, typeof imgSignBrand>;

export function createImgSignGot<GS extends GotChain = []>(
    client?: GotX<GS>,
): GotX<[...GS, ImgSignGot]> {
    const imgSigner = new ImgSigner();
    const gotWithImgSign = (client ?? got).extend({
        hooks: {
            beforeRequest: [
                (options) => {
                    if (options.searchParams && options.searchParams instanceof URLSearchParams) {
                        const signedHeaders = imgSigner.sign();
                        for (const [key, value] of Object.entries(signedHeaders)) {
                            options.searchParams.set(key, value);
                        }
                    } else {
                        throw new Error(
                            'Expected searchParams to be an instance of URLSearchParams',
                        );
                    }
                },
            ],
        },
    }) as GotX<[...GS, ImgSignGot]>;

    Object.defineProperties(gotWithImgSign, {
        [imgSignBrand]: {
            value: true,
            enumerable: false,
            configurable: false,
            writable: false,
        },
        getImgSigner: {
            value: () => imgSigner,
            enumerable: false,
            configurable: false,
            writable: false,
        },
    });
    if (client) {
        copyGotBoundProperties(client, gotWithImgSign);
    }

    return gotWithImgSign;
}
