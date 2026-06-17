import { got } from 'got';
import { describe, expect, test } from 'vitest';

import { ApiErrorCode } from '../../src/error.js';
import {
    FindPasswordCaptchaPre,
    requestFindPasswordCaptchaPre,
    requestFindPasswordUserStatus,
} from '../../src/find_password.js';
import { Geetest } from '../../src/geetest/index.js';
import {
    AutoGeetestSimulator,
    BrowserGeetestSimulator,
    type GeetestLogger,
    type GeetestSimulator,
} from '../../src/geetest/simulator/index.js';
import { INTEGRATION_TARGETS } from '../helpers/fixtures.js';

const geetestIntegrationMode = (() => {
    const value = process.env.BILI_API_RUN_GEETEST_INTEGRATION?.trim().toLowerCase();
    if (value === 'manual') {
        return 'manual' as const;
    }

    if (value === 'auto') {
        return 'auto' as const;
    }

    return 'off' as const;
})();
const manualCaptchaTimeoutMs = 110_000;

function logIntegrationStatus(message: string): void {
    process.stderr.write(`[find_password integration] ${message}\n`);
}

const geetestLogger: GeetestLogger = {
    info: (message, meta) => {
        process.stderr.write(`[geetest] ${message} ${JSON.stringify(meta ?? {})}\n`);
    },
    warn: (message, meta) => {
        process.stderr.write(`[geetest] ${message} ${JSON.stringify(meta ?? {})}\n`);
    },
};

if (geetestIntegrationMode === 'off') {
    console.warn(
        'Skipping find_password Geetest integration. Set BILI_API_RUN_GEETEST_INTEGRATION=manual or auto to run the captcha flow.',
    );
}

const describeGeetestIntegration =
    geetestIntegrationMode !== 'off' ? describe.sequential : describe.skip;

function createIntegrationSimulator(): GeetestSimulator {
    if (geetestIntegrationMode === 'auto') {
        return new AutoGeetestSimulator({
            logger: geetestLogger,
        });
    }

    return new BrowserGeetestSimulator({
        noOpen: true,
        timeoutMs: manualCaptchaTimeoutMs,
        logger: geetestLogger,
    });
}

describeGeetestIntegration('find_password integration', () => {
    const client = got;

    test('registers and validates captcha flow for find password', async () => {
        const captchaPreResult = await requestFindPasswordCaptchaPre(client);
        if (captchaPreResult.isErr()) {
            throw captchaPreResult.error;
        }

        const captchaPreData: FindPasswordCaptchaPre = captchaPreResult.value;
        logIntegrationStatus(`starting ${geetestIntegrationMode} Geetest flow`);

        const browserValidateResult = await new Geetest({
            simulator: createIntegrationSimulator(),
            logger: geetestLogger,
        }).process(captchaPreData.gee_gt, captchaPreData.gee_challenge);

        expect(browserValidateResult.isOk()).toBe(true);
        if (browserValidateResult.isErr()) {
            throw browserValidateResult.error;
        }

        const validate = browserValidateResult.value;
        const checkUserResult = await requestFindPasswordUserStatus(client, {
            identify: INTEGRATION_TARGETS.findPasswordIdentify,
            recaptcha_token: captchaPreData.recaptcha_token,
            gee_challenge: captchaPreData.gee_challenge,
            validate: validate,
        });
        expect(checkUserResult.isErr()).toBe(true);
        if (checkUserResult.isOk()) {
            throw new Error(
                'Expected requestFindPasswordUserStatus to fail due to invalid identify',
            );
        }

        const error = checkUserResult.error;
        expect(error.code).toBe(ApiErrorCode.BilibiliApi);
        if (error.code === ApiErrorCode.BilibiliApi) {
            logIntegrationStatus(
                `requestFindPasswordUserStatus API responded with code ${error.apiCode} and message: ${error.message}`,
            );
        }
    }, 180_000);
});
