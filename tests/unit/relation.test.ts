import { describe, expect, test, vi } from 'vitest';
import { type CookieJarGot } from '../../src/login.js';
import { type WbiSignGot } from '../../src/wbi_sign.js';
import { type GotX } from '../../src/types.js';
import { ApiErrorCode } from '../../src/error.js';

import { requestRelations } from '../../src/relation.js';

function createJsonClient(response: unknown) {
    return {
        get: vi.fn(() => ({
            json: vi.fn().mockResolvedValue(response),
        })),
    } as unknown as GotX<[CookieJarGot, WbiSignGot]>;
}

describe('requestRelations', () => {
    test('returns parsed relationship data', async () => {
        const result = await requestRelations(
            createJsonClient({
                code: 0,
                data: {
                    be_relation: {
                        attribute: 0,
                        mid: 2,
                        mtime: 0,
                        special: 0,
                        tag: null,
                    },
                    relation: {
                        attribute: 2,
                        mid: 2,
                        mtime: 1710000000,
                        special: 0,
                        tag: [1],
                    },
                },
                message: 'ok',
            }),
            '2',
        );

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value.relation.attribute).toBe(2);
    });

    test('returns NeedCaptchaError for v_voucher responses', async () => {
        const result = await requestRelations(
            createJsonClient({
                code: -352,
                data: {
                    v_voucher: 'voucher-token',
                },
                message: 'risk control',
            }),
            '2',
        );

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.NeedCaptcha);
        expect(result.error.message).toContain('Captcha is required');
    });

    test('returns BilibiliApiError when the API reports failure', async () => {
        const result = await requestRelations(
            createJsonClient({
                code: -101,
                data: undefined,
                message: 'not logged in',
            }),
            '2',
        );

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.BilibiliApi);
        expect(result.error.message).toBe('not logged in');
    });

    test('returns ZodValidationError when the payload shape is invalid', async () => {
        const result = await requestRelations(
            createJsonClient({
                code: 0,
                data: {
                    relation: {
                        attribute: '2',
                    },
                },
                message: 'ok',
            }),
            '2',
        );

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.ZodValidation);
    });
});
