import { beforeAll, describe, expect, test } from 'vitest';

import { type CookieJarGot } from '../../src/login.js';
import { requestWbiConfig, type WbiSignGot } from '../../src/wbi_sign.js';
import { type GotX } from '../../src/types.js';
import { restoreAuthenticatedWbiClient } from '../helpers/auth.js';

describe.sequential('wbi_sign integration', () => {
    let client: GotX<[CookieJarGot, WbiSignGot]>;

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
