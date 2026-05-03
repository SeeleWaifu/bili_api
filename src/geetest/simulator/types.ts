import type { Got } from 'got';

import type { GeetestClickPosition } from '../click.js';
import type { GtResult } from '../error.js';
import type { GeetestLogger } from '../geetest.js';
import type { GeetestPictureSolver, OnnxGeetestPictureSolverOptions } from './onnx_solver.js';

export type { GeetestLogger };

export interface GeetestSimulator {
    resolve(
        pic: string,
        refreshCallback: () => Promise<GtResult<string>>,
        validateCallback: (pic: string, pos: GeetestClickPosition[]) => Promise<GtResult<string>>,
    ): Promise<GtResult<string>>;
}

export type AutoGeetestSimulatorOptions = OnnxGeetestPictureSolverOptions & {
    maxAttempts?: number;
    client?: Got;
    solver?: GeetestPictureSolver;
    fetchPicture?: (pic: string) => Promise<Buffer>;
    logger?: GeetestLogger;
};

export type BrowserGeetestSimulatorOpenUrl = (url: string) => void | Promise<void>;

export type BrowserGeetestSimulatorOptions = {
    timeoutMs?: number;
    noOpen?: boolean;
    openUrl?: BrowserGeetestSimulatorOpenUrl;
    logger?: GeetestLogger;
};

type BrowserGeetestUiResponse = {
    statusCode: number;
    headers: Record<string, string | number>;
    payload: unknown;
};

type BrowserGeetestUiGetHandler = (
    searchParams: URLSearchParams,
) => BrowserGeetestUiResponse | Promise<BrowserGeetestUiResponse>;

type BrowserGeetestUiPostHandler = (
    searchParams: URLSearchParams,
    payload: unknown,
) => BrowserGeetestUiResponse | Promise<BrowserGeetestUiResponse>;

export type BrowserGeetestUiRouteTable = {
    GET: {
        '/': BrowserGeetestUiGetHandler;
        '/style.css': BrowserGeetestUiGetHandler;
        '/client.js': BrowserGeetestUiGetHandler;
        '/sprite2x.1.5.4.png': BrowserGeetestUiGetHandler;
    };
    POST: {
        '/progress': BrowserGeetestUiPostHandler;
        '/refresh': BrowserGeetestUiPostHandler;
        '/submit': BrowserGeetestUiPostHandler;
        '/cancel': BrowserGeetestUiPostHandler;
    };
};
