import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { type SerializedCookieJar } from 'tough-cookie';

import { CookieManager } from '../../src/cookie.js';
import { createImgSignGot, type ImgSignGot } from '../../src/img_sign.js';
import { requestNav, type CookieGot } from '../../src/login.js';
import { createRiskCookieGot } from '../../src/risk.js';
import { type GotX } from '../../src/types.js';
import { createWbiSignGot, type WbiSignGot } from '../../src/wbi_sign.js';

export const AUTH_DIR = path.resolve('tests/.auth');
export const AUTH_COOKIE_PATH = path.join(AUTH_DIR, 'cookie-jar.json');

export async function loadCookieManagerFromFile(
    filePath = AUTH_COOKIE_PATH,
): Promise<CookieManager> {
    let raw: string;
    try {
        raw = await readFile(filePath, 'utf8');
    } catch (error) {
        throw new Error(
            `Cookie jar file not found at ${filePath}. Run \`pnpm test:login\` first.`,
            {
                cause: error,
            },
        );
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch (error) {
        throw new Error(`Cookie jar file at ${filePath} is not valid JSON.`, { cause: error });
    }

    try {
        if (typeof parsed !== 'string' && (typeof parsed !== 'object' || parsed === null)) {
            throw new TypeError('Cookie jar JSON must be a serialized object or string.');
        }

        return CookieManager.fromJSON(parsed as string | SerializedCookieJar);
    } catch (error) {
        throw new Error(`Failed to restore cookie jar from ${filePath}.`, { cause: error });
    }
}

export async function saveCookieManagerToFile(
    cookieManager: CookieManager,
    filePath = AUTH_COOKIE_PATH,
): Promise<void> {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(cookieManager.toJSON(), null, 2), 'utf8');
}

export async function restoreCookieGot(filePath = AUTH_COOKIE_PATH): Promise<GotX<[CookieGot]>> {
    return await createRiskCookieGot(await loadCookieManagerFromFile(filePath));
}

export async function assertLoggedIn(client: CookieGot): Promise<void> {
    const nav = await requestNav(client);
    if (!nav.isLogin) {
        throw new Error('Stored cookie jar is not logged in. Run `pnpm test:login` again.');
    }
}

export async function getCsrfToken(client: CookieGot): Promise<string> {
    const csrf = await client.getCookieManager().get('bili_jct');
    if (!csrf) {
        throw new Error(
            'Stored cookie jar does not contain bili_jct. Run `pnpm test:login` again.',
        );
    }

    return csrf;
}

export async function restoreAuthenticatedWbiClient(
    filePath = AUTH_COOKIE_PATH,
): Promise<GotX<[CookieGot, WbiSignGot]>> {
    const client = await restoreCookieGot(filePath);
    await assertLoggedIn(client);
    return await createWbiSignGot(client);
}

export async function restoreAuthenticatedImgWbiClient(
    filePath = AUTH_COOKIE_PATH,
): Promise<GotX<[CookieGot, ImgSignGot, WbiSignGot]>> {
    const client = await restoreCookieGot(filePath);
    await assertLoggedIn(client);
    return await createWbiSignGot(createImgSignGot(client));
}
