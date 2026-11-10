/** Minimal property tween for editor UI motion (panning, button spins, tooltip pops). */

export type EaseFn = (t: number) => number;

export const Ease = {
    linear: ((t) => t) as EaseFn,
    sineOut: ((t) => Math.sin((t * Math.PI) / 2)) as EaseFn,
    bounceOut: ((t) => {
        const n1 = 7.5625;
        const d1 = 2.75;
        if (t < 1 / d1) return n1 * t * t;
        if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
        if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
        return n1 * (t -= 2.625 / d1) * t + 0.984375;
    }) as EaseFn,
};

export interface TweenOptions {
    /** Seconds. */
    duration: number;
    /** Seconds to wait before starting. */
    delay?: number;
    ease?: EaseFn;
    onUpdate?: () => void;
    onComplete?: () => void;
}

export class Tween {
    private rafId: number | null = null;
    private timeoutId: ReturnType<typeof setTimeout> | null = null;
    private killed = false;

    private constructor(
        private target: Record<string, any>,
        private to: Record<string, number>,
        private opts: TweenOptions,
    ) {}

    /** Animates numeric properties of `target` to the values in `props`. */
    static to(target: object, props: Record<string, number>, opts: TweenOptions): Tween {
        const tween = new Tween(target as Record<string, any>, props, opts);
        const delayMs = (opts.delay ?? 0) * 1000;
        if (delayMs > 0) tween.timeoutId = setTimeout(() => tween.start(), delayMs);
        else tween.start();
        return tween;
    }

    /** Stops the tween where it is, without calling onComplete. */
    kill(): void {
        this.killed = true;
        if (this.rafId !== null) cancelAnimationFrame(this.rafId);
        if (this.timeoutId !== null) clearTimeout(this.timeoutId);
        this.rafId = null;
        this.timeoutId = null;
    }

    private start(): void {
        if (this.killed) return;
        const from: Record<string, number> = {};
        for (const key of Object.keys(this.to)) from[key] = Number(this.target[key]) || 0;
        const ease = this.opts.ease ?? Ease.sineOut;
        const durationMs = Math.max(0, this.opts.duration * 1000);
        const startTime = performance.now();

        const step = (now: number) => {
            if (this.killed) return;
            const t = durationMs === 0 ? 1 : Math.min(1, (now - startTime) / durationMs);
            const k = ease(t);
            for (const key of Object.keys(this.to)) {
                this.target[key] = from[key] + (this.to[key] - from[key]) * k;
            }
            this.opts.onUpdate?.();
            if (t < 1) {
                this.rafId = requestAnimationFrame(step);
            } else {
                this.rafId = null;
                this.opts.onComplete?.();
            }
        };
        this.rafId = requestAnimationFrame(step);
    }
}
