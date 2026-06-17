import assert from 'assert';
import { type Got } from 'got';
import { err, ok, type Result } from 'neverthrow';
import { z } from 'zod';

import { ApiError, BilibiliApiError, NeedCaptchaError, UnknownError } from './error.js';
import { apiHeaders } from './headers.js';
import { ApiResponse, ApiResponseHandler, ApiSchema, Infer } from './types.js';

export const v_voucherSchema = new ApiSchema(
    z.object({
        v_voucher: z.string(),
    }),
);

export type VVoucher = Infer<typeof v_voucherSchema>;

const gtRegisterResponseSchema = new ApiSchema(
    z.object({
        type: z.string(),
        token: z.string(),
        geetest: z
            .object({
                challenge: z.string(),
                gt: z.string(),
            })
            .nullable(),
    }),
);

export const VVoucherErrorCode = -352;

export function catchVoucherError(response: ApiResponse): ApiError {
    assert(
        response.code === -352,
        'catchVoucherError should only be called for responses with code -352',
    );

    const v_voucherRet = v_voucherSchema.safeParse(response.data);
    if (v_voucherRet.isOk()) {
        return new NeedCaptchaError(v_voucherRet.value.v_voucher);
    }

    return v_voucherRet.error;
}

/**
 * @field type - the type of captcha, only "geetest" is observed so far
 * @field token - the captcha token to be used in subsequent verification steps
 * @field geetest - the Geetest captcha parameters, null if the captcha type is not Geetest
 *    - challenge: the challenge string for Geetest
 *    - gt: the gt string for Geetest
 */
export type GtRegisterResponse = Infer<typeof gtRegisterResponseSchema>;

/**
 * @field token - the captcha token used for requestGtValidate
 * @field gt - the gt string for Geetest captcha
 * @field challenge - the challenge string for Geetest captcha
 */
export type GtRegisterInfo = {
    token: string;
    gt: string;
    challenge: string;
};

export async function requestGtRegister(
    client: Got,
    v_voucher: string,
    csrf: string,
): Promise<Result<GtRegisterInfo, ApiError>> {
    const response = await client
        .post('https://api.bilibili.com/x/gaia-vgate/v1/register', {
            form: {
                csrf: csrf,
                v_voucher,
            },
            headers: apiHeaders({
                origin: 'https://www.bilibili.com',
                referer: 'https://www.bilibili.com',
            }),
        })
        .json();

    const parsed = new ApiResponseHandler(gtRegisterResponseSchema)
        .success(0)
        .catch(100000, () => new BilibiliApiError(100000, 'captcha registration failed'))
        .handle(response);
    if (parsed.isErr()) {
        return err(parsed.error);
    }
    if (!parsed.value.geetest) {
        return err(new UnknownError('captcha is not available for this v_voucher'));
    }

    return ok({
        token: parsed.value.token,
        gt: parsed.value.geetest.gt,
        challenge: parsed.value.geetest.challenge,
    });
}

const gtValidateInfoSchema = new ApiSchema(
    z.object({
        is_valid: z.number(),
        grisk_id: z.string(),
    }),
);

/**
 * @field is_valid - 1 if the captcha is valid, 0 otherwise
 * @field grisk_id - the risk ID associated with the captcha, can be used for further verification if needed
 */
export type GtValidateInfo = Infer<typeof gtValidateInfoSchema>;

/**
 * @field challenge - the challenge string for Geetest captcha
 * @field csrf - the CSRF token, at cookies "bili_jct"
 * @field seccode - `{validate}|jordan` where `validate` is the validate string returned by Geetest captcha verification
 * @field token - the captcha token obtained from requestGtRegister
 * @field validate - the validate string returned by Geetest captcha verification
 */
export type GtValidateParameters = {
    challenge: string;
    csrf: string;
    seccode: string;
    token: string;
    validate: string;
};

export async function requestGtValidate(
    client: Got,
    params: GtValidateParameters,
): Promise<Result<GtValidateInfo, ApiError>> {
    const response = await client
        .post('https://api.bilibili.com/x/gaia-vgate/v1/validate', {
            form: params,
            headers: apiHeaders({
                origin: 'https://www.bilibili.com',
                referer: 'https://www.bilibili.com',
            }),
        })
        .json();

    return new ApiResponseHandler(gtValidateInfoSchema)
        .success(0)
        .catch(-111, () => new BilibiliApiError(-111, 'csrf token is invalid'))
        .catch(100003, () => new BilibiliApiError(100003, 'expired v_voucher'))
        .handle(response);
}
