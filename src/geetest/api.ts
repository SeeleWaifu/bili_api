import got, { Got, type Headers, type SearchParameters } from 'got';
import { err, ok } from 'neverthrow';
import { z } from 'zod';

import { GtRequestError, GtResult, GtZodValidationError } from './error.js';

const JsonpEnvelopeSchema = z.object({
    status: z.string(),
    data: z.unknown().optional(),
});

type GetOption<T> = {
    params: SearchParameters;
    headers: Headers;
    schema: z.ZodSchema<T>;
};

export class GeetestRequest {
    readonly client: Got;

    constructor(client: Got = got) {
        this.client = client;
    }

    private createCallback(): string {
        return `geetest_${Date.now()}`;
    }

    async get<T>(url: string, option: GetOption<T>): Promise<GtResult<T>> {
        const callback = this.createCallback();
        const responseText = await this.client
            .get(url, {
                searchParams: {
                    ...option.params,
                    callback,
                },
                headers: option.headers,
            })
            .text();

        const match = new RegExp(`${callback}\\((.*)\\)`, 's').exec(responseText);
        if (!match?.[1]) {
            return err(new GtRequestError(url, 'Failed to parse Geetest JSONP response.'));
        }

        const payload = JSON.parse(match[1]);

        const envelope = JsonpEnvelopeSchema.safeParse(payload);
        if (!envelope.success) {
            return err(new GtZodValidationError(payload, envelope.error));
        }

        if (envelope.data.status !== 'success') {
            return err(
                new GtRequestError(
                    url,
                    `Geetest API returned error status: ${envelope.data.status}`,
                ),
            );
        }

        const parsed = option.schema.safeParse(envelope.data.data);
        if (!parsed.success) {
            return err(new GtZodValidationError(envelope.data.data, parsed.error));
        }

        return ok(parsed.data);
    }
}

const GeetestGetTypeDataSchema = z.record(z.string(), z.unknown());

const GeetestGetSchema = z.object({
    pic: z.string().optional(),
    gct_path: z.string().optional(),
    c: z.array(z.number()),
    s: z.string(),
});

const GeetestAjaxDataSchema = z.object({
    result: z.string(),
    validate: z.string().optional(),
});

const GeetestRefreshDataSchema = z.object({
    pic: z.string(),
});

export type GeetestGetTypeData = z.infer<typeof GeetestGetTypeDataSchema>;
export type GeetestGetData = z.infer<typeof GeetestGetSchema>;
export type GeetestAjaxData = z.infer<typeof GeetestAjaxDataSchema>;
export type GeetestRefreshData = z.infer<typeof GeetestRefreshDataSchema>;

export class GeetestApi {
    readonly request: GeetestRequest;
    readonly headers: Headers;

    readonly #http: Got;

    constructor(client: Got = got) {
        this.#http = client;
        this.request = new GeetestRequest(this.#http);
        this.headers = {
            Accept: '*/*',
            'Accept-Language': 'en-GB,en-US;q=0.9,en;q=0.8,zh-CN;q=0.7,zh;q=0.6',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
            Pragma: 'no-cache',
            Referer: 'https://space.bilibili.com/401742377/dynamic',
            'Sec-Fetch-Dest': 'script',
            'Sec-Fetch-Mode': 'no-cors',
            'Sec-Fetch-Site': 'cross-site',
            'Sec-Fetch-Storage-Access': 'active',
            'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
            'sec-ch-ua': '"Google Chrome";v="135", "Not-A.Brand";v="8", "Chromium";v="135"',
            'sec-ch-ua-mobile': '?0',
            'sec-ch-ua-platform': '"Windows"',
        };
    }

    async getType(params: SearchParameters): Promise<GtResult<GeetestGetTypeData>> {
        return this.request.get('https://api.geetest.com/gettype.php', {
            params,
            headers: this.headers,
            schema: GeetestGetTypeDataSchema,
        });
    }

    async get(params: SearchParameters): Promise<GtResult<GeetestGetData>> {
        return await this.request.get('https://api.geetest.com/get.php', {
            params,
            headers: this.headers,
            schema: GeetestGetSchema,
        });
    }

    async ajax(params: SearchParameters): Promise<GtResult<GeetestAjaxData>> {
        return await this.request.get('https://api.geetest.com/ajax.php', {
            params,
            headers: this.headers,
            schema: GeetestAjaxDataSchema,
        });
    }

    async refresh(params: SearchParameters): Promise<GtResult<GeetestRefreshData>> {
        return await this.request.get('https://api.geetest.com/refresh.php', {
            params,
            headers: this.headers,
            schema: GeetestRefreshDataSchema,
        });
    }

    getResource(relativeUrl: string) {
        return this.#http.get(`https://static.geetest.com${relativeUrl}`, {
            headers: this.headers,
        });
    }
}
