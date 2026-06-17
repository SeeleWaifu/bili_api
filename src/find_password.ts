import { Got } from 'got';
import { type Result } from 'neverthrow';
import z from 'zod';

import { ApiError, apiHeaders } from './index.js';
import { ApiResponseHandler, ApiSchema, Infer } from './types.js';

const captchaPreSchema = new ApiSchema(
    z.object({
        recaptcha_session: z.string(),
        recaptcha_type: z.string(),
        recaptcha_token: z.string(),
        gee_challenge: z.string(),
        gee_gt: z.string(),
    }),
);

export type FindPasswordCaptchaPre = Infer<typeof captchaPreSchema>;

export async function requestFindPasswordCaptchaPre(
    client: Got,
): Promise<Result<FindPasswordCaptchaPre, ApiError>> {
    const response = await client
        .get('https://passport.bilibili.com/x/passport-user/web/captcha/pre', {
            searchParams: {
                web_location: '333.1228',
                'x-bili-locale-json':
                    '{"c_locale":{"language":"zh","script":"Hans"},"always_translate":true}',
            },
            headers: apiHeaders({
                referer: 'https://passport.bilibili.com/pc/passport/findPassword',
            }),
        })
        .json();

    return new ApiResponseHandler(captchaPreSchema).success(0).handle(response);
}

export type FindPasswordParameters = {
    identify: string;
    recaptcha_token: string;
    gee_challenge: string;
    validate: string;
};

const userStatusSchema = new ApiSchema(
    z.object({
        type: z.string(),
        value: z.string(),
    }),
);

export type FindPasswordUserStatus = Infer<typeof userStatusSchema>;

export async function requestFindPasswordUserStatus(
    client: Got,
    options: FindPasswordParameters,
): Promise<Result<FindPasswordUserStatus, ApiError>> {
    const response = await client
        .get('https://passport.bilibili.com/x/passport-user/web/reset/check/user', {
            searchParams: {
                identify: options.identify,
                recaptcha_token: options.recaptcha_token,
                gee_challenge: options.gee_challenge,
                gee_seccode: `${options.validate}|jordan`,
                gee_validate: options.validate,
                web_location: '333.1228',
                'x-bili-locale-json':
                    '{"c_locale":{"language":"zh","script":"Hans"},"always_translate":true}',
            },
            headers: apiHeaders({
                referer: 'https://passport.bilibili.com/pc/passport/findPassword',
            }),
        })
        .json();

    return new ApiResponseHandler(userStatusSchema).success(0).handle(response);
}
