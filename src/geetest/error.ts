import { Result } from 'neverthrow';
import { z } from 'zod';

export enum GtErrorCode {
    ZodValidation,
    Request,
    Default,
}

export class GtZodValidationError extends Error {
    public readonly code = GtErrorCode.ZodValidation;
    public originalResponse: unknown;
    public zodError: z.ZodError;
    constructor(originalResponse: unknown, zodError: z.ZodError) {
        super(`Response validation failed: ${zodError.message}`);
        this.originalResponse = originalResponse;
        this.zodError = zodError;
    }
}

export class GtRequestError extends Error {
    public readonly code = GtErrorCode.Request;
    public url: string;
    public originalError?: Error;
    constructor(url: string, message: string, originalError?: Error) {
        super(`Request to ${url} failed: ${message}`);
        this.url = url;
        this.originalError = originalError;
    }
}

export class GtDefaultError extends Error {
    public readonly code = GtErrorCode.Default;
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

export type GtError = GtZodValidationError | GtRequestError | GtDefaultError;

export type GtResult<T> = Result<T, GtError>;
