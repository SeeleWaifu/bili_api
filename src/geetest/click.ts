import { randomFloat, randomIntInclusive } from '../random.js';
import { GeetestMouseEventCodec, toRelativeEvents, type AbsoluteEvent } from './events.js';
import { simulateCursorMove, type CursorPosition } from './mouse_utility.js';

export type GeetestClickPosition = [number, number];

export type ClickArea = {
    x: number;
    y: number;
    t: number;
    dt: number;
};

export type SimulatedClickCaptchaTrack = {
    encodedEvent: string;
    clickAreas: ClickArea[];
    passtime: number;
};

export type ClickCaptchaTrackOptions = {
    windowWidth?: number;
    windowHeight?: number;
    randomInt?: (low: number, high: number) => number;
    randomFloat?: (low: number, high: number) => number;
};

export class GeetestPanelPosition {
    readonly windowWidth: number;
    readonly windowHeight: number;

    readonly panelWidth = 320.0;
    readonly panelHeight = 410.0;
    readonly headerHeight = 0.15 * this.panelWidth;
    readonly itemWidthRatio = 0.958;
    readonly imageWidthRatio = 1.0;
    readonly imageHeightRatio = 1.12;
    readonly bottomPanelRatio = 0.16;

    readonly commitWidthRatio = 0.35;
    readonly commitHeightRatio = 0.75;
    readonly topRatio = 0.1;
    readonly rightRatio = 0.02;

    panelX = 0;
    panelY = 0;
    itemWidth = 0;
    itemHeight = 0;
    itemX = 0;
    itemY = 0;
    commitWidth = 0;
    commitHeight = 0;
    commitX = 0;
    commitY = 0;

    constructor(windowWidth: number, windowHeight: number) {
        this.windowWidth = windowWidth;
        this.windowHeight = windowHeight;
        this.calculate();
    }

    private calculate(): void {
        this.panelX = (this.windowWidth - this.panelWidth) / 2;
        this.panelY = (this.windowHeight - this.panelHeight) / 2;

        this.itemWidth = this.itemWidthRatio * this.panelWidth;
        this.itemHeight = this.itemWidth;
        this.itemX = this.panelX + (this.panelWidth - this.itemWidth) / 2;
        this.itemY = this.panelY + this.headerHeight;

        const panelBottomHeight = this.bottomPanelRatio * this.panelWidth;
        const offsetRight = this.rightRatio * this.panelWidth;
        const offsetTop = this.topRatio * panelBottomHeight;

        this.commitWidth = this.commitWidthRatio * this.panelWidth;
        this.commitHeight = this.commitHeightRatio * panelBottomHeight;
        this.commitX = this.panelX + (this.panelWidth - offsetRight - this.commitWidth);
        this.commitY = this.panelY + (this.panelHeight - panelBottomHeight) + offsetTop;
    }

    getBigItem(): { left: number; top: number; width: number; height: number } {
        return {
            left: this.itemX,
            top: this.itemY,
            width: this.itemWidth,
            height: this.itemHeight,
        };
    }

    getCommit(): { left: number; top: number; width: number; height: number } {
        return {
            left: this.commitX,
            top: this.commitY,
            width: this.commitWidth,
            height: this.commitHeight,
        };
    }
}

export function calculateClickCaptchaPositions(
    percentPositions: GeetestClickPosition[],
    options: Pick<ClickCaptchaTrackOptions, 'windowWidth' | 'windowHeight'> = {},
): CursorPosition[] {
    const windowWidth = options.windowWidth ?? 1920;
    const windowHeight = options.windowHeight ?? 1080;
    const position = new GeetestPanelPosition(windowWidth, windowHeight);
    const bigItem = position.getBigItem();
    const commit = position.getCommit();

    const clickPositions = percentPositions.map(
        ([x, y]) =>
            [
                Math.trunc(bigItem.left + bigItem.width * x),
                Math.trunc(bigItem.top + bigItem.height * y),
            ] as CursorPosition,
    );

    clickPositions.push([
        Math.trunc(commit.left + commit.width / 2),
        Math.trunc(commit.top + commit.height / 2),
    ]);

    return clickPositions;
}

export function simulateClickCaptchaTrack(
    clickPositions: CursorPosition[],
    options: ClickCaptchaTrackOptions = {},
): SimulatedClickCaptchaTrack {
    const windowWidth = options.windowWidth ?? 1920;
    const windowHeight = options.windowHeight ?? 1080;
    const randomIntF = options.randomInt ?? randomIntInclusive;
    const randomFloatF = options.randomFloat ?? randomFloat;

    let currentPosition: CursorPosition = [randomIntF(0, windowWidth), randomIntF(0, windowHeight)];
    let currentTimestamp = randomIntF(300, 500);

    const clickAreas: ClickArea[] = [];
    const events: AbsoluteEvent[] = [];

    for (const [x, y] of clickPositions.slice(0, -1)) {
        const track = simulateCursorMove(
            currentPosition,
            [x, y],
            currentTimestamp,
            randomFloatF(2, 5),
        );
        const lastPoint = track.at(-1)!;

        events.push(
            ...track.map(
                ([trackX, trackY, time]) => ['move', [trackX, trackY], time] as AbsoluteEvent,
            ),
        );
        clickAreas.push({
            x: lastPoint[0],
            y: lastPoint[1],
            t: 1,
            dt: lastPoint[2] - currentTimestamp,
        });

        currentTimestamp = lastPoint[2];
        currentPosition = [x, y];
        currentTimestamp += randomIntF(30, 50);
        events.push(['down', [x, y], currentTimestamp]);
        currentTimestamp += randomIntF(30, 50);
        events.push(['up', [x, y], currentTimestamp]);
    }

    const finalPosition = clickPositions.at(-1)!;
    const track = simulateCursorMove(
        currentPosition,
        finalPosition,
        currentTimestamp,
        randomFloatF(2, 5),
    );
    const lastPoint = track.at(-1)!;

    events.push(
        ...track.map(([trackX, trackY, time]) => ['move', [trackX, trackY], time] as AbsoluteEvent),
    );
    clickAreas.push({
        x: lastPoint[0],
        y: lastPoint[1],
        t: 3,
        dt: lastPoint[2] - currentTimestamp,
    });

    currentTimestamp = lastPoint[2];
    currentTimestamp += randomIntF(30, 50);
    events.push(['down', finalPosition, currentTimestamp]);
    events.push(['focus', finalPosition, currentTimestamp]);
    currentTimestamp += randomIntF(30, 50);
    events.push(['up', finalPosition, currentTimestamp]);

    return {
        encodedEvent: GeetestMouseEventCodec.encodeMouseEvents(toRelativeEvents(events)),
        clickAreas,
        passtime: currentTimestamp,
    };
}

export function simulateClickCaptchaTrackFromPercentPositions(
    percentPositions: GeetestClickPosition[],
    options: ClickCaptchaTrackOptions = {},
): SimulatedClickCaptchaTrack {
    return simulateClickCaptchaTrack(
        calculateClickCaptchaPositions(percentPositions, options),
        options,
    );
}
