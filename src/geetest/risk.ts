import { randomIntInclusive } from '../random.js';
import type { ClickArea, GeetestClickPosition } from './click.js';
import { md5Hex, type GeetestCodec } from './crypto.js';

export type GeetestTiming = Record<string, number>;

export type RandomInt = (low: number, high: number) => number;

export function insertChallengeSalt(encodedEvent: string, c: number[], s: string): string {
    let result = encodedEvent;
    const factorA = c[0]!;
    const factorB = c[2]!;
    const factorC = c[4]!;

    let index = 0;
    while (index < s.length) {
        const hexPair = s.slice(index, index + 2);
        if (hexPair.length < 2) {
            break;
        }

        index += 2;

        const charCode = Number.parseInt(hexPair, 16);
        const char = String.fromCharCode(charCode);
        const insertIndex =
            (factorA * charCode * charCode + factorB * charCode + factorC) % result.length;

        result = `${result.slice(0, insertIndex)}${char}${result.slice(insertIndex)}`;
    }

    return result;
}

export function createFakeTiming(
    startTime: number,
    randomInt: RandomInt = randomIntInclusive,
): GeetestTiming {
    let current = startTime;

    return {
        // These keys mirror window.performance.timing field order in the Geetest payload:
        // a: navigationStart
        // b: unloadEventStart
        // c: unloadEventEnd
        // d: redirectStart
        // e: redirectEnd
        // f: fetchStart
        // g: domainLookupStart
        // h: domainLookupEnd
        // i: connectStart
        // k: secureConnectionStart
        // j: connectEnd
        // l: requestStart
        // m: responseStart
        // n: responseEnd
        // o: domLoading
        // p: domInteractive
        // q: domContentLoadedEventStart
        // r: domContentLoadedEventEnd
        // s: domComplete
        // t: loadEventStart
        // u: loadEventEnd
        a: current,
        b: 0,
        c: 0,
        d: 0,
        e: 0,
        f: (current += randomInt(0, 1)),
        g: (current += randomInt(1, 5)),
        h: (current += randomInt(10, 50)),
        i: current,
        k: (current += randomInt(1, 10)),
        j: (current += randomInt(10, 50)),
        l: current,
        m: (current += randomInt(30, 200)),
        n: (current += randomInt(1, 10)),
        o: (current += randomInt(10, 50)),
        p: (current += randomInt(50, 150)),
        q: (current += randomInt(10, 30)),
        r: (current += randomInt(1, 5)),
        s: (current += randomInt(100, 300)),
        t: current,
        u: current + randomInt(1, 5),
    };
}

export function createBrowserEnv(): string[] {
    // Geetest expects a fixed-width browser feature vector. Unknown/unimplemented features are
    // represented as "-1" and later joined with either "!!" or "magic data".
    return Array.from({ length: 74 }, () => '-1');
}

export type BuildFullpageAjaxMessageOptions = {
    gt: string;
    challenge: string;
    c: number[];
    s: string;
    codec: GeetestCodec;
    timing: GeetestTiming;
    browserEnv?: string[];
    randomInt?: RandomInt;
};

export function buildFullpageAjaxMessage(options: BuildFullpageAjaxMessageOptions): string {
    const encodedMouseEvent = 'M(*((1((M(('; // synthetic mouse event seed
    const nullMouseEvent = 'M(*((1((M(('; // empty/null mouse event seed
    const browserEnv = options.browserEnv ?? createBrowserEnv();
    const n = browserEnv.join('magic data');

    const clickedElements = -1;
    const passtime = (options.randomInt ?? randomIntInclusive)(200, 500);

    const fingerprint = {
        // this two fields will change when version update
        v: '9.2.0-guwyxh', // Geetest web client version
        $_BBn: false, // touchEvent flag, observed constant

        me: false, // mouseEvent flag for fullpage bootstrap
        ven: 'Google Inc. (Intel)',
        ren: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)',
        fp: null, // first mouse_u event
        lp: null, // second mouse_u event
        em: {
            ph: 0, // window._phantom
            cp: 0, // window.callPhantom
            // Hex bitset of Error object fields:
            // line, column, lineNumber, columnNumber, fileName, message, number,
            // description, sourceURL, stack.
            ek: '11',
            // window.webdriver state:
            // 0 missing, 1 === false, 2 === true, 8 no getPrototypeOf(window),
            // 9 navigator prototype descriptor is not an object.
            wd: 1,
            nt: 0, // window.__nightmare
            si: 0, // window.__webdriver_script_fn
            sc: 0, // window.$cdc_asdjflasutopfhvcZLmcfl_
        },
        tm: options.timing, // fake page load timing
        dnf: 'dnf', // observed constant
        by: 2, // client status, observed values include -1 before start and 2 after start
    };

    let message = '';
    for (const [key, value] of [
        ['lang', 'zh-cn'],
        ['type', 'fullpage'],
        ['tt', insertChallengeSalt(encodedMouseEvent, options.c, options.s)],
        ['light', clickedElements],
        [
            's',
            md5Hex(Buffer.from(options.codec.encode(Buffer.from(nullMouseEvent, 'utf8')), 'utf8')),
        ],
        ['h', md5Hex(Buffer.from(options.codec.encode(Buffer.from(n, 'utf8')), 'utf8'))],
        ['hh', md5Hex(Buffer.from(n, 'utf8'))],
        ['hi', md5Hex(Buffer.from(browserEnv.join('!!'), 'utf8'))],
        ['vip_order', -1],
        ['ct', -1],
        ['ep', fingerprint],
        ['passtime', passtime],
        ['rp', md5Hex(Buffer.from(`${options.gt}${options.challenge}${passtime}`, 'utf8'))],
    ] as const) {
        message += `"${key}":${JSON.stringify(value)},`;
    }

    // captcha_token and tsfq will change when version update
    return `{${message}"captcha_token":"112439067","tsfq":"xovrayel"}`;
}

export type BuildClickCaptchaMessageOptions = {
    gt: string;
    challenge: string;
    pic: string;
    c: number[];
    s: string;
    gct: Record<string, string>;
    percentPositions: GeetestClickPosition[];
    encodedEvent: string;
    clickAreas: ClickArea[];
    passtime: number;
    timing: GeetestTiming;
};

export function buildClickCaptchaMessage(
    options: BuildClickCaptchaMessageOptions,
): Record<string, unknown> {
    return {
        lang: 'zh-cn',
        passtime: options.passtime,
        a: options.percentPositions
            .map(([x, y]) => `${Math.trunc(x * 10000)}_${Math.trunc(y * 10000)}`)
            .join(','),
        pic: options.pic,
        tt: insertChallengeSalt(options.encodedEvent, options.c, options.s), // encoded mouse event
        ep: {
            ca: options.clickAreas,
            // Click area type:
            // 1: .item_img
            // 2: cancel big_mark
            // 3: .commit
            // 4: .refresh
            // 5: .close
            // 6: .feedback
            // 0: null

            // this two fields will change when version update
            v: '3.1.2',
            $_FG: false, // touchEvent flag

            me: true, // mouseEvent flag for click captcha
            tm: options.timing, // fake page load timing
        },
        ...options.gct,
        rp: md5Hex(Buffer.from(`${options.gt}${options.challenge}${options.passtime}`, 'utf8')),
    };
}
