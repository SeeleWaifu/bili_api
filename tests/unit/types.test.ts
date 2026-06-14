import { ok } from 'neverthrow';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';

import { ApiErrorCode, BilibiliApiError, UnknownError } from '../../src/error.js';
import {
    ApiErrorCode as RootApiErrorCode,
    BilibiliApiError as RootBilibiliApiError,
    NeedCaptchaError as RootNeedCaptchaError,
    UnknownError as RootUnknownError,
    ZodValidationError as RootZodValidationError,
} from '../../src/index.js';
import { ApiResponseHandler, ApiSchema, toError } from '../../src/types.js';

describe('types helpers', () => {
    test('root entry exports API error types', () => {
        expect(RootApiErrorCode).toBe(ApiErrorCode);
        expect(RootBilibiliApiError).toBe(BilibiliApiError);
        expect(RootNeedCaptchaError).toBeTypeOf('function');
        expect(RootZodValidationError).toBeTypeOf('function');
        expect(RootUnknownError).toBe(UnknownError);
    });

    test('toError returns the same Error instance', () => {
        const error = new Error('boom');

        expect(toError(error)).toBe(error);
    });

    test('toError wraps non-Error values', () => {
        expect(toError('boom')).toEqual(new Error('boom'));
    });
});

describe('ApiResponseHandler', () => {
    const schema = new ApiSchema(
        z.object({
            id: z.number(),
            name: z.string(),
        }),
    );

    test('parses successful API responses', () => {
        const result = new ApiResponseHandler(schema).success(0).handle({
            code: 0,
            message: 'ok',
            data: {
                id: 1,
                name: 'test',
            },
        });

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value).toEqual({
            id: 1,
            name: 'test',
        });
    });

    test('supports multiple success codes', () => {
        const result = new ApiResponseHandler(schema)
            .success(0)
            .success(-101)
            .handle({
                code: -101,
                message: 'not logged in',
                data: {
                    id: 1,
                    name: 'test',
                },
            });

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value).toEqual({
            id: 1,
            name: 'test',
        });
    });

    test('lets success handlers customize results', () => {
        const result = new ApiResponseHandler(schema)
            .success(0, (response) =>
                ok({
                    id: Number((response.data as { id: string }).id),
                    name: 'mapped',
                }),
            )
            .handle({
                code: 0,
                message: 'ok',
                data: {
                    id: '1',
                },
            });

        expect(result.isOk()).toBe(true);
        if (result.isErr()) {
            throw result.error;
        }

        expect(result.value).toEqual({
            id: 1,
            name: 'mapped',
        });
    });

    test('lets custom handlers map API responses to domain errors', () => {
        const result = new ApiResponseHandler(schema)
            .success(0)
            .catch(-1, () => new UnknownError('custom failure'))
            .handle({
                code: -1,
                message: 'failed',
                data: null,
            });

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.Unknown);
        expect(result.error.message).toBe('custom failure');
    });

    test('returns BilibiliApiError for unhandled non-zero API codes', () => {
        const result = new ApiResponseHandler(schema).success(0).handle({
            code: -400,
            message: 'bad request',
            data: null,
        });

        expect(result.isErr()).toBe(true);
        if (result.isOk()) {
            throw new Error('Expected an error result.');
        }

        expect(result.error.code).toBe(ApiErrorCode.BilibiliApi);
        expect(result.error.message).toBe('bad request');
    });

    test('returns ZodValidationError for invalid response envelopes and data', () => {
        const invalidEnvelope = new ApiResponseHandler(schema).success(0).handle({
            code: 0,
            data: {
                id: 1,
                name: 'test',
            },
        });
        const invalidData = new ApiResponseHandler(schema).success(0).handle({
            code: 0,
            message: 'ok',
            data: {
                id: '1',
                name: 'test',
            },
        });

        expect(invalidEnvelope.isErr()).toBe(true);
        expect(invalidData.isErr()).toBe(true);
        if (invalidEnvelope.isOk() || invalidData.isOk()) {
            throw new Error('Expected error results.');
        }

        expect(invalidEnvelope.error.code).toBe(ApiErrorCode.ZodValidation);
        expect(invalidData.error.code).toBe(ApiErrorCode.ZodValidation);
    });
});
