import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

import { err, ok } from 'neverthrow';
import { describe, expect, test, vi } from 'vitest';

import { Geetest } from '../../src/geetest/geetest.js';
import {
    BrowserGeetestSimulator,
    type GeetestClickPosition,
    type GeetestSimulator,
} from '../../src/geetest/index.js';
import { GtDefaultError, type GtResult } from '../../src/geetest/error.js';

class TestSimulator implements GeetestSimulator {
    async resolve(
        pic: string,
        refreshCallback: () => Promise<GtResult<string>>,
        validateCallback: (pic: string, pos: GeetestClickPosition[]) => Promise<GtResult<string>>,
    ): Promise<GtResult<string>> {
        void pic;
        void refreshCallback;
        void validateCallback;

        return ok('validate-token');
    }
}

async function waitForUrl(getUrl: () => string | null): Promise<string> {
    for (let attempt = 0; attempt < 50; attempt += 1) {
        const url = getUrl();
        if (url) {
            return url;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error('Timed out waiting for simulator URL.');
}

function endpointUrl(openedUrl: string, endpoint: string): string {
    const url = new URL(openedUrl);
    url.pathname = endpoint;
    return url.toString();
}

const endpoints = {
    script: '/client.js',
    style: '/style.css',
    sprite: '/sprite2x.1.5.4.png',
    refresh: '/refresh',
    submit: '/submit',
    cancel: '/cancel',
} as const;

function createClientScriptTestContext(fetchMock: typeof fetch): {
    bigItem: { handlers: Record<string, (event: unknown) => void> };
    commit: { handlers: Record<string, (event: unknown) => void> };
    context: Record<string, unknown>;
} {
    const createElement = (): {
        handlers: Record<string, (event: unknown) => void>;
        style: Record<string, string>;
        classList: { toggle: () => void };
        setAttribute: () => void;
        addEventListener: (event: string, handler: (payload: unknown) => void) => void;
        append: () => void;
        querySelectorAll: () => unknown[];
        getBoundingClientRect: () => { left: number; top: number; width: number; height: number };
    } => {
        const element = {
            handlers: {} as Record<string, (event: unknown) => void>,
            style: {} as Record<string, string>,
            classList: { toggle: () => {} },
            setAttribute: () => {},
            addEventListener: (event: string, handler: (payload: unknown) => void) => {
                element.handlers[event] = handler;
            },
            append: () => {},
            querySelectorAll: () => [],
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
        };
        return element;
    };
    const bigItem = createElement();
    const commit = createElement();
    const elements = new Map<string, ReturnType<typeof createElement>>([
        ['.geetest_big_item', bigItem],
        ['.geetest_item_wrap', createElement()],
        ['.geetest_tip_img', createElement()],
        ['.geetest_commit', commit],
        ['.geetest_close', createElement()],
        ['.geetest_refresh', createElement()],
    ]);

    return {
        bigItem,
        commit,
        context: {
            URLSearchParams,
            Math,
            fetch: fetchMock,
            navigator: { sendBeacon: () => true },
            window: {
                location: { search: '?token=test-token&pic=%2Finitial.jpg' },
                addEventListener: () => {},
                close: () => {},
            },
            document: {
                querySelector: (selector: string) => elements.get(selector) ?? null,
                createElement: () => createElement(),
            },
        },
    };
}

describe('BrowserGeetestSimulator', () => {
    test('keeps CSS coverage for every class used by the raw UI and client script', () => {
        const html = readFileSync(
            new URL('../../src/geetest/simulator/ui/ui.html', import.meta.url),
            'utf8',
        );
        const css = readFileSync(
            new URL('../../src/geetest/simulator/ui/style_https.1.5.8.css', import.meta.url),
            'utf8',
        );
        const htmlClasses = [...html.matchAll(/class="([^"]*)"/g)].flatMap((match) =>
            match[1]!.split(/\s+/).filter(Boolean),
        );
        const dynamicClasses = ['geetest_big_mark', 'geetest_mark_show', 'geetest_mark_no'];
        const missingClasses = [...new Set([...htmlClasses, ...dynamicClasses])]
            .sort()
            .filter((className) => !css.includes(`.${className}`));

        expect(missingClasses).toEqual([]);
    });

    test('Geetest uses the browser simulator by default', () => {
        expect(new Geetest().simulator).toBeInstanceOf(BrowserGeetestSimulator);
    });

    test('Geetest accepts an injected simulator', () => {
        const simulator = new TestSimulator();

        expect(new Geetest({ simulator }).simulator).toBe(simulator);
    });

    test('BrowserGeetestSimulator stores options for the node:http implementation', () => {
        const logger = {
            warn: () => {},
        };
        const openUrl = () => {};
        const simulator = new BrowserGeetestSimulator({
            timeoutMs: 1_000,
            noOpen: true,
            openUrl,
            logger,
        });

        expect(simulator.timeoutMs).toBe(1_000);
        expect(simulator.noOpen).toBe(true);
        expect(simulator.openUrl).toBe(openUrl);
        expect(simulator.logger).toBe(logger);
    });

    test('Geetest.process passes pic paths to the simulator without downloading images', async () => {
        let resolvedPic = '';
        const simulator: GeetestSimulator = {
            resolve: async (pic, refreshCallback, validateCallback) => {
                resolvedPic = pic;
                await expect(refreshCallback()).resolves.toEqual(ok('/next.jpg'));
                return await validateCallback(pic, [[0.1, 0.2]]);
            },
        };
        const geetest = new Geetest({ simulator });
        const backend = geetest.backend;
        const getPicture = vi.fn();

        backend.ajax = vi.fn(async () => ok({ result: 'click' }));
        backend.requestClickInit = vi.fn(async () =>
            ok({ pic: '/initial.jpg', gct_path: '/gct.js', c: [], s: '' }),
        );
        backend.buildGct = vi.fn(async () => ok({}));
        backend.refreshPicture = vi.fn(async () => ok({ pic: '/next.jpg' }));
        backend.getPicture = getPicture;
        backend.submitClickCaptcha = vi.fn(async () =>
            ok({ result: 'success', validate: 'validate-token' }),
        );

        await expect(geetest.process('gt', 'challenge')).resolves.toEqual(ok('validate-token'));
        expect(resolvedPic).toBe('/initial.jpg');
        expect(getPicture).not.toHaveBeenCalled();
        expect(backend.submitClickCaptcha).toHaveBeenCalledWith(
            'gt',
            'challenge',
            '/initial.jpg',
            [],
            '',
            {},
            [[0.1, 0.2]],
        );
    });

    test('serves the static Geetest page, client script, rewritten CSS, and sprite', async () => {
        let openedUrl: string | null = null;
        const simulator = new BrowserGeetestSimulator({
            openUrl: (url) => {
                openedUrl = url;
            },
            timeoutMs: 5_000,
        });

        const pending = simulator.resolve(
            '/pictures/initial.jpg',
            async () => ok('/pictures/next.jpg'),
            async () => ok('validate-token'),
        );
        const url = await waitForUrl(() => openedUrl);
        expect(url).toContain('token=');
        expect(url).toContain('pic=%2Fpictures%2Finitial.jpg');

        const pageResponse = await fetch(url);
        const html = await pageResponse.text();
        expect(pageResponse.status).toBe(200);
        expect(html).toContain('class="geetest_panel geetest_wind"');
        expect(html).toContain('<link rel="stylesheet" href="/style.css">');
        expect(html).toContain('<script src="/client.js" defer></script>');

        const scriptResponse = await fetch(endpointUrl(url, endpoints.script));
        const script = await scriptResponse.text();
        expect(scriptResponse.status).toBe(200);
        expect(script).toContain("document.querySelector('.geetest_big_item')");
        expect(script).toContain('paths.refresh');

        const styleResponse = await fetch(endpointUrl(url, endpoints.style));
        const css = await styleResponse.text();
        expect(styleResponse.status).toBe(200);
        expect(css).toContain('url("./sprite2x.1.5.4.png")');
        expect(css).not.toContain('.gif');
        expect(css).not.toContain('_background-image');

        const spriteResponse = await fetch(endpointUrl(url, endpoints.sprite));
        const spriteBytes = new Uint8Array(await spriteResponse.arrayBuffer());
        expect(spriteResponse.status).toBe(200);
        expect([...spriteBytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);

        await fetch(endpointUrl(url, endpoints.cancel), { method: 'POST' });
        await expect(pending).resolves.toMatchObject({ isErr: expect.any(Function) });
    });

    test('client script refreshes the image after a failed submit', async () => {
        const requests: string[] = [];
        const fetchMock = vi.fn(async (url: URL | RequestInfo) => {
            const href = String(url);
            requests.push(href);

            if (href.startsWith(endpoints.submit)) {
                return { ok: false } as Response;
            }
            if (href.startsWith(endpoints.refresh)) {
                return {
                    ok: true,
                    json: async () => ({ pic: '/next.jpg' }),
                } as Response;
            }
            return { ok: true } as Response;
        });
        const { bigItem, commit, context } = createClientScriptTestContext(
            fetchMock as typeof fetch,
        );
        const script = readFileSync(
            new URL('../../src/geetest/simulator/ui/client.js', import.meta.url),
            'utf8',
        );

        runInNewContext(script, context);
        bigItem.handlers.click?.({ clientX: 25, clientY: 50 });
        commit.handlers.click?.({ preventDefault: () => {} });
        await new Promise((resolve) => setImmediate(resolve));
        await new Promise((resolve) => setImmediate(resolve));

        expect(requests.some((url) => url.startsWith(endpoints.submit))).toBe(true);
        expect(requests.some((url) => url.startsWith(endpoints.refresh))).toBe(true);
    });

    test('submits normalized click positions with the current pic', async () => {
        let openedUrl: string | null = null;
        let submitted: [string, GeetestClickPosition[]] | null = null;
        const simulator = new BrowserGeetestSimulator({
            openUrl: (url) => {
                openedUrl = url;
            },
            timeoutMs: 5_000,
        });

        const pending = simulator.resolve(
            '/pictures/initial.jpg',
            async () => ok('/pictures/next.jpg'),
            async (pic, positions) => {
                submitted = [pic, positions];
                return ok('validate-token');
            },
        );
        const url = await waitForUrl(() => openedUrl);
        const response = await fetch(endpointUrl(url, endpoints.submit), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ points: [[0.25, 0.5]] }),
        });

        expect(response.status).toBe(200);
        await expect(pending).resolves.toEqual(ok('validate-token'));
        expect(submitted).toEqual(['/pictures/initial.jpg', [[0.25, 0.5]]]);
    });

    test('logs a manual URL when automatic browser opening fails', async () => {
        let manualUrl: string | null = null;
        const simulator = new BrowserGeetestSimulator({
            openUrl: () => {
                throw new Error('browser unavailable');
            },
            logger: {
                warn: (_message, meta) => {
                    if (typeof meta?.url === 'string') {
                        manualUrl = meta.url;
                    }
                },
            },
            timeoutMs: 5_000,
        });

        const pending = simulator.resolve(
            '/pictures/initial.jpg',
            async () => ok('/pictures/next.jpg'),
            async () => ok('validate-token'),
        );
        const url = await waitForUrl(() => manualUrl);
        expect(url).toContain('http://127.0.0.1:');
        expect(url).toContain('token=');
        expect(url).toContain('pic=%2Fpictures%2Finitial.jpg');

        await fetch(endpointUrl(url, endpoints.cancel), { method: 'POST' });
        const result = await pending;
        expect(result.isErr()).toBe(true);
        expect(result._unsafeUnwrapErr().message).toBe('Browser Geetest input cancelled.');
    });

    test('refreshes the pic used by later submit calls', async () => {
        let openedUrl: string | null = null;
        let submittedPic = '';
        const simulator = new BrowserGeetestSimulator({
            openUrl: (url) => {
                openedUrl = url;
            },
            timeoutMs: 5_000,
        });

        const pending = simulator.resolve(
            '/pictures/initial.jpg',
            async () => ok('/pictures/next.jpg'),
            async (pic) => {
                submittedPic = pic;
                return ok('validate-token');
            },
        );
        const url = await waitForUrl(() => openedUrl);
        const refreshResponse = await fetch(endpointUrl(url, endpoints.refresh), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
        });
        await expect(refreshResponse.json()).resolves.toEqual({
            ok: true,
            pic: '/pictures/next.jpg',
        });

        await fetch(endpointUrl(url, endpoints.submit), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ points: [[0.25, 0.5]] }),
        });

        await expect(pending).resolves.toEqual(ok('validate-token'));
        expect(submittedPic).toBe('/pictures/next.jpg');
    });

    test('rejects invalid token, method, and submit payloads without completing', async () => {
        let openedUrl: string | null = null;
        const simulator = new BrowserGeetestSimulator({
            openUrl: (url) => {
                openedUrl = url;
            },
            timeoutMs: 5_000,
        });

        const pending = simulator.resolve(
            '/pictures/initial.jpg',
            async () => ok('/pictures/next.jpg'),
            async () => ok('validate-token'),
        );
        const url = await waitForUrl(() => openedUrl);
        const invalidTokenUrl = new URL(endpointUrl(url, endpoints.submit));
        invalidTokenUrl.searchParams.set('token', 'wrong');

        await expect(fetch(invalidTokenUrl, { method: 'POST' })).resolves.toMatchObject({
            status: 403,
        });
        await expect(
            fetch(endpointUrl(url, endpoints.submit), { method: 'GET' }),
        ).resolves.toMatchObject({ status: 404 });
        await expect(
            fetch(endpointUrl(url, endpoints.submit), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ points: [[1.25, 0.5]] }),
            }),
        ).resolves.toMatchObject({ status: 400 });

        await fetch(endpointUrl(url, endpoints.submit), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ points: [[0.25, 0.5]] }),
        });
        await expect(pending).resolves.toEqual(ok('validate-token'));
    });

    test('returns errors for cancel and timeout', async () => {
        let openedUrl: string | null = null;
        const cancelled = new BrowserGeetestSimulator({
            openUrl: (url) => {
                openedUrl = url;
            },
            timeoutMs: 5_000,
        });
        const cancelPending = cancelled.resolve(
            '/pictures/initial.jpg',
            async () => ok('/pictures/next.jpg'),
            async () => ok('validate-token'),
        );
        const url = await waitForUrl(() => openedUrl);
        await fetch(endpointUrl(url, endpoints.cancel), { method: 'POST' });

        const cancelResult = await cancelPending;
        expect(cancelResult.isErr()).toBe(true);
        expect(cancelResult._unsafeUnwrapErr().message).toBe('Browser Geetest input cancelled.');

        const timedOut = new BrowserGeetestSimulator({
            openUrl: () => {},
            timeoutMs: 1,
        });
        const timeoutResult = await timedOut.resolve(
            '/pictures/initial.jpg',
            async () => ok('/pictures/next.jpg'),
            async () => ok('validate-token'),
        );
        expect(timeoutResult.isErr()).toBe(true);
        expect(timeoutResult._unsafeUnwrapErr().message).toContain(
            'Timed out waiting for Geetest input',
        );
    });

    test('returns validate callback errors without completing the request as success', async () => {
        let openedUrl: string | null = null;
        const simulator = new BrowserGeetestSimulator({
            openUrl: (url) => {
                openedUrl = url;
            },
            timeoutMs: 5_000,
        });

        const pending = simulator.resolve(
            '/pictures/initial.jpg',
            async () => ok('/pictures/next.jpg'),
            async () => err(new GtDefaultError('validate failed')),
        );
        const url = await waitForUrl(() => openedUrl);
        const response = await fetch(endpointUrl(url, endpoints.submit), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ points: [[0.25, 0.5]] }),
        });

        expect(response.status).toBe(400);
        await fetch(endpointUrl(url, endpoints.cancel), { method: 'POST' });
        const result = await pending;
        expect(result.isErr()).toBe(true);
    });
});
