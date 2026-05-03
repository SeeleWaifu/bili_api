import { beforeAll, describe, expect, test } from 'vitest';

import { type ImgSignGot } from '../../src/img_sign.js';
import { type CookieJarGot } from '../../src/login.js';
import { type GotX } from '../../src/types.js';
import { requestUserInfo } from '../../src/user_info.js';
import { type WbiSignGot } from '../../src/wbi_sign.js';
import { restoreAuthenticatedImgWbiClient } from '../helpers/auth.js';
import { INTEGRATION_TARGETS } from '../helpers/fixtures.js';

describe.sequential('user info integration', () => {
    let client: GotX<[CookieJarGot, ImgSignGot, WbiSignGot]>;

    beforeAll(async () => {
        client = await restoreAuthenticatedImgWbiClient();
    });

    test('fetches public user info with img and WBI signing', async () => {
        const result = await requestUserInfo(client, INTEGRATION_TARGETS.userInfoMid);

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value.mid).toBe(Number(INTEGRATION_TARGETS.userInfoMid));
        expect(result.value.name.length).toBeGreaterThan(0);
        expect(result.value.face.length).toBeGreaterThan(0);
    });
});
