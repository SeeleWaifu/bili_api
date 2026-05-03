import type { CursorPosition } from './mouse_utility.js';

export type RelativeMotionEventType = 'move' | 'down' | 'up' | 'scroll';
export type RelativePassiveEventType = 'blur' | 'focus' | 'unload';
export type RelativeEventType = RelativeMotionEventType | RelativePassiveEventType | 'unknown';
export type AbsoluteEvent = [RelativeEventType, CursorPosition, number];
export type RelativeEvent =
    | [RelativeMotionEventType | 'unknown', [number, number], number]
    | [RelativePassiveEventType, number];

const motionTypes = new Set<RelativeMotionEventType>(['down', 'move', 'up', 'scroll']);
const passiveTypes = new Set<RelativePassiveEventType>(['blur', 'focus', 'unload']);

export function toRelativeEvents(events: AbsoluteEvent[], limit = 300): RelativeEvent[] {
    const result: RelativeEvent[] = [];
    let lastX = 0;
    let lastY = 0;
    let lastTime: number | null = null;

    for (const [eventType, [x, y], time] of events.slice(-limit)) {
        if (motionTypes.has(eventType as RelativeMotionEventType)) {
            const deltaX = x - lastX;
            const deltaY = y - lastY;
            const deltaTime = lastTime === null ? 0 : time - lastTime;

            result.push([eventType as RelativeMotionEventType, [deltaX, deltaY], deltaTime]);
            lastX = x;
            lastY = y;
            lastTime = time;
            continue;
        }

        if (passiveTypes.has(eventType as RelativePassiveEventType)) {
            const deltaTime = lastTime === null ? 0 : time - lastTime;

            result.push([eventType as RelativePassiveEventType, deltaTime]);
            lastTime = time;
            continue;
        }

        result.push([eventType as RelativeMotionEventType | 'unknown', [x, y], time]);
    }

    return result;
}

export class GeetestMouseEventCodec {
    private static toBinary(value: number, bits: number): string {
        return (value & ((1 << bits) - 1)).toString(2).padStart(bits, '0');
    }

    static encodeTypes(types: RelativeEventType[]): string {
        const eventMap: Record<RelativeEventType, number> = {
            move: 0,
            down: 1,
            up: 2,
            scroll: 3,
            focus: 4,
            blur: 5,
            unload: 6,
            unknown: 7,
        };

        const encoded: number[] = [];
        let index = 0;

        while (index < types.length) {
            const currentType = types[index]!;
            let repeat = 0;

            while (
                repeat < 16 &&
                index + repeat + 1 < types.length &&
                types[index + repeat + 1] === currentType
            ) {
                repeat += 1;
            }

            const eventCode = eventMap[currentType] ?? 7;

            if (repeat === 0) {
                encoded.push(eventCode);
            } else {
                encoded.push(8 | eventCode);
                encoded.push(repeat - 1);
            }

            index += repeat + 1;
        }

        return (
            GeetestMouseEventCodec.toBinary(0x8000 | types.length, 16) +
            encoded.map((item) => GeetestMouseEventCodec.toBinary(item, 4)).join('')
        );
    }

    static compressRelativeValues(data: number[]): number[] {
        const normalized = data.map((value) =>
            value > 32767 ? 32767 : value < -32767 ? -32767 : value,
        );
        const result: number[] = [];
        let index = 0;

        while (index < normalized.length) {
            const current = normalized[index]!;
            const absolute = Math.abs(current);
            let repeat = 1;

            while (
                index + repeat < normalized.length &&
                normalized[index + repeat] === current &&
                absolute <= 127 &&
                repeat < 127
            ) {
                repeat += 1;
            }

            if (repeat > 1) {
                result.push(
                    (current < 0 ? 0b1100000000000000 : 0b1000000000000000) |
                        (repeat << 7) |
                        absolute,
                );
            } else {
                result.push(current);
            }

            index += repeat;
        }

        return result;
    }

    static encodeNumbers(nums: number[], includeSign: boolean): string {
        const compressed = GeetestMouseEventCodec.compressRelativeValues(nums);
        const sizeBits: string[] = [];
        const valueBits: string[] = [];

        for (const num of compressed) {
            const absolute = Math.abs(num);
            let bitGroups = absolute === 0 ? 1 : Math.ceil(Math.log(absolute + 1) / Math.log(16));

            if (bitGroups === 0) {
                bitGroups = 1;
            }

            sizeBits.push(GeetestMouseEventCodec.toBinary(bitGroups - 1, 2));
            valueBits.push(GeetestMouseEventCodec.toBinary(absolute, 4 * bitGroups));
        }

        const signBits = includeSign
            ? compressed
                  .filter((num) => num !== 0 && num >> 15 !== 1)
                  .map((num) => (num < 0 ? '1' : '0'))
                  .join('')
            : '';

        return (
            GeetestMouseEventCodec.toBinary(0x8000 | compressed.length, 16) +
            sizeBits.join('') +
            valueBits.join('') +
            signBits
        );
    }

    static encodeMouseEvents(events: RelativeEvent[]): string {
        const types: RelativeEventType[] = [];
        const deltaT: number[] = [];
        const deltaX: number[] = [];
        const deltaY: number[] = [];

        for (const event of events) {
            types.push(event[0]);

            if (event.length === 2) {
                deltaT.push(event[1]);
                continue;
            }

            deltaX.push(event[1][0]);
            deltaY.push(event[1][1]);
            deltaT.push(event[2]);
        }

        let bits =
            GeetestMouseEventCodec.encodeTypes(types) +
            GeetestMouseEventCodec.encodeNumbers(deltaT, false) +
            GeetestMouseEventCodec.encodeNumbers(deltaX, true) +
            GeetestMouseEventCodec.encodeNumbers(deltaY, true);

        bits += GeetestMouseEventCodec.toBinary(0, 6 - (bits.length % 6));

        const alphabet =
            '()*,-./0123456789:?@ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz~';

        return Array.from({ length: bits.length / 6 }, (_, index) => {
            const alphabetIndex = Number.parseInt(bits.slice(index * 6, index * 6 + 6), 2);
            return alphabet[alphabetIndex]!;
        }).join('');
    }
}
