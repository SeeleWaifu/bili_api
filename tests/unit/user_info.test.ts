import { describe, expect, test, vi } from 'vitest';

import { type ImgSignGot } from '../../src/img_sign.js';
import { type CookieJarGot } from '../../src/login.js';
import { type GotX } from '../../src/types.js';
import { ApiErrorCode } from '../../src/error.js';
import { requestUserInfo, requestUserInfos } from '../../src/user_info.js';
import { type WbiSignGot } from '../../src/wbi_sign.js';

function createJsonClient(response: unknown) {
    return {
        get: vi.fn(() => ({
            json: vi.fn().mockResolvedValue(response),
        })),
    } as unknown as GotX<[CookieJarGot, ImgSignGot, WbiSignGot]>;
}

function createCookieJsonClient(response: unknown) {
    return {
        get: vi.fn(() => ({
            json: vi.fn().mockResolvedValue(response),
        })),
    } as unknown as GotX<[CookieJarGot]>;
}

describe('requestUserInfo', () => {
    test('returns parsed user info and sends expected request params', async () => {
        const client = createJsonClient({
            code: 0,
            data: {
                mid: 2,
                name: 'test-user',
                sex: 'secret',
                face: 'https://i0.hdslb.com/avatar.jpg',
                sign: '',
                rank: 10000,
                level: 6,
            },
            message: 'ok',
        });

        const result = await requestUserInfo(client, '2');

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value).toMatchObject({
            mid: 2,
            name: 'test-user',
            level: 6,
        });
        expect(client.get).toHaveBeenCalledWith(
            'https://api.bilibili.com/x/space/wbi/acc/info',
            expect.objectContaining({
                searchParams: {
                    mid: '2',
                    token: '',
                    platform: 'web',
                    web_location: '1550101',
                },
                headers: expect.objectContaining({
                    origin: 'https://space.bilibili.com',
                    referer: 'https://space.bilibili.com/2',
                }),
            }),
        );
    });

    test('returns NeedCaptchaError for v_voucher responses', async () => {
        const result = await requestUserInfo(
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
        const result = await requestUserInfo(
            createJsonClient({
                code: -400,
                data: null,
                message: 'invalid mid',
            }),
            'bad-mid',
        );

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.BilibiliApi);
        expect(result.error.message).toBe('invalid mid');
    });

    test('returns ZodValidationError when the payload shape is invalid', async () => {
        const result = await requestUserInfo(
            createJsonClient({
                code: 0,
                data: {
                    mid: '2',
                    name: 'test-user',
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

describe('requestUserInfos', () => {
    test('returns parsed user info list and sends comma-separated uids', async () => {
        const client = createCookieJsonClient({
            code: 0,
            data: [
                {
                    mid: 1,
                    name: 'first-user',
                    sex: 'secret',
                    face: 'https://i0.hdslb.com/first.jpg',
                    sign: '',
                    rank: 10000,
                    level: 6,
                },
                {
                    mid: 2,
                    name: 'second-user',
                    sex: 'secret',
                    face: 'https://i0.hdslb.com/second.jpg',
                    sign: 'hello',
                    rank: 10000,
                    level: 5,
                },
            ],
            message: '0',
            ttl: 1,
        });

        const result = await requestUserInfos(client, ['1', '2']);

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value).toHaveLength(2);
        expect(result.value[0]).toMatchObject({
            mid: 1,
            name: 'first-user',
            level: 6,
        });
        expect(client.get).toHaveBeenCalledWith(
            'https://api.vc.bilibili.com/x/im/user_infos',
            expect.objectContaining({
                searchParams: {
                    uids: '1,2',
                },
                headers: expect.objectContaining({
                    origin: 'https://message.bilibili.com',
                    referer: 'https://message.bilibili.com/',
                }),
            }),
        );
    });

    test('returns BilibiliApiError when the API reports failure', async () => {
        const result = await requestUserInfos(
            createCookieJsonClient({
                code: 40143,
                data: null,
                message: 'batch size exceeds limit',
            }),
            ['1', '2'],
        );

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.BilibiliApi);
        expect(result.error.message).toBe('batch size exceeds limit');
    });

    test('returns ZodValidationError when the payload shape is invalid', async () => {
        const result = await requestUserInfos(
            createCookieJsonClient({
                code: 0,
                data: [
                    {
                        mid: '1',
                        name: 'first-user',
                    },
                ],
                message: '0',
            }),
            ['1'],
        );

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.ZodValidation);
    });
});
