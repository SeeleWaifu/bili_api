import { describe, expect, test, vi } from 'vitest';
import { type CookieJarGot } from '../../src/login.js';
import { type WbiSignGot } from '../../src/wbi_sign.js';
import { type GotX } from '../../src/types.js';
import { ApiErrorCode } from '../../src/error.js';

import { requestAllComments } from '../../src/comment.js';

function createSequenceClient(responses: unknown[]) {
    let index = 0;

    return {
        get: vi.fn(() => ({
            json: vi.fn().mockImplementation(async () => responses[index++] ?? responses.at(-1)),
        })),
    } as unknown as GotX<[CookieJarGot, WbiSignGot]>;
}

describe('requestAllComments', () => {
    test('iterates through reply pages until the cursor ends', async () => {
        const commentStream = requestAllComments(
            createSequenceClient([
                {
                    code: 0,
                    data: {
                        cursor: {
                            all_count: 2,
                            is_begin: true,
                            is_end: false,
                            mode: 2,
                            pagination_reply: {
                                next_offset: 'next',
                            },
                        },
                        replies: [
                            {
                                action: 0,
                                content: { message: 'hello' },
                                ctime: 1710000000,
                                member: {
                                    avatar: 'https://i0.hdslb.com/avatar.jpg',
                                    level_info: {
                                        current_level: 6,
                                    },
                                    mid: '2',
                                    uname: 'user-a',
                                },
                                oid: 170001,
                                rpid: 1,
                                type: 1,
                                up_action: {
                                    like: true,
                                    reply: false,
                                },
                            },
                        ],
                    },
                    message: 'ok',
                },
                {
                    code: 0,
                    data: {
                        cursor: {
                            all_count: 2,
                            is_begin: false,
                            is_end: true,
                            mode: 2,
                            pagination_reply: {
                                next_offset: '',
                            },
                        },
                        replies: [],
                    },
                    message: 'ok',
                },
            ]),
            '170001',
            '1',
        )[Symbol.asyncIterator]();

        const first = await commentStream.next();
        const second = await commentStream.next();
        const third = await commentStream.next();

        expect(first.done).toBe(false);
        expect(first.value.isOk()).toBe(true);
        if (first.value.isErr()) {
            throw first.value.error;
        }

        expect(first.value.value[0]?.content.message).toBe('hello');
        expect(second.done).toBe(false);
        expect(third.done).toBe(true);
    });

    test('returns NeedCaptchaError for v_voucher responses', async () => {
        const iterator = requestAllComments(
            createSequenceClient([
                {
                    code: -352,
                    data: {
                        v_voucher: 'voucher-token',
                    },
                    message: 'risk control',
                },
            ]),
            '170001',
            '1',
        )[Symbol.asyncIterator]();

        const result = await iterator.next();

        expect(result.done).toBe(false);
        expect(result.value.isErr()).toBe(true);
        if (result.value.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.value.error.code).toBe(ApiErrorCode.NeedCaptcha);
        expect(result.value.error.message).toContain('Captcha is required');
    });

    test('returns BilibiliApiError when the API reports failure', async () => {
        const iterator = requestAllComments(
            createSequenceClient([
                {
                    code: -400,
                    data: undefined,
                    message: 'bad request',
                },
            ]),
            '170001',
            '1',
        )[Symbol.asyncIterator]();

        const result = await iterator.next();

        expect(result.done).toBe(false);
        expect(result.value.isErr()).toBe(true);
        if (result.value.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.value.error.code).toBe(ApiErrorCode.BilibiliApi);
        expect(result.value.error.message).toBe('bad request');
    });
});
