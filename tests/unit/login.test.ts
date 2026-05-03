import { afterEach, describe, expect, test, vi } from 'vitest';
import { CookieJar } from 'tough-cookie';
import { type Got } from 'got';

import {
    checkQrCodeStatus,
    createCookieJarGot,
    QrCodeStatus,
    requestNav,
    requestQrCodeInfo,
} from '../../src/login.js';
import { documentHeaders } from '../../src/headers.js';
import { ApiErrorCode } from '../../src/error.js';

function createJsonClient(response: unknown) {
    return {
        get: vi.fn(() => ({
            json: vi.fn().mockResolvedValue(response),
        })),
    } as unknown as Got;
}

describe('login APIs', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    test('createCookieJarGot binds the cookie jar and visits bilibili once', async () => {
        const cookieJar = new CookieJar();
        const visited = vi.fn().mockResolvedValue(undefined);
        const extendedClient = { get: visited };
        const baseClient = {
            extend: vi.fn(() => extendedClient),
        } as unknown as Got;

        const client = await createCookieJarGot(cookieJar, baseClient);

        expect(client.getCookieJar()).toBe(cookieJar);
        expect(visited).toHaveBeenCalledWith('https://www.bilibili.com/', {
            headers: documentHeaders(),
        });
    });

    test('requestQrCodeInfo returns parsed QR code info', async () => {
        const result = await requestQrCodeInfo(
            createJsonClient({
                code: 0,
                data: {
                    qrcode_key: 'key',
                    url: 'https://example.com',
                },
                message: 'ok',
            }),
        );

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value).toEqual({
            qrCodeKey: 'key',
            url: 'https://example.com',
        });
    });

    test('requestQrCodeInfo returns an error when the payload is invalid', async () => {
        const result = await requestQrCodeInfo(
            createJsonClient({
                code: 0,
                data: {
                    qrcode_key: 1,
                    url: 'https://example.com',
                },
                message: 'ok',
            }),
        );

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.ZodValidation);
    });

    test('checkQrCodeStatus maps known status codes', async () => {
        const result = await checkQrCodeStatus(
            createJsonClient({
                code: 0,
                data: {
                    code: QrCodeStatus.scanned,
                    url: 'https://example.com',
                },
                message: 'ok',
            }),
            'key',
        );

        expect(result).toMatchObject({
            value: QrCodeStatus.scanned,
        });
    });

    test('checkQrCodeStatus rejects unknown status codes', async () => {
        const result = await checkQrCodeStatus(
            createJsonClient({
                code: 0,
                data: {
                    code: 12345,
                    url: 'https://example.com',
                },
                message: 'ok',
            }),
            'key',
        );

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.Unknown);
        expect(result.error.message).toContain('Unknown QR code status');
    });

    test('requestNav parses the nav response', async () => {
        const nav = await requestNav(
            createJsonClient({
                code: 0,
                data: {
                    face: 'https://i0.hdslb.com/avatar.jpg',
                    isLogin: true,
                    level_info: {
                        current_level: 6,
                    },
                    mid: 2,
                    uname: 'test-user',
                    wbi_img: {
                        img_url: 'https://i0.hdslb.com/bfs/wbi/abc.png',
                        sub_url: 'https://i0.hdslb.com/bfs/wbi/def.png',
                    },
                },
                message: 'ok',
            }),
        );

        expect(nav.isLogin).toBe(true);
        expect(nav.uname).toBe('test-user');
    });

    test('requestNav treats logged-out nav responses as successful Nav data', async () => {
        const nav = await requestNav(
            createJsonClient({
                code: -101,
                data: {
                    isLogin: false,
                    wbi_img: {
                        img_url: 'https://i0.hdslb.com/bfs/wbi/abc.png',
                        sub_url: 'https://i0.hdslb.com/bfs/wbi/def.png',
                    },
                },
                message: '账号未登录',
            }),
        );

        expect(nav.isLogin).toBe(false);
        expect(nav.wbi_img.img_url).toContain('/abc.png');
    });

    test('requestNav throws a parse error for invalid payloads', async () => {
        await expect(
            requestNav(
                createJsonClient({
                    code: 0,
                    data: {
                        isLogin: 'yes',
                        wbi_img: {
                            img_url: 'https://i0.hdslb.com/bfs/wbi/abc.png',
                            sub_url: 'https://i0.hdslb.com/bfs/wbi/def.png',
                        },
                    },
                    message: 'ok',
                }),
            ),
        ).rejects.toThrow('Response validation failed');
    });
});
