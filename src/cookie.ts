import { Cookie, CookieJar, type SerializedCookieJar } from 'tough-cookie';

const BILIBILI_COOKIE_URL = 'https://www.bilibili.com/';
const BILIBILI_COOKIE_DOMAIN = 'bilibili.com';

export interface CookieEntry {
    name: string;
    value: string;
    /** Relative lifetime in seconds. */
    expire?: number;
}

export class CookieManager {
    constructor(public readonly cookieJar: CookieJar = new CookieJar()) {}

    static fromJSON(serialized: string | SerializedCookieJar): CookieManager {
        return new CookieManager(CookieJar.fromJSON(serialized));
    }

    /** Set a Bilibili cookie. `expire` is a relative lifetime in seconds. */
    async set(name: string, value: string, expire?: number): Promise<void> {
        if (expire !== undefined && (!Number.isFinite(expire) || expire < 0)) {
            throw new RangeError('Cookie expire must be a non-negative number of seconds.');
        }

        const cookie = new Cookie({
            key: name,
            value,
            domain: BILIBILI_COOKIE_DOMAIN,
            path: '/',
            ...(expire === undefined ? {} : { maxAge: expire }),
        });
        await this.cookieJar.setCookie(cookie, BILIBILI_COOKIE_URL);
    }

    async setMany(cookies: Iterable<CookieEntry>): Promise<void> {
        for (const { name, value, expire } of cookies) {
            await this.set(name, value, expire);
        }
    }

    async get(name: string): Promise<string | undefined> {
        const cookies = await this.cookieJar.getCookies(BILIBILI_COOKIE_URL);
        return cookies.find((cookie) => cookie.key === name)?.value;
    }

    async delete(name: string): Promise<void> {
        await this.set(name, '', 0);
    }

    toJSON(): SerializedCookieJar {
        const serialized = this.cookieJar.toJSON();
        if (!serialized) {
            throw new Error('The Bilibili cookie store cannot be serialized synchronously.');
        }
        return serialized;
    }
}
