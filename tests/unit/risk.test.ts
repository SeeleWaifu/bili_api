import { type Got } from 'got';
import { describe, expect, test, vi } from 'vitest';

import { CookieManager } from '../../src/cookie.js';
import { createRiskCookieGot } from '../../src/risk.js';

describe('risk cookies', () => {
    test('createRiskCookieGot binds a manager and initializes risk cookies', async () => {
        const cookieManager = new CookieManager();
        const get = vi.fn((url: string) => {
            if (url.endsWith('/spi_v2')) {
                return {
                    json: vi.fn().mockResolvedValue({
                        code: 0,
                        data: {
                            b_3: 'buvid3',
                            b_4: 'buvid4',
                        },
                        message: 'ok',
                    }),
                };
            }

            return Promise.resolve();
        });
        const extendedClient = { get };
        const baseClient = {
            extend: vi.fn(() => extendedClient),
        } as unknown as Got;

        const client = await createRiskCookieGot(cookieManager, baseClient);

        expect(client.getCookieManager()).toBe(cookieManager);
        expect(get).toHaveBeenNthCalledWith(1, 'https://www.bilibili.com/', expect.any(Object));
        expect(get).toHaveBeenNthCalledWith(
            2,
            'https://api.bilibili.com/x/frontend/finger/spi_v2',
            expect.any(Object),
        );
        await expect(cookieManager.get('lang')).resolves.toBe('zh-Hans');
        await expect(cookieManager.get('buvid4')).resolves.toBe('buvid4');
    });
});
