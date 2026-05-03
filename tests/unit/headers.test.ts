import { describe, expect, test } from 'vitest';

import { apiHeaders, documentHeaders } from '../../src/headers.js';

describe('headers helpers', () => {
    test('apiHeaders uses Bilibili defaults', () => {
        const headers = apiHeaders();

        expect(headers.accept).toBe('*/*');
        expect(headers.origin).toBe('https://www.bilibili.com');
        expect(headers['accept-language']).toBe('en-GB,en;q=0.9');
        expect(headers['user-agent']).toContain('Mozilla/5.0');
    });

    test('apiHeaders applies overrides', () => {
        const headers = apiHeaders({
            acceptLanguage: 'zh-CN,zh;q=0.9',
            origin: 'https://space.bilibili.com',
            referer: 'https://space.bilibili.com/2',
        });

        expect(headers['accept-language']).toBe('zh-CN,zh;q=0.9');
        expect(headers.origin).toBe('https://space.bilibili.com');
        expect(headers.referer).toBe('https://space.bilibili.com/2');
    });

    test('documentHeaders are configured for top-level navigation', () => {
        const headers = documentHeaders();

        expect(headers['sec-fetch-dest']).toBe('document');
        expect(headers['sec-fetch-mode']).toBe('navigate');
        expect(headers['sec-fetch-site']).toBe('none');
        expect(headers['upgrade-insecure-requests']).toBe('1');
    });
});
