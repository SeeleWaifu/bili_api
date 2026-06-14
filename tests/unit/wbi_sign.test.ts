import { type Got } from 'got';
import { describe, expect, test, vi } from 'vitest';

import { createImgSignGot } from '../../src/img_sign.js';
import {
    createWbiSignGot,
    requestWbiConfig,
    wbiSign,
    wbiSignWithRequest,
} from '../../src/wbi_sign.js';

function createNavClient() {
    return {
        extend: vi.fn((options: unknown) => ({ __extendOptions: options })),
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
    } as unknown as Got;
}

function createHookClient() {
    const hooks: Array<(options: { searchParams?: URLSearchParams }) => void> = [];
    const client = {
        __hooks: hooks,
        extend: vi.fn((options: { hooks?: { beforeRequest?: typeof hooks } }) => {
            const extended = createHookClient();
            extended.__hooks.push(...hooks, ...(options.hooks?.beforeRequest ?? []));
            return extended;
        }),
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
    };

    return client;
}

describe('wbi_sign', () => {
    test('wbiSign produces a stable signature for fixed inputs', () => {
        vi.spyOn(Date, 'now').mockReturnValue(1_710_000_000_000);

        expect(
            wbiSign(
                new URLSearchParams([
                    ['foo', 'bar!()'],
                    ['alpha', 'beta'],
                    ['num', '42'],
                ]),
                {
                    img_key: '7cd084941338484aae1ad9425b84077c',
                    sub_key: '4932caff0ff746eab6f01bf08b70ac45',
                },
            ),
        ).toEqual({
            w_rid: 'd50e014d492477f59815e9bd6a9eb077',
            wts: '1710000000',
        });
    });

    test('requestWbiConfig extracts keys from nav URLs', async () => {
        await expect(requestWbiConfig(createNavClient())).resolves.toEqual({
            img_key: '7cd084941338484aae1ad9425b84077c',
            sub_key: '4932caff0ff746eab6f01bf08b70ac45',
        });
    });

    test('wbiSignWithRequest combines nav loading and signing', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(1_710_000_000_000);

        await expect(
            wbiSignWithRequest(
                new URLSearchParams([
                    ['foo', 'bar!()'],
                    ['alpha', 'beta'],
                    ['num', '42'],
                ]),
                createNavClient(),
            ),
        ).resolves.toEqual({
            w_rid: 'd50e014d492477f59815e9bd6a9eb077',
            wts: '1710000000',
        });
    });

    test('createWbiSignGot stores WBI config and signs URLSearchParams requests', async () => {
        const client = createNavClient();
        const gotWithWbiSign = (await createWbiSignGot(client)) as unknown as {
            __extendOptions: {
                hooks: {
                    beforeRequest: Array<(options: { searchParams?: URLSearchParams }) => void>;
                };
            };
            getWbiConfig(): { img_key: string; sub_key: string };
        };
        const params = new URLSearchParams([
            ['foo', 'bar!()'],
            ['alpha', 'beta'],
        ]);

        vi.spyOn(Date, 'now').mockReturnValue(1_710_000_000_000);
        gotWithWbiSign.__extendOptions.hooks.beforeRequest[0]!({
            searchParams: params,
        });

        expect(gotWithWbiSign.getWbiConfig()).toEqual({
            img_key: '7cd084941338484aae1ad9425b84077c',
            sub_key: '4932caff0ff746eab6f01bf08b70ac45',
        });
        expect(params.get('w_rid')).toBeTypeOf('string');
        expect(params.get('wts')).toBe('1710000000');
    });

    test('ImgSign params are added before WBI signing in a chained client', async () => {
        const wbiConfig = {
            img_key: '7cd084941338484aae1ad9425b84077c',
            sub_key: '4932caff0ff746eab6f01bf08b70ac45',
        };
        const imgClient = createImgSignGot(createHookClient() as unknown as Got);
        const imgWbiClient = (await createWbiSignGot(imgClient as never)) as unknown as {
            __hooks: Array<(options: { searchParams?: URLSearchParams }) => void>;
        };
        const params = new URLSearchParams([
            ['mid', '2'],
            ['platform', 'web'],
        ]);

        vi.spyOn(Date, 'now').mockReturnValue(1_710_000_000_000);
        imgWbiClient.__hooks[0]!({ searchParams: params });
        const paramsAfterImgSign = new URLSearchParams(params);
        const expectedWithImgSign = wbiSign(paramsAfterImgSign, wbiConfig);

        imgWbiClient.__hooks[1]!({ searchParams: params });

        const paramsWithoutWbiSign = new URLSearchParams(params);
        paramsWithoutWbiSign.delete('w_rid');
        paramsWithoutWbiSign.delete('wts');
        const expectedAfterDeletingWbiSign = wbiSign(paramsWithoutWbiSign, wbiConfig);

        const paramsWithoutImgSign = new URLSearchParams(params);
        for (const key of ['dm_img_list', 'dm_img_str', 'dm_cover_img_str', 'dm_img_inter']) {
            paramsWithoutImgSign.delete(key);
        }
        paramsWithoutImgSign.delete('w_rid');
        paramsWithoutImgSign.delete('wts');

        expect(params.get('w_rid')).toBe(expectedWithImgSign.w_rid);
        expect(params.get('wts')).toBe('1710000000');
        expect(expectedAfterDeletingWbiSign).toEqual({
            w_rid: params.get('w_rid'),
            wts: params.get('wts'),
        });
        expect(wbiSign(paramsWithoutImgSign, wbiConfig).w_rid).not.toBe(params.get('w_rid'));
    });
});
