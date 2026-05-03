import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { CookieJar, type SerializedCookieJar } from 'tough-cookie';

import { createCookieJarGot, requestNav, type CookieJarGot } from '../../src/login.js';
import { createImgSignGot, type ImgSignGot } from '../../src/img_sign.js';
import { createWbiSignGot, type WbiSignGot } from '../../src/wbi_sign.js';
import { type GotX } from '../../src/types.js';

export const AUTH_DIR = path.resolve('tests/.auth');
export const AUTH_COOKIE_JAR_PATH = path.join(AUTH_DIR, 'cookie-jar.json');

export async function loadCookieJarFromFile(filePath = AUTH_COOKIE_JAR_PATH): Promise<CookieJar> {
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

        return CookieJar.fromJSON(parsed as string | SerializedCookieJar);
    } catch (error) {
        throw new Error(`Failed to restore cookie jar from ${filePath}.`, { cause: error });
    }
}

export async function saveCookieJarToFile(
    cookieJar: CookieJar,
    filePath = AUTH_COOKIE_JAR_PATH,
): Promise<void> {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(cookieJar.toJSON(), null, 2), 'utf8');
}

export async function restoreCookieJarGot(
    filePath = AUTH_COOKIE_JAR_PATH,
): Promise<GotX<[CookieJarGot]>> {
    return await createCookieJarGot(await loadCookieJarFromFile(filePath));
}

export async function assertLoggedIn(client: CookieJarGot): Promise<void> {
    const nav = await requestNav(client);
    if (!nav.isLogin) {
        throw new Error('Stored cookie jar is not logged in. Run `pnpm test:login` again.');
    }
}

export async function getCsrfToken(client: CookieJarGot): Promise<string> {
    const cookies = await client.getCookieJar().getCookies('https://www.bilibili.com/');
    const csrfCookie = cookies.find((cookie) => cookie.key === 'bili_jct');
    if (!csrfCookie?.value) {
        throw new Error(
            'Stored cookie jar does not contain bili_jct. Run `pnpm test:login` again.',
        );
    }

    return csrfCookie.value;
}

export async function restoreAuthenticatedWbiClient(
    filePath = AUTH_COOKIE_JAR_PATH,
): Promise<GotX<[CookieJarGot, WbiSignGot]>> {
    const client = await restoreCookieJarGot(filePath);
    await assertLoggedIn(client);
    return await createWbiSignGot(client);
}

export async function restoreAuthenticatedImgWbiClient(
    filePath = AUTH_COOKIE_JAR_PATH,
): Promise<GotX<[CookieJarGot, ImgSignGot, WbiSignGot]>> {
    const client = await restoreCookieJarGot(filePath);
    await assertLoggedIn(client);
    return await createWbiSignGot(createImgSignGot(client));
}
