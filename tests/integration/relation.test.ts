import { beforeAll, describe, expect, test } from 'vitest';

import { type CookieJarGot } from '../../src/login.js';
import { requestRelations } from '../../src/relation.js';
import { type WbiSignGot } from '../../src/wbi_sign.js';
import { type GotX } from '../../src/types.js';
import { restoreAuthenticatedWbiClient } from '../helpers/auth.js';
import { INTEGRATION_TARGETS } from '../helpers/fixtures.js';

describe.sequential('relation integration', () => {
    let client: GotX<[CookieJarGot, WbiSignGot]>;

    beforeAll(async () => {
        client = await restoreAuthenticatedWbiClient();
    });

    test('fetches relationship data for a public mid', async () => {
        const result = await requestRelations(client, INTEGRATION_TARGETS.relationMid);

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value.relation.mid).toBe(Number(INTEGRATION_TARGETS.relationMid));
    });
});
