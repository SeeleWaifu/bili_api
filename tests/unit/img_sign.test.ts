import { type Got } from 'got';
import { describe, expect, test, vi } from 'vitest';

import { createImgSignGot, imgSign, ImgSigner } from '../../src/img_sign.js';

describe('img_sign', () => {
    test('imgSign returns JSON-serializable sign values', () => {
        const result = imgSign(new ImgSigner());

        expect(() => JSON.parse(result.dm_img_list)).not.toThrow();
        expect(() => JSON.parse(result.dm_img_inter)).not.toThrow();
        expect(result.dm_img_str.length).toBeGreaterThan(0);
        expect(result.dm_cover_img_str.length).toBeGreaterThan(0);
    });

    test('createImgSignGot adds image-sign params via beforeRequest hook', () => {
        const client = {
            extend: vi.fn((options: unknown) => ({ __extendOptions: options })),
        } as unknown as Got;

        const gotWithImgSign = createImgSignGot(client) as unknown as {
            __extendOptions: {
                hooks: {
                    beforeRequest: Array<(options: { searchParams?: URLSearchParams }) => void>;
                };
            };
            getImgSigner(): ImgSigner;
        };
        const params = new URLSearchParams([['foo', 'bar']]);

        gotWithImgSign.__extendOptions.hooks.beforeRequest[0]!({
            searchParams: params,
        });

        expect(params.get('foo')).toBe('bar');
        expect(params.get('dm_img_list')).toBeTypeOf('string');
        expect(params.get('dm_img_str')).toBeTypeOf('string');
        expect(params.get('dm_cover_img_str')).toBeTypeOf('string');
        expect(params.get('dm_img_inter')).toBeTypeOf('string');
        expect(gotWithImgSign.getImgSigner()).toBeInstanceOf(ImgSigner);
    });
});
