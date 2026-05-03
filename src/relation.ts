import z from 'zod';
import { type CookieJarGot } from './login.js';
import { type WbiSignGot } from './wbi_sign.js';
import { type Result } from 'neverthrow';
import {
    ApiResponseHandler,
    ApiSchema,
    type GotChain,
    type GotX,
    type RequireGotOrder,
} from './types.js';
import { apiHeaders } from './headers.js';
import { catchVoucherError, VVoucherErrorCode } from './v_voucher.js';
import { ApiError } from './error.js';
const RelationZodSchema = z.object({
    mid: z.number(),
    attribute: z.number(),
    mtime: z.number(),
    tag: z.array(z.number()).nullable(),
    special: z.number(),
});

/**
 * @field mid - user ID of the other user
 * @field attribute - 0: no relation, 2: following, 6: friend, 12: blacklisted
 * @field mtime - timestamp of the following action, 0 if no relation
 * @field tag - user-defined tag for the relation, null if not set
 * @field special - whether the relation is special, 0: no, 1: special
 */
export type Relationship = z.infer<typeof RelationZodSchema>;

/**
 * @field relation - the relation from the perspective of the logged-in user
 * @field be_relation - the relation from the perspective of the other user
 */
export type UserRelationship = {
    relation: Relationship;
    be_relation: Relationship;
};

const UserRelationshipSchema = new ApiSchema(
    z.object({
        relation: RelationZodSchema,
        be_relation: RelationZodSchema,
    }),
);

export async function requestRelations<GS extends GotChain>(
    client: GotX<GS> & RequireGotOrder<GS, [CookieJarGot, WbiSignGot]>,
    mid: string,
): Promise<Result<UserRelationship, ApiError>> {
    const response = await client
        .get('https://api.bilibili.com/x/space/wbi/acc/relation', {
            searchParams: {
                mid: mid,
                web_location: '333.1387',
            },
            headers: apiHeaders({
                origin: 'https://space.bilibili.com',
                referer: `https://space.bilibili.com/${mid}/dynamic`,
                acceptLanguage: 'en-GB,en-US;q=0.9,en;q=0.8,zh-CN;q=0.7,zh;q=0.6',
            }),
        })
        .json();

    return new ApiResponseHandler(UserRelationshipSchema)
        .success(0)
        .catch(VVoucherErrorCode, catchVoucherError)
        .handle(response);
}
