import { CookieJar } from 'tough-cookie';
import { describe, expect, test, vi } from 'vitest';

import { createGaiaVtokenGot, type GaiaVtokenGot } from '../../src/gaia_vtoken.js';
import { type CookieJarGot } from '../../src/login.js';
import { type GotX } from '../../src/types.js';
import { createWbiSignGot, wbiSign, type WbiSignGot } from '../../src/wbi_sign.js';

type HookOptions = {
    searchParams?: URLSearchParams;
};

function createHookCookieClient(
    cookieJar = new CookieJar(),
    hooks: Array<(options: HookOptions) => void> = [],
) {
    const client = {
        __hooks: hooks,
        extend: vi.fn(
            (options: { hooks?: { beforeRequest?: Array<(options: HookOptions) => void> } }) =>
                createHookCookieClient(cookieJar, [
                    ...hooks,
                    ...(options.hooks?.beforeRequest ?? []),
                ]),
        ),
        get: vi.fn(() => ({
            json: vi.fn().mockResolvedValue({
                code: 0,
                data: {
                    isLogin: true,
                    wbi_img: {
                        img_url:
                            'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
                        sub_url:
                            'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png',
                    },
                },
                message: 'ok',
            }),
        })),
        getCookieJar: () => cookieJar,
    };

    return client as unknown as GotX<[CookieJarGot]> & {
        __hooks: Array<(options: HookOptions) => void>;
    };
}

describe('gaia_vtoken', () => {
    test('setGaiaVtoken stores memory token and writes cookie with 120 second expiry', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(1_710_000_000_001);
        const cookieJar = new CookieJar();
        const client = createGaiaVtokenGot(createHookCookieClient(cookieJar));

        await client.setGaiaVtoken('grisk-token');

        const cookies = await cookieJar.getCookies('https://api.bilibili.com/x');
        const cookie = cookies.find((item) => item.key === 'x-bili-gaia-vtoken');

        expect(client.getGaiaVtoken()).toBe('grisk-token');
        expect(cookie?.value).toBe('grisk-token');
        expect(cookie?.expires).toEqual(new Date((Math.ceil(Date.now() / 1e3) + 120) * 1000));
    });

    test('beforeRequest hook injects gaia_vtoken only while token is valid', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(1_710_000_000_001);
        const client = createGaiaVtokenGot(createHookCookieClient()) as unknown as GotX<
            [CookieJarGot, GaiaVtokenGot]
        > & {
            __hooks: Array<(options: HookOptions) => void>;
        };

        await client.setGaiaVtoken('grisk-token');

        const validParams = new URLSearchParams([['mid', '2']]);
        client.__hooks[0]!({ searchParams: validParams });

        expect(validParams.get('gaia_vtoken')).toBe('grisk-token');

        vi.spyOn(Date, 'now').mockReturnValue(1_710_000_121_000);
        const expiredParams = new URLSearchParams([['mid', '2']]);
        client.__hooks[0]!({ searchParams: expiredParams });

        expect(client.getGaiaVtoken()).toBeUndefined();
        expect(expiredParams.has('gaia_vtoken')).toBe(false);
    });

    test('clearGaiaVtoken clears memory token and expires cookie', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(1_710_000_000_001);
        const cookieJar = new CookieJar();
        const client = createGaiaVtokenGot(createHookCookieClient(cookieJar));

        await client.setGaiaVtoken('grisk-token');
        await client.clearGaiaVtoken();

        expect(client.getGaiaVtoken()).toBeUndefined();
        expect(await cookieJar.getCookieString('https://api.bilibili.com/x')).not.toContain(
            'x-bili-gaia-vtoken',
        );
    });

    test('Gaia hook runs before WBI signing so gaia_vtoken participates in w_rid', async () => {
        const wbiConfig = {
            img_key: '7cd084941338484aae1ad9425b84077c',
            sub_key: '4932caff0ff746eab6f01bf08b70ac45',
        };
        vi.spyOn(Date, 'now').mockReturnValue(1_710_000_000_001);

        const gaiaClient = createGaiaVtokenGot(createHookCookieClient());
        const gaiaWbiClient = (await createWbiSignGot(gaiaClient)) as unknown as GotX<
            [CookieJarGot, GaiaVtokenGot, WbiSignGot]
        > & {
            __hooks: Array<(options: HookOptions) => void>;
        };
        await gaiaWbiClient.setGaiaVtoken('grisk-token');

        const params = new URLSearchParams([['mid', '2']]);
        gaiaWbiClient.__hooks[0]!({ searchParams: params });
        const expected = wbiSign(new URLSearchParams(params), wbiConfig);
        gaiaWbiClient.__hooks[1]!({ searchParams: params });

        const paramsWithoutGaia = new URLSearchParams(params);
        paramsWithoutGaia.delete('gaia_vtoken');
        paramsWithoutGaia.delete('w_rid');
        paramsWithoutGaia.delete('wts');

        expect(params.get('gaia_vtoken')).toBe('grisk-token');
        expect(params.get('w_rid')).toBe(expected.w_rid);
        expect(wbiSign(paramsWithoutGaia, wbiConfig).w_rid).not.toBe(params.get('w_rid'));
    });
});
