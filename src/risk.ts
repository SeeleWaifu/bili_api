import { randomUUID } from 'node:crypto';
import { type Got } from 'got';
import { Result } from 'neverthrow';
import { z } from 'zod';

import { CookieManager } from './cookie.js';
import { ApiError } from './error.js';
import { apiHeaders, documentHeaders } from './headers.js';
import { createCookieGot, type CookieGot } from './login.js';
import { randomHex } from './random.js';
import { ApiResponseHandler, ApiSchema, type Infer } from './types.js';

export function _uuid(): string {
    const timestamp = (Date.now() % 100000).toString().padStart(5, '0');

    return `${randomUUID().toUpperCase()}${timestamp}infoc`;
}

export function b_lsid(): string {
    const randomPart = randomHex(8).toUpperCase().padStart(8, '0');
    const msHex = Math.ceil(Date.now()).toString(16).toUpperCase();
    return `${randomPart}_${msHex}`;
}

/**
 * see https://github.com/fingerprintjs/fingerprintjs
 */
export function buvid_fp(): string {
    return randomHex(32);
}

const spiSchema = new ApiSchema(
    z.object({
        b_3: z.string(),
        b_4: z.string(),
    }),
);

export type Spi = Infer<typeof spiSchema>;

export async function requestSpi<T extends Got>(client: T): Promise<Result<Spi, ApiError>> {
    const response = await client
        .get('https://api.bilibili.com/x/frontend/finger/spi', {
            headers: apiHeaders({
                origin: 'https://www.bilibili.com',
            }),
        })
        .json();

    return new ApiResponseHandler(spiSchema).success(0).handle(response);
}

export async function requestSpiV2<T extends Got>(client: T): Promise<Result<Spi, ApiError>> {
    const response = await client
        .get('https://api.bilibili.com/x/frontend/finger/spi_v2', {
            headers: apiHeaders({
                origin: 'https://www.bilibili.com',
            }),
        })
        .json();

    return new ApiResponseHandler(spiSchema).success(0).handle(response);
}

async function visitBili<T extends Got>(client: T): Promise<T> {
    await client.get('https://www.bilibili.com/', {
        headers: documentHeaders(),
    });
    return client;
}

// 1. Visit https://www.bilibili.com/ to get the initial cookies
//   - `b_lsid`, `buvid3`

// 2. Set additional cookies
//  - `lang=zh-Hans`, `home_feed_column=4`, `browser_resolution=356-633`, `_uuid`, `buvid_fp`

// 3. Fetch https://api.bilibili.com/x/frontend/finger/spi_v2 to get `b_4`, and set it as `buvid4` cookie
// fetch https://api.bilibili.com/x/frontend/finger/spi
// or    https://api.bilibili.com/x/frontend/finger/spi_v2
export async function initRiskCookies<T extends CookieGot>(client: T): Promise<T> {
    await visitBili(client);

    await client.getCookieManager().setMany([
        { name: 'lang', value: 'zh-Hans' },
        { name: 'home_feed_column', value: '4' },
        { name: 'browser_resolution', value: '356-633' },
        { name: 'b_lsid', value: b_lsid() },
        { name: '_uuid', value: _uuid(), expire: 31536e3 },
        { name: 'buvid_fp', value: buvid_fp(), expire: 94608e3 },
    ]);

    const spiResult = await requestSpiV2(client);
    if (spiResult.isErr()) {
        throw spiResult.error;
    }
    const { b_4 } = spiResult.value;
    await client.getCookieManager().set('buvid4', b_4, 94608e3);

    return client;
}

export async function createRiskCookieGot<T extends Got>(
    cookieManager: CookieManager = new CookieManager(),
    client?: T,
) {
    return await initRiskCookies(await createCookieGot(cookieManager, client));
}
