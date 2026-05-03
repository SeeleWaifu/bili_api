import { type CookieJarGot } from './login.js';
import {
    copyGotBoundProperties,
    type GotChain,
    type GotX,
    type GrandGot,
    type RequireGotOrder,
} from './types.js';

const GAIA_VTOKEN_COOKIE_URL = 'https://www.bilibili.com/';
const GAIA_VTOKEN_COOKIE_NAME = 'x-bili-gaia-vtoken';
const GAIA_VTOKEN_MAX_AGE_SECONDS = 120;

const gaiaVtokenBrand: unique symbol = Symbol('gaiaVtokenGot');

export interface GaiaVtokenGotBound {
    setGaiaVtoken(griskId: string): Promise<void>;
    clearGaiaVtoken(): Promise<void>;
    getGaiaVtoken(): string | undefined;
}

export type GaiaVtokenGot = GrandGot<GaiaVtokenGotBound, typeof gaiaVtokenBrand>;

function toCookieDate(expiresAtSeconds: number): string {
    return new Date(expiresAtSeconds * 1000).toUTCString();
}

function gaiaVtokenCookie(griskId: string, expiresAtSeconds: number): string {
    return `${GAIA_VTOKEN_COOKIE_NAME}=${griskId}; Domain=.bilibili.com; Path=/; Expires=${toCookieDate(expiresAtSeconds)}`;
}

function clearGaiaVtokenCookie(): string {
    return `${GAIA_VTOKEN_COOKIE_NAME}=; Domain=.bilibili.com; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

export function createGaiaVtokenGot<GS extends GotChain>(
    client: GotX<GS> & RequireGotOrder<GS, [CookieJarGot]>,
): GotX<[...GS, GaiaVtokenGot]> {
    const cookieJar = client.getCookieJar();
    let currentVtoken: string | undefined;
    let currentExpiresAtSeconds = 0;

    function getValidGaiaVtoken(): string | undefined {
        if (!currentVtoken || Math.ceil(Date.now() / 1e3) >= currentExpiresAtSeconds) {
            return undefined;
        }

        return currentVtoken;
    }

    const gotWithGaiaVtoken = client.extend({
        hooks: {
            beforeRequest: [
                (options) => {
                    const gaiaVtoken = getValidGaiaVtoken();
                    if (!gaiaVtoken || !options.searchParams) {
                        return;
                    }

                    if (options.searchParams instanceof URLSearchParams) {
                        options.searchParams.set('gaia_vtoken', gaiaVtoken);
                    }
                },
            ],
        },
    }) as GotX<[...GS, GaiaVtokenGot]>;

    Object.defineProperties(gotWithGaiaVtoken, {
        [gaiaVtokenBrand]: {
            value: true,
            enumerable: false,
            configurable: false,
            writable: false,
        },
        setGaiaVtoken: {
            value: async (griskId: string) => {
                currentVtoken = griskId;
                currentExpiresAtSeconds = Math.ceil(Date.now() / 1e3) + GAIA_VTOKEN_MAX_AGE_SECONDS;
                await cookieJar.setCookie(
                    gaiaVtokenCookie(griskId, currentExpiresAtSeconds),
                    GAIA_VTOKEN_COOKIE_URL,
                );
            },
            enumerable: false,
            configurable: false,
            writable: false,
        },
        clearGaiaVtoken: {
            value: async () => {
                currentVtoken = undefined;
                currentExpiresAtSeconds = 0;
                await cookieJar.setCookie(clearGaiaVtokenCookie(), GAIA_VTOKEN_COOKIE_URL);
            },
            enumerable: false,
            configurable: false,
            writable: false,
        },
        getGaiaVtoken: {
            value: () => getValidGaiaVtoken(),
            enumerable: false,
            configurable: false,
            writable: false,
        },
    });
    copyGotBoundProperties(client, gotWithGaiaVtoken);

    return gotWithGaiaVtoken;
}
