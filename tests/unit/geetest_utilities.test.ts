import { describe, expect, test } from 'vitest';

import {
    GeetestAes,
    GeetestCodec,
    GeetestMouseEventCodec,
    GeetestPanelPosition,
    GeetestRsa,
    insertChallengeSalt,
    toRelativeEvents,
} from '../../src/geetest/index.js';

const pythonVectors = {
    rsaEncryptedAesKey:
        '43f828a4d300624bb5674108f3401714ffd5d4d19dfed5791279c6b2de01eb72eb32593bbb49188b104700248998a3e75afa8cc81e60e1b1c98f73c90a257ccf2c7db5d3a3b02dfb5319b6fb76ea1e0a7577aec8352edd8e3b898c3be01cc1bfcbf5175f08c8120506a0c8109f3eff4207f3dea9443b8e941f0e821fc463bef2',
    aesCipherHex: '66fbe332fa618991f8274115a2d5509836eb6b4ccee05804ba5dbf7bf17697d1',
    codec: [
        ['', ''],
        ['00', 'AA..'],
        ['0001', 'AAE.'],
        ['616263', 'xEob'],
        [
            '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
            'AAECDBBBGBMEJAYHMBVGPCCBCSPAFTLDISWGLTTFOTc.',
        ],
    ],
    cs: [
        ['M(*((1((M((', [12, 0, 23, 0, 34], '4142', 'MA(*B((1((M(('],
        ['abcdef', [3, 0, 5, 0, 7], '000102ff', 'a\u0001\u0000b\u00ffc\u0002def'],
        ['short', [1, 0, 1, 0, 1], '7a', 'shzort'],
    ],
    mouseEvents: [
        {
            events: [['move', [1, 2], 0]],
            types: '10000000000000010000',
            encoded: 'M(-1()(M(-.((19',
        },
        {
            events: [
                ['move', [1, 2], 0],
                ['move', [1, 2], 16],
                ['down', [0, 0], 40],
                ['focus', 0],
                ['up', [0, 0], 30],
            ],
            types: '100000000000010110000000000101000010',
            encoded: 'M(C(.*M(AA9-*M)l((aM9/)(1(*p)(U-((',
        },
        {
            events: [
                ...Array.from({ length: 18 }, () => ['move', [0, 0], 0]),
                ['scroll', [-5, 127], 3],
                ['blur', 4],
                ['unknown', [40_000, -40_000], 9],
            ],
            types: '1000000000010101100011110000001101010111',
            encoded: 'M)C8(gK()5*2(,?E(,eO9)DqqU(,iO9)qLqo(',
        },
    ],
    numbers: [
        {
            nums: [0, 1, -1, 15, 16, 255, 256, 32_767, -32_767, 32_768, -32_768],
            compressed: [0, 1, -1, 15, 16, 255, 256, 32_767, -32_767, 32_767, -32_767],
            noSign: '10000000000010110000000001011011111111000000010001111100010000111111110001000000000111111111111111011111111111111101111111111111110111111111111111',
            withSign:
                '100000000000101100000000010110111111110000000100011111000100001111111100010000000001111111111111110111111111111111011111111111111101111111111111110100000101',
        },
        {
            nums: [5, 5, 5, -5, -5, -5, -5, 128, 128],
            compressed: [33_157, 49_669, 128, 128],
            noSign: '100000000000010011110101100000011000010111000010000001011000000010000000',
            withSign: '10000000000001001111010110000001100001011100001000000101100000001000000000',
        },
    ],
};

describe('Geetest utilities Python migration vectors', () => {
    test('GeetestCodec matches the Python encoder and decoder', () => {
        const codec = new GeetestCodec();

        for (const [hex, encoded] of pythonVectors.codec) {
            const bytes = Buffer.from(hex, 'hex');

            expect(codec.encode(bytes)).toBe(encoded);
            expect(Buffer.from(codec.decode(encoded)).toString('hex')).toBe(hex);
        }
    });

    test('AES-CBC and RSA helpers match the Python implementation', () => {
        const aes = new GeetestAes(Buffer.from('161ebd0b5ddbeb46'));
        const cipher = aes.encrypt(Buffer.from('{"gt":"abc","n":1}', 'utf8'));

        expect(cipher.toString('hex')).toBe(pythonVectors.aesCipherHex);
        expect(aes.decrypt(cipher).toString('utf8')).toBe('{"gt":"abc","n":1}');
        expect(new GeetestRsa().encrypt('161ebd0b5ddbeb46')).toBe(pythonVectors.rsaEncryptedAesKey);
    });

    test('cs inserts challenge salt bytes identically to Python', () => {
        for (const [encodedEvent, c, s, expected] of pythonVectors.cs) {
            expect(insertChallengeSalt(encodedEvent as string, c as number[], s as string)).toBe(
                expected,
            );
        }
    });

    test('mouse event type and full event encoders match Python vectors', () => {
        for (const { events, types, encoded } of pythonVectors.mouseEvents) {
            expect(
                GeetestMouseEventCodec.encodeTypes(events.map((event) => event[0] as never)),
            ).toBe(types);
            expect(GeetestMouseEventCodec.encodeMouseEvents(events as never)).toBe(encoded);
        }
    });

    test('mouse event numeric compression and bit encoding match Python vectors', () => {
        for (const { nums, compressed, noSign, withSign } of pythonVectors.numbers) {
            expect(GeetestMouseEventCodec.compressRelativeValues(nums)).toEqual(compressed);
            expect(GeetestMouseEventCodec.encodeNumbers(nums, false)).toBe(noSign);
            expect(GeetestMouseEventCodec.encodeNumbers(nums, true)).toBe(withSign);
        }
    });

    test('panel geometry matches the Python click position helper', () => {
        const position = new GeetestPanelPosition(1920, 1080);

        expect(position.getBigItem()).toEqual({
            left: 806.72,
            top: 383,
            width: 306.56,
            height: 306.56,
        });
        expect(position.getCommit()).toEqual({
            left: 1001.6,
            top: 698.92,
            width: 112,
            height: 38.400000000000006,
        });
    });

    test('converts absolute mouse events into Geetest relative event tuples', () => {
        expect(
            toRelativeEvents([
                ['move', [10, 20], 100],
                ['down', [10, 20], 140],
                ['focus', [10, 20], 140],
                ['up', [15, 25], 180],
            ]),
        ).toEqual([
            ['move', [10, 20], 0],
            ['down', [0, 0], 40],
            ['focus', 0],
            ['up', [5, 5], 40],
        ]);
    });
});
