import { beforeAll, describe, expect, test } from 'vitest';

import { type CookieGot } from '../../src/login.js';
import { type GotX } from '../../src/types.js';
import { requestWbiConfig, type WbiSignGot } from '../../src/wbi_sign.js';
import { restoreAuthenticatedWbiClient } from '../helpers/auth.js';

describe.sequential('wbi_sign integration', () => {
    let client: GotX<[CookieGot, WbiSignGot]>;

    beforeAll(async () => {
        client = await restoreAuthenticatedWbiClient();
    });

    test('loads WBI config from the real nav endpoint', async () => {
        const config = await requestWbiConfig(client);

        expect(config.img_key).toMatch(/^[0-9a-f]+$/);
        expect(config.sub_key).toMatch(/^[0-9a-f]+$/);
        expect(client.getWbiConfig()).toEqual(config);
    });
});
