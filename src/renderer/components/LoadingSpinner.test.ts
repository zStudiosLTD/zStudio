import * as PIXI from "pixi.js";
import { LoadingSpinner } from "./LoadingSpinner";

describe("LoadingSpinner", () => {
    let frames: FrameRequestCallback[];
    beforeEach(() => {
        frames = [];
        jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
        jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    });
    afterEach(() => jest.restoreAllMocks());

    const step = () => { const cb = frames.shift(); cb?.(0); return !!cb; };

    it("keeps animating while it is on screen", () => {
        const parent = new PIXI.Container();
        const s = new LoadingSpinner();
        parent.addChild(s);
        expect(step()).toBe(true);
        expect(step()).toBe(true);
        expect(frames).toHaveLength(1);
        expect(s.extent).toBeGreaterThan(8);
        s.destroy();
    });

    it("stops when destroyed", () => {
        const s = new LoadingSpinner();
        new PIXI.Container().addChild(s);
        s.destroy();
        expect(window.cancelAnimationFrame).toHaveBeenCalled();
        step();
        expect(frames).toHaveLength(0);
    });

    it("stops when its panel removes it without destroying it", () => {
        const parent = new PIXI.Container();
        const s = new LoadingSpinner();
        parent.addChild(s);
        step();
        parent.removeChild(s);
        step();
        expect(frames).toHaveLength(0);
    });

    it("draws by the clock, so a rebuilt spinner continues the same motion", () => {
        const now = jest.spyOn(performance, "now").mockReturnValue(1234);
        const a = new LoadingSpinner();
        const b = new LoadingSpinner();
        const geometry = (s: LoadingSpinner) => JSON.stringify((s.children[1] as PIXI.Graphics).geometry.graphicsData.map((d) => (d.shape as any).points));
        expect(geometry(a)).toBe(geometry(b));
        now.mockRestore();
        a.destroy(); b.destroy();
    });
});
