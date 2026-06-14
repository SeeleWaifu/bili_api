import { got, type Got } from 'got';
import { err, ok } from 'neverthrow';

import { GeetestApi, type GeetestAjaxData, type GeetestGetTypeData } from './api.js';
import {
    calculateClickCaptchaPositions,
    simulateClickCaptchaTrack,
    type GeetestClickPosition,
} from './click.js';
import { GeetestAes, GeetestCodec, GeetestRsa } from './crypto.js';
import { GtDefaultError, type GtResult } from './error.js';
import { buildGctFromScript } from './gct.js';
import {
    buildClickCaptchaMessage,
    buildFullpageAjaxMessage,
    createBrowserEnv,
    createFakeTiming,
    insertChallengeSalt,
    type GeetestTiming,
} from './risk.js';

export type GeetestCaptchaBootstrapData = {
    c: number[];
    s: string;
};

export type GeetestClickInitData = {
    pic: string;
    gct_path: string;
    c: number[];
    s: string;
};

export class GeetestBackend {
    readonly startTime = Date.now();
    readonly fakeTiming: GeetestTiming = createFakeTiming(this.startTime);
    readonly codec = new GeetestCodec();
    readonly api: GeetestApi;
    readonly aes: GeetestAes;

    readonly #aesKey = '161ebd0b5ddbeb46';
    readonly #aesKeyEncryptedText = new GeetestRsa().encrypt(this.#aesKey);

    readonly #getType = new Map<string, GeetestGetTypeData>();

    constructor(client: Got = got) {
        this.api = new GeetestApi(client);
        this.aes = new GeetestAes(Buffer.from(this.#aesKey, 'utf8'));

        for (const gt of ['ac597a4506fee079629df5d8b66dd4fe', '7fa7d480550df273db851dcb2b04babf']) {
            void this.getType(gt);
        }
    }

    cs(encodedEvent: string, c: number[], s: string): string {
        return insertChallengeSalt(encodedEvent, c, s);
    }

    static createFakeTiming(startTime: number): GeetestTiming {
        return createFakeTiming(startTime);
    }

    createBrowserEnv(): string[] {
        return createBrowserEnv();
    }

    private encryptPayload(
        payload: string | Record<string, unknown>,
        includeRsaKey: boolean,
    ): string {
        const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
        const encrypted = this.codec.encode(this.aes.encrypt(Buffer.from(serialized, 'utf8')));

        return includeRsaKey ? encrypted + this.#aesKeyEncryptedText : encrypted;
    }

    async getType(gt: string): Promise<GtResult<GeetestGetTypeData>> {
        const cached = this.#getType.get(gt);
        if (cached) {
            return ok(cached);
        }

        const ret = await this.api.getType({ gt });
        if (ret.isOk()) {
            this.#getType.set(gt, ret.value);
        }

        return ret;
    }

    async get(gt: string, challenge: string): Promise<GtResult<GeetestCaptchaBootstrapData>> {
        const ret = await this.getType(gt);
        if (ret.isErr()) {
            return err(ret.error);
        }

        const payload = {
            gt,
            challenge,
            product: 'bind',
            offline: false,
            new_captcha: true,
            ...ret.value,
            cc: 16, // window.navigator.hardwareConcurrency
            ww: true, // "undefined" != typeof Worker
            i: this.createBrowserEnv().join('!!'),
        };

        return await this.api.get({
            gt,
            challenge,
            lang: 'zh-cn',
            pt: '0',
            client_type: 'web',
            w: this.encryptPayload(payload, true),
        });
    }

    async ajax(gt: string, challenge: string): Promise<GtResult<GeetestAjaxData>> {
        const bootstrap = await this.get(gt, challenge);
        if (bootstrap.isErr()) {
            return err(bootstrap.error);
        }

        return await this.api.ajax({
            gt,
            challenge,
            lang: 'zh-cn',
            pt: '0',
            client_type: 'web',
            w: this.encryptPayload(
                buildFullpageAjaxMessage({
                    gt,
                    challenge,
                    c: bootstrap.value.c,
                    s: bootstrap.value.s,
                    codec: this.codec,
                    timing: this.fakeTiming,
                }),
                false,
            ),
        });
    }

    async refreshPicture(
        gt: string,
        challenge: string,
        captchaType: string,
    ): Promise<GtResult<{ pic: string }>> {
        return await this.api.refresh({
            gt,
            challenge,
            lang: 'zh-cn',
            type: captchaType,
        });
    }

    async requestClickInit(gt: string, challenge: string): Promise<GtResult<GeetestClickInitData>> {
        const ret = await this.api.get({
            is_next: 'true',
            type: 'click',
            gt,
            challenge,
            lang: 'zh-cn',
            https: 'false',
            protocol: 'https://',
            offline: 'false',
            product: 'embed',
            api_server: 'api.geetest.com',
            isPC: 'true',
            autoReset: 'true',
            width: '100%',
        });

        if (ret.isErr()) {
            return err(ret.error);
        }

        if (!ret.value.gct_path || !ret.value.pic) {
            return err(new GtDefaultError('Missing pic or gct_path in click init response'));
        }

        return ok({
            pic: ret.value.pic,
            gct_path: ret.value.gct_path,
            c: ret.value.c,
            s: ret.value.s,
        });
    }

    async submitClickCaptcha(
        gt: string,
        challenge: string,
        pic: string,
        c: number[],
        s: string,
        gct: Record<string, string>,
        percentPositions: GeetestClickPosition[],
    ): Promise<GtResult<GeetestAjaxData>> {
        if (percentPositions.length === 0) {
            return err(new GtDefaultError('No click positions provided'));
        }

        const track = simulateClickCaptchaTrack(calculateClickCaptchaPositions(percentPositions));
        const message = buildClickCaptchaMessage({
            gt,
            challenge,
            pic,
            c,
            s,
            gct,
            percentPositions,
            encodedEvent: track.encodedEvent,
            clickAreas: track.clickAreas,
            passtime: track.passtime,
            timing: this.fakeTiming,
        });

        return await this.api.ajax({
            gt,
            challenge,
            lang: 'zh-cn',
            pt: '0',
            client_type: 'web',
            w: this.encryptPayload(message, true),
        });
    }

    async buildGct(gct_path: string): Promise<GtResult<Record<string, string>>> {
        const gctScript = await this.api.getResource(gct_path).text();
        return buildGctFromScript(gctScript);
    }

    async getPicture(pic: string): Promise<Buffer> {
        return await this.api.getResource(pic).buffer();
    }
}
