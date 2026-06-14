import { err, ok, Result } from 'neverthrow';
import { z } from 'zod';

import { ApiError } from './error.js';
import { apiHeaders } from './headers.js';
import { type CookieGot } from './login.js';
import {
    ApiResponseHandler,
    ApiSchema,
    type GotChain,
    type GotX,
    type RequireGotOrder,
} from './types.js';
import { catchVoucherError, VVoucherErrorCode } from './v_voucher.js';
import { type WbiSignGot } from './wbi_sign.js';

const ReplyZodSchema = z.object({
    rpid: z.number(),
    oid: z.number(),
    type: z.number(),
    ctime: z.number(),
    action: z.number(), // 0: normal, 1: liked, 2: disliked
    member: z.object({
        mid: z.string(),
        uname: z.string(),
        avatar: z.string(),
        level_info: z.object({
            current_level: z.number(),
        }),
    }),
    content: z.object({
        message: z.string(),
    }),
    up_action: z.object({
        like: z.boolean(),
        reply: z.boolean(),
    }),
});

const CursorZodSchema = z.object({
    is_begin: z.boolean(),
    is_end: z.boolean(),
    pagination_reply: z.object({
        next_offset: z.string().optional(),
    }),
    mode: z.number(),
    all_count: z.number(),
});

const ReplyListSchema = new ApiSchema(
    z.object({
        cursor: CursorZodSchema,
        replies: z.array(ReplyZodSchema),
    }),
);

export type Reply = z.infer<typeof ReplyZodSchema>;

export async function* requestAllComments<GS extends GotChain>(
    client: GotX<GS> & RequireGotOrder<GS, [CookieGot, WbiSignGot]>,
    oid: string,
    type: string,
    mode: string = '2',
): AsyncGenerator<Result<Reply[], ApiError>> {
    const params = {
        oid,
        type,
        mode,
        pagination_str: JSON.stringify({ offset: '' }),
        plat: '1',
        seek_rpid: '',
        web_location: '1315875',
    };

    while (true) {
        const response = await client
            .get('https://api.bilibili.com/x/v2/reply/wbi/main', {
                searchParams: params,
                headers: apiHeaders({
                    acceptLanguage: 'en-GB,en-US;q=0.9,en;q=0.8,zh-CN;q=0.7,zh;q=0.6',
                }),
            })
            .json();

        const parsed = new ApiResponseHandler(ReplyListSchema)
            .success(0)
            .catch(VVoucherErrorCode, catchVoucherError)
            .handle(response);

        if (parsed.isErr()) {
            yield err(parsed.error);
        } else {
            const { cursor, replies } = parsed.value;

            params.pagination_str = JSON.stringify({
                offset: cursor.pagination_reply.next_offset || '',
            });

            yield ok(replies);
            if (cursor.is_end) {
                return;
            }
        }
    }
}
