import { got, type Got } from 'got';
import { err, ok } from 'neverthrow';

import { GeetestBackend } from './backend.js';
import type { GeetestClickPosition } from './click.js';
import { GtDefaultError, type GtResult } from './error.js';
import { BrowserGeetestSimulator, type GeetestSimulator } from './simulator/index.js';

export type GeetestLogger = Partial<
    Record<
        'debug' | 'info' | 'warn' | 'error',
        (message: string, meta?: Record<string, unknown>) => void
    >
>;

export type GeetestOptions = {
    client?: Got;
    logger?: GeetestLogger;
    simulator?: GeetestSimulator;
};

export class Geetest {
    readonly logger: GeetestLogger;
    readonly backend: GeetestBackend;
    readonly simulator: GeetestSimulator;

    constructor(options: GeetestOptions = {}) {
        this.logger = options.logger ?? {};
        this.backend = new GeetestBackend(options.client ?? got);
        this.simulator = options.simulator ?? new BrowserGeetestSimulator();
    }

    private log(level: keyof GeetestLogger, message: string, meta?: Record<string, unknown>): void {
        this.logger[level]?.(message, meta);
    }

    async process(gt: string, challenge: string): Promise<GtResult<string>> {
        this.log('info', 'Starting Geetest captcha flow.');

        const testType = await this.backend.ajax(gt, challenge);

        if (testType.isErr()) {
            this.log('error', 'Failed to get Geetest captcha type.', { error: testType.error });
            return err(testType.error);
        }

        this.log('info', 'Received Geetest captcha type.', { result: testType.value.result });

        if (testType.value.result !== 'click') {
            return err(
                new GtDefaultError(`Unsupported Geetest captcha type: ${testType.value.result}`),
            );
        }

        const init = await this.backend.requestClickInit(gt, challenge);
        if (init.isErr()) {
            return err(init.error);
        }

        const gct = await this.backend.buildGct(init.value.gct_path);
        if (gct.isErr()) {
            return err(gct.error);
        }

        return await this.simulator.resolve(
            init.value.pic,
            async (): Promise<GtResult<string>> => {
                const pic = await this.backend.refreshPicture(gt, challenge, 'click');
                if (pic.isErr()) {
                    return err(pic.error);
                }

                return ok(pic.value.pic);
            },
            async (pic: string, pos: GeetestClickPosition[]): Promise<GtResult<string>> => {
                const result = await this.backend.submitClickCaptcha(
                    gt,
                    challenge,
                    pic,
                    init.value.c,
                    init.value.s,
                    gct.value,
                    pos,
                );
                if (result.isErr()) {
                    return err(result.error);
                }

                if (result.value.result === 'success' && result.value.validate) {
                    this.log('info', 'Geetest captcha validated.');
                    return ok(result.value.validate);
                }

                return err(
                    new GtDefaultError(
                        `Geetest captcha validation failed: ${JSON.stringify(result.value)}`,
                    ),
                );
            },
        );
    }
}
