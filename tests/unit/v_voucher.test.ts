import { type Got } from 'got';
import { describe, expect, test, vi } from 'vitest';

import { ApiErrorCode } from '../../src/error.js';
import { catchVoucherError, requestGtRegister, requestGtValidate } from '../../src/v_voucher.js';

function createPostClient(response: unknown) {
    return {
        post: vi.fn(() => ({
            json: vi.fn().mockResolvedValue(response),
        })),
    } as unknown as Got;
}

describe('v_voucher', () => {
    test('catchVoucherError maps v_voucher responses to NeedCaptchaError', () => {
        const error = catchVoucherError({
            code: -352,
            message: 'risk control',
            data: {
                v_voucher: 'voucher-token',
            },
        });

        expect(error.code).toBe(ApiErrorCode.NeedCaptcha);
        expect(error.v_voucher).toBe('voucher-token');
    });

    test('catchVoucherError returns ok for non-voucher responses', () => {
        expect(
            catchVoucherError({
                code: -352,
                message: 'ok',
                data: null,
            }).code,
        ).toBe(ApiErrorCode.ZodValidation);
    });

    test('catchVoucherError validates voucher payload shape', () => {
        const error = catchVoucherError({
            code: -352,
            message: 'risk control',
            data: {
                v_voucher: 1,
            },
        });

        expect(error.code).toBe(ApiErrorCode.ZodValidation);
    });

    test('requestGtRegister posts csrf and v_voucher and returns geetest info', async () => {
        const client = createPostClient({
            code: 0,
            message: 'ok',
            data: {
                type: 'geetest',
                token: 'captcha-token',
                geetest: {
                    challenge: 'captcha-challenge',
                    gt: 'captcha-gt',
                },
            },
        });

        const result = await requestGtRegister(client, 'voucher-token', 'csrf-token');

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value).toEqual({
            token: 'captcha-token',
            gt: 'captcha-gt',
            challenge: 'captcha-challenge',
        });
        expect(client.post).toHaveBeenCalledWith(
            'https://api.bilibili.com/x/gaia-vgate/v1/register',
            expect.objectContaining({
                form: {
                    csrf: 'csrf-token',
                    v_voucher: 'voucher-token',
                },
                headers: expect.objectContaining({
                    origin: 'https://www.bilibili.com',
                    referer: 'https://www.bilibili.com',
                }),
            }),
        );
    });

    test('requestGtRegister maps known registration failures', async () => {
        const result = await requestGtRegister(
            createPostClient({
                code: 100000,
                message: 'failed',
                data: null,
            }),
            'voucher-token',
            'csrf-token',
        );

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.BilibiliApi);
        expect(result.error.message).toBe('captcha registration failed');
    });

    test('requestGtRegister rejects responses without geetest params', async () => {
        const result = await requestGtRegister(
            createPostClient({
                code: 0,
                message: 'ok',
                data: {
                    type: 'geetest',
                    token: 'captcha-token',
                    geetest: null,
                },
            }),
            'voucher-token',
            'csrf-token',
        );

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.Unknown);
        expect(result.error.message).toBe('captcha is not available for this v_voucher');
    });

    test('requestGtValidate posts captcha params and returns grisk_id', async () => {
        const client = createPostClient({
            code: 0,
            message: 'ok',
            data: {
                is_valid: 1,
                grisk_id: 'gaia-token',
            },
        });
        const params = {
            challenge: 'captcha-challenge',
            csrf: 'csrf-token',
            seccode: 'captcha-validate|jordan',
            token: 'captcha-token',
            validate: 'captcha-validate',
        };

        const result = await requestGtValidate(client, params);

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value).toEqual({
            is_valid: 1,
            grisk_id: 'gaia-token',
        });
        expect(client.post).toHaveBeenCalledWith(
            'https://api.bilibili.com/x/gaia-vgate/v1/validate',
            expect.objectContaining({
                form: params,
                headers: expect.objectContaining({
                    origin: 'https://www.bilibili.com',
                    referer: 'https://www.bilibili.com',
                }),
            }),
        );
    });

    test('requestGtValidate maps known validation failures', async () => {
        await expect(
            requestGtValidate(
                createPostClient({
                    code: -111,
                    message: 'csrf invalid',
                    data: null,
                }),
                {
                    challenge: 'captcha-challenge',
                    csrf: 'bad-csrf',
                    seccode: 'captcha-validate|jordan',
                    token: 'captcha-token',
                    validate: 'captcha-validate',
                },
            ),
        ).resolves.toMatchObject({
            error: expect.objectContaining({
                code: ApiErrorCode.BilibiliApi,
                message: 'csrf token is invalid',
            }),
        });

        await expect(
            requestGtValidate(
                createPostClient({
                    code: 100003,
                    message: 'expired',
                    data: null,
                }),
                {
                    challenge: 'captcha-challenge',
                    csrf: 'csrf-token',
                    seccode: 'captcha-validate|jordan',
                    token: 'captcha-token',
                    validate: 'captcha-validate',
                },
            ),
        ).resolves.toMatchObject({
            error: expect.objectContaining({
                code: ApiErrorCode.BilibiliApi,
                message: 'expired v_voucher',
            }),
        });
    });
});
