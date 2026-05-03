import { afterEach, describe, expect, test, vi } from 'vitest';

import { b_lsid } from '../../src/b_lsid.js';

describe('b_lsid', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    test('generates an uppercase hex suffix derived from the current timestamp', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2024-05-18T12:30:12.345Z'));
        const result = b_lsid();

        expect(result).toMatch(/^[0-9A-F]{8}_[0-9A-F]+$/);
        expect(result.endsWith(`_${Date.now().toString(16).toUpperCase()}`)).toBe(true);
    });
});
