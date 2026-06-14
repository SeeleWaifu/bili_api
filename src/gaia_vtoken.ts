import { type CookieGot } from './login.js';
import {
    copyGotBoundProperties,
    type GotChain,
    type GotX,
    type GrandGot,
    type RequireGotOrder,
} from './types.js';

const GAIA_VTOKEN_COOKIE_NAME = 'x-bili-gaia-vtoken';
const GAIA_VTOKEN_MAX_AGE_SECONDS = 120;

const gaiaVtokenBrand: unique symbol = Symbol('gaiaVtokenGot');

export interface GaiaVtokenGotBound {
    setGaiaVtoken(griskId: string): Promise<void>;
    clearGaiaVtoken(): Promise<void>;
    getGaiaVtoken(): string | undefined;
}

export type GaiaVtokenGot = GrandGot<GaiaVtokenGotBound, typeof gaiaVtokenBrand>;

export function createGaiaVtokenGot<GS extends GotChain>(
    client: GotX<GS> & RequireGotOrder<GS, [CookieGot]>,
): GotX<[...GS, GaiaVtokenGot]> {
    const cookieManager = client.getCookieManager();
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
                await cookieManager.set(
                    GAIA_VTOKEN_COOKIE_NAME,
                    griskId,
                    GAIA_VTOKEN_MAX_AGE_SECONDS,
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
                await cookieManager.delete(GAIA_VTOKEN_COOKIE_NAME);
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
