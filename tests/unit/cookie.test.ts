import { CookieJar } from 'tough-cookie';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { CookieManager } from '../../src/cookie.js';

describe('CookieManager', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    test('sets and gets a cookie for the Bilibili domain', async () => {
        const cookieManager = new CookieManager();

        await cookieManager.set('bili_jct', 'csrf-token');

        expect(await cookieManager.get('bili_jct')).toBe('csrf-token');
        expect(cookieManager.toJSON().cookies[0]).toMatchObject({
            domain: 'bilibili.com',
            key: 'bili_jct',
            path: '/',
            value: 'csrf-token',
        });
    });

    test('wraps an existing CookieJar as a public member', () => {
        const cookieJar = new CookieJar();
        const cookieManager = new CookieManager(cookieJar);

        expect(cookieManager.cookieJar).toBe(cookieJar);
    });

    test('uses seconds for expire', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(1_710_000_000_000);
        const cookieManager = new CookieManager();

        await cookieManager.set('token', 'value', 120);

        expect(cookieManager.toJSON().cookies[0]?.maxAge).toBe(120);
        expect(await cookieManager.get('token')).toBe('value');

        vi.setSystemTime(1_710_000_121_000);
        expect(await cookieManager.get('token')).toBeUndefined();
    });

    test('sets multiple cookies with individual expire values', async () => {
        const cookieManager = new CookieManager();

        await cookieManager.setMany([
            { name: 'lang', value: 'zh-Hans' },
            { name: '_uuid', value: 'uuid', expire: 31536e3 },
        ]);

        expect(await cookieManager.get('lang')).toBe('zh-Hans');
        expect(await cookieManager.get('_uuid')).toBe('uuid');
        expect(cookieManager.toJSON().cookies).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ key: 'lang', value: 'zh-Hans' }),
                expect.objectContaining({
                    key: '_uuid',
                    maxAge: 31536e3,
                    value: 'uuid',
                }),
            ]),
        );
    });

    test('sets duplicate cookie names in order', async () => {
        const cookieManager = new CookieManager();

        await cookieManager.setMany([
            { name: 'lang', value: 'en-US' },
            { name: 'lang', value: 'zh-Hans' },
        ]);

        expect(await cookieManager.get('lang')).toBe('zh-Hans');
    });

    test('deletes a cookie and restores serialized cookies', async () => {
        const cookieManager = new CookieManager();
        await cookieManager.set('SESSDATA', 'session');

        const restored = CookieManager.fromJSON(cookieManager.toJSON());
        expect(await restored.get('SESSDATA')).toBe('session');

        await restored.delete('SESSDATA');
        expect(await restored.get('SESSDATA')).toBeUndefined();
    });

    test('rejects invalid expire values', async () => {
        const cookieManager = new CookieManager();

        await expect(cookieManager.set('token', 'value', -1)).rejects.toThrow(RangeError);
    });
});
