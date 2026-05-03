import { describe, expect, test } from 'vitest';

import { formatBiliGeetestCliResult, parseBiliGeetestCliArgs } from '../../src/bin/bili-geetest.js';

describe('bili-geetest CLI helpers', () => {
    test('parses required Geetest arguments', () => {
        expect(
            parseBiliGeetestCliArgs(['--gt', 'gt-value', '--challenge', 'challenge-value']),
        ).toEqual({
            gt: 'gt-value',
            challenge: 'challenge-value',
            json: false,
            timeoutMs: 300_000,
            noOpen: false,
        });
    });

    test('parses json, timeout, and no-open options', () => {
        expect(
            parseBiliGeetestCliArgs([
                '--gt',
                'gt-value',
                '--challenge',
                'challenge-value',
                '--json',
                '--timeout-ms',
                '1000',
                '--no-open',
            ]),
        ).toEqual({
            gt: 'gt-value',
            challenge: 'challenge-value',
            json: true,
            timeoutMs: 1_000,
            noOpen: true,
        });
    });

    test('rejects missing gt or challenge', () => {
        expect(() => parseBiliGeetestCliArgs(['--challenge', 'challenge-value'])).toThrow(
            'Missing required --gt value.',
        );
        expect(() => parseBiliGeetestCliArgs(['--gt', 'gt-value'])).toThrow(
            'Missing required --challenge value.',
        );
    });

    test('rejects missing values, unknown arguments, and invalid timeout', () => {
        expect(() => parseBiliGeetestCliArgs(['--gt', '--challenge', 'challenge-value'])).toThrow(
            'Missing value for --gt.',
        );
        expect(() =>
            parseBiliGeetestCliArgs([
                '--gt',
                'gt-value',
                '--challenge',
                'challenge-value',
                '--unknown',
            ]),
        ).toThrow('Unknown argument: --unknown.');
        expect(() =>
            parseBiliGeetestCliArgs([
                '--gt',
                'gt-value',
                '--challenge',
                'challenge-value',
                '--timeout-ms',
                '0',
            ]),
        ).toThrow('--timeout-ms must be a positive integer.');
    });

    test('formats plain and JSON output', () => {
        expect(formatBiliGeetestCliResult('validate-token', false)).toBe('validate-token');
        expect(JSON.parse(formatBiliGeetestCliResult('validate-token', true))).toEqual({
            validate: 'validate-token',
            seccode: 'validate-token|jordan',
        });
    });
});
