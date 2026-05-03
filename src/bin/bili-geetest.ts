#!/usr/bin/env node
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cac } from 'cac';

import { BrowserGeetestSimulator, type GeetestLogger } from '../geetest/simulator/index.js';
import { Geetest } from '../geetest/geetest.js';

export type BiliGeetestCliOptions = {
    gt: string;
    challenge: string;
    json: boolean;
    timeoutMs: number;
    noOpen: boolean;
};

const optionValueNames = new Set(['--gt', '--challenge', '--timeout-ms']);
const booleanOptionNames = new Set(['--json', '--no-open']);

function readRawOptionValue(argv: string[], name: string): string | undefined {
    const index = argv.indexOf(name);
    if (index === -1) {
        return undefined;
    }

    const value = argv[index + 1];
    if (!value || value.startsWith('--')) {
        throw new Error(`Missing value for ${name}.`);
    }

    return value;
}

function validateKnownOptions(argv: string[]): void {
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index]!;
        if (optionValueNames.has(arg)) {
            readRawOptionValue(argv, arg);
            index += 1;
            continue;
        }

        if (booleanOptionNames.has(arg)) {
            continue;
        }

        throw new Error(`Unknown argument: ${arg}.`);
    }
}

export function parseBiliGeetestCliArgs(argv: string[]): BiliGeetestCliOptions {
    validateKnownOptions(argv);

    const cli = cac('bili-geetest')
        .option('--gt <gt>', 'Geetest gt value')
        .option('--challenge <challenge>', 'Geetest challenge value')
        .option('--json', 'Output validate and seccode as JSON')
        .option('--timeout-ms <ms>', 'Browser input timeout in milliseconds')
        .option('--no-open', 'Do not open the browser automatically');

    const parsed = cli.parse(['node', 'bili-geetest', ...argv], { run: false }).options;
    const gt = readRawOptionValue(argv, '--gt') ?? '';
    const challenge = readRawOptionValue(argv, '--challenge') ?? '';
    const json = parsed.json === true;
    const rawTimeoutMs = readRawOptionValue(argv, '--timeout-ms');
    const timeoutMs = rawTimeoutMs === undefined ? 300_000 : Number(rawTimeoutMs);

    if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
        throw new Error('--timeout-ms must be a positive integer.');
    }

    if (!gt) {
        throw new Error('Missing required --gt value.');
    }
    if (!challenge) {
        throw new Error('Missing required --challenge value.');
    }

    return {
        gt,
        challenge,
        json,
        timeoutMs,
        noOpen: parsed.open === false,
    };
}

export function formatBiliGeetestCliResult(validate: string, json: boolean): string {
    if (json) {
        return JSON.stringify({
            validate,
            seccode: `${validate}|jordan`,
        });
    }

    return validate;
}

function createCliLogger(io: Pick<NodeJS.Process, 'stderr'>): GeetestLogger {
    const write = (message: string, meta?: Record<string, unknown>): void => {
        const fields = meta && Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
        io.stderr.write(`[geetest] ${message}${fields}\n`);
    };

    return {
        info: write,
        warn: write,
        error: write,
    };
}

export async function runBiliGeetestCli(
    argv: string[],
    io: Pick<NodeJS.Process, 'stdout' | 'stderr'> = process,
): Promise<number> {
    try {
        const options = parseBiliGeetestCliArgs(argv);
        const logger = createCliLogger(io);
        const result = await new Geetest({
            simulator: new BrowserGeetestSimulator({
                noOpen: options.noOpen,
                timeoutMs: options.timeoutMs,
                logger,
            }),
            logger,
        }).process(options.gt, options.challenge);

        if (result.isErr()) {
            io.stderr.write(`${result.error.message}\n`);
            return 1;
        }

        io.stdout.write(`${formatBiliGeetestCliResult(result.value, options.json)}\n`);
        return 0;
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        io.stderr.write(`${message}\n`);
        return 1;
    }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath && fileURLToPath(import.meta.url) === invokedPath) {
    process.exitCode = await runBiliGeetestCli(process.argv.slice(2));
}
