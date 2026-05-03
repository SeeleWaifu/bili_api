import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export function md5Hex(value: string | Uint8Array): string {
    return createHash('md5').update(value).digest('hex');
}

export class GeetestAes {
    readonly key: Buffer;
    readonly iv: Buffer;

    constructor(key: Uint8Array, iv: Uint8Array = Buffer.from('0000000000000000')) {
        if (![16, 24, 32].includes(key.length)) {
            throw new Error('Key must be 16, 24 or 32 bytes long');
        }

        this.key = Buffer.from(key);
        this.iv = iv.length > 0 ? Buffer.from(iv) : Buffer.alloc(16, 0);
    }

    encrypt(data: Uint8Array): Buffer {
        const cipher = createCipheriv(`aes-${this.key.length * 8}-cbc`, this.key, this.iv);
        return Buffer.concat([cipher.update(data), cipher.final()]);
    }

    decrypt(ciphertext: Uint8Array): Buffer {
        const cipher = createDecipheriv(`aes-${this.key.length * 8}-cbc`, this.key, this.iv);
        return Buffer.concat([cipher.update(ciphertext), cipher.final()]);
    }
}

export class GeetestRsa {
    readonly n = BigInt(
        '0x00C1E3934D1614465B33053E7F48EE4EC87B14B95EF88947713D25EECBFF7E74C7977D02DC1D9451F79DD5D1C10C29ACB6A9B4D6FB7D0A0279B6719E1772565F09AF627715919221AEF91899CAE08C0D686D748B20A3603BE2318CA6BC2B59706592A9219D0BF05C9F65023A21D2330807252AE0066D59CEEFA5F2748EA80BAB81',
    );
    readonly e = 0x10001n;

    nextBytes(length: number): Buffer {
        const bytes: number[] = [];

        while (bytes.length < length) {
            for (const value of randomBytes(length - bytes.length)) {
                if (value !== 0x00) {
                    bytes.push(value);
                }
            }
        }

        return Buffer.from(bytes);
    }
    modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
        let result = 1n;
        let currentBase = base % modulus;
        let currentExponent = exponent;

        while (currentExponent > 0n) {
            if ((currentExponent & 1n) === 1n) {
                result = (result * currentBase) % modulus;
            }

            currentBase = (currentBase * currentBase) % modulus;
            currentExponent >>= 1n;
        }

        return result;
    }
    encrypt(plaintext: string): string {
        const data = Buffer.from(plaintext, 'latin1');
        const byteLength = Math.ceil(this.n.toString(2).length / 8);

        if (data.length > byteLength - 11) {
            throw new Error('Message too long');
        }

        const padding = Buffer.alloc(byteLength - data.length - 3, 5);
        const encodedMessage = Buffer.concat([
            Buffer.from([0x00, 0x02]),
            padding,
            Buffer.from([0x00]),
            data,
        ]);
        const plainNumber = BigInt(`0x${encodedMessage.toString('hex')}`);
        const cipherNumber = this.modPow(plainNumber, this.e, this.n);

        return cipherNumber.toString(16).padStart(byteLength * 2, '0');
    }
}

export class GeetestCodec {
    readonly alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789()';
    readonly pad = '.';
    readonly masks = [7274496, 9483264, 19220, 235];
    readonly bitLength = 24;
    readonly positionLists = this.masks.map((mask) =>
        Array.from({ length: this.bitLength }, (_, index) => this.bitLength - 1 - index).filter(
            (bitIndex) => ((mask >> bitIndex) & 1) === 1,
        ),
    );

    private pickBits(value: number, mask: number): number {
        let result = 0;
        for (let bitIndex = this.bitLength - 1; bitIndex >= 0; bitIndex -= 1) {
            if (((mask >> bitIndex) & 1) === 1) {
                result = (result << 1) | ((value >> bitIndex) & 1);
            }
        }
        return result;
    }

    encode(data: Uint8Array): string {
        const chars: string[] = [];
        let suffix = '';
        let index = 0;

        while (index < data.length) {
            const remaining = data.length - index;

            if (remaining >= 3) {
                const value = (data[index]! << 16) | (data[index + 1]! << 8) | data[index + 2]!;
                for (const mask of this.masks) {
                    const alphabetIndex = this.pickBits(value, mask);
                    chars.push(
                        alphabetIndex >= 0 && alphabetIndex < this.alphabet.length
                            ? this.alphabet[alphabetIndex]!
                            : this.pad,
                    );
                }
                index += 3;
                continue;
            }

            if (remaining === 2) {
                const value = (data[index]! << 16) | (data[index + 1]! << 8);
                for (const mask of this.masks.slice(0, 3)) {
                    const alphabetIndex = this.pickBits(value, mask);
                    chars.push(
                        alphabetIndex >= 0 && alphabetIndex < this.alphabet.length
                            ? this.alphabet[alphabetIndex]!
                            : this.pad,
                    );
                }
                suffix = this.pad;
            } else if (remaining === 1) {
                const value = data[index]! << 16;
                for (const mask of this.masks.slice(0, 2)) {
                    const alphabetIndex = this.pickBits(value, mask);
                    chars.push(
                        alphabetIndex >= 0 && alphabetIndex < this.alphabet.length
                            ? this.alphabet[alphabetIndex]!
                            : this.pad,
                    );
                }
                suffix = this.pad.repeat(2);
            }

            break;
        }

        return chars.join('') + suffix;
    }

    decode(input: string): Uint8Array {
        let normalized = input;
        if (normalized.length % 4 !== 0) {
            normalized += this.pad.repeat(4 - (normalized.length % 4));
        }

        const output: number[] = [];

        for (let offset = 0; offset < normalized.length; offset += 4) {
            const chunk = normalized.slice(offset, offset + 4);
            const indexes = chunk.split('').map((char) => this.alphabet.indexOf(char));

            let value = 0;

            indexes.forEach((alphabetIndex, index) => {
                const positions = this.positionLists[index]!;
                const bits =
                    alphabetIndex < 0
                        ? Array.from({ length: positions.length }, () => 0)
                        : Array.from(
                              { length: positions.length },
                              (_, bitIndex) =>
                                  (alphabetIndex >> (positions.length - 1 - bitIndex)) & 1,
                          );

                bits.forEach((bit, bitIndex) => {
                    if (bit === 1) {
                        value |= 1 << positions[bitIndex]!;
                    }
                });
            });

            output.push((value >> 16) & 0xff);

            if (chunk[2] !== this.pad) {
                output.push((value >> 8) & 0xff);
                if (chunk[3] !== this.pad) {
                    output.push(value & 0xff);
                }
            }
        }

        return Uint8Array.from(output);
    }
}
