import { beforeAll, describe, expect, test } from 'vitest';

import { requestNav, type CookieJarGot } from '../../src/login.js';
import { assertLoggedIn, restoreCookieJarGot } from '../helpers/auth.js';

describe.sequential('login integration', () => {
    let client: CookieJarGot;

    beforeAll(async () => {
        client = await restoreCookieJarGot();
        await assertLoggedIn(client);
    });

    test('restores a logged-in cookie jar', async () => {
        const nav = await requestNav(client);

        expect(nav.isLogin).toBe(true);
        expect(nav.mid).toBeTypeOf('number');
    });
});
