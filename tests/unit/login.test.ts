import crypto from 'crypto';
import { type Got } from 'got';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { CookieManager } from '../../src/cookie.js';
import { ApiErrorCode } from '../../src/error.js';
import {
    checkQrCodeStatus,
    createCookieGot,
    loginWithPassword,
    QrCodeStatus,
    requestRsaPubKey as requestKey,
    requestLoginCaptcha,
    requestNav,
    requestQrCodeInfo,
} from '../../src/login.js';

function createJsonClient(response: unknown) {
    return {
        get: vi.fn(() => ({
            json: vi.fn().mockResolvedValue(response),
        })),
    } as unknown as Got;
}

function createPostJsonClient(response: unknown) {
    return {
        post: vi.fn(() => ({
            json: vi.fn().mockResolvedValue(response),
        })),
    } as unknown as Got;
}

const { publicKey: testPublicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 1024,
    publicKeyEncoding: {
        format: 'pem',
        type: 'spki',
    },
});

const captchaInfo = {
    type: 'geetest' as const,
    token: 'captcha-token',
    geetest: {
        challenge: 'captcha-challenge',
        gt: 'captcha-gt',
    },
};

describe('login APIs', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    test('createCookieGot binds the cookie manager', async () => {
        const cookieManager = new CookieManager();
        const visited = vi.fn().mockResolvedValue(undefined);
        const extendedClient = { get: visited };
        const baseClient = {
            extend: vi.fn(() => extendedClient),
        } as unknown as Got;

        const client = await createCookieGot(cookieManager, baseClient);

        expect(client.getCookieManager()).toBe(cookieManager);
        expect(visited).not.toHaveBeenCalled();
    });

    test('requestLoginCaptcha returns geetest captcha params', async () => {
        const client = createJsonClient({
            code: 0,
            data: captchaInfo,
            message: 'ok',
        });

        const result = await requestLoginCaptcha(client);

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value).toEqual(captchaInfo);
        expect(client.get).toHaveBeenCalledWith(
            'https://passport.bilibili.com/x/passport-login/captcha',
            expect.objectContaining({
                headers: expect.objectContaining({
                    origin: 'https://www.bilibili.com',
                    referer: 'https://www.bilibili.com',
                }),
                searchParams: expect.objectContaining({
                    source: 'main-fe-header',
                    t: expect.any(Number),
                }),
            }),
        );
    });

    test('requestRsaPubKey returns password login RSA public key info', async () => {
        const client = createJsonClient({
            code: 0,
            data: {
                hash: 'login-hash',
                key: testPublicKey,
            },
            message: 'ok',
        });

        const result = await requestKey(client);

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value).toEqual({
            hash: 'login-hash',
            key: testPublicKey,
        });
        expect(client.get).toHaveBeenCalledWith(
            'https://passport.bilibili.com/x/passport-login/web/key',
            expect.objectContaining({
                headers: expect.objectContaining({
                    origin: 'https://www.bilibili.com',
                    referer: 'https://www.bilibili.com',
                }),
                searchParams: expect.objectContaining({
                    _: expect.any(Number),
                }),
            }),
        );
    });

    test('loginWithPassword posts account password and captcha params', async () => {
        const client = createPostJsonClient({
            code: 0,
            data: {
                status: 0,
                message: 'ok',
                url: 'https://www.bilibili.com/',
                refresh_token: 'refresh-token',
                timestamp: 1710000000,
                hint: '',
                in_reg_audit: 0,
            },
            message: 'ok',
        });

        const result = await loginWithPassword(client, {
            username: 'random-user',
            password: 'random-password',
            rsaPubKey: {
                hash: 'login-hash',
                key: testPublicKey,
            },
            captchaInfo,
            validate: 'captcha-validate',
        });

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value.refresh_token).toBe('refresh-token');
        expect(client.post).toHaveBeenCalledWith(
            'https://passport.bilibili.com/x/passport-login/web/login',
            expect.objectContaining({
                form: expect.objectContaining({
                    source: 'main-fe-header',
                    username: 'random-user',
                    go_url: 'https://www.bilibili.com/',
                    validate: 'captcha-validate',
                    token: 'captcha-token',
                    seccode: 'captcha-validate|jordan',
                    challenge: 'captcha-challenge',
                }),
                headers: expect.objectContaining({
                    origin: 'https://www.bilibili.com',
                    referer: 'https://www.bilibili.com',
                }),
                searchParams: expect.objectContaining({
                    b_ret: expect.any(String),
                }),
            }),
        );

        const [, options] = vi.mocked(client.post).mock.calls[0];
        const form = options.form as Record<string, string>;
        expect(form.password).not.toBe('random-password');
        expect(form.password).toMatch(/^[+/0-9A-Za-z]+=*$/);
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
