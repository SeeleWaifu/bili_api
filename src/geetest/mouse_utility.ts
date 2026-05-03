import { randomFloat, randomIntInclusive } from '../random.js';

type CursorPosition = [number, number];
type CursorTrackPoint = [number, number, number];

function binomial(n: number, k: number): number {
    if (k < 0 || k > n) {
        return 0;
    }

    let result = 1;
    for (let i = 1; i <= Math.min(k, n - k); i += 1) {
        result = (result * (n - i + 1)) / i;
    }
    return result;
}

export function simulateCursorMove(
    currentPosition: CursorPosition,
    targetPosition: CursorPosition,
    currentTimestamp = 0,
    stepSize = randomFloat(75, 200),
): CursorTrackPoint[] {
    const [targetX, targetY] = targetPosition;
    const [startX, startY] = currentPosition;
    const distance = Math.hypot(targetX - startX, targetY - startY);

    const steps = Math.trunc(distance / stepSize) + 2;
    const duration = distance / randomFloat(1, 2);

    const controlPoints = generateControlPoints(
        startX,
        startY,
        targetX,
        targetY,
        [0.3, 0.5, 0.7][randomIntInclusive(0, 2)]!,
    );

    const timeSteps = generateTimeSteps(duration, steps);

    return bezierCurve(controlPoints, steps).map(([x, y], index) => [
        Math.trunc(x),
        Math.trunc(y),
        Math.trunc(timeSteps[index]! + currentTimestamp),
    ]);
}

function generateControlPoints(
    x0: number,
    y0: number,
    x3: number,
    y3: number,
    curvature = 0.5,
): Array<[number, number]> {
    const dx = x3 - x0;
    const dy = y3 - y0;
    const length = Math.hypot(dx, dy);

    const offset1 = randomFloat(-length * 0.1, length * 0.1);
    const offset2 = randomFloat(-length * 0.1, length * 0.1);

    return [
        [x0, y0],
        [x0 + dx * curvature + offset1, y0 + dy * curvature * 0.5 + offset2],
        [x3 - dx * curvature + offset1, y3 - dy * curvature * 0.5 + offset2],
        [x3, y3],
    ];
}

function bezierCurve(points: Array<[number, number]>, num: number): Array<[number, number]> {
    const n = points.length - 1;

    return Array.from({ length: num }, (_, index) => {
        const t = num === 1 ? 0 : index / (num - 1);

        return [
            points.reduce((sum, [x], pointIndex) => sum + bernstein(n, pointIndex, t) * x, 0),
            points.reduce((sum, [, y], pointIndex) => sum + bernstein(n, pointIndex, t) * y, 0),
        ];
    });
}

function bernstein(n: number, i: number, t: number): number {
    return binomial(n, i) * t ** i * (1 - t) ** (n - i);
}

function generateTimeSteps(duration: number, num: number): number[] {
    const steps: number[] = [];
    let remaining = duration;

    for (let index = 0; index < num - 1; index += 1) {
        const step = randomFloat(0.02, 0.1) * remaining;
        steps.push(step);
        remaining -= step;
    }

    steps.push(remaining);

    return steps.map((_, index) =>
        steps.slice(0, index + 1).reduce((sum, value) => sum + value, 0),
    );
}

export type { CursorPosition, CursorTrackPoint };
