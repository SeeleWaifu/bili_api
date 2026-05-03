import { got, type Got } from 'got';
import { err } from 'neverthrow';

import type { GeetestClickPosition } from '../click.js';
import { GtDefaultError, type GtResult } from '../error.js';
import { OnnxGeetestPictureSolver, type GeetestPictureSolver } from './onnx_solver.js';
import type { AutoGeetestSimulatorOptions, GeetestLogger, GeetestSimulator } from './types.js';
import { randomInt } from 'node:crypto';

export class AutoGeetestSimulator implements GeetestSimulator {
    readonly maxAttempts: number;
    readonly client: Got;
    readonly solver: GeetestPictureSolver;
    readonly fetchPictureOverride?: (pic: string) => Promise<Buffer>;
    readonly logger: GeetestLogger;

    constructor(options: AutoGeetestSimulatorOptions = {}) {
        this.maxAttempts = options.maxAttempts ?? 6;
        this.client = options.client ?? got;
        this.solver = options.solver ?? new OnnxGeetestPictureSolver(options);
        this.fetchPictureOverride = options.fetchPicture;
        this.logger = options.logger ?? {};
    }

    async resolve(
        pic: string,
        refreshCallback: () => Promise<GtResult<string>>,
        validateCallback: (pic: string, pos: GeetestClickPosition[]) => Promise<GtResult<string>>,
    ): Promise<GtResult<string>> {
        let currentPic = pic;
        let lastError: GtDefaultError | null = null;

        for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
            try {
                this.log('info', 'Resolving Geetest picture automatically.', {
                    attempt,
                    maxAttempts: this.maxAttempts,
                    pic: currentPic,
                });

                const image = await this.fetchPicture(currentPic);
                const positions = await this.solvePicture(image);

                if (positions.length === 0) {
                    lastError = new GtDefaultError(
                        'Automatic Geetest solver produced no positions.',
                    );
                } else {
                    this.log('info', 'Automatic Geetest simulator produced click positions.', {
                        attempt,
                        pic: currentPic,
                        positions,
                    });
                    await new Promise((resolve) => setTimeout(resolve, randomInt(2000, 5000)));

                    const validated = await validateCallback(currentPic, positions);
                    if (validated.isOk()) {
                        this.log('info', 'Automatic Geetest simulator validated the captcha.', {
                            attempt,
                            pic: currentPic,
                            positions,
                            pointCount: positions.length,
                        });
                        return validated;
                    }

                    lastError = new GtDefaultError(validated.error);
                    this.log('warn', 'Automatic Geetest validation failed for this picture.', {
                        attempt,
                        pic: currentPic,
                        positions,
                        pointCount: positions.length,
                        error: validated.error.message,
                    });
                }
            } catch (error) {
                lastError = new GtDefaultError(error instanceof Error ? error : String(error));
                this.log('warn', 'Automatic Geetest solver failed for this picture.', {
                    attempt,
                    error: lastError.message,
                });
            }

            if (attempt === this.maxAttempts) {
                break;
            }

            const refreshed = await refreshCallback();
            if (refreshed.isErr()) {
                return err(refreshed.error);
            }

            currentPic = refreshed.value;
            this.log('info', 'Automatic Geetest simulator refreshed picture.', {
                attempt,
                pic: currentPic,
            });
        }

        return err(lastError ?? new GtDefaultError('Automatic Geetest solver failed.'));
    }

    protected async fetchPicture(pic: string): Promise<Buffer> {
        if (this.fetchPictureOverride) {
            return await this.fetchPictureOverride(pic);
        }

        const url = pic.startsWith('http') ? pic : `https://static.geetest.com${pic}`;
        return await this.client.get(url).buffer();
    }

    protected async solvePicture(image: Buffer): Promise<GeetestClickPosition[]> {
        return await this.solver.solve(image);
    }

    private log(level: keyof GeetestLogger, message: string, meta?: Record<string, unknown>): void {
        this.logger[level]?.(message, meta);
    }
}
