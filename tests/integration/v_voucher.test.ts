import { got } from 'got';
import { beforeAll, describe, expect, test } from 'vitest';

import { ApiErrorCode } from '../../src/error.js';
import { createGaiaVtokenGot, type GaiaVtokenGot } from '../../src/gaia_vtoken.js';
import { Geetest } from '../../src/geetest/index.js';
import {
    AutoGeetestSimulator,
    BrowserGeetestSimulator,
    type GeetestLogger,
    type GeetestSimulator,
} from '../../src/geetest/simulator/index.js';
import { createImgSignGot, type ImgSignGot } from '../../src/img_sign.js';
import { type CookieGot } from '../../src/login.js';
import { type GotX } from '../../src/types.js';
import { requestUserInfo } from '../../src/user_info.js';
import { requestGtRegister, requestGtValidate } from '../../src/v_voucher.js';
import { createWbiSignGot, type WbiSignGot } from '../../src/wbi_sign.js';
import { assertLoggedIn, getCsrfToken, restoreCookieGot } from '../helpers/auth.js';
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
    process.stderr.write(`[v_voucher integration] ${message}\n`);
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
        'Skipping v_voucher Geetest integration. Set BILI_API_RUN_GEETEST_INTEGRATION=manual or auto to run the captcha flow.',
    );
}

async function requestUntilVoucher(uid: string): Promise<string> {
    for (let attempt = 1; attempt <= 10; attempt += 1) {
        logIntegrationStatus(`requesting user_info to trigger v_voucher, attempt ${attempt}`);
        // Keep voucher triggering on the raw got client. The signed authenticated
        // client may include recovery state, which can prevent -352 from being
        // reproduced reliably for this manual integration flow.
        const result = await requestUserInfo(got as never, uid);
        if (result.isErr()) {
            if (result.error.code === ApiErrorCode.NeedCaptcha) {
                logIntegrationStatus(`received v_voucher on attempt ${attempt}`);
                return result.error.v_voucher;
            }

            throw result.error;
        }
    }

    throw new Error('Failed to trigger v_voucher after 10 user_info requests.');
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

describeGeetestIntegration('v_voucher integration', () => {
    let client: GotX<[CookieGot, GaiaVtokenGot, ImgSignGot, WbiSignGot]>;
    let csrf: string;

    beforeAll(async () => {
        logIntegrationStatus('restoring cookie jar');
        const cookieClient = await restoreCookieGot();
        logIntegrationStatus('checking login state');
        await assertLoggedIn(cookieClient);
        csrf = await getCsrfToken(cookieClient);
        client = await createWbiSignGot(createImgSignGot(createGaiaVtokenGot(cookieClient)));
        logIntegrationStatus('authenticated client ready');
    });

    test('registers and validates captcha flow after user_info returns v_voucher', async () => {
        const vVoucher = await requestUntilVoucher(INTEGRATION_TARGETS.userInfoMid);

        expect(vVoucher.length).toBeGreaterThan(0);

        logIntegrationStatus('registering v_voucher');
        const registerResult = await requestGtRegister(client, vVoucher, csrf);

        expect(registerResult.isOk()).toBe(true);
        if (registerResult.isErr()) {
            throw registerResult.error;
        }

        expect(registerResult.value.token.length).toBeGreaterThan(0);
        expect(registerResult.value.gt.length).toBeGreaterThan(0);
        expect(registerResult.value.challenge.length).toBeGreaterThan(0);

        logIntegrationStatus(`starting ${geetestIntegrationMode} Geetest flow`);
        const browserValidateResult = await new Geetest({
            simulator: createIntegrationSimulator(),
            logger: geetestLogger,
        }).process(registerResult.value.gt, registerResult.value.challenge);
        expect(browserValidateResult.isOk()).toBe(true);
        if (browserValidateResult.isErr()) {
            throw browserValidateResult.error;
        }

        const validate = browserValidateResult.value;
        const geetestResult = {
            validate,
            seccode: `${validate}|jordan`,
        };

        expect(geetestResult.validate.length).toBeGreaterThan(0);
        expect(geetestResult.seccode).toBe(`${geetestResult.validate}|jordan`);

        logIntegrationStatus('validating captcha result with Bilibili');
        const validateResult = await requestGtValidate(client, {
            challenge: registerResult.value.challenge,
            csrf,
            seccode: geetestResult.seccode,
            token: registerResult.value.token,
            validate: geetestResult.validate,
        });

        expect(validateResult.isOk()).toBe(true);
        if (validateResult.isErr()) {
            throw validateResult.error;
        }

        expect(validateResult.value.is_valid).toBe(1);
        expect(validateResult.value.grisk_id.length).toBeGreaterThan(0);

        await client.setGaiaVtoken(validateResult.value.grisk_id);

        logIntegrationStatus('retrying user_info with gaia vtoken');
        const retryResult = await requestUserInfo(client, INTEGRATION_TARGETS.userInfoMid);
        expect(retryResult.isOk()).toBe(true);
        if (retryResult.isErr()) {
            throw retryResult.error;
        }
    }, 180_000);
});
