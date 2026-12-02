/**
 * CharacterAnimator — connects RigMath to the live editor: reads a character's parts and
 * timelines, writes baked tracks, and renders contact sheets. Timeline-only: it never uses or
 * changes the editor's bone (ragdoll) system; the hierarchy is worked out on each call.
 * Used by the MCP tools rig_character / animate_character / check_animation / preview_animation.
 */
import * as PIXI from "pixi.js";
import { AssetsMap } from "../AssetsMap";
import { TemplatesManager } from "../TemplatesManager";
import { EaseUtils } from "../EaseUtils";
import { ContainerController } from "../../entities/ContainerController";
import { AssetProps, TimeLineAsset } from "../../TimelineAsset";
import { UndoManager, UndoTaskType, UndoTimelineChangeData } from "../../UndoManager";
import { FitKey, Pose, PartRest, Rig, inferParents, buildRig, rotVec } from "./RigMath";

export interface Part {
    name: string;
    view: PIXI.Container;
    ctrl: ContainerController;
    ts: TimeLineAsset | undefined;
}

/** A sampled frame: the pose plus what else the editor would show. */
export interface FullPose extends Pose {
    scaleX: number; scaleY: number; alpha: number; pivotX: number; pivotY: number;
    /** PIXI skew (not the stored Flash-style values). */
    skewX: number; skewY: number;
}

const OVERLAYS = ["crosshair", "btmLinesHolder", "onionSkinGhosts"];

/** The animatable parts of a template instance (its container children). */
export function partsOf(ctrl: ContainerController): Part[] {
    const view = ctrl.getView()!;
    const out: Part[] = [];
    for (const c of view.children) {
        const child = c as PIXI.Container;
        if (!child.name || OVERLAYS.indexOf(child.name) >= 0) continue;
        const cc = AssetsMap.get(child);
        if (!(cc instanceof ContainerController)) continue;
        out.push({ name: child.name, view: child, ctrl: cc, ts: TemplatesManager.getChildTimeline(ctrl.templateName, child.name) });
    }
    return out;
}

/** Frames in the template's animation (last keyframe's end + 1), at least 1. */
export function animLength(ctrl: ContainerController, parts: Part[]): number {
    let n = 0;
    for (const p of parts) n = Math.max(n, TemplatesManager.getChildAnimationLength(ctrl.templateName, p.name));
    return n + 1;
}

function fromView(v: PIXI.Container): FullPose {
    return {
        x: v.x, y: v.y, rotation: v.rotation, scaleX: v.scale.x, scaleY: v.scale.y, alpha: v.alpha,
        pivotX: v.pivot.x, pivotY: v.pivot.y, skewX: v.skew.x, skewY: v.skew.y,
    };
}

function fromProps(a: AssetProps): FullPose {
    const sx = a.hasExplicitSkew ? a.rotation - a.skewX : 0;
    const sy = a.hasExplicitSkew ? a.skewY - a.rotation : 0;
    return { x: a.x, y: a.y, rotation: a.rotation, scaleX: a.scaleX, scaleY: a.scaleY, alpha: a.alpha, pivotX: a.pivotX, pivotY: a.pivotY, skewX: sx, skewY: sy };
}

/** Samples timelines the same way the editor tweens them (shortest-arc rotation, segment easing). */
export class TimelineSampler {
    private keys: number[];
    constructor(private ts: TimeLineAsset | undefined, private fallback: PIXI.Container) {
        this.keys = ts ? [...ts.frames.keys()].sort((a, b) => a - b) : [];
    }

    at(frame: number): FullPose {
        if (!this.ts || !this.keys.length) return fromView(this.fallback);
        let ai = -1;
        for (let i = 0; i < this.keys.length && this.keys[i] <= frame; i++) ai = i;
        if (ai < 0) return fromProps(this.ts.frames.get(this.keys[0])!);
        const A = this.ts.frames.get(this.keys[ai])!;
        const pa = fromProps(A);
        if (this.keys[ai] === frame || ai === this.keys.length - 1 || A.easing === "none") return pa;
        const B = this.ts.frames.get(this.keys[ai + 1])!;
        const pb = fromProps(B);
        const span = this.keys[ai + 1] - this.keys[ai];
        let t = (frame - this.keys[ai]) / span;
        try { t = (EaseUtils.getEaseFunction(A.easing) as any)(t, 0, 1, 1); } catch { /* linear */ }
        const lerp = (a: number, b: number) => a + (b - a) * t;
        const norm = (r: number) => ((r % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        let d = norm(pb.rotation) - norm(pa.rotation);
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        return {
            x: lerp(pa.x, pb.x), y: lerp(pa.y, pb.y), rotation: pa.rotation + d * t,
            scaleX: lerp(pa.scaleX, pb.scaleX), scaleY: lerp(pa.scaleY, pb.scaleY), alpha: lerp(pa.alpha, pb.alpha),
            pivotX: lerp(pa.pivotX, pb.pivotX), pivotY: lerp(pa.pivotY, pb.pivotY),
            skewX: lerp(pa.skewX, pb.skewX), skewY: lerp(pa.skewY, pb.skewY),
        };
    }
}

/** Every part's pose on every frame, as the editor would play it. */
export function sampleAll(parts: Part[], n: number): { [name: string]: FullPose[] } {
    const out: { [name: string]: FullPose[] } = {};
    for (const p of parts) {
        const s = new TimelineSampler(p.ts, p.view);
        out[p.name] = [];
        for (let f = 0; f < n; f++) out[p.name].push(s.at(f));
    }
    return out;
}

/** Parts at a frame (default 0, the rest pose), with the local bounds of their art. */
export function restParts(parts: Part[], frame = 0): PartRest[] {
    return parts.map(p => {
        const pose = new TimelineSampler(p.ts, p.view).at(frame);
        const b = p.view.getLocalBounds();
        const rect: [number, number, number, number] | null = b.width || b.height ? [b.x, b.y, b.x + b.width, b.y + b.height] : null;
        return { name: p.name, x: pose.x, y: pose.y, rotation: pose.rotation, scaleX: pose.scaleX, scaleY: pose.scaleY, pivotX: pose.pivotX, pivotY: pose.pivotY, rect };
    });
}

export interface RigOptions {
    root?: string;
    /** child → parent fixes for the inferred tree. */
    hierarchy?: { [child: string]: string };
    /**
     * Template whose frame 0 is the rest pose, e.g. the hand-made original this template was
     * copied from. Default: the template itself.
     */
    restFrom?: ContainerController;
}

/**
 * The character's rig, inferred from where each part's pivot sits on the others' art in the
 * rest pose (joints sit at bone ends). Deterministic, so every call gets the same tree;
 * `hierarchy` fixes any wrong attachment.
 */
export function resolveRig(ctrl: ContainerController, opts: RigOptions = {}): { rig: Rig; parts: Part[] } {
    const parts = partsOf(ctrl);
    if (parts.length < 2) throw new Error(`"${ctrl.getView()?.name}" has ${parts.length} part(s); a character needs at least 2 container children`);
    const src = opts.restFrom ?? ctrl;
    const srcParts = src === ctrl ? parts : partsOf(src);
    if (src !== ctrl) {
        const names = srcParts.map(p => p.name);
        const missing = parts.map(p => p.name).filter(n => names.indexOf(n) < 0);
        if (missing.length) throw new Error(`restFrom "${src.templateName}" lacks parts: ${missing.join(", ")}`);
    }
    const used = srcParts.filter(sp => parts.some(p => p.name === sp.name));
    // From the rest pose's geometry only, not from existing motion: an animation whose joints
    // have come apart would otherwise teach the inference the wrong tree and hide the fault.
    const rest = restParts(used, 0);
    const inferred = inferParents(rest, undefined, { root: opts.root, overrides: opts.hierarchy });
    return { rig: buildRig(rest, inferred.parents, inferred.root, inferred.costs), parts };
}

/**
 * Replaces each part's timeline with its keyframes (from RigMath.fitKeys): x, y and rotation
 * from the baked frames, the editor tweening in between with each key's easing. One undo step.
 * Returns the number of keyframes written per part.
 */
export function writeTracks(parts: Part[], frames: { [name: string]: Pose[] }, keys: { [name: string]: FitKey[] }): { [name: string]: number } {
    const now = Date.now();
    const counts: { [name: string]: number } = {};
    for (const p of parts) {
        const fr = frames[p.name], ks = keys[p.name];
        if (!fr || !ks || !p.ts) continue;
        const rest = p.ts.getFrame(0);
        const base = rest ? fromProps(rest) : fromView(p.view);
        UndoManager.addFunction({
            type: UndoTaskType.UNDO_TIMELINE_CHANGE,
            timestamp: now,
            data: { controller: p.ctrl, obj: p.ts.duplicateFramesObject() } as UndoTimelineChangeData,
        });
        const map = new Map<number, AssetProps>();
        ks.forEach((k, i) => {
            const a = new AssetProps();
            const pose = fr[k.f];
            a.x = pose.x;
            a.y = pose.y;
            a.rotation = pose.rotation;
            a.scaleX = base.scaleX;
            a.scaleY = base.scaleY;
            a.alpha = base.alpha;
            a.pivotX = base.pivotX;
            a.pivotY = base.pivotY;
            // Stored skew is Flash-style: skewX = rotation - pixiSkewX, skewY = rotation + pixiSkewY
            a.skewX = pose.rotation - base.skewX;
            a.skewY = pose.rotation + base.skewY;
            a.startFrame = k.f;
            a.endFrame = i + 1 < ks.length ? ks[i + 1].f - 1 : k.f;
            a.easing = k.ease;
            map.set(k.f, a);
        });
        p.ts.setFrames(map);
        counts[p.name] = ks.length;
    }
    return counts;
}

/** Hides the editor's own markers inside `root` while `fn` runs. */
export function withoutOverlays<T>(root: PIXI.Container, fn: () => T): T {
    const hidden: PIXI.DisplayObject[] = [];
    const visit = (parent: PIXI.Container) => {
        for (const child of parent.children) {
            if (child.name && OVERLAYS.indexOf(child.name) >= 0) {
                if (child.visible) { child.visible = false; hidden.push(child); }
            } else if (child instanceof PIXI.Container) visit(child);
        }
    };
    visit(root);
    try { return fn(); } finally { for (const c of hidden) c.visible = true; }
}

export interface SheetOptions {
    frames: number[];
    tile: number;
    background: number;
    /** Draws red lines where a joint has come apart (> 1.5 px). */
    rig?: Rig;
}

/**
 * Renders the character at each frame into one contact-sheet JPEG (base64), in the
 * template's own space, without touching the scene: every transform is restored.
 */
export function renderSheet(renderer: PIXI.Renderer, ctrl: ContainerController, parts: Part[], poses: { [name: string]: FullPose[] }, opts: SheetOptions): { base64: string; width: number; height: number } {
    const view = ctrl.getView()!;
    const saved = parts.map(p => ({ p, pose: fromView(p.view), visible: p.view.visible }));
    const vs = { x: view.x, y: view.y, sx: view.scale.x, sy: view.scale.y, px: view.pivot.x, py: view.pivot.y, r: view.rotation, kx: view.skew.x, ky: view.skew.y };
    const apply = (f: number) => {
        for (const p of parts) {
            const q = poses[p.name][Math.min(f, poses[p.name].length - 1)];
            p.view.position.set(q.x, q.y);
            p.view.rotation = q.rotation;
            p.view.scale.set(q.scaleX, q.scaleY);
            p.view.pivot.set(q.pivotX, q.pivotY);
            p.view.skew.set(q.skewX, q.skewY);
            p.view.alpha = q.alpha;
            p.view.visible = true;
        }
    };
    try {
        view.position.set(0, 0); view.scale.set(1, 1); view.pivot.set(0, 0); view.rotation = 0; view.skew.set(0, 0);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        withoutOverlays(view, () => {
            for (const f of opts.frames) {
                apply(f);
                const b = view.getLocalBounds();
                x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
            }
        });
        const pad = 6;
        x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
        const s = opts.tile / Math.max(x1 - x0, y1 - y0, 1);
        const tw = Math.max(1, Math.round((x1 - x0) * s)), th = Math.max(1, Math.round((y1 - y0) * s));
        const cols = Math.min(opts.frames.length, Math.max(1, Math.floor(1200 / tw)));
        const rows = Math.ceil(opts.frames.length / cols);
        const out = document.createElement("canvas");
        out.width = cols * tw; out.height = rows * th;
        const ctx = out.getContext("2d", { willReadFrequently: true })!;
        ctx.fillStyle = `#${opts.background.toString(16).padStart(6, "0")}`;
        ctx.fillRect(0, 0, out.width, out.height);
        opts.frames.forEach((f, i) => {
            const ox = (i % cols) * tw, oy = Math.floor(i / cols) * th;
            const tex = PIXI.RenderTexture.create({ width: tw, height: th });
            try {
                withoutOverlays(view, () => {
                    apply(f);
                    view.scale.set(s, s);
                    view.position.set(-x0 * s, -y0 * s);
                    renderer.render(view, { renderTexture: tex });
                    view.scale.set(1, 1);
                    view.position.set(0, 0);
                });
                ctx.drawImage(renderer.extract.canvas(tex) as HTMLCanvasElement, ox, oy);
            } finally {
                tex.destroy(true);
            }
            if (opts.rig) {
                const rig = opts.rig;
                ctx.strokeStyle = "#ff3030"; ctx.fillStyle = "#ff3030"; ctx.lineWidth = 2;
                for (const c of Object.keys(rig.joints)) {
                    const j = rig.joints[c];
                    const P = poses[j.parent]?.[f], C = poses[c]?.[f];
                    if (!P || !C) continue;
                    const [jx, jy] = rotVec(j.offset[0], j.offset[1], P.rotation);
                    const ex = P.x + jx, ey = P.y + jy;
                    if (Math.hypot(ex - C.x, ey - C.y) <= 1.5) continue;
                    ctx.beginPath();
                    ctx.moveTo(ox + (ex - x0) * s, oy + (ey - y0) * s);
                    ctx.lineTo(ox + (C.x - x0) * s, oy + (C.y - y0) * s);
                    ctx.stroke();
                }
            }
            ctx.fillStyle = "#ffffff"; ctx.font = "12px sans-serif";
            ctx.fillText(`f${f}`, ox + 4, oy + 14);
            ctx.strokeStyle = "rgba(255,255,255,0.15)"; ctx.lineWidth = 1;
            ctx.strokeRect(ox + 0.5, oy + 0.5, tw - 1, th - 1);
        });
        return { base64: out.toDataURL("image/jpeg", 0.8).split(",")[1], width: out.width, height: out.height };
    } finally {
        for (const { p, pose, visible } of saved) {
            p.view.position.set(pose.x, pose.y);
            p.view.rotation = pose.rotation;
            p.view.scale.set(pose.scaleX, pose.scaleY);
            p.view.pivot.set(pose.pivotX, pose.pivotY);
            p.view.skew.set(pose.skewX, pose.skewY);
            p.view.alpha = pose.alpha;
            p.view.visible = visible;
        }
        view.position.set(vs.x, vs.y); view.scale.set(vs.sx, vs.sy); view.pivot.set(vs.px, vs.py);
        view.rotation = vs.r; view.skew.set(vs.kx, vs.ky);
    }
}

/** Evenly spaced frames including the first and last. */
export function spreadFrames(n: number, count: number): number[] {
    const c = Math.max(1, Math.min(count, n));
    if (c === 1) return [0];
    const out: number[] = [];
    for (let i = 0; i < c; i++) {
        const f = Math.round((i * (n - 1)) / (c - 1));
        if (out.indexOf(f) < 0) out.push(f);
    }
    return out;
}
