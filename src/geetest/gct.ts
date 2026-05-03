import { err, ok } from 'neverthrow';
import { z } from 'zod';

import { GtZodValidationError, type GtResult } from './error.js';

const GctResultSchema = z.record(z.string(), z.string());

export function buildGctFromScript(gctScript: string): GtResult<Record<string, string>> {
    const executor = new Function(`
        const exports = {};
        const module = { exports };
        ${gctScript}
        const _ = { lang: 'zn', ep: {} };
        const a = module.exports(_);
        if (!a.lang) {
            return {};
        }

        const key = (() => {
            for (const t in _) {
                if (t !== 'ep' && t !== 'lang') {
                    return t;
                }
            }
            return '';
        })();

        const l = ((e, t, n) => {
            const r = new e.gg.f(t, n);
            const i = ['n', 's', 'e', 'es', 'en', 'w', 'wn', 'ws'];
            const s = i.length - 2;
            for (let o = 0; o < n.length; o += 1) {
                let _;
                const a = Math.abs(n.charCodeAt(o) - 70).toString()[1];
                _ = s < a ? e.gg[i[1 + s]](r) : e.gg[i[a]](r);
                const c = Math.abs(n.charCodeAt(o) - 70).toString()[0];
                for (let l = 0; l < c; l += 1) {
                    _.cc();
                }
            }
            return r.random.join('').slice(0, 10);
        })(a, _, key);

        return { [key]: l };
    `);
    const result = executor();
    const parsed = GctResultSchema.safeParse(result);

    if (!parsed.success) {
        return err(new GtZodValidationError(result, parsed.error));
    }

    return ok(parsed.data);
}
