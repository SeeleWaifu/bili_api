import { beforeAll, describe, expect, test } from 'vitest';

import { type CookieJarGot } from '../../src/login.js';
import { requestAllComments } from '../../src/comment.js';
import { type WbiSignGot } from '../../src/wbi_sign.js';
import { type GotX } from '../../src/types.js';
import { restoreAuthenticatedWbiClient } from '../helpers/auth.js';
import { INTEGRATION_TARGETS } from '../helpers/fixtures.js';

describe.sequential('comment integration', () => {
    let client: GotX<[CookieJarGot, WbiSignGot]>;

    beforeAll(async () => {
        client = await restoreAuthenticatedWbiClient();
    });

    test('fetches the first page of comments for a public video', async () => {
        const iterator = requestAllComments(
            client,
            INTEGRATION_TARGETS.comment.oid,
            INTEGRATION_TARGETS.comment.type,
            INTEGRATION_TARGETS.comment.mode,
        )[Symbol.asyncIterator]();
        const page = await iterator.next();

        expect(page.done).toBe(false);
        expect(page.value.isOk()).toBe(true);
        if (page.value.isErr()) {
            throw page.value.error;
        }

        expect(Array.isArray(page.value.value)).toBe(true);
    });
});
