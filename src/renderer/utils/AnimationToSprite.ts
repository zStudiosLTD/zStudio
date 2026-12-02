/**
 * AnimationToSprite — "Duplicate to Animated Sprite" for animation containers.
 *
 * Plays the container's timeline frame by frame (sampled the same way the editor tweens it),
 * renders each frame to a PNG in memory, has the main process write them to a temp folder
 * (like pasted images; saving the scene copies them into images/), then builds a new
 * template holding one animated sprite with those frames, placed next to the original.
 *
 * Only the container's own timeline is baked. Nested animations, Spine and particles inside
 * it are captured as they currently look on every frame.
 */
import * as PIXI from "pixi.js";
import { ContainerController } from "../entities/ContainerController";
import { AnimatedSpriteController } from "../entities/AnimatedSpriteController";
import { SelectionManager } from "../entities/SelectionManager";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { Model } from "../Model";
import { UndoManager, UndoTaskType } from "../UndoManager";
import { AssetsMap } from "./AssetsMap";
import { TemplatesManager } from "./TemplatesManager";
import { UIUtils } from "./UIUtils";
import { animLength, partsOf, sampleAll, withoutOverlays, Part } from "./rig/CharacterAnimator";

/** Largest frame side in pixels; bigger animations are rendered smaller and scaled back up. */
const MAX_FRAME_SIDE = 2048;
const PAD = 2;

export interface RenderedFrames {
    /** PNG data URLs, one per timeline frame. */
    dataURLs: string[];
    /** Template-space point that pixel (0, 0) of every frame shows. */
    originX: number;
    originY: number;
    /** Pixels per template unit (1 unless the animation had to be shrunk). */
    scale: number;
    width: number;
    height: number;
}

/** True when the part has a keyframe range covering the frame (the timeline hides it otherwise). */
function coversFrame(p: Part, frame: number): boolean {
    if (!p.ts || p.ts.frames.size === 0) return true;
    for (const [start, props] of p.ts.frames) {
        if (frame >= start && frame <= props.endFrame) return true;
    }
    return false;
}

/**
 * Renders every frame of an animation container's timeline, in its template space, without
 * changing the scene: every transform is restored afterwards.
 */
export function renderTimelineFrames(renderer: PIXI.Renderer, ctrl: ContainerController): RenderedFrames {
    const view = ctrl.getView()!;
    const parts = partsOf(ctrl);
    const n = animLength(ctrl, parts);
    const poses = sampleAll(parts, n);

    const saved = parts.map(p => ({
        p, x: p.view.x, y: p.view.y, r: p.view.rotation, sx: p.view.scale.x, sy: p.view.scale.y,
        px: p.view.pivot.x, py: p.view.pivot.y, kx: p.view.skew.x, ky: p.view.skew.y,
        a: p.view.alpha, visible: p.view.visible,
    }));
    const vs = {
        x: view.x, y: view.y, sx: view.scale.x, sy: view.scale.y, px: view.pivot.x, py: view.pivot.y,
        r: view.rotation, kx: view.skew.x, ky: view.skew.y, a: view.alpha, visible: view.visible,
    };

    const apply = (f: number) => {
        for (const p of parts) {
            const q = poses[p.name][Math.min(f, poses[p.name].length - 1)];
            p.view.position.set(q.x, q.y);
            p.view.rotation = q.rotation;
            p.view.scale.set(q.scaleX, q.scaleY);
            p.view.pivot.set(q.pivotX, q.pivotY);
            p.view.skew.set(q.skewX, q.skewY);
            p.view.alpha = q.alpha;
            p.view.visible = coversFrame(p, f);
        }
    };

    try {
        view.position.set(0, 0); view.scale.set(1, 1); view.pivot.set(0, 0);
        view.rotation = 0; view.skew.set(0, 0); view.alpha = 1; view.visible = true;

        // One frame size for the whole sequence, so every frame lines up.
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        withoutOverlays(view, () => {
            for (let f = 0; f < n; f++) {
                apply(f);
                const b = view.getLocalBounds();
                if (b.width <= 0 && b.height <= 0) continue;
                x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
                x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
            }
        });
        if (!isFinite(x0)) throw new Error("The animation has nothing visible to render.");
        x0 = Math.floor(x0) - PAD; y0 = Math.floor(y0) - PAD;
        x1 = Math.ceil(x1) + PAD; y1 = Math.ceil(y1) + PAD;

        const s = Math.min(1, MAX_FRAME_SIDE / Math.max(x1 - x0, y1 - y0));
        const width = Math.max(1, Math.round((x1 - x0) * s));
        const height = Math.max(1, Math.round((y1 - y0) * s));

        const dataURLs: string[] = [];
        const tex = PIXI.RenderTexture.create({ width, height, resolution: 1 });
        try {
            for (let f = 0; f < n; f++) {
                withoutOverlays(view, () => {
                    apply(f);
                    view.scale.set(s, s);
                    view.position.set(-x0 * s, -y0 * s);
                    renderer.render(view, { renderTexture: tex, clear: true });
                    view.scale.set(1, 1);
                    view.position.set(0, 0);
                });
                const canvas = renderer.extract.canvas(tex) as HTMLCanvasElement;
                dataURLs.push(canvas.toDataURL("image/png"));
            }
        } finally {
            tex.destroy(true);
        }
        return { dataURLs, originX: x0, originY: y0, scale: s, width, height };
    } finally {
        for (const o of saved) {
            o.p.view.position.set(o.x, o.y);
            o.p.view.rotation = o.r;
            o.p.view.scale.set(o.sx, o.sy);
            o.p.view.pivot.set(o.px, o.py);
            o.p.view.skew.set(o.kx, o.ky);
            o.p.view.alpha = o.a;
            o.p.view.visible = o.visible;
        }
        view.position.set(vs.x, vs.y); view.scale.set(vs.sx, vs.sy); view.pivot.set(vs.px, vs.py);
        view.rotation = vs.r; view.skew.set(vs.kx, vs.ky); view.alpha = vs.a; view.visible = vs.visible;
    }
}

// ── Writing the frames (main process) ─────────────────────────────────────────

const pending = new Map<string, { resolve: (paths: string[]) => void; reject: (err: Error) => void }>();

/** Called by MainMsgReceiver when the main process has written the frames. */
export function onAnimationFramesSaved(payload: { requestId: string; paths?: string[]; error?: string }): void {
    const p = pending.get(payload.requestId);
    if (!p) return;
    pending.delete(payload.requestId);
    if (payload.error || !payload.paths) p.reject(new Error(payload.error || "Saving the frames failed."));
    else p.resolve(payload.paths);
}

function saveFrames(baseName: string, dataURLs: string[]): Promise<string[]> {
    const requestId = `frames_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve, reject) => {
        pending.set(requestId, { resolve, reject });
        Model.getInstance().electron.fromBrowser({ message: "saveAnimationFrames", payload: { requestId, baseName, dataURLs } });
        setTimeout(() => {
            if (pending.delete(requestId)) reject(new Error("Timed out saving the frames."));
        }, 60000);
    });
}

// ── Building the animated sprite ──────────────────────────────────────────────

function uniqueTemplateName(base: string): string {
    if (!TemplatesManager.exists(base)) return base;
    for (let i = 2; ; i++) if (!TemplatesManager.exists(base + i)) return base + i;
}

function uniqueChildName(parent: PIXI.Container, base: string): string {
    const taken = (n: string) => parent.children.some(c => c.name === n);
    if (!taken(base)) return base;
    for (let i = 2; ; i++) if (!taken(base + i)) return base + i;
}

let busy = false;

export function isConvertingToSprite(): boolean {
    return busy;
}

/**
 * Duplicates an animation container as a new template holding an animated sprite of its
 * timeline, placed beside it. Returns the new controller.
 */
export async function duplicateToAnimatedSprite(ctrl: ContainerController): Promise<ContainerController> {
    if (busy) throw new Error("A conversion is already running.");
    const view = ctrl.getView();
    const parent = view?.parent as PIXI.Container | null;
    if (!view || !parent) throw new Error("The animation has no parent container.");
    if (ctrl.type !== "animation") throw new Error(`"${view.name}" is not an animation container.`);
    const renderer = Model.getInstance().renderer as PIXI.Renderer | undefined;
    if (!renderer || (renderer as any).gl?.isContextLost?.()) throw new Error("The graphics context is not available.");

    busy = true;
    try {
        const frames = renderTimelineFrames(renderer, ctrl);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");

        const baseName = (view.name || ctrl.templateName).replace(/[^\w-]+/g, "_");
        const paths = await saveFrames(baseName, frames.dataURLs);

        const textures: PIXI.Texture[] = [];
        for (const fp of paths) textures.push(await PIXI.Assets.load(fp));

        // Same look and place as the original: the wrapper maps frame pixels back to the
        // original's template space, then sits beside it.
        const container = new PIXI.Container();
        const origin = view.localTransform.apply(new PIXI.Point(frames.originX, frames.originY));
        const shown = view.getBounds();
        const shownWidth = shown.width / Math.max(1e-6, Math.abs(parent.worldTransform.a) || 1);
        container.position.set(origin.x + shownWidth + 20, origin.y);
        container.rotation = view.rotation;
        container.skew.set(view.skew.x, view.skew.y);
        container.scale.set(view.scale.x / frames.scale, view.scale.y / frames.scale);
        parent.addChildAt(container, parent.getChildIndex(view) + 1);

        const templateBase = ctrl.templateName.replace(/Template$/, "") + "SpriteTemplate";
        const cc = UIUtils.addController(container, uniqueTemplateName(templateBase));
        cc.setName(uniqueChildName(parent, (view.name || "anim") + "Sprite"), false, false);

        const asc = new AnimatedSpriteController(textures, paths, baseName + "_frames");
        asc.setFps(Model.targetFPS, false);
        asc.setLoop(ctrl.getLoopingValue(), false);
        asc.setPlayOnStart(ctrl.getPlayOnStartValue(), false);
        if (asc.getView()) container.addChildAt(asc.getView()!, 0);

        UndoManager.addFunction({ type: UndoTaskType.UNDO_PASTE, timestamp: Date.now(), data: { controller: cc } } as any);
        UIUtils.addAssetToAllTemplateInstances(cc, parent.getChildIndex(container));

        cc.setSelected();
        SelectionManager.applyListenersOnlyToSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        GlobalEventDispatcher.getInstance().dispatchEvent("HIERARCHY_CHANGED");
        GlobalEventDispatcher.getInstance().dispatchEvent("SELECTION_CHANGED");
        return cc;
    } finally {
        busy = false;
    }
}

/** For callers that have only the view. */
export function animationControllerOf(target: PIXI.Container | null): ContainerController | null {
    if (!target) return null;
    const c = AssetsMap.get(target);
    return c instanceof ContainerController && c.type === "animation" ? c : null;
}
