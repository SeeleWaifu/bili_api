import { beforeAll, describe, expect, test } from 'vitest';

import { requestNav, type CookieGot } from '../../src/login.js';
import { assertLoggedIn, restoreCookieGot } from '../helpers/auth.js';

describe.sequential('login integration', () => {
    let client: CookieGot;

    beforeAll(async () => {
        client = await restoreCookieGot();
        await assertLoggedIn(client);
    });

    test('restores a logged-in cookie jar', async () => {
        const nav = await requestNav(client);

        expect(nav.isLogin).toBe(true);
        expect(nav.mid).toBeTypeOf('number');
    });
});
