import crypto from 'crypto';
import { got, type Got } from 'got';
import { err, ok, Result } from 'neverthrow';
import { z } from 'zod';

import { CookieManager } from './cookie.js';
import { ApiError, UnknownError } from './error.js';
import { apiHeaders } from './headers.js';
import {
    ApiResponseHandler,
    ApiSchema,
    copyGotBoundProperties,
    type GotChain,
    type GotX,
    type GrandGot,
    type Infer,
} from './types.js';

/** QR code login status codes from the Bilibili passport API. */
export enum QrCodeStatus {
    success = 0,
    expired = 86038,
    scanned = 86090,
    waiting = 86101,
}

/** QR code URL + key returned by the generate endpoint. */
export type QrCodeInfo = {
    url: string;
    qrCodeKey: string;
};

const cookieGotBrand: unique symbol = Symbol('cookieGot');

export interface CookieBound {
    getCookieManager(): CookieManager;
}

export type CookieGot = GrandGot<CookieBound, typeof cookieGotBrand>;

export async function createCookieGot<GS extends GotChain = []>(
    cookieManager: CookieManager = new CookieManager(),
    client?: GotX<GS>,
): Promise<GotX<[...GS, CookieGot]>> {
    const gotWithCookie = (client ?? got).extend({
        cookieJar: cookieManager.cookieJar,
    }) as GotX<[...GS, CookieGot]>;

    Object.defineProperties(gotWithCookie, {
        [cookieGotBrand]: {
            value: true,
            enumerable: false,
            configurable: false,
            writable: false,
        },
        getCookieManager: {
            value: () => cookieManager,
            enumerable: false,
            configurable: false,
            writable: false,
        },
    });
    if (client) {
        copyGotBoundProperties(client, gotWithCookie);
    }
    return gotWithCookie;
}

const captchaSchema = new ApiSchema(
    z.object({
        type: z.literal('geetest'),
        token: z.string(),
        geetest: z.object({
            challenge: z.string(),
            gt: z.string(),
        }),
    }),
);

export type LoginCaptcha = Infer<typeof captchaSchema>;

export async function requestLoginCaptcha(client: Got): Promise<Result<LoginCaptcha, ApiError>> {
    const response = await client
        .get('https://passport.bilibili.com/x/passport-login/captcha', {
            searchParams: {
                source: 'main-fe-header',
                t: Math.random(),
            },
            headers: apiHeaders({
                origin: 'https://www.bilibili.com',
                referer: 'https://www.bilibili.com',
            }),
        })
        .json();

    return new ApiResponseHandler(captchaSchema).success(0).handle(response);
}

const keySchema = new ApiSchema(
    z.object({
        hash: z.string(),
        key: z.string(),
    }),
);
export type RsaPubKey = Infer<typeof keySchema>;

export async function requestRsaPubKey(client: Got): Promise<Result<RsaPubKey, ApiError>> {
    const response = await client
        .get('https://passport.bilibili.com/x/passport-login/web/key', {
            searchParams: {
                _: Date.now(),
            },
            headers: apiHeaders({
                origin: 'https://www.bilibili.com',
                referer: 'https://www.bilibili.com',
            }),
        })
        .json();

    return new ApiResponseHandler(keySchema).success(0).handle(response);
}

export type LoginParams = {
    username: string;
    password: string;
    rsaPubKey: RsaPubKey;
    captchaInfo: LoginCaptcha;
    validate: string;
};

const userLoginSchema = new ApiSchema(
    z.object({
        status: z.number(),
        message: z.string(),
        url: z.string(),
        refresh_token: z.string(),
        timestamp: z.number(),
    }),
);

/**
 * @field status - Login status code (0 for success)
 * @field message - Login status message
 * @field url - URL to redirect to after successful login
 * @field refresh_token - Token used to refresh the login session
 * @field timestamp - Timestamp of the login response
 */
export type UserLoginResponse = Infer<typeof userLoginSchema>;

export async function loginWithPassword(
    client: Got,
    params: LoginParams,
): Promise<Result<UserLoginResponse, ApiError>> {
    const encryptedPassword = crypto
        .publicEncrypt(
            {
                key: crypto.createPublicKey(params.rsaPubKey.key),
                padding: crypto.constants.RSA_PKCS1_PADDING,
            },
            `${params.rsaPubKey.hash}${params.password}`,
        )
        .toString('base64');

    const response = await client
        .post('https://passport.bilibili.com/x/passport-login/web/login', {
            searchParams: {
                // canvas + webgl_str
                b_ret: 'jgAAAABJRU5ErkJggg==D//3AojzIAAAAGSURBVAMAhF3/8J6k+I8AAAAASUVORK5CYII=',
            },
            headers: apiHeaders({
                origin: 'https://www.bilibili.com',
                referer: 'https://www.bilibili.com',
            }),
            form: {
                source: 'main-fe-header',
                username: params.username,
                password: encryptedPassword,
                go_url: 'https://www.bilibili.com/',
                validate: params.validate,
                token: params.captchaInfo.token,
                seccode: `${params.validate}|jordan`,
                challenge: params.captchaInfo.geetest.challenge,
            },
        })
        .json();

    return new ApiResponseHandler(userLoginSchema).success(0).handle(response);
}

const QrCodeInfoSchema = new ApiSchema(
    z.object({
        url: z.string(),
        qrcode_key: z.string(),
    }),
);

export async function requestQrCodeInfo(client: Got): Promise<Result<QrCodeInfo, ApiError>> {
    const response = await client
        .get('https://passport.bilibili.com/x/passport-login/web/qrcode/generate', {
            headers: apiHeaders(),
        })
        .json();

    const parsed = new ApiResponseHandler(QrCodeInfoSchema).success(0).handle(response);
    if (parsed.isErr()) {
        return err(parsed.error);
    }

    return ok({
        url: parsed.value.url,
        qrCodeKey: parsed.value.qrcode_key,
    });
}

const QrCodeStatusSchema = new ApiSchema(
    z.object({
        code: z.number(),
        url: z.string(),
    }),
);

export async function checkQrCodeStatus(
    client: Got,
    qrCodeKey: string,
): Promise<Result<QrCodeStatus, ApiError>> {
    const response = await client
        .get('https://passport.bilibili.com/x/passport-login/web/qrcode/poll', {
            searchParams: {
                qrcode_key: qrCodeKey,
            },
            headers: apiHeaders(),
        })
        .json();

    const parsed = new ApiResponseHandler(QrCodeStatusSchema).success(0).handle(response);
    if (parsed.isErr()) {
        return err(parsed.error);
    }

    if (Object.values(QrCodeStatus).includes(parsed.value.code)) {
        return ok(parsed.value.code as QrCodeStatus);
    }

    return err(new UnknownError(`Unknown QR code status: ${parsed.value.code}`));
}

const NavSchema = new ApiSchema(
    z.object({
        isLogin: z.boolean(),
        face: z.string().optional(),
        level_info: z
            .object({
                current_level: z.number(),
            })
            .optional(),
        mid: z.number().optional(),
        uname: z.string().optional(),
        wbi_img: z.object({
            img_url: z.string(),
            sub_url: z.string(),
        }),
    }),
);

/**
 * @field isLogin - Whether the user is logged in
 * @field face - User avatar URL (only available when logged in)
 * @field level_info.current_level - User level (only available when logged in)
 * @field mid - User ID (only available when logged in)
 * @field uname - Username (only available when logged in)
 * @field wbi_img - WBI image URLs (only available when logged in)
 * @field wbi_img.img_url - WBI image URL for generating WBI parameters
 * @field wbi_img.sub_url - Sub URL to be appended to API endpoints when using WBI parameters
 */
export type Nav = Infer<typeof NavSchema>;

export async function requestNav(client: Got): Promise<Nav> {
    const response = await client
        .get('https://api.bilibili.com/x/web-interface/nav', {
            headers: apiHeaders({ referer: 'https://www.bilibili.com' }),
        })
        .json();
    const parsed = new ApiResponseHandler(NavSchema).success(0).success(-101).handle(response);
    if (parsed.isErr()) {
        throw parsed.error;
    }

    return parsed.value;
}
