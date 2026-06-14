import { Got } from 'got';
import { err, ok, Result } from 'neverthrow';
import { z } from 'zod';

import { ApiError, BilibiliApiError, ZodValidationError } from './error.js';

export type ApiResult<T> = Result<T, ApiError>;

export class ApiSchema<T> {
    private schema: z.ZodSchema<T>;

    constructor(schema: z.ZodSchema<T>) {
        this.schema = schema;
    }

    parse(data: unknown): T {
        return this.schema.parse(data);
    }

    safeParse(data: unknown): ApiResult<T> {
        const result = this.schema.safeParse(data);
        if (result.success) {
            return ok(result.data);
        } else {
            return err(new ZodValidationError(data, result.error));
        }
    }
}

export type Infer<T> = T extends ApiSchema<infer U> ? U : never;

export const apiResponceSchema = new ApiSchema(
    z.object({
        code: z.number(),
        message: z.string(),
        data: z.unknown(),
    }),
);

export type ApiResponse = Infer<typeof apiResponceSchema>;

type CB = ((response: ApiResponse) => ApiError) | (() => ApiError);
type SuccessCB<T> = ((response: ApiResponse) => ApiResult<T>) | (() => ApiResult<T>);

export class ApiResponseHandler<T> {
    private handlers: Map<number, CB>;
    private successHandlers: Map<number, SuccessCB<T> | undefined>;
    private schema: ApiSchema<T>;

    constructor(schema: ApiSchema<T>) {
        this.handlers = new Map();
        this.successHandlers = new Map([[0, undefined]]);
        this.schema = schema;
    }

    catch(code: number, cb: CB): ApiResponseHandler<T> {
        this.handlers.set(code, cb);
        return this;
    }

    success(code: number, cb?: SuccessCB<T>): ApiResponseHandler<T> {
        this.successHandlers.set(code, cb);
        return this;
    }

    handle(data: unknown): ApiResult<T> {
        const apiResponseResult = apiResponceSchema.safeParse(data);
        if (apiResponseResult.isErr()) {
            return err(apiResponseResult.error);
        }
        const apiResponse = apiResponseResult.value;

        if (this.handlers.has(apiResponse.code)) {
            const handler = this.handlers.get(apiResponse.code)!;
            return err(handler(apiResponse));
        }

        if (this.successHandlers.has(apiResponse.code)) {
            const successHandler =
                this.successHandlers.get(apiResponse.code) ??
                (() => this.schema.safeParse(apiResponse.data));
            return successHandler(apiResponse);
        } else {
            return err(new BilibiliApiError(apiResponse.code, apiResponse.message));
        }
    }
}

export function toError(err: any): Error {
    return err instanceof Error ? err : new Error(String(err));
}

export type GrandGot<Interface, Brand extends symbol> = {
    readonly [K in Brand]: true;
} & Interface &
    Got;

export type GotChain = readonly GrandGot<any, any>[];

type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (
    value: infer I,
) => void
    ? I
    : unknown;

type IntersectTuple<T extends readonly unknown[]> = UnionToIntersection<T[number]>;

declare const gotXOrderBrand: unique symbol;
declare const gotXOrderErrorBrand: unique symbol;

// GotX<[]> intentionally collapses to plain Got so an unextended client can start a chain.
type GotXOrder<GrandGots extends GotChain> = [GrandGots] extends [readonly []]
    ? unknown
    : {
          readonly [gotXOrderBrand]: GrandGots;
      };

export type GotX<GrandGots extends GotChain = []> = Got &
    IntersectTuple<GrandGots> &
    GotXOrder<GrandGots>;

type HasGotOrder<
    Existing extends readonly unknown[],
    Required extends readonly unknown[],
> = Required extends readonly []
    ? unknown
    : Existing extends readonly [infer Head, ...infer Tail]
      ? Required extends readonly [infer Need, ...infer Rest]
          ? [Head] extends [Need]
              ? HasGotOrder<Tail, Rest>
              : HasGotOrder<Tail, Required>
          : unknown
      : never;

export type RequireGotOrder<
    Existing extends GotChain,
    Required extends GotChain,
> = IntersectTuple<Required> &
    ([HasGotOrder<Existing, Required>] extends [never]
        ? {
              // Keep GotX<Existing> visible in intersections while still rejecting invalid order.
              readonly [gotXOrderErrorBrand]: Required;
          }
        : unknown);

type HasGotSuffix<Existing extends GotChain, Required extends GotChain> = Existing extends Required
    ? unknown
    : Existing extends readonly [unknown, ...infer Rest]
      ? HasGotSuffix<Rest extends GotChain ? Rest : never, Required>
      : never;

export type RequireGotSuffix<
    Existing extends GotChain,
    Required extends GotChain,
> = IntersectTuple<Required> &
    ([HasGotSuffix<Existing, Required>] extends [never]
        ? {
              readonly [gotXOrderErrorBrand]: Required;
          }
        : unknown);

const gotBoundPropertyNames = [
    'getCookieManager',
    'getImgSigner',
    'getWbiConfig',
    'setGaiaVtoken',
    'clearGaiaVtoken',
    'getGaiaVtoken',
] as const;

export function copyGotBoundProperties(source: Got, target: Got): void {
    for (const key of gotBoundPropertyNames) {
        const descriptor = Object.getOwnPropertyDescriptor(source, key);
        if (descriptor && !Object.hasOwn(target, key)) {
            Object.defineProperty(target, key, descriptor);
        }
    }

    for (const key of Object.getOwnPropertySymbols(source)) {
        const descriptor = Object.getOwnPropertyDescriptor(source, key);
        if (descriptor && !Object.hasOwn(target, key)) {
            Object.defineProperty(target, key, descriptor);
        }
    }
}
