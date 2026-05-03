import { z } from 'zod';

export enum ApiErrorCode {
    NeedCaptcha,
    ZodValidation,
    BilibiliApi,
    Unknown,
}

export class NeedCaptchaError extends Error {
    public readonly code = ApiErrorCode.NeedCaptcha;
    public v_voucher: string;

    constructor(v_voucher: string) {
        super('Captcha is required to proceed with the request.');
        this.v_voucher = v_voucher;
    }
}

export class ZodValidationError extends Error {
    public readonly code = ApiErrorCode.ZodValidation;
    public originalResponse: unknown;
    public zodError: z.ZodError;

    constructor(originalResponse: unknown, zodError: z.ZodError) {
        super(`Response validation failed: ${zodError.message}`);
        this.originalResponse = originalResponse;
        this.zodError = zodError;
    }
}

export class BilibiliApiError extends Error {
    public readonly code = ApiErrorCode.BilibiliApi;
    public apiCode: number;

    constructor(apiCode: number, message: string) {
        super(message);
        this.apiCode = apiCode;
    }
}

export class UnknownError extends Error {
    public readonly code = ApiErrorCode.Unknown;

    constructor(error: Error | string) {
        if (typeof error === 'string') {
            super(error);
        } else {
            super(error.message);
            this.stack = error.stack;
            this.name = error.name;
        }
    }
}

export type ApiError = NeedCaptchaError | ZodValidationError | BilibiliApiError | UnknownError;
