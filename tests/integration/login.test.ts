import crypto from 'crypto';
import { got } from 'got';
import { beforeAll, describe, expect, test } from 'vitest';

import { ApiErrorCode } from '../../src/error.js';
import {
    checkQrCodeStatus,
    loginWithPassword,
    QrCodeStatus,
    requestLoginCaptcha,
    requestNav,
    requestQrCodeInfo,
    requestRsaPubKey,
    type CookieGot,
} from '../../src/login.js';
import { assertLoggedIn, restoreCookieGot } from '../helpers/auth.js';

describe.sequential('login integration', () => {
    test('requests password login captcha and RSA public key', async () => {
        const [captchaResult, keyResult] = await Promise.all([
            requestLoginCaptcha(got),
            requestRsaPubKey(got),
        ]);

        expect(captchaResult.isOk()).toBe(true);
        if (captchaResult.isErr()) {
            throw captchaResult.error;
        }
        expect(captchaResult.value).toMatchObject({
            type: 'geetest',
            token: expect.any(String),
            geetest: {
                challenge: expect.any(String),
                gt: expect.any(String),
            },
        });

        expect(keyResult.isOk()).toBe(true);
        if (keyResult.isErr()) {
            throw keyResult.error;
        }
        expect(keyResult.value.hash).toBeTypeOf('string');
        expect(keyResult.value.key).toContain('-----BEGIN PUBLIC KEY-----');
    });

    test('rejects password login with random account credentials', async () => {
        const captchaResult = await requestLoginCaptcha(got);
        if (captchaResult.isErr()) {
            throw captchaResult.error;
        }

        const keyResult = await requestRsaPubKey(got);
        if (keyResult.isErr()) {
            throw keyResult.error;
        }

        const result = await loginWithPassword(got, {
            username: `bili-api-${crypto.randomUUID()}@example.invalid`,
            password: `wrong-${crypto.randomUUID()}`,
            rsaPubKey: keyResult.value,
            captchaInfo: captchaResult.value,
            validate: `invalid-${crypto.randomUUID()}`,
        });

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected password login to fail.');
        }

        const expectedApiCodes = [-105, -400, -629, -653, -662, -2001, -2100, 2400, 2406, 86000];
        expect(result.error.code).toBe(ApiErrorCode.BilibiliApi);
        expect(expectedApiCodes).toContain(result.error.apiCode);
    });

    test('requests QR code info and polls its status', async () => {
        const infoResult = await requestQrCodeInfo(got);

        expect(infoResult.isOk()).toBe(true);
        if (infoResult.isErr()) {
            throw infoResult.error;
        }

        expect(infoResult.value.qrCodeKey).toBeTypeOf('string');
        const qrCodeUrl = new URL(infoResult.value.url);
        expect(qrCodeUrl.searchParams.get('qrcode_key')).toBe(infoResult.value.qrCodeKey);

        const statusResult = await checkQrCodeStatus(got, infoResult.value.qrCodeKey);

        expect(statusResult.isOk()).toBe(true);
        if (statusResult.isErr()) {
            throw statusResult.error;
        }

        expect(Object.values(QrCodeStatus)).toContain(statusResult.value);
    });

    describe('authenticated cookie jar', () => {
        let client: CookieGot;

        beforeAll(async () => {
            client = await restoreCookieGot();
            await assertLoggedIn(client);
        });

        test('restores a logged-in cookie jar', async () => {
            const nav = await requestNav(client);

            expect(nav.isLogin).toBe(true);
            expect(nav.mid).toBeTypeOf('number');
        });
    });
});
