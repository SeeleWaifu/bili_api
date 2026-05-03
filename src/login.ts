import { got, type Got } from 'got';
import { CookieJar } from 'tough-cookie';
import { z } from 'zod';
import { err, ok, Result } from 'neverthrow';

import { apiHeaders, documentHeaders } from './headers.js';
import {
    ApiResponseHandler,
    ApiSchema,
    copyGotBoundProperties,
    type Infer,
    type GotChain,
    type GotX,
    type GrandGot,
} from './types.js';
import { ApiError, UnknownError } from './error.js';
/**
 * Cross-environment types and constants shared between main process and renderer.
 * This module has **no** Node.js dependencies, so Vite can bundle it for the browser.
 *
 * - Domain model types are in `src/app/types.ts`.
 * - This file holds IPC-level constants that both sides need at runtime.
 */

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

const cookieJarGotBrand: unique symbol = Symbol('cookieJarGot');

export interface CookieJarBound {
    getCookieJar(): CookieJar;
}

export type CookieJarGot = GrandGot<CookieJarBound, typeof cookieJarGotBrand>;

async function visitBili<T extends Got>(client: T): Promise<T> {
    await client.get('https://www.bilibili.com/', {
        headers: documentHeaders(),
    });
    return client;
}

export async function createCookieJarGot<GS extends GotChain = []>(
    cookieJar: CookieJar,
    client?: GotX<GS>,
): Promise<GotX<[...GS, CookieJarGot]>> {
    const gotWithCookieJar = (client ?? got).extend({ cookieJar }) as GotX<[...GS, CookieJarGot]>;

    Object.defineProperties(gotWithCookieJar, {
        [cookieJarGotBrand]: {
            value: true,
            enumerable: false,
            configurable: false,
            writable: false,
        },
        getCookieJar: {
            value: () => cookieJar,
            enumerable: false,
            configurable: false,
            writable: false,
        },
    });
    if (client) {
        copyGotBoundProperties(client, gotWithCookieJar);
    }
    return await visitBili(gotWithCookieJar);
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
