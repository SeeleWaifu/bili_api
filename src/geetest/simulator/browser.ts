import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { err } from 'neverthrow';
import { z } from 'zod';

import type { GeetestClickPosition } from '../click.js';
import { GtDefaultError, type GtResult } from '../error.js';
import type {
    BrowserGeetestSimulatorOpenUrl,
    BrowserGeetestSimulatorOptions,
    BrowserGeetestUiRouteTable,
    GeetestLogger,
    GeetestSimulator,
} from './types.js';

type BrowserGeetestUiResponse = {
    statusCode: number;
    headers: Record<string, string | number>;
    payload: unknown;
};

type BrowserGeetestUiStaticResource = {
    contentType: string;
    path: string;
    encoding?: BufferEncoding;
};

const browserGeetestUiStaticResources = {
    page: {
        contentType: 'text/html; charset=utf-8',
        path: './ui/ui.html',
        encoding: 'utf8',
    },
    style: {
        contentType: 'text/css; charset=utf-8',
        path: './ui/style_https.1.5.8.css',
        encoding: 'utf8',
    },
    script: {
        contentType: 'application/javascript; charset=utf-8',
        path: './ui/client.js',
        encoding: 'utf8',
    },
    sprite: {
        contentType: 'image/png',
        path: './ui/sprite2x.1.5.4.png',
    },
} satisfies Record<string, BrowserGeetestUiStaticResource>;

const browserGeetestClickPositionSchema = z.tuple([
    z.number().min(0).max(1),
    z.number().min(0).max(1),
]);

const browserGeetestSubmitPayloadSchema = z
    .union([
        z.array(browserGeetestClickPositionSchema),
        z.object({ points: z.array(browserGeetestClickPositionSchema) }),
    ])
    .transform((payload) => (Array.isArray(payload) ? payload : payload.points));

const browserGeetestProgressPayloadSchema = z.discriminatedUnion('type', [
    z.object({ type: z.literal('ready') }),
    z.object({
        type: z.literal('point_add'),
        point: browserGeetestClickPositionSchema,
        count: z.number().int().nonnegative(),
    }),
    z.object({
        type: z.literal('point_remove'),
        point: browserGeetestClickPositionSchema,
        count: z.number().int().nonnegative(),
    }),
]);

type BrowserGeetestPendingResult = {
    promise: Promise<GtResult<string>>;
    resolve: (result: GtResult<string>) => void;
};

type BrowserGeetestBackendSession = {
    url: string;
    close: () => Promise<void>;
};

type BrowserGeetestNodeBackendOptions = {
    initialPic: string;
    token: string;
    logger: GeetestLogger;
    refreshCallback: () => Promise<GtResult<string>>;
    validateCallback: (pic: string, pos: GeetestClickPosition[]) => Promise<GtResult<string>>;
    settle: (result: GtResult<string>) => void;
};

async function defaultOpenUrl(url: string): Promise<void> {
    const platform = process.platform;

    const [command, args] = (() => {
        switch (platform) {
            case 'darwin':
                return ['open', [url]];
            case 'win32':
                return ['cmd', ['/c', 'start', '""', url]];
            default:
                return ['xdg-open', [url]];
        }
    })();

    return new Promise<void>((resolve, reject) => {
        const child = spawn(command, args, {
            stdio: 'ignore',
        });

        child.once('error', reject);
        child.once('close', (code) => {
            if (code === 0) {
                resolve();
                return;
            }

            reject(new Error(`${command} exited with code ${code ?? 'unknown'}.`));
        });
    });
}

function readStaticResource(resource: BrowserGeetestUiStaticResource): string | Buffer {
    const name = resource.path.split('/').at(-1) ?? resource.path;
    try {
        return readFileSync(new URL(resource.path, import.meta.url), resource.encoding);
    } catch (error) {
        throw new Error(
            `Missing browser Geetest UI resource: ${name}. Run pnpm build to copy UI assets before using the built package.`,
            { cause: error },
        );
    }
}

export class BrowserGeetestSimulator implements GeetestSimulator {
    readonly timeoutMs: number;
    readonly noOpen: boolean;
    readonly openUrl: BrowserGeetestSimulatorOpenUrl;
    readonly logger: GeetestLogger;

    constructor(options: BrowserGeetestSimulatorOptions = {}) {
        this.timeoutMs = options.timeoutMs ?? 300_000;
        this.noOpen = options.noOpen ?? false;
        this.openUrl = options.openUrl ?? defaultOpenUrl;
        this.logger = options.logger ?? {};
    }

    async resolve(
        pic: string,
        refreshCallback: () => Promise<GtResult<string>>,
        validateCallback: (pic: string, pos: GeetestClickPosition[]) => Promise<GtResult<string>>,
    ): Promise<GtResult<string>> {
        const token = randomUUID();
        const pending = createPendingResult();
        const backend = new BrowserGeetestNodeBackend({
            initialPic: pic,
            token,
            logger: this.logger,
            refreshCallback,
            validateCallback,
            settle: pending.resolve,
        });

        let session: BrowserGeetestBackendSession | null = null;
        const timeout = setTimeout(() => {
            pending.resolve(
                err(
                    new GtDefaultError(
                        `Timed out waiting for Geetest input after ${this.timeoutMs}ms.`,
                    ),
                ),
            );
        }, this.timeoutMs);

        try {
            session = await backend.start();
            this.log('info', 'Local browser Geetest server is listening.', {
                url: session.url,
                timeoutMs: this.timeoutMs,
            });

            if (this.noOpen) {
                this.log('warn', `Open this Geetest URL in a browser: ${session.url}`, {
                    url: session.url,
                });
            } else {
                try {
                    this.log('info', 'Opening browser for Geetest input.', { url: session.url });
                    await this.openUrl(session.url);
                } catch {
                    this.log(
                        'warn',
                        `Failed to open browser. Open this Geetest URL manually: ${session.url}`,
                        {
                            url: session.url,
                        },
                    );
                }
            }

            return await pending.promise;
        } catch (error) {
            return err(new GtDefaultError(error instanceof Error ? error : String(error)));
        } finally {
            clearTimeout(timeout);
            await session?.close();
        }
    }

    private log(level: keyof GeetestLogger, message: string, meta?: Record<string, unknown>): void {
        this.logger[level]?.(message, meta);
    }
}

class BrowserGeetestNodeBackend {
    readonly routes: BrowserGeetestUiRouteTable = {
        GET: {
            '/': this.staticResource.bind(this, browserGeetestUiStaticResources.page, true),
            '/style.css': this.staticResource.bind(
                this,
                browserGeetestUiStaticResources.style,
                false,
            ),
            '/client.js': this.staticResource.bind(
                this,
                browserGeetestUiStaticResources.script,
                false,
            ),
            '/sprite2x.1.5.4.png': this.staticResource.bind(
                this,
                browserGeetestUiStaticResources.sprite,
                false,
            ),
        },
        POST: {
            '/progress': this.progress.bind(this),
            '/refresh': this.refresh.bind(this),
            '/submit': this.submit.bind(this),
            '/cancel': this.cancel.bind(this),
        },
    };

    private readonly host = '127.0.0.1';
    private currentPic: string;

    constructor(private readonly options: BrowserGeetestNodeBackendOptions) {
        this.currentPic = options.initialPic;
    }

    async start(): Promise<BrowserGeetestBackendSession> {
        const server = createServer((request, response) => {
            void this.handleNodeRequest(request, response);
        });

        await new Promise<void>((resolve, reject) => {
            const handleListening = (): void => {
                server.off('error', handleError);
                resolve();
            };
            const handleError = (error: Error): void => {
                server.off('listening', handleListening);
                reject(error);
            };

            server.once('listening', handleListening);
            server.once('error', handleError);
            server.listen(0, this.host);
        });

        const address = server.address();
        if (address === null || typeof address === 'string') {
            await new Promise<void>((resolve) => server.close(() => resolve()));
            throw new Error('Failed to start browser Geetest server.');
        }

        return {
            url: this.createPageUrl(address.port),
            close: async () => {
                await new Promise<void>((resolve) => server.close(() => resolve()));
            },
        };
    }

    private createPageUrl(port: number): string {
        const url = new URL(`http://${this.host}:${port}/`);
        url.searchParams.set('token', this.options.token);
        url.searchParams.set('pic', this.currentPic);
        return url.toString();
    }

    private async handleNodeRequest(
        nodeRequest: IncomingMessage,
        nodeResponse: ServerResponse,
    ): Promise<void> {
        try {
            const response = await this.dispatch(nodeRequest);
            this.writeResponse(nodeResponse, response);
        } catch (error) {
            this.options.logger.warn?.('Browser Geetest request failed.', {
                error: error instanceof Error ? error.message : String(error),
            });

            if (!nodeResponse.headersSent) {
                this.writeResponse(
                    nodeResponse,
                    this.json(500, {
                        ok: false,
                        error: error instanceof Error ? error.message : String(error),
                    }),
                );
                return;
            }

            nodeResponse.destroy(error instanceof Error ? error : new Error(String(error)));
        }
    }

    private async dispatch(nodeRequest: IncomingMessage): Promise<BrowserGeetestUiResponse> {
        const method = nodeRequest.method?.toUpperCase() ?? '';
        const url = new URL(nodeRequest.url ?? '/', `http://${this.host}`);
        const path = url.pathname;

        switch (method) {
            case 'GET':
                return (
                    (await this.routes.GET[path as keyof BrowserGeetestUiRouteTable['GET']]?.(
                        url.searchParams,
                    )) ?? this.json(404, { ok: false, error: 'not found' })
                );
            case 'POST':
                return (
                    (await this.routes.POST[path as keyof BrowserGeetestUiRouteTable['POST']]?.(
                        url.searchParams,
                        await this.readPayload(nodeRequest),
                    )) ?? this.json(404, { ok: false, error: 'not found' })
                );
            default:
                return this.json(404, { ok: false, error: 'not found' });
        }
    }

    private staticResource(
        resource: BrowserGeetestUiStaticResource,
        requiresToken: boolean,
        searchParams: URLSearchParams,
    ): BrowserGeetestUiResponse {
        if (requiresToken) {
            const tokenError = this.checkToken(searchParams);
            if (tokenError) {
                return tokenError;
            }
        }

        return this.resource(resource.contentType, readStaticResource(resource));
    }

    private async progress(
        searchParams: URLSearchParams,
        payload: unknown,
    ): Promise<BrowserGeetestUiResponse> {
        const tokenError = this.checkToken(searchParams);
        if (tokenError) {
            return tokenError;
        }

        try {
            const event = browserGeetestProgressPayloadSchema.parse(payload);
            this.options.logger.debug?.('Browser Geetest progress.', { event });
            return this.json(200, { ok: true });
        } catch (error) {
            return this.json(400, {
                ok: false,
                error: error instanceof Error ? error.message : 'invalid request',
            });
        }
    }

    private async refresh(searchParams: URLSearchParams): Promise<BrowserGeetestUiResponse> {
        const tokenError = this.checkToken(searchParams);
        if (tokenError) {
            return tokenError;
        }

        const refreshed = await this.options.refreshCallback();
        if (refreshed.isErr()) {
            return this.json(500, { ok: false, error: refreshed.error.message });
        }

        this.currentPic = refreshed.value;
        this.options.logger.info?.('Browser Geetest simulator refreshed picture.', {
            pic: this.currentPic,
        });
        return this.json(200, { ok: true, pic: refreshed.value });
    }

    private async submit(
        searchParams: URLSearchParams,
        payload: unknown,
    ): Promise<BrowserGeetestUiResponse> {
        const tokenError = this.checkToken(searchParams);
        if (tokenError) {
            return tokenError;
        }

        let positions: GeetestClickPosition[];
        try {
            positions = browserGeetestSubmitPayloadSchema.parse(payload);
        } catch (error) {
            return this.json(400, {
                ok: false,
                error: error instanceof Error ? error.message : 'invalid request',
            });
        }

        this.options.logger.info?.('Browser Geetest simulator received click positions.', {
            pic: this.currentPic,
            positions,
        });
        const result = await this.options.validateCallback(this.currentPic, positions);
        if (result.isErr()) {
            return this.json(400, { ok: false, error: result.error.message });
        }

        this.options.settle(result);
        return this.json(200, { ok: true, validate: result.value });
    }

    private async cancel(searchParams: URLSearchParams): Promise<BrowserGeetestUiResponse> {
        const tokenError = this.checkToken(searchParams);
        if (tokenError) {
            return tokenError;
        }

        this.options.settle(err(new GtDefaultError('Browser Geetest input cancelled.')));
        return this.json(200, { ok: true });
    }

    private checkToken(searchParams: URLSearchParams): BrowserGeetestUiResponse | null {
        return searchParams.get('token') === this.options.token
            ? null
            : this.json(403, { ok: false, error: 'invalid token' });
    }

    private resource(contentType: string, payload: string | Uint8Array): BrowserGeetestUiResponse {
        const contentLength =
            typeof payload === 'string' ? Buffer.byteLength(payload, 'utf8') : payload.byteLength;

        return {
            statusCode: 200,
            headers: {
                'Content-Type': contentType,
                'Content-Length': contentLength,
                'Cache-Control': 'no-store',
            },
            payload,
        };
    }

    private json(statusCode: number, payload: unknown): BrowserGeetestUiResponse {
        const serialized = JSON.stringify(payload);
        return {
            statusCode,
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Length': Buffer.byteLength(serialized, 'utf8'),
                'Cache-Control': 'no-store',
            },
            payload: serialized,
        };
    }

    private async readPayload(request: IncomingMessage): Promise<unknown> {
        const chunks: Buffer[] = [];
        for await (const chunk of request) {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
        }

        const body = Buffer.concat(chunks).toString('utf8');
        if (!body) {
            return null;
        }

        return JSON.parse(body);
    }

    private writeResponse(
        response: ServerResponse,
        browserResponse: BrowserGeetestUiResponse,
    ): void {
        response.writeHead(browserResponse.statusCode, browserResponse.headers);
        if (
            typeof browserResponse.payload === 'string' ||
            browserResponse.payload instanceof Uint8Array
        ) {
            response.end(browserResponse.payload);
            return;
        }

        response.end(JSON.stringify(browserResponse.payload));
    }
}

function createPendingResult(): BrowserGeetestPendingResult {
    let settled = false;
    let resolvePromise!: (result: GtResult<string>) => void;
    const promise = new Promise<GtResult<string>>((resolve) => {
        resolvePromise = resolve;
    });

    return {
        promise,
        resolve: (result) => {
            if (!settled) {
                settled = true;
                resolvePromise(result);
            }
        },
    };
}
