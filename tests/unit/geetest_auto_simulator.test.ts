import { readFile } from 'node:fs/promises';

import { err, ok } from 'neverthrow';
import { describe, expect, test, vi } from 'vitest';

import {
    AutoGeetestSimulator,
    type GeetestClickPosition,
    type GeetestPictureSolver,
    OnnxGeetestPictureSolver,
} from '../../src/geetest/index.js';
import { GtDefaultError } from '../../src/geetest/error.js';

describe('AutoGeetestSimulator', () => {
    test('accepts an injected solver without ONNX model paths', async () => {
        const solver: GeetestPictureSolver = {
            solve: vi.fn(async () => [[0.25, 0.75]]),
        };
        const fetchPicture = vi.fn(async () => Buffer.from('image'));
        const validate = vi.fn(async () => ok('validate-token'));
        const simulator = new AutoGeetestSimulator({
            solver,
            fetchPicture,
            maxAttempts: 2,
        });

        await expect(
            simulator.resolve('/picture.jpg', async () => ok('/next.jpg'), validate),
        ).resolves.toEqual(ok('validate-token'));

        expect(fetchPicture).toHaveBeenCalledWith('/picture.jpg');
        expect(solver.solve).toHaveBeenCalledWith(Buffer.from('image'));
        expect(validate).toHaveBeenCalledWith('/picture.jpg', [[0.25, 0.75]]);
    });

    test('refreshes and retries when validation fails', async () => {
        const positions: GeetestClickPosition[] = [[0.1, 0.2]];
        const solver: GeetestPictureSolver = {
            solve: vi.fn(async () => positions),
        };
        const fetchPicture = vi
            .fn<(_pic: string) => Promise<Buffer>>()
            .mockResolvedValueOnce(Buffer.from('first'))
            .mockResolvedValueOnce(Buffer.from('second'));
        const refresh = vi.fn(async () => ok('/second.jpg'));
        const validate = vi
            .fn<
                (
                    pic: string,
                    pos: GeetestClickPosition[],
                ) => Promise<ReturnType<typeof ok<string> | typeof err<GtDefaultError>>>
            >()
            .mockResolvedValueOnce(err(new GtDefaultError('wrong points')))
            .mockResolvedValueOnce(ok('validate-token'));
        const simulator = new AutoGeetestSimulator({
            solver,
            fetchPicture,
            maxAttempts: 2,
        });

        await expect(simulator.resolve('/first.jpg', refresh, validate)).resolves.toEqual(
            ok('validate-token'),
        );

        expect(refresh).toHaveBeenCalledTimes(1);
        expect(fetchPicture).toHaveBeenNthCalledWith(1, '/first.jpg');
        expect(fetchPicture).toHaveBeenNthCalledWith(2, '/second.jpg');
        expect(validate).toHaveBeenNthCalledWith(1, '/first.jpg', positions);
        expect(validate).toHaveBeenNthCalledWith(2, '/second.jpg', positions);
    });

    test('can construct with the bundled ONNX assets', () => {
        expect(() => new AutoGeetestSimulator({})).not.toThrow();
    });
});

describe('OnnxGeetestPictureSolver', () => {
    test.each([
        [
            'c4ee4b0e80d74d2eb9881df7a6d7f2da.jpg',
            [
                [0.5087209302, 0.1526162791],
                [0.7180232558, 0.175872093],
                [0.1468023256, 0.4927325581],
            ],
        ],
    ])(
        'solves bundled captcha fixture %s',
        async (fixturePath, expected) => {
            const solver = new OnnxGeetestPictureSolver();
            const image = await readFile(new URL(`../pic/${fixturePath}`, import.meta.url));
            const positions = await solver.solve(image);

            expect(positions).toHaveLength(expected.length);
            positions.forEach((position, index) => {
                expect(position[0]).toBeCloseTo(expected[index]![0]!, 3);
                expect(position[1]).toBeCloseTo(expected[index]![1]!, 3);
            });
        },
        30_000,
    );
});
