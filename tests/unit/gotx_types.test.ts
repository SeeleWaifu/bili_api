import path from 'node:path';
import * as ts from 'typescript';
import { describe, test } from 'vitest';

function compileTypeAssertions(source: string): void {
    const root = process.cwd();
    const fileName = path.join(root, '__gotx_type_assertions__.ts');
    const configPath = ts.findConfigFile(root, ts.sys.fileExists, 'tsconfig.json');

    if (!configPath) {
        throw new Error('tsconfig.json not found');
    }

    const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
    const parsedConfig = ts.parseJsonConfigFileContent(configFile.config, ts.sys, root, {
        noEmit: true,
        rootDir: root,
    });
    const options = {
        ...parsedConfig.options,
        noEmit: true,
        rootDir: root,
    };

    const host = ts.createCompilerHost(options);
    const readFile = host.readFile.bind(host);
    const fileExists = host.fileExists.bind(host);

    host.fileExists = (name) => path.resolve(name) === fileName || fileExists(name);
    host.readFile = (name) => (path.resolve(name) === fileName ? source : readFile(name));

    const program = ts.createProgram([...parsedConfig.fileNames, fileName], options, host);
    const diagnostics = ts.getPreEmitDiagnostics(program);

    if (diagnostics.length > 0) {
        throw new Error(
            ts.formatDiagnosticsWithColorAndContext(diagnostics, {
                getCanonicalFileName: (name) => name,
                getCurrentDirectory: () => root,
                getNewLine: () => '\n',
            }),
        );
    }
}

describe('GotX type constraints', () => {
    test('preserves extension order and rejects missing dependencies', () => {
        compileTypeAssertions(`
import { got, type Got } from 'got';
import { CookieManager } from './src/cookie.js';
import { createCookieGot, type CookieGot } from './src/login.js';
import { createRiskCookieGot } from './src/risk.js';
import { createGaiaVtokenGot, type GaiaVtokenGot } from './src/gaia_vtoken.js';
import { createImgSignGot, type ImgSignGot } from './src/img_sign.js';
import { createWbiSignGot, type WbiSignGot } from './src/wbi_sign.js';
import { requestRelations } from './src/relation.js';
import { requestAllComments } from './src/comment.js';
import { requestUserInfo, requestUserInfos } from './src/user_info.js';
import { type GotX, type RequireGotOrder } from './src/types.js';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2)
    ? true
    : false;
type Expect<T extends true> = T;

declare const wrongOrder: GotX<[WbiSignGot, CookieGot]>;
declare const missingWbi: GotX<[CookieGot]>;
declare const noCookie: GotX<[ImgSignGot, WbiSignGot]>;
declare const missingImg: GotX<[CookieGot, WbiSignGot]>;
declare const imgAfterWbi: GotX<[CookieGot, WbiSignGot, ImgSignGot]>;
declare const imgBeforeCookie: GotX<[ImgSignGot, CookieGot, WbiSignGot]>;

function checkRequiredInterfaces<GS extends [CookieGot, ...CookieGot[]]>(
    client: GotX<GS> & RequireGotOrder<GS, [CookieGot]>,
) {
    client.getCookieManager();
}

async function check(base: Got) {
    const cookieOnly = await createCookieGot(new CookieManager(), base);
    type CookieOnly = Expect<Equal<typeof cookieOnly, GotX<[CookieGot]>>>;
    checkRequiredInterfaces(cookieOnly);

    const riskCookieOnly = await createRiskCookieGot(new CookieManager(), base);
    type RiskCookieOnly = Expect<Equal<typeof riskCookieOnly, GotX<[CookieGot]>>>;
    checkRequiredInterfaces(riskCookieOnly);

    const imgOnly = createImgSignGot(base);
    type ImgOnly = Expect<Equal<typeof imgOnly, GotX<[ImgSignGot]>>>;

    const cookieThenWbi = await createWbiSignGot(cookieOnly);
    type CookieThenWbi = Expect<Equal<typeof cookieThenWbi, GotX<[CookieGot, WbiSignGot]>>>;

    const cookieThenGaia = createGaiaVtokenGot(cookieOnly);
    type CookieThenGaia = Expect<Equal<typeof cookieThenGaia, GotX<[CookieGot, GaiaVtokenGot]>>>;
    await cookieThenGaia.setGaiaVtoken('grisk-id');
    cookieThenGaia.getGaiaVtoken();
    await cookieThenGaia.clearGaiaVtoken();

    const cookieThenImg = createImgSignGot(cookieOnly);
    const cookieImgWbi = await createWbiSignGot(cookieThenImg);
    type CookieImgWbi = Expect<Equal<typeof cookieImgWbi, GotX<[CookieGot, ImgSignGot, WbiSignGot]>>>;

    const cookieGaiaImg = createImgSignGot(cookieThenGaia);
    const cookieGaiaImgWbi = await createWbiSignGot(cookieGaiaImg);
    type CookieGaiaImgWbi = Expect<
        Equal<typeof cookieGaiaImgWbi, GotX<[CookieGot, GaiaVtokenGot, ImgSignGot, WbiSignGot]>>
    >;

    requestRelations(cookieThenWbi, '1');
    requestRelations(cookieImgWbi, '1');
    requestRelations(cookieGaiaImgWbi, '1');
    requestAllComments(cookieThenWbi, '1', '1');
    requestAllComments(cookieImgWbi, '1', '1');
    requestAllComments(cookieGaiaImgWbi, '1', '1');
    requestUserInfos(cookieOnly, ['1']);
    requestUserInfos(cookieThenWbi, ['1']);
    requestUserInfos(cookieImgWbi, ['1']);
    requestUserInfos(cookieGaiaImgWbi, ['1']);
    requestUserInfo(cookieImgWbi, '1');
    requestUserInfo(cookieGaiaImgWbi, '1');

    // @ts-expect-error Gaia VToken creation needs CookieGot somewhere before it.
    createGaiaVtokenGot(imgOnly);
    // @ts-expect-error WBI creation needs CookieGot somewhere before it.
    await createWbiSignGot(imgOnly);
    // @ts-expect-error relation APIs need CookieGot before WbiSignGot.
    requestRelations(wrongOrder, '1');
    // @ts-expect-error relation APIs need WbiSignGot.
    requestRelations(missingWbi, '1');
    // @ts-expect-error relation APIs need CookieGot before WbiSignGot.
    requestRelations(noCookie, '1');
    // @ts-expect-error batch user info APIs need CookieGot.
    requestUserInfos(noCookie, ['1']);
    // @ts-expect-error user info APIs need CookieGot, ImgSignGot, WbiSignGot in order.
    requestUserInfo(missingImg, '1');
    // @ts-expect-error user info APIs need ImgSignGot before WbiSignGot.
    requestUserInfo(imgAfterWbi, '1');
    // @ts-expect-error user info APIs need CookieGot before ImgSignGot.
    requestUserInfo(imgBeforeCookie, '1');
}

void check(got);
`);
    });
});
