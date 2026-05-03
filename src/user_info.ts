import { GotChain, GotX, RequireGotOrder, ApiSchema, Infer, ApiResponseHandler } from './types.js';
import { ApiError } from './error.js';
import { type CookieJarGot } from './login.js';
import { type WbiSignGot } from './wbi_sign.js';
import { type ImgSignGot } from './img_sign.js';
import { apiHeaders } from './headers.js';
import { z } from 'zod';
import { type Result } from 'neverthrow';
import { catchVoucherError as handleVoucherError, VVoucherErrorCode } from './v_voucher.js';

const UserInfoZodSchema = z.object({
    mid: z.number(),
    name: z.string(),
    sex: z.string(),
    face: z.string(),
    sign: z.string(),
    rank: z.number(),
    level: z.number(),
});

const UserInfoSchema = new ApiSchema(UserInfoZodSchema);
const UserInfosSchema = new ApiSchema(z.array(UserInfoZodSchema));

/**
 * @field mid - user ID
 * @field name - username
 * @field sex - gender
 * @field face - avatar URL
 * @field sign - user signature
 * @field rank - user rank
 *    5000：0级未答题
 *   10000：普通会员
 *   20000：字幕君
 *   25000：VIP
 *   30000：真·职人
 *   32000：管理员
 * @field level - user level
 */
export type UserInfo = Infer<typeof UserInfoSchema>;

export async function requestUserInfos<GS extends GotChain>(
    client: GotX<GS> & RequireGotOrder<GS, [CookieJarGot]>,
    uids: readonly string[],
): Promise<Result<UserInfo[], ApiError>> {
    const response = await client
        .get('https://api.vc.bilibili.com/x/im/user_infos', {
            searchParams: {
                uids: uids.join(','),
            },
            headers: apiHeaders({
                origin: 'https://message.bilibili.com',
                referer: 'https://message.bilibili.com/',
                acceptLanguage: 'en-GB,en-US;q=0.9,en;q=0.8,zh-CN;q=0.7,zh;q=0.6',
            }),
        })
        .json();

    return new ApiResponseHandler(UserInfosSchema)
        .success(0)
        .catch(VVoucherErrorCode, handleVoucherError)
        .handle(response);
}

export async function requestUserInfo<GS extends GotChain>(
    client: GotX<GS> & RequireGotOrder<GS, [CookieJarGot, ImgSignGot, WbiSignGot]>,
    uid: string,
): Promise<Result<UserInfo, ApiError>> {
    const response = await client
        .get('https://api.bilibili.com/x/space/wbi/acc/info', {
            searchParams: {
                mid: uid,
                token: '',
                platform: 'web',
                web_location: '1550101',
            },
            headers: apiHeaders({
                origin: 'https://space.bilibili.com',
                referer: `https://space.bilibili.com/${uid}`,
                acceptLanguage: 'en-GB,en-US;q=0.9,en;q=0.8,zh-CN;q=0.7,zh;q=0.6',
            }),
        })
        .json();

    return new ApiResponseHandler(UserInfoSchema)
        .success(0)
        .catch(VVoucherErrorCode, handleVoucherError)
        .handle(response);
}
