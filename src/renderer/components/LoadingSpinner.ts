import * as PIXI from "pixi.js";
import { StyleUtils } from "../utils/StyleUtils";

const TAU = Math.PI * 2;
const CYCLE = 1.5;          // seconds for the arc to grow and shrink once
const SPIN = 2.2;           // seconds per full turn of the whole indicator
const MIN_SWEEP = 0.06;     // turns — the arc never vanishes completely
const GROW = 0.72;          // turns the head runs ahead before the tail catches up

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * Busy indicator: a rounded golden arc that grows and shrinks as it turns, over a faint
 * track. It is driven by the clock rather than a frame counter, so when a panel re-renders
 * (and builds a new one) the motion carries on smoothly instead of jumping back to 0.
 * Origin is the centre; it occupies a (radius + thickness) square around it.
 */
export class LoadingSpinner extends PIXI.Container {
    private arcG = new PIXI.Graphics();
    private rafId = 0;
    private wasAttached = false;

    constructor(
        private radius = 8,
        private thickness = 3,
        private color: number = StyleUtils.AccentColor,
    ) {
        super();
        const track = new PIXI.Graphics();
        track.lineStyle(thickness, color, 0.18);
        track.drawCircle(0, 0, radius);
        this.addChild(track, this.arcG);
        this.tick();
    }

    /** Half the box the spinner occupies — use it to lay it out next to text. */
    get extent(): number {
        return this.radius + this.thickness / 2;
    }

    private tick = () => {
        if (this.destroyed) return;
        if (this.parent) this.wasAttached = true;
        else if (this.wasAttached) return;   // removed without being destroyed: stop
        this.draw(performance.now() / 1000);
        this.rafId = requestAnimationFrame(this.tick);
    };

    private draw(t: number) {
        const cycleIndex = Math.floor(t / CYCLE);
        const p = (t % CYCLE) / CYCLE;
        const head = GROW * easeInOut(clamp01(p * 2));       // first half: head runs ahead
        const tail = GROW * easeInOut(clamp01(p * 2 - 1));   // second half: tail catches up
        const base = (t / SPIN) + cycleIndex * GROW;          // keep moving forward each cycle
        const start = (base + tail) * TAU;
        const end = (base + head + MIN_SWEEP) * TAU;

        const g = this.arcG;
        g.clear();
        g.lineStyle({ width: this.thickness, color: this.color, alpha: 1, cap: PIXI.LINE_CAP.ROUND });
        g.moveTo(Math.cos(start) * this.radius, Math.sin(start) * this.radius);
        g.arc(0, 0, this.radius, start, end);
    }

    override destroy(options?: boolean | PIXI.IDestroyOptions): void {
        cancelAnimationFrame(this.rafId);
        super.destroy(options);
    }
}
