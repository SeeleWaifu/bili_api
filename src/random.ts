import { randomBytes, randomInt as cryptoRandomInt } from 'node:crypto';

const RANDOM_FLOAT_BYTES = 6;
const RANDOM_FLOAT_SCALE = 2 ** (RANDOM_FLOAT_BYTES * 8);

export function randomIntInclusive(min: number, max: number): number {
    return cryptoRandomInt(min, max + 1);
}

export function randomFloat(min: number, max: number): number {
    const randomValue = randomBytes(RANDOM_FLOAT_BYTES).readUIntBE(0, RANDOM_FLOAT_BYTES);
    return min + (randomValue / RANDOM_FLOAT_SCALE) * (max - min);
}

export function randomUpperHex(length: number): string {
    return randomBytes(Math.ceil(length / 2))
        .toString('hex')
        .slice(0, length)
        .toUpperCase();
}
