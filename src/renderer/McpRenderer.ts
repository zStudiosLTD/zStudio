import * as PIXI from "pixi.js";
import { DropShadowFilter } from "@pixi/filter-drop-shadow";
import { ColorMatrixFilter, BlurFilter } from "pixi.js";
import { AssetsMap } from "./utils/AssetsMap";
import { BonesMap } from "./utils/BonesMap";
import { BoneController } from "./entities/BoneController";
import { BaseController } from "./entities/BaseController";
import { ContainerController } from "./entities/ContainerController";
import { TextController } from "./entities/TextController";
import { SpineController } from "./entities/SpineController";
import { SelectionManager } from "./entities/SelectionManager";
import { HierarchyManager } from "./HierarchyManager";
import { GlobalEventDispatcher } from "./GlobalEventDispatcher";
import { UIUtils } from "./utils/UIUtils";
import { Interactions } from "./Interactions";
import { Model } from "./Model";
import { SceneExporter } from "./exporter/SceneExporter";
import { TemplatesManager } from "./utils/TemplatesManager";
import { makeStageInstanceNamesUnique, makeTemplatesUnique } from "../shared/ComponentNames";
import { GraphicsController } from "./entities/GraphicsController";
import { StyleUtils } from "./utils/StyleUtils";
import { applyStageBackground } from "./utils/StageBackground";
import { AiImageInterface, ExportType, ParticleData, SceneData, SpineData } from "../Interfaces";
import { PanelsManager } from "./PanelsManager";
import { AssetHolderController, Orientation } from "./AssetHolderController";
import { OrientationUtils } from "./utils/OrientationUtils";
import { AlignDistribute } from "./utils/AlignDistribute";
import { SpriteController } from "./entities/SpriteController";
import { LoaderUtils } from "./utils/LoaderUtils";
import { UndoManager, UndoTaskType, UndoTimelineChangeData } from "./UndoManager";
import { ParticleController } from "./entities/ParticleController";
import { AnchorConsts, AnchorUtils } from "./utils/AnchorUtils";
import { EditorImport } from "./importer/EditorImport";

type Warning = { code: string; msg: string };
/** Change tools add `result` (where the element ended up) and, only when something
 *  looks wrong, `warnings` — so the AI can verify without a get_element round-trip. */
type Result = { ok: boolean; data?: any; error?: string; result?: any; warnings?: Warning[] };

// Editor-only children living inside the scene tree (not content, same list the exporter skips).
const EDITOR_OVERLAYS = new Set(["crosshair", "btmLinesHolder", "onionSkinGhosts"]);
const CAPTURE_DEFAULT_SIZE = 512;
const CAPTURE_QUALITY = 0.7;
const CAPTURE_ATTEMPTS = 3;
const CAPTURE_RETRY_MS = 150;

export class McpRenderer {

    // ─── Lookup helpers ────────────────────────────────────────────────────────

    /**
     * Resolves a name or a slash path ("machineMC/reelsContainerMC/reel1_layer1"). A child of the current context
     * wins; a path is then walked from the current context, else from the scene root, else
     * from a unique match of its first segment. A bare name falls back to a scene-wide search.
     */
    private static findByName(name: string): PIXI.Container | null {
        const hierarchy = HierarchyManager.getInstance().getHierarchy();
        const top = hierarchy[hierarchy.length - 1];
        const own = top && McpRenderer.childNamed(top, name);
        if (own) return own;
        if (!name.includes("/")) return McpRenderer.findAnywhere(name);

        const parts = name.split("/").filter(Boolean);
        const walk = (from: PIXI.Container | null | undefined, segs: string[]) =>
            segs.reduce<PIXI.Container | null>((v, s) => v && McpRenderer.childNamed(v, s), from ?? null);
        return walk(top, parts) ?? walk(hierarchy[0], parts)
            ?? walk(McpRenderer.findAnywhere(parts[0]), parts.slice(1))
            ?? McpRenderer.findAnywhere(name);
    }

    private static childNamed(parent: PIXI.Container, name: string): PIXI.Container | null {
        return (parent.children.find(c => c.name === name) as PIXI.Container | undefined) ?? null;
    }

    /**
     * Scene-wide lookup by name. Throws (→ { ok: false }) when the name is used under
     * different parents, so a tool never silently edits the wrong one. Instances of one
     * template have the same children, so matches under them count as one element.
     */
    private static findAnywhere(name: string): PIXI.Container | null {
        const matches = [...AssetsMap.getMap().keys()].filter(v => v && !v.destroyed && v.name === name);
        if (matches.length <= 1) return matches[0] ?? null;
        const parentKey = (v: PIXI.Container) => (AssetsMap.get(v.parent as PIXI.Container) as any)?.templateName ?? v.parent;
        if (new Set(matches.map(parentKey)).size === 1) return matches[0];
        const paths = matches.slice(0, 5).map(v => `"${McpRenderer.pathOf(v)}"`).join(", ");
        throw new Error(`"${name}" matches ${matches.length} elements (${paths}${matches.length > 5 ? ", …" : ""}) — pass a path instead`);
    }

    /** Slash path from the scene root, e.g. "machineMC/reelsContainerMC/reel1_layer1" — accepted anywhere a name is. */
    private static pathOf(view: PIXI.Container): string {
        const root = HierarchyManager.getInstance().getHierarchy()[0];
        const parts: string[] = [];
        for (let v: PIXI.Container | null = view; v && v !== root && AssetsMap.get(v); v = v.parent as PIXI.Container) {
            parts.unshift(v.name ?? "(unnamed)");
        }
        return parts.join("/");
    }

    /** Compact rows: transform fields are left out at their default values. */
    private static listElements(from: PIXI.Container, depth: number) {
        const out: any[] = [];
        const visit = (parent: PIXI.Container, level: number) => {
            for (const child of parent.children as PIXI.Container[]) {
                const ctrl = AssetsMap.get(child) as any;
                if (!ctrl || child.destroyed || child.name === "crosshair") continue;
                const row: any = {
                    name: child.name ?? "(unnamed)",
                    path: McpRenderer.pathOf(child),
                    templateName: ctrl.templateName ?? "",
                    type: ctrl.type ?? "unknown",
                    x: Math.round(child.x),
                    y: Math.round(child.y),
                };
                if (child.rotation) row.rotation = parseFloat(child.rotation.toFixed(4));
                if (child.scale.x !== 1) row.scaleX = parseFloat(child.scale.x.toFixed(4));
                if (child.scale.y !== 1) row.scaleY = parseFloat(child.scale.y.toFixed(4));
                if (child.alpha !== 1) row.alpha = parseFloat(child.alpha.toFixed(3));
                if (!child.visible) row.visible = false;
                const kids = child.children.filter(c => AssetsMap.get(c as PIXI.Container) && c.name !== "crosshair").length;
                if (kids) row.children = kids;
                out.push(row);
                if (level < depth) visit(child, level + 1);
            }
        };
        visit(from, 1);
        return out;
    }

    /** create/import/wrap: refuses a name or template name that is already taken, before anything is made. */
    private static checkNewNames(parent: PIXI.Container, name?: string, templateName?: string): string | null {
        if (name !== undefined) {
            if (!name.trim()) return "Name cannot be empty";
            if (name === "crosshair") return '"crosshair" is reserved';
            if (parent.getChildByName(name)) return `"${parent.name}" already has a child named "${name}" — names must be unique among siblings`;
        }
        if (templateName !== undefined && TemplatesManager.exists(McpRenderer.templateCase(templateName))) {
            return `Template "${McpRenderer.templateCase(templateName)}" already exists`;
        }
        return null;
    }

    /** Template names are capitalized, as the Library panel does. */
    private static templateCase(name: string): string {
        return name.charAt(0).toUpperCase() + name.slice(1);
    }

    /** Applies the optional name / template name / position of a create or import call and reports them. */
    private static finishCreate(view: PIXI.Container, { name, templateName, x, y }: { name?: string; templateName?: string; x?: number; y?: number }): Result {
        const ctrl = McpRenderer.ctrl(view) as ContainerController | undefined;
        if (!ctrl) return { ok: false, error: "No controller on the new element" };
        if (name) ctrl.setName(name, true, true);
        if (templateName && ctrl.templateName) TemplatesManager.replaceName(ctrl.templateName, McpRenderer.templateCase(templateName));
        if (x !== undefined || y !== undefined) {
            ctrl.setTransform(x ?? view.x, y ?? view.y, view.rotation, view.scale.x, view.scale.y, true, true);
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("HIERARCHY_CHANGED");
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return McpRenderer.withOutcome({ ok: true, data: { name: view.name, templateName: ctrl.templateName, path: McpRenderer.pathOf(view) } }, view);
    }

    /** The element an import or paste added to `parent` (children not in `before`). */
    private static newChild(parent: PIXI.Container, before: Set<PIXI.DisplayObject>): PIXI.Container | null {
        return (parent.children.find(c => !before.has(c) && AssetsMap.get(c as PIXI.Container)) as PIXI.Container | undefined) ?? null;
    }

    private static ctrl(view: PIXI.Container): BaseController | undefined {
        return AssetsMap.get(view) as BaseController | undefined;
    }

    /** An element's animation timeline lives on its PARENT's template, keyed by the element's name. */
    private static childTimeline(view: PIXI.Container) {
        const parentCtrl = view.parent ? AssetsMap.get(view.parent as PIXI.Container) as ContainerController | undefined : undefined;
        if (!parentCtrl?.templateName) return undefined;
        return TemplatesManager.getChildTimeline(parentCtrl.templateName, view.name!);
    }

    /** Returns the most recently selected container (the one added last). */
    private static lastSelected(): PIXI.Container | null {
        const targets = SelectionManager.getInstance().getDragTargets();
        return targets.length > 0 ? targets[targets.length - 1] : null;
    }

    /** Selects exactly one element — several editor actions operate on the selection. */
    private static selectOnly(view: PIXI.Container) {
        SelectionManager.clearSelection();
        SelectionManager.getInstance().addDragTarget(view);
        SelectionManager.applyListenersOnlyToSelection();
    }

    private static async waitUntil(cond: () => boolean, timeoutMs = 3000): Promise<boolean> {
        const start = Date.now();
        while (!cond()) {
            if (Date.now() - start > timeoutMs) return false;
            await new Promise(r => setTimeout(r, 16));
        }
        return true;
    }

    /** How many images a component's data will produce, following its template references. */
    private static countImages(node: any, templates: any): number {
        if (node.type === "img" || node.type === "9slice") return 1;
        const children: any[] = node.children ?? templates?.[node.name]?.children ?? [];
        return children.reduce((sum, c) => sum + McpRenderer.countImages(c, templates), 0);
    }

    /** How many images have actually appeared under `view`. */
    private static loadedImages(view: PIXI.Container): number {
        return view.children.reduce((sum: number, c) => {
            // PIXI.Text is a Sprite too, but a label appears at once and isn't what we're waiting for
            if ((c instanceof PIXI.Sprite && !(c instanceof PIXI.Text)) || c instanceof PIXI.NineSlicePlane) return sum + 1;
            return c instanceof PIXI.Container ? sum + McpRenderer.loadedImages(c) : sum;
        }, 0);
    }

    /** True if the container wraps an image/spine/particle and so cannot take children. */
    private static isLeafHolder(view: PIXI.Container): boolean {
        return SpriteController.containsSprite(view) || ParticleController.containsParticle(view) || SpineController.containsSpine(view);
    }

    // ─── Dispatch table ────────────────────────────────────────────────────────

    static async handle(message: string, payload: any): Promise<Result> {
        try {
            const fn = (McpRenderer as any)[`_${message}`] as ((p: any) => Promise<Result>) | undefined;
            if (!fn) return { ok: false, error: `Unknown tool: ${message}` };
            return await fn.call(McpRenderer, payload ?? {});
        } catch (e: any) {
            return { ok: false, error: e?.message ?? String(e) };
        }
    }

    // ══════════════════════════════════════════════════════════════════════════
    // SCENE INSPECTION
    // ══════════════════════════════════════════════════════════════════════════

    private static async _get_scene(_p: any): Promise<Result> {
        const model = Model.getInstance();
        if (!model.assetsHolder) return { ok: false, error: "No scene loaded" };
        return new Promise(resolve => {
            const exporter = new SceneExporter();
            exporter.init(
                model.assetsHolder!,
                { exportAtlas: false, exportImages: false, sameLocation: false } as ExportType,
                (result) => {
                    try {
                        resolve({ ok: true, data: JSON.parse(result.hierarchy_json ?? "") });
                    } catch {
                        resolve({ ok: true, data: result.hierarchy_json });
                    }
                }
            );
        });
    }

    private static async _list_elements({ parent, depth }: { parent?: string; depth?: number }): Promise<Result> {
        const root = HierarchyManager.getInstance().getHierarchy()[0];
        if (!root) return { ok: false, error: "No scene loaded" };
        const from = !parent || parent === "root" ? root : McpRenderer.findByName(parent);
        if (!from) return { ok: false, error: `Element "${parent}" not found` };
        // A parent alone lists its direct children; no parent lists the whole scene
        return { ok: true, data: McpRenderer.listElements(from, depth ?? (parent ? 1 : Infinity)) };
    }

    private static async _get_element({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        const boneCtrl = BonesMap.get(view);
        return {
            ok: true,
            data: {
                name: view.name,
                path: McpRenderer.pathOf(view),
                templateName: (ctrl as any)?.templateName ?? "",
                type: (ctrl as any)?.type ?? "unknown",
                x: view.x, y: view.y,
                rotation: view.rotation,
                scaleX: view.scale.x, scaleY: view.scale.y,
                alpha: view.alpha,
                visible: view.visible,
                pivotX: view.pivot.x, pivotY: view.pivot.y,
                width: view.width, height: view.height,
                parent: view.parent?.name ?? null,
                childCount: view.children.length,
                children: view.children.map(c => (c as any).name ?? "(unnamed)"),
                hasBone: !!boneCtrl,
                parentBone: boneCtrl?.getParentBone()?.getView()?.name ?? null,
                minAngle: boneCtrl?.minAngle, maxAngle: boneCtrl?.maxAngle,
            },
        };
    }

    /** Runs fn with the editor's overlays under root hidden, so they don't count as content. */
    private static withoutEditorOverlays<T>(root: PIXI.Container, fn: () => T): T {
        const hidden: PIXI.DisplayObject[] = [];
        const visit = (parent: PIXI.Container) => {
            for (const child of parent.children) {
                if (child.name && EDITOR_OVERLAYS.has(child.name)) {
                    if (child.visible) { child.visible = false; hidden.push(child); }
                } else if (child instanceof PIXI.Container) {
                    visit(child);
                }
            }
        };
        visit(root);
        try {
            return fn();
        } finally {
            for (const child of hidden) child.visible = true;
        }
    }

    /**
     * Position and bounds in stage coordinates: (0,0) to the resolution is the screen. PIXI's
     * own global space is window pixels, which change with the editor's zoom and pan.
     */
    /** Where an element really is on the stage: stage-space bounds, on/off screen, and
     *  effective visibility through all its ancestors. Shared by get_global_position and
     *  the result/warnings of every change tool. */
    private static placementOf(view: PIXI.Container) {
        const root = HierarchyManager.getInstance().getHierarchy()[0];
        if (!root) return null;

        const round = (n: number) => Math.round(n * 10) / 10;
        const ahc = AssetHolderController.getInstance();
        const { x: stageW, y: stageH } = ahc.getResolution();
        const pos = view === root ? { x: 0, y: 0 } : root.toLocal(view.position, view.parent);

        // Global-space bounds → stage space. An empty container has no bounds at all.
        const corners = McpRenderer.withoutEditorOverlays(view, () => {
            const b = view.getBounds();
            if (!b.width && !b.height) return null;
            return [root.toLocal({ x: b.x, y: b.y }), root.toLocal({ x: b.x + b.width, y: b.y + b.height })];
        });
        let bounds = null;
        let onScreen = null;
        if (corners) {
            const [tl, br] = corners;
            bounds = { x: round(tl.x), y: round(tl.y), width: round(br.x - tl.x), height: round(br.y - tl.y) };
            // Rounded first: converting through the zoomed view leaves tiny errors, which
            // would call a panel flush with the screen edge partly off screen
            const [left, top, right, bottom] = [tl.x, tl.y, br.x, br.y].map(round);
            if (right <= 0 || bottom <= 0 || left >= stageW || top >= stageH) onScreen = "outside";
            else if (left >= 0 && top >= 0 && right <= stageW && bottom <= stageH) onScreen = "inside";
            else onScreen = "partial";
        }

        // What actually reaches the screen, taking every ancestor into account
        let visible = true;
        let alpha = 1;
        for (let v: PIXI.Container | null = view; v; v = v === root ? null : v.parent as PIXI.Container) {
            visible = visible && v.visible;
            alpha *= v.alpha;
        }

        return {
            name: view.name,
            path: McpRenderer.pathOf(view),
            x: round(pos.x), y: round(pos.y),
            bounds, onScreen,
            visible,
            alpha: parseFloat(alpha.toFixed(3)),
            stage: { width: stageW, height: stageH, orientation: ahc.getOrientation() },
        };
    }

    private static async _get_global_position({ name }: { name: string }): Promise<Result> {
        if (!HierarchyManager.getInstance().getHierarchy()[0]) return { ok: false, error: "No scene loaded" };
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        return { ok: true, data: McpRenderer.placementOf(view) };
    }

    /** Adds `result` + `warnings` to a successful change-tool reply. Never fails the call. */
    private static withOutcome(res: Result, view: PIXI.Container | null | undefined): Result {
        if (!res.ok || !view || view.destroyed) return res;
        try {
            const p = McpRenderer.placementOf(view);
            if (!p) return res;
            const b = p.bounds;
            res.result = {
                bounds: b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null,
                onScreen: p.onScreen,
                visible: p.visible && p.alpha > 0,
                parent: McpRenderer.pathOf(view.parent as PIXI.Container) || "root",
            };
            const warnings = McpRenderer.placementWarnings(view, p);
            if (warnings.length) res.warnings = warnings;
        } catch { /* outcome is a bonus — never turn a done change into an error */ }
        return res;
    }

    /** Cheap, high-signal checks only: warnings that fire too often get ignored. */
    private static placementWarnings(view: PIXI.Container, p: NonNullable<ReturnType<typeof McpRenderer.placementOf>>): Warning[] {
        const w: Warning[] = [];
        const { width: W, height: H, orientation } = p.stage;
        const b = p.bounds;
        if (b && p.onScreen === "outside") {
            w.push({ code: "OFF_SCREEN", msg: `Entirely outside the ${W}×${H} screen (${orientation}).` });
        } else if (b && p.onScreen === "partial") {
            const over: string[] = [];
            if (b.x < 0) over.push(`left edge ${Math.round(-b.x)}px past 0`);
            if (b.y < 0) over.push(`top edge ${Math.round(-b.y)}px past 0`);
            if (b.x + b.width > W) over.push(`right edge ${Math.round(b.x + b.width - W)}px past ${W}`);
            if (b.y + b.height > H) over.push(`bottom edge ${Math.round(b.y + b.height - H)}px past ${H}`);
            w.push({ code: "PARTLY_OFF_SCREEN", msg: `${over.join(", ")} (${orientation}).` });
        }
        // An empty container legitimately has no size; anything with content should.
        const hasContent = view.children.some(c => !EDITOR_OVERLAYS.has(c.name ?? ""));
        if (hasContent && (!b || b.width < 1 || b.height < 1)) {
            w.push({ code: "ZERO_SIZE", msg: "Has content but no visible size (check scale/size)." });
        }
        if (!p.visible || p.alpha === 0) {
            const root = HierarchyManager.getInstance().getHierarchy()[0];
            let culprit: PIXI.Container | null = null;
            for (let v: PIXI.Container | null = view; v && v !== root; v = v.parent as PIXI.Container) {
                if (!v.visible || v.alpha === 0) { culprit = v; break; }
            }
            const who = culprit && culprit !== view ? `parent "${McpRenderer.pathOf(culprit)}"` : "the element itself";
            w.push({ code: "HIDDEN", msg: `Not visible: ${who} is hidden or at 0 alpha.` });
        }
        const sx = Math.abs(view.scale.x), sy = Math.abs(view.scale.y);
        if (sx > 10 || sy > 10 || (sx > 0 && sx < 0.05) || (sy > 0 && sy < 0.05)) {
            w.push({ code: "EXTREME_SCALE", msg: `Scale ${+view.scale.x.toFixed(3)}×${+view.scale.y.toFixed(3)} — probably not intended.` });
        }
        const broken = McpRenderer.brokenImages(view);
        if (broken.length) {
            w.push({ code: "TEXTURE_MISSING", msg: `${broken.length} image(s) failed to load or are empty${broken[0] ? ` (e.g. "${broken[0]}")` : ""}.` });
        }
        if (view.children.some(c => c instanceof PIXI.Text && !String((c as PIXI.Text).text ?? "").trim())) {
            w.push({ code: "EMPTY_TEXT", msg: "The text is empty, so nothing will show." });
        }
        const other = McpRenderer.otherOrientationOffScreen(view);
        if (other) w.push({ code: "OFF_SCREEN_OTHER_ORIENTATION", msg: other });
        const parent = view.parent;
        if (parent && view.name && parent.children.filter(c => c !== view && c.name === view.name).length) {
            w.push({ code: "NAME_CLASH", msg: `Another child of "${McpRenderer.pathOf(parent as PIXI.Container) || "root"}" is also named "${view.name}"; refer to it by path.` });
        }
        return w;
    }

    /** Names of sprites under `view` whose image didn't load (bounded walk, cheap). */
    private static brokenImages(view: PIXI.Container): string[] {
        const out: string[] = [];
        const stack: PIXI.DisplayObject[] = [view];
        for (let seen = 0; stack.length && seen < 500; seen++) {
            const d = stack.pop()!;
            if (d instanceof PIXI.Sprite && !(d instanceof PIXI.Text)) {
                const t = d.texture;
                if (!t || t === PIXI.Texture.EMPTY || !t.baseTexture?.valid) out.push(d.name || (d.parent as PIXI.Container)?.name || "");
            }
            if (d instanceof PIXI.Container && !EDITOR_OVERLAYS.has(d.name ?? "")) stack.push(...d.children);
        }
        return out;
    }

    /**
     * Conservative check of the orientation not on screen: rebuilds the element's position
     * from each ancestor's saved props for that orientation and warns only if it would be
     * ENTIRELY off the rotated stage. Skips anything it can't judge reliably: anchored
     * elements (they reposition), animation children, and orientations never laid out.
     */
    private static otherOrientationOffScreen(view: PIXI.Container): string | null {
        const root = HierarchyManager.getInstance().getHierarchy()[0];
        const ahc = AssetHolderController.getInstance();
        const { x: W, y: H } = ahc.getResolution();
        if (!root || W === H) return null;
        const other = ahc.getOrientation() === Orientation.LANDSCAPE ? Orientation.PORTRAIT : Orientation.LANDSCAPE;
        const chain: PIXI.Container[] = [];
        for (let v: PIXI.Container | null = view; v && v !== root; v = v.parent as PIXI.Container) chain.unshift(v);
        if (!chain.length) return null;
        const m = new PIXI.Matrix();
        for (const v of chain) {
            const c = McpRenderer.ctrl(v);
            const props = c?.orientationProps?.get(other);
            if (!c || !props || c.parentIsAnimationItem() || props.isAnchored || props.visible === false) return null;
            const local = new PIXI.Matrix().setTransform(props.x, props.y, props.pivotX ?? 0, props.pivotY ?? 0,
                props.scaleX ?? 1, props.scaleY ?? 1, props.rotation ?? 0, 0, 0);
            m.append(local);
        }
        const lb = McpRenderer.withoutEditorOverlays(view, () => view.getLocalBounds());
        if (!lb.width && !lb.height) return null;
        const pts = [m.apply({ x: lb.x, y: lb.y }), m.apply({ x: lb.x + lb.width, y: lb.y }),
            m.apply({ x: lb.x, y: lb.y + lb.height }), m.apply({ x: lb.x + lb.width, y: lb.y + lb.height })];
        const [W2, H2] = [H, W]; // the other orientation swaps the stage
        const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
        const outside = Math.max(...xs) <= 0 || Math.max(...ys) <= 0 || Math.min(...xs) >= W2 || Math.min(...ys) >= H2;
        return outside ? `Entirely outside the ${W2}×${H2} screen in ${other} (switch with rotate_orientation to fix it there).` : null;
    }

    /** "not found" with a suggestion, so the AI can fix a typo without listing the scene. */
    private static notFound(name: string, what = "Element"): Result {
        const want = String(name).split("/").pop()!.toLowerCase();
        let best: string | null = null, bestD = Infinity;
        for (const v of AssetsMap.getMap().keys()) {
            if (!v || v.destroyed || !v.name) continue;
            const d = McpRenderer.editDistance(want, v.name.toLowerCase());
            if (d < bestD) { bestD = d; best = McpRenderer.pathOf(v) || v.name; }
        }
        const close = best !== null && bestD <= Math.max(2, Math.floor(want.length / 3));
        return { ok: false, error: `${what} "${name}" not found${close ? ` — did you mean "${best}"?` : ""}` };
    }

    private static editDistance(a: string, b: string): number {
        if (Math.abs(a.length - b.length) > 6) return 99;
        const row = Array.from({ length: b.length + 1 }, (_, k) => k);
        for (let i = 1; i <= a.length; i++) {
            let prev = row[0]; row[0] = i;
            for (let j = 1; j <= b.length; j++) {
                const tmp = row[j];
                row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
                prev = tmp;
            }
        }
        return row[b.length];
    }

    /**
     * Renders the stage area to a small JPEG, without the editor's panels, grid or selection
     * handles and regardless of its zoom, pan or current context. Only ever runs from a direct
     * capture_scene call: nothing else returns an image, because images are costly for the AI.
     */
    private static async _capture_scene({ maxSize = CAPTURE_DEFAULT_SIZE }: { maxSize?: number }): Promise<Result> {
        const model = Model.getInstance();
        const root = model.assetsHolder;
        const renderer = model.renderer as PIXI.Renderer | undefined;
        if (!root || !renderer) return { ok: false, error: "No scene loaded" };

        const ahc = AssetHolderController.getInstance();
        const { x: stageW, y: stageH } = ahc.getResolution();
        const scale = Math.min(1, maxSize / Math.max(stageW, stageH));
        const width = Math.max(1, Math.round(stageW * scale));
        const height = Math.max(1, Math.round(stageH * scale));

        // Graphics can fail for a moment, with many scene tabs open especially. A blank image with
        // ok: true would read as a broken scene to whoever is checking their work, so retry, then say so.
        for (let attempt = 1; attempt <= CAPTURE_ATTEMPTS; attempt++) {
            const base64 = McpRenderer.captureOnce(root, renderer, scale, width, height);
            if (base64) {
                return {
                    ok: true,
                    data: {
                        base64,
                        mimeType: "image/jpeg",
                        image: { width, height },
                        stage: { width: stageW, height: stageH, orientation: ahc.getOrientation() },
                        frame: model.currentFrame,
                    },
                };
            }
            if (attempt < CAPTURE_ATTEMPTS) await new Promise(r => setTimeout(r, CAPTURE_RETRY_MS));
        }
        return { ok: false, error: "Could not capture the scene: the graphics context was lost or the image came back blank. The scene itself is unaffected. Closing other scene tabs may help. Use the data tools meanwhile." };
    }

    /** One render of the stage to a JPEG, or null if the result can't be trusted. */
    private static captureOnce(root: PIXI.Container, renderer: PIXI.Renderer, scale: number, width: number, height: number): string | null {
        if (renderer.gl?.isContextLost?.()) return null;
        const texture = PIXI.RenderTexture.create({ width, height });
        const { x: viewX, y: viewY } = root.position;
        const { x: viewScaleX, y: viewScaleY } = root.scale;
        try {
            McpRenderer.withoutEditorOverlays(root, () => {
                root.position.set(0, 0);
                root.scale.set(scale);
                renderer.render(root, { renderTexture: texture });
            });
            // The texture is transparent where nothing is drawn: flatten onto the stage color.
            // willReadFrequently keeps this canvas in software, so it has no GPU context to lose.
            const out = document.createElement("canvas");
            out.width = width;
            out.height = height;
            const ctx = out.getContext("2d", { willReadFrequently: true })!;
            ctx.fillStyle = `#${StyleUtils.StageColor.toString(16).padStart(6, "0")}`;
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(renderer.extract.canvas(texture) as HTMLCanvasElement, 0, 0);
            if (renderer.gl?.isContextLost?.()) return null;
            // All black can't be right when even the background isn't black
            if (StyleUtils.StageColor !== 0 && McpRenderer.isAllBlack(ctx.getImageData(0, 0, width, height).data)) return null;
            return out.toDataURL("image/jpeg", CAPTURE_QUALITY).split(",")[1];
        } finally {
            root.position.set(viewX, viewY);
            root.scale.set(viewScaleX, viewScaleY);
            texture.destroy(true);
        }
    }

    private static isAllBlack(pixels: ArrayLike<number>): boolean {
        for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i] || pixels[i + 1] || pixels[i + 2]) return false;
        }
        return true;
    }

    private static async _get_selection(_p: any): Promise<Result> {
        const targets = SelectionManager.getInstance().getDragTargets();
        return { ok: true, data: targets.map(v => v.name) };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // ELEMENT LIFECYCLE
    // ══════════════════════════════════════════════════════════════════════════

    private static async _create_container({ name, templateName, x = 0, y = 0 }: { name?: string; templateName?: string; x?: number; y?: number }): Promise<Result> {
        const top = HierarchyManager.getInstance().getTop();
        const nameError = McpRenderer.checkNewNames(top, name, templateName);
        if (nameError) return { ok: false, error: nameError };
        const before = new Set(top.children);
        Interactions.createContainer();
        const container = McpRenderer.newChild(top, before);
        if (!container) return { ok: false, error: "Failed to create container" };
        return McpRenderer.finishCreate(container, { name, templateName, ...(x !== 0 || y !== 0 ? { x, y } : {}) });
    }

    private static async _create_text({ name, templateName, text = "New Text", x, y, fontSize = 24, color = 0xffffff, align = "center" }: any): Promise<Result> {
        const nameError = McpRenderer.checkNewNames(HierarchyManager.getInstance().getTop(), name, templateName);
        if (nameError) return { ok: false, error: nameError };
        Interactions.createTextField();
        const container = McpRenderer.lastSelected();
        if (!container) return { ok: false, error: "Failed to create text field" };
        const ctrl = McpRenderer.ctrl(container) as BaseController;
        if (!ctrl) return { ok: false, error: "No controller on new text" };

        // Set text content and style via TextController
        for (const child of container.children) {
            const childCtrl = AssetsMap.get(child as PIXI.Container);
            if (childCtrl instanceof TextController) {
                childCtrl.setText(text);
                const txt = childCtrl.getView() as PIXI.Text;
                if (txt?.style) {
                    const style = txt.style.clone();
                    style.fontSize = fontSize;
                    style.fill = color;
                    style.align = align as any;
                    childCtrl.setStyle(style);
                }
                break;
            }
        }

        let pos = {};
        if (x !== undefined || y !== undefined) {
            const model = Model.getInstance();
            const mid = container.parent?.toLocal(new PIXI.Point(model.renderer!.width / 2, model.renderer!.height / 2));
            pos = { x: x ?? (mid?.x ?? 0), y: y ?? (mid?.y ?? 0) };
        }
        return McpRenderer.finishCreate(container, { name, templateName, ...pos });
    }

    private static async _delete_element({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };
        await UIUtils.deleteAsset(ctrl as ContainerController);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _duplicate_element({ name, newName, x, y }: { name: string; newName?: string; x?: number; y?: number }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const top = HierarchyManager.getInstance().getTop();
        const nameError = McpRenderer.checkNewNames(top, newName);
        if (nameError) return { ok: false, error: nameError };
        const before = new Set(top.children);
        McpRenderer.selectOnly(view);
        Interactions.copySelection();
        Interactions.pasteSelection();
        const copy = McpRenderer.newChild(top, before);
        if (!copy) return { ok: false, error: "Duplicate failed — the current context may hold an image/spine/particle, or be inside the element" };
        return McpRenderer.finishCreate(copy, { name: newName, x, y });
    }

    private static async _wrap_elements({ names, name, templateName }: { names: string[]; name?: string; templateName?: string }): Promise<Result> {
        const views = names.map(n => McpRenderer.findByName(n)).filter(Boolean) as PIXI.Container[];
        if (!views.length) return { ok: false, error: "No valid elements found" };
        const top = HierarchyManager.getInstance().getTop();
        const nameError = McpRenderer.checkNewNames(top, name, templateName);
        if (nameError) return { ok: false, error: nameError };
        let result: Result = { ok: false, error: "Cannot wrap these elements — a container can't be wrapped from inside itself" };
        await TemplatesManager.wrapInAllInstances(top, views, (wrapper) => {
            result = McpRenderer.finishCreate(wrapper, { name, templateName });
        });
        return result;
    }

    private static async _break_container({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        SelectionManager.clearSelection();
        SelectionManager.getInstance().addDragTarget(view);
        SelectionManager.applyListenersOnlyToSelection();
        await Interactions.breakSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    /** Mirrors dragging a row onto another container in the Hierarchy panel (MOVE_ASSET). */
    private static async _move_element({ name, parent }: { name: string; parent: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!(ctrl instanceof ContainerController)) return { ok: false, error: `"${name}" cannot be moved` };
        const newParent = parent === "root" ? HierarchyManager.getInstance().getHierarchy()[0] : McpRenderer.findByName(parent);
        if (!newParent) return McpRenderer.notFound(parent, "Parent");
        if (!(McpRenderer.ctrl(newParent) instanceof ContainerController)) return { ok: false, error: `"${parent}" is not a container` };
        if (view.parent === newParent) return { ok: true, data: { name, parent: newParent.name } };
        if (McpRenderer.isLeafHolder(newParent)) return { ok: false, error: `"${parent}" holds an image/spine/particle and cannot take more children` };
        // The MOVE_ASSET handler refuses these silently — report them instead.
        const ancestors = HierarchyManager.getInstance().getHierarchyForAsset(newParent);
        if (ancestors.includes(view)) return { ok: false, error: `Cannot move "${name}" into itself or one of its children` };
        if (ancestors.some(a => (AssetsMap.get(a) as ContainerController | undefined)?.templateName === ctrl.templateName)) {
            return { ok: false, error: `Template "${ctrl.templateName}" cannot contain an instance of itself` };
        }
        if (newParent.getChildByName(name)) return { ok: false, error: `"${parent}" already has a child named "${name}"` };

        // The handler clones the element under the new parent, then deletes the selection.
        McpRenderer.selectOnly(view);
        GlobalEventDispatcher.getInstance().dispatchEvent("MOVE_ASSET", { assets: [view], newParent });
        // Deletion of the original is async — wait so a follow-up lookup by name can't find it.
        await McpRenderer.waitUntil(() => view.destroyed || !view.parent);
        const moved = newParent.getChildByName(name);
        if (!moved) return { ok: false, error: "Move failed" };
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return McpRenderer.withOutcome({ ok: true, data: { name: moved.name, parent: newParent.name } }, moved as PIXI.Container);
    }

    /** Mirrors Cmd+D — a copy with its own new template, so editing it doesn't affect the original. */
    private static async _duplicate_template({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        if (!(McpRenderer.ctrl(view) instanceof ContainerController)) return { ok: false, error: `"${name}" is not a container` };
        if (HierarchyManager.getInstance().getHierarchy().includes(view)) {
            return { ok: false, error: `Exit "${name}" before duplicating it` };
        }
        const copy = Interactions.duplicateAsNewTemplate(McpRenderer.ctrl(view) as ContainerController);
        if (!copy) return { ok: false, error: "Duplicate failed" };
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true, data: { name: copy.getView()!.name, templateName: copy.templateName } };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // TEMPLATES  (mirrors LibraryPanel.ts)
    // ══════════════════════════════════════════════════════════════════════════

    private static async _list_templates(_p: any): Promise<Result> {
        const out = [];
        for (const templateName of TemplatesManager.getAllKeys()) {
            if (templateName === "main" || templateName === "copyClipBoard") continue; // internal: scene root, copy/paste buffer
            const ctrls = TemplatesManager.getAllControllers(templateName) ?? [];
            const first = ctrls[0];
            // Same filter as the Library panel
            if (!(first instanceof ContainerController) || !first.isTemplate || first.disabled) continue;
            out.push({
                templateName,
                type: first.type,
                instances: ctrls.map(c => c.getView()?.name ?? "(unnamed)"),
                // "crosshair" is the editor's origin marker, not content
                children: (first.getView()?.children ?? []).map(c => c.name ?? "(unnamed)").filter(n => n !== "crosshair"),
            });
        }
        return { ok: true, data: out };
    }

    /** Accepts a template name, or an instance name whose template is meant. */
    private static templateController(name: string): ContainerController | null {
        const first = TemplatesManager.exists(name) ? TemplatesManager.getAllControllers(name)?.[0] : undefined;
        if (first instanceof ContainerController) return first;
        const view = McpRenderer.findByName(name);
        const ctrl = view ? McpRenderer.ctrl(view) : undefined;
        return ctrl instanceof ContainerController ? ctrl : null;
    }

    private static async _instantiate_template({ template, name, x, y }: { template: string; name?: string; x?: number; y?: number }): Promise<Result> {
        const source = McpRenderer.templateController(template);
        if (!source) return { ok: false, error: `Template "${template}" not found` };
        const ctrl = Interactions.instantiateTemplate(source);
        if (!ctrl) return { ok: false, error: "Cannot place it here — the current context holds an image/spine/particle, or is an instance of this template" };
        const view = ctrl.getView()!;
        if (name) ctrl.setName(name, true, true);
        if (x !== undefined || y !== undefined) {
            ctrl.setTransform(x ?? view.x, y ?? view.y, view.rotation, view.scale.x, view.scale.y, true, true);
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true, data: { name: view.name, templateName: ctrl.templateName } };
    }

    private static async _delete_template({ template }: { template: string }): Promise<Result> {
        if (template === "main" || !TemplatesManager.exists(template)) return { ok: false, error: `Template "${template}" not found` };
        const ctrls = TemplatesManager.getAllControllers(template) ?? [];
        const hierarchy = HierarchyManager.getInstance().getHierarchy();
        if (ctrls.some(c => hierarchy.includes(c.getView()!))) {
            return { ok: false, error: `Exit the "${template}" instance you are inside before deleting its template` };
        }
        const count = ctrls.length;
        await TemplatesManager.deleteTemplate(template, true, ctrls[0]);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true, data: { deletedInstances: count } };
    }

    /** Pastes a built-in component (loaded and renamed by the main process) into the current context. */
    private static async _create_component({ sceneData, name }: { component: string; sceneData: SceneData; name?: string }): Promise<Result> {
        const top = HierarchyManager.getInstance().getTop();
        if (McpRenderer.isLeafHolder(top)) return { ok: false, error: "The current context holds an image/spine/particle and cannot take children" };
        const root = sceneData?.stage?.children?.[0] as any;
        if (!root?.instanceName) return { ok: false, error: "Invalid component data" };
        makeTemplatesUnique(sceneData, (template) => TemplatesManager.exists(template));
        if (name) {
            root.instanceName = name; // an explicit name is kept as asked, so a clash is refused below
        } else {
            makeStageInstanceNamesUnique(sceneData, (instance) => TemplatesManager.isInstanceNameTaken(top, instance));
        }
        if (!TemplatesManager.pasteFromSceneData(sceneData, top, -1, true)) {
            return { ok: false, error: `Paste refused — "${root.instanceName}" is already taken here` };
        }
        // Images arrive asynchronously, and an element duplicated before then would copy without them
        const expected = McpRenderer.countImages(root, sceneData.templates);
        const view = top.getChildByName(root.instanceName) as PIXI.Container | null;
        const loaded = await McpRenderer.waitUntil(() => !!view && McpRenderer.loadedImages(view) >= expected, 8000);
        if (!loaded) return { ok: false, error: `Component "${root.instanceName}" was added, but its images did not finish loading` };
        // Same delay as the menu's pasteAssetsToClipboard path: assets must finish loading first.
        setTimeout(() => EditorImport.loadCuePoints(sceneData.cuePoints), 1000);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return McpRenderer.withOutcome({ ok: true, data: { name: root.instanceName, templateName: root.name, parts: McpRenderer.partsOf(view!) } }, view);
    }

    // ══════════════════════════════════════════════════════════════════════════
    // ASSET IMPORT  (the main process checks the files; these wait for the element)
    // ══════════════════════════════════════════════════════════════════════════

    private static async _import_image({ path, ...opts }: { path: string; name?: string; templateName?: string; x?: number; y?: number }): Promise<Result> {
        const top = HierarchyManager.getInstance().getTop();
        const pre = McpRenderer.checkImportTarget(top, opts);
        if (pre) return { ok: false, error: pre };
        // Load first: on failure loadImage shows an alert and never calls back
        try {
            await PIXI.Assets.load(path);
        } catch (e: any) {
            return { ok: false, error: `Could not load image: ${LoaderUtils.getErrorMessage(e)}` };
        }
        const sprite = await new Promise<PIXI.DisplayObject>(resolve => LoaderUtils.loadImage(path, resolve));
        return McpRenderer.finishCreate(sprite.parent as PIXI.Container, opts);
    }

    private static async _import_spine({ spineData, ...opts }: { spineData: SpineData; name?: string; templateName?: string; x?: number; y?: number }): Promise<Result> {
        const top = HierarchyManager.getInstance().getTop();
        const pre = McpRenderer.checkImportTarget(top, opts);
        if (pre) return { ok: false, error: pre };
        const before = new Set(top.children);
        await LoaderUtils.loadSpine(spineData, UIUtils.onSpineLoaded);
        const view = McpRenderer.newChild(top, before);
        if (!view) return { ok: false, error: "Spine import failed" };
        const result = McpRenderer.finishCreate(view, opts);
        if (result.ok) Object.assign(result.data, { animations: spineData.animations, skins: spineData.skins });
        return result;
    }

    private static async _import_particle({ particleData, ...opts }: { particleData: ParticleData; name?: string; templateName?: string; x?: number; y?: number }): Promise<Result> {
        const top = HierarchyManager.getInstance().getTop();
        const pre = McpRenderer.checkImportTarget(top, opts);
        if (pre) return { ok: false, error: pre };
        const before = new Set(top.children);
        // loadParticle doesn't wait for its own loads, so wait for the element to appear
        void LoaderUtils.loadParticle(particleData);
        if (!(await McpRenderer.waitUntil(() => !!McpRenderer.newChild(top, before), 30_000))) {
            return { ok: false, error: "Particle import failed or timed out" };
        }
        return McpRenderer.finishCreate(McpRenderer.newChild(top, before)!, opts);
    }

    private static checkImportTarget(top: PIXI.Container, { name, templateName }: { name?: string; templateName?: string }): string | null {
        if (McpRenderer.isLeafHolder(top)) return "The current context holds an image/spine/particle and cannot take children — exit_container() first";
        return McpRenderer.checkNewNames(top, name, templateName);
    }

    // ══════════════════════════════════════════════════════════════════════════
    // TRANSFORMS
    // ══════════════════════════════════════════════════════════════════════════

    private static async _set_transform({ name, x, y, rotation, scaleX, scaleY }: any): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };
        // Snapshot "before" like the inspector does at the start of an edit — without it undo has nothing to restore
        ctrl.recordOrientation(true);
        ctrl.setTransform(
            x ?? view.x, y ?? view.y,
            rotation ?? view.rotation,
            scaleX ?? view.scale.x, scaleY ?? view.scale.y,
            true, true
        );
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return McpRenderer.withOutcome({ ok: true }, view);
    }

    /** Mirrors the width/height fields in TransformInspector — size is applied through scale. */
    private static async _set_size({ name, width, height }: { name: string; width?: number; height?: number }): Promise<Result> {
        if (width === undefined && height === undefined) return { ok: false, error: "Pass width and/or height" };
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };
        const unscaledW = view.width / view.scale.x;
        const unscaledH = view.height / view.scale.y;
        if (!unscaledW || !unscaledH || !isFinite(unscaledW) || !isFinite(unscaledH)) return { ok: false, error: `"${name}" has no measurable size` };
        let scaleX = width !== undefined ? width / unscaledW : undefined;
        let scaleY = height !== undefined ? height / unscaledH : undefined;
        // Only one dimension given → keep the aspect ratio
        if (scaleX === undefined) scaleX = view.scale.x * (scaleY! / view.scale.y);
        if (scaleY === undefined) scaleY = view.scale.y * (scaleX / view.scale.x);
        ctrl.recordOrientation(true);
        ctrl.setTransform(view.x, view.y, view.rotation, scaleX, scaleY, true, true);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return McpRenderer.withOutcome({ ok: true, data: { width: Math.round(view.width), height: Math.round(view.height), scaleX, scaleY } }, view);
    }

    /** Mirrors the Anchor toggle in TransformInspector. Applies to the current orientation only. */
    private static async _set_screen_anchor({ name, anchored }: { name: string; anchored: boolean }): Promise<Result> {
        if (Model.getInstance().currentFrame !== 0) return { ok: false, error: "Anchoring can only be changed at frame 0" };
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };
        if (ctrl.parentIsAnimationItem()) return { ok: false, error: "Children of an animation container cannot be anchored" };
        ctrl.isAnchored = anchored;
        ctrl.anchorType = anchored ? AnchorConsts.CENTER : AnchorConsts.NONE;
        Model.getInstance().unsavedChanges = true;
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        const pct = AnchorUtils.getAnchorTopLeftPercentages(view);
        return {
            ok: true,
            data: {
                anchored: ctrl.isAnchored,
                orientation: AssetHolderController.getInstance().getOrientation(),
                screenPercent: anchored ? { x: Math.round(pct.x * 1000) / 10, y: Math.round(pct.y * 1000) / 10 } : undefined,
            },
        };
    }

    private static async _set_alpha({ name, alpha }: { name: string; alpha: number }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };
        ctrl.setAlpha(Math.max(0, Math.min(1, alpha)), true, true);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _set_visibility({ name, visible }: { name: string; visible: boolean }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };
        ctrl.setVisible(visible, true, true);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _set_pivot({ name, pivotX, pivotY }: { name: string; pivotX: number; pivotY: number }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };
        ctrl.setNewPivot(new PIXI.Point(pivotX, pivotY), true);
        // setNewPivot only fires PIVOT_SET which TemplatesManager does not handle.
        // PROPERTIES_CHANGED causes TemplatesManager to call setPivot+setTransform on siblings.
        GlobalEventDispatcher.getInstance().dispatchEvent("PROPERTIES_CHANGED", { target: view, recordUndo: false });
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _rename_element({ name, newName }: { name: string; newName: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };
        // Same rules as the name field in NamesInspector
        if (!newName.trim()) return { ok: false, error: "Name cannot be empty" };
        if (newName === "crosshair") return { ok: false, error: '"crosshair" is reserved' };
        if (newName === "label" && view.children.some(c => AssetsMap.get(c as PIXI.Container) instanceof TextController)) {
            return { ok: false, error: '"label" is reserved for a text field\'s inner element' };
        }
        if (view.parent?.children.some(c => c !== view && c.name === newName)) {
            return { ok: false, error: `"${view.parent.name}" already has a child named "${newName}" — names must be unique among siblings` };
        }
        ctrl.setName(newName, true, true);
        GlobalEventDispatcher.getInstance().dispatchEvent("HIERARCHY_CHANGED");
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // HIERARCHY / Z-ORDER
    // ══════════════════════════════════════════════════════════════════════════

    private static async _select_element({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        ctrl?.setSelected();
        return { ok: true };
    }

    private static async _raise_element({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view || !view.parent) return McpRenderer.notFound(name);
        Interactions.moveInTemplate(view.parent, view, (p, c) => UIUtils.moveChildUp(p, c));
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _lower_element({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view || !view.parent) return McpRenderer.notFound(name);
        Interactions.moveInTemplate(view.parent, view, (p, c) => UIUtils.moveChildDown(p, c));
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _enter_container({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        HierarchyManager.getInstance().enterContainer(view);
        return { ok: true };
    }

    private static async _exit_container(_p: any): Promise<Result> {
        HierarchyManager.getInstance().backToTop();
        GlobalEventDispatcher.getInstance().dispatchEvent("HIERARCHY_CHANGED");
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // TEXT
    // ══════════════════════════════════════════════════════════════════════════

    private static async _set_text_content({ name, text }: { name: string; text: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        let foundTextCtrl: TextController | null = null;
        const trySet = (v: PIXI.Container): boolean => {
            const ctrl = AssetsMap.get(v);
            if (ctrl instanceof TextController) { ctrl.setText(text); foundTextCtrl = ctrl; return true; }
            for (const child of v.children) {
                if (trySet(child as PIXI.Container)) return true;
            }
            return false;
        };
        if (!trySet(view)) return { ok: false, error: "No text element found" };
        if (foundTextCtrl) {
            GlobalEventDispatcher.getInstance().dispatchEvent("TEXT_PROPERTIES_CHANGED", { target: (foundTextCtrl as TextController).getView(), recordUndo: false });
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _set_text_style({ name, fontSize, color, fontFamily, fontWeight, align }: any): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        let foundTextCtrl: TextController | null = null;
        const trySet = (v: PIXI.Container): boolean => {
            const ctrl = AssetsMap.get(v);
            if (ctrl instanceof TextController) {
                const txt = ctrl.getView() as PIXI.Text;
                if (!txt?.style) return false;
                const style = txt.style.clone();
                if (fontSize !== undefined) style.fontSize = fontSize;
                if (color !== undefined) style.fill = color;
                if (fontFamily !== undefined) style.fontFamily = fontFamily;
                if (fontWeight !== undefined) style.fontWeight = fontWeight;
                if (align !== undefined) style.align = align;
                ctrl.setStyle(style, false);
                foundTextCtrl = ctrl;
                return true;
            }
            for (const child of v.children) {
                if (trySet(child as PIXI.Container)) return true;
            }
            return false;
        };
        if (!trySet(view)) return { ok: false, error: "No text element found" };
        if (foundTextCtrl) {
            GlobalEventDispatcher.getInstance().dispatchEvent("TEXT_PROPERTIES_CHANGED", { target: (foundTextCtrl as TextController).getView(), recordUndo: false });
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // SPINE
    // ══════════════════════════════════════════════════════════════════════════

    private static async _set_spine_animation({ name, animation, loop = true }: { name: string; animation: string; loop?: boolean }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const trySet = (v: PIXI.Container): boolean => {
            const ctrl = AssetsMap.get(v);
            if (ctrl instanceof SpineController) {
                ctrl.setAnimation(animation, loop, true);
                return true;
            }
            for (const child of v.children) {
                if (trySet(child as PIXI.Container)) return true;
            }
            return false;
        };
        if (!trySet(view)) return { ok: false, error: "No spine element found" };
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _set_spine_skin({ name, skin }: { name: string; skin: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const trySet = (v: PIXI.Container): boolean => {
            const ctrl = AssetsMap.get(v);
            if (ctrl instanceof SpineController) {
                ctrl.setSkin(skin, true);
                return true;
            }
            for (const child of v.children) {
                if (trySet(child as PIXI.Container)) return true;
            }
            return false;
        };
        if (!trySet(view)) return { ok: false, error: "No spine element found" };
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _get_spine_info({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const findSpine = (v: PIXI.Container): SpineController | null => {
            const ctrl = AssetsMap.get(v);
            if (ctrl instanceof SpineController) return ctrl;
            for (const child of v.children) {
                const found = findSpine(child as PIXI.Container);
                if (found) return found;
            }
            return null;
        };
        const spineCtrl = findSpine(view);
        if (!spineCtrl) return { ok: false, error: "No spine element found" };
        return {
            ok: true,
            data: {
                currentAnimation: spineCtrl.getAnimation(),
                isLooping: spineCtrl.getIsCurrentAnimationLooping(),
                currentSkin: spineCtrl.getSkin(),
                animations: spineCtrl.getAnimations(),
                skins: spineCtrl.getSkinNames(),
                slots: spineCtrl.getSlotNames(),
                playOnStart: spineCtrl.getPlayOnStartData(),
            },
        };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // ANIMATION / TIMELINE
    // ══════════════════════════════════════════════════════════════════════════

    private static async _set_frame({ frame }: { frame: number }): Promise<Result> {
        PanelsManager.getInstance().timelinePanel?.gotoFrame(frame);
        return { ok: true, data: { frame: Model.getInstance().currentFrame } };
    }

    private static async _get_frame(_p: any): Promise<Result> {
        return { ok: true, data: { frame: Model.getInstance().currentFrame } };
    }

    private static async _set_keyframe({ name, frame }: { name: string; frame?: number }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = AssetsMap.get(view) as ContainerController;
        if (!ctrl?.setFrameProps) return { ok: false, error: "Element does not support keyframes" };
        const model = Model.getInstance();
        const target = frame !== undefined ? Math.max(0, Math.round(frame)) : model.currentFrame;
        const ts = McpRenderer.childTimeline(view);
        if (!ts) return { ok: false, error: `"${name}" is not inside an animation container` };
        if (ts.getFrame(target)) {
            // Existing keyframe: overwrite it with the current transform
            const prevFrame = model.currentFrame;
            model.currentFrame = target;
            ctrl.setFrameProps();
            model.currentFrame = prevFrame;
        } else {
            // New keyframe — same as the timeline's "Add Key Frame" (setFrameProps only updates existing ones)
            UndoManager.addFunction({
                type: UndoTaskType.UNDO_TIMELINE_CHANGE,
                timestamp: Date.now(),
                data: { controller: ctrl, obj: ts.duplicateFramesObject() } as UndoTimelineChangeData,
            });
            const added = ts.insertKeyFrame(target, {
                x: view.x, y: view.y, rotation: view.rotation,
                scaleX: view.scale.x, scaleY: view.scale.y, alpha: view.alpha,
                pivotX: view.pivot.x, pivotY: view.pivot.y,
                skewX: view.rotation - view.skew.x, skewY: view.rotation + view.skew.y,
            });
            if (!added) return { ok: false, error: `No earlier keyframe to extend from — set a keyframe at frame 0 first` };
            model.unsavedChanges = true;
            GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        }
        return { ok: true, data: { frame: target } };
    }

    private static async _delete_keyframe({ name, frame }: { name: string; frame: number }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = AssetsMap.get(view) as ContainerController;
        if (!ctrl) return { ok: false, error: "No controller" };
        const ts = McpRenderer.childTimeline(view);
        if (!ts) return { ok: false, error: "No timeline for element" };
        ts.deleteFrame(frame);
        return { ok: true };
    }

    private static async _list_keyframes({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ts = McpRenderer.childTimeline(view);
        if (!ts) return { ok: true, data: [] };
        const frames: any[] = [];
        for (const [frameNum, props] of (ts as any).frames) {
            frames.push({ frame: frameNum, ...props });
        }
        return { ok: true, data: frames.sort((a, b) => a.frame - b.frame) };
    }

    private static async _set_fps({ fps }: { fps: number }): Promise<Result> {
        Model.targetFPS = Math.max(1, Math.round(fps));
        GlobalEventDispatcher.getInstance().dispatchEvent("FPS_CHANGED", Model.targetFPS);
        return { ok: true, data: { fps: Model.targetFPS } };
    }

    private static async _add_frame({ frame, name }: { frame: number; name?: string }): Promise<Result> {
        const panel = PanelsManager.getInstance().timelinePanel;
        if (!panel) return { ok: false, error: "Timeline panel not available" };
        const f = Math.max(0, Math.round(frame));
        if (name) {
            const entry = panel.timelines.find(t => t.timeline.sc?.getView()?.name === name);
            if (!entry) return { ok: false, error: `No timeline found for element "${name}"` };
            entry.timeline.addFrame(f);
        } else {
            for (const entry of panel.timelines) entry.timeline.addFrame(f);
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("REFRESH_FRAME", f === 0);
        return { ok: true };
    }

    private static async _remove_frame({ frame, name }: { frame: number; name?: string }): Promise<Result> {
        const panel = PanelsManager.getInstance().timelinePanel;
        if (!panel) return { ok: false, error: "Timeline panel not available" };
        const f = Math.max(1, Math.round(frame));
        if (name) {
            const entry = panel.timelines.find(t => t.timeline.sc?.getView()?.name === name);
            if (!entry) return { ok: false, error: `No timeline found for element "${name}"` };
            entry.timeline.removeFrame(f);
        } else {
            for (const entry of panel.timelines) entry.timeline.removeFrame(f);
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("REFRESH_FRAME", f === 0);
        return { ok: true };
    }

    private static async _set_easing({ name, frame, easing }: { name: string; frame: number; easing: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = AssetsMap.get(view) as ContainerController;
        if (!ctrl) return { ok: false, error: "No controller" };
        const top = HierarchyManager.getInstance().getTop();
        const topCtrl = AssetsMap.get(top) as ContainerController;
        if (!topCtrl) return { ok: false, error: "No top-level container" };
        const ts = TemplatesManager.getChildTimeline(topCtrl.templateName, name);
        if (!ts) return { ok: false, error: `No timeline for element "${name}"` };
        const props = ts.getPrevKeyFrame(Math.round(frame));
        if (!props) return { ok: false, error: `No keyframe at or before frame ${frame}` };
        const valid = ["none", "linear", "easeIn", "easeOut", "easeInOut"];
        if (!valid.includes(easing)) return { ok: false, error: `Invalid easing "${easing}". Valid: ${valid.join(", ")}` };
        props.easing = easing;
        return { ok: true };
    }

    private static async _add_cue_point({ frame, label }: { frame: number; label: string }): Promise<Result> {
        const top = HierarchyManager.getInstance().getTop();
        const topCtrl = AssetsMap.get(top) as ContainerController;
        if (!topCtrl) return { ok: false, error: "No top asset" };
        const cuePoints = TemplatesManager.getCuePoints(topCtrl.templateName);
        if (!cuePoints) return { ok: false, error: "No cue points map" };
        cuePoints.set(frame, label);
        return { ok: true };
    }

    private static async _delete_cue_point({ frame }: { frame: number }): Promise<Result> {
        const top = HierarchyManager.getInstance().getTop();
        const topCtrl = AssetsMap.get(top) as ContainerController;
        if (!topCtrl) return { ok: false, error: "No top asset" };
        const cuePoints = TemplatesManager.getCuePoints(topCtrl.templateName);
        if (!cuePoints) return { ok: false, error: "No cue points map" };
        cuePoints.delete(frame);
        return { ok: true };
    }

    private static async _list_cue_points(_p: any): Promise<Result> {
        const top = HierarchyManager.getInstance().getTop();
        const topCtrl = AssetsMap.get(top) as ContainerController;
        if (!topCtrl) return { ok: false, error: "No top asset" };
        const cuePoints = TemplatesManager.getCuePoints(topCtrl.templateName);
        if (!cuePoints) return { ok: true, data: [] };
        return { ok: true, data: Array.from(cuePoints.entries()).map(([f, l]) => ({ frame: f, label: l })) };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // BONE / IK SYSTEM
    // ══════════════════════════════════════════════════════════════════════════

    private static async _get_bone_tree(_p: any): Promise<Result> {
        const bones: any[] = [];
        for (const [view, ctrl] of BonesMap.getMap()) {
            if (!view || view.destroyed) continue;
            bones.push({
                name: view.name,
                x: Math.round(view.x), y: Math.round(view.y),
                rotation: parseFloat(view.rotation.toFixed(4)),
                parentBone: ctrl.getParentBone()?.getView()?.name ?? null,
                childBones: ctrl.getChildBones().map(b => b.getView()?.name),
                boneLength: Math.round(ctrl.getBoneLength()),
                minAngle: ctrl.minAngle, maxAngle: ctrl.maxAngle,
            });
        }
        return { ok: true, data: bones };
    }

    private static async _set_parent_bone({ childName, parentName }: { childName: string; parentName: string }): Promise<Result> {
        const childView = McpRenderer.findByName(childName);
        if (!childView) return { ok: false, error: `Element "${childName}" not found` };

        let childBone = BonesMap.get(childView);
        if (!childBone) childBone = new BoneController(childView);

        if (parentName === "none" || !parentName) {
            childBone.setParentBone(null);
        } else {
            const parentView = McpRenderer.findByName(parentName);
            if (!parentView) return { ok: false, error: `Parent "${parentName}" not found` };
            if (!BonesMap.get(parentView)) new BoneController(parentView);
            childBone.setParentBone(parentView);
        }
        return { ok: true };
    }

    private static async _set_bone_constraint({ boneName, minAngle, maxAngle }: { boneName: string; minAngle: number; maxAngle: number }): Promise<Result> {
        const view = McpRenderer.findByName(boneName);
        if (!view) return { ok: false, error: `Bone "${boneName}" not found` };
        const bone = BonesMap.get(view);
        if (!bone) return { ok: false, error: `"${boneName}" is not a bone` };
        bone.minAngle = minAngle;
        bone.maxAngle = maxAngle;
        GraphicsController.hideConstraintWidget();
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // AI IMAGE GENERATION  (mirrors AiImageInspector.ts)
    // ══════════════════════════════════════════════════════════════════════════

    private static async _generate_image({ prompt, width = 1024, height = 1024, transparentBackground = false, modelId }: any): Promise<Result> {
        const model = Model.getInstance();
        model.insufficientCredits = false;
        model.imageGenerationInProgress = true;
        const payload: AiImageInterface = {
            prompt,
            width,
            height,
            transparentBackground,
            ...(modelId ? { modelId } : {}),
        };
        model.electron.fromBrowser({ message: "imagePrompt", payload });
        return { ok: true, data: { status: "generating", message: "Image generation started. The image will be added to the scene automatically when ready (~30s)." } };
    }

    private static async _image_to_image({ sourceImagePaths, prompt, initStrength = 0.35, transparentBackground = false, modelId }: any): Promise<Result> {
        if (!sourceImagePaths?.length) return { ok: false, error: "sourceImagePaths must be a non-empty array" };
        const model = Model.getInstance();
        model.insufficientCredits = false;
        model.imageGenerationInProgress = true;
        const payload: AiImageInterface = {
            prompt,
            width: 1024,
            height: 1024,
            transparentBackground,
            sourceImagePaths,
            sourceImagePath: sourceImagePaths[0],
            initStrength: Math.max(0.1, Math.min(0.9, initStrength)),
            ...(modelId ? { modelId } : {}),
        };
        model.electron.fromBrowser({ message: "imagePrompt", payload });
        return { ok: true, data: { status: "generating", message: `Image-to-image generation started for ${sourceImagePaths.length} source image(s). (~30s)` } };
    }

    private static async _reskin_images({ imagePaths, prompt, initStrength = 0.35, transparentBackground = false, modelId }: any): Promise<Result> {
        if (!imagePaths?.length) return { ok: false, error: "imagePaths must be a non-empty array" };
        const model = Model.getInstance();
        model.insufficientCredits = false;
        model.reskinInProgress = true;
        model.reskinDone = 0;
        model.reskinTotal = imagePaths.length;
        model.reskinPaths = new Set(imagePaths);
        const payload = {
            images: imagePaths,
            prompt,
            transparentBackground,
            initStrength: Math.max(0.1, Math.min(0.9, initStrength)),
            ...(modelId ? { modelId } : {}),
        };
        model.electron.fromBrowser({ message: "reskinSelection", payload });
        return { ok: true, data: { status: "reskinning", message: `Reskinning ${imagePaths.length} image(s). Each can take ~30 seconds.` } };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // SAVE / UNDO / MISC
    // ══════════════════════════════════════════════════════════════════════════

    private static async _undo(_p: any): Promise<Result> {
        // Same path as Cmd+Z (renderer.ts → InputHandler "undo"). Nothing listens for a
        // global "UNDO" event, which is what this used to dispatch.
        UndoManager.undo();
        return { ok: true };
    }

    private static async _redo(_p: any): Promise<Result> {
        // Same path as Cmd+Shift+Z
        if (UndoManager.redoTasks.length === 0) return { ok: false, error: "Nothing to redo" };
        UndoManager.redo();
        return { ok: true };
    }

    private static async _imprint_orientation({ names }: { names?: string[] }): Promise<Result> {
        const model = Model.getInstance();
        if (!model.assetsHolder) return { ok: false, error: "No scene loaded" };
        let named: PIXI.Container[] = [];
        if (names?.length) {
            named = names.map(n => McpRenderer.findByName(n)).filter(Boolean) as PIXI.Container[];
            const missing = names.filter(n => !McpRenderer.findByName(n));
            if (missing.length) return { ok: false, error: `Not found: ${missing.join(", ")}` };
        }
        // Named elements first; else the selection (e.g. btn state children from inside a
        // container); else all top-level scene children.
        const selected = named.length ? named : SelectionManager.getInstance().getDragTargets();
        const targets: PIXI.Container[] = selected.length > 0
            ? selected as PIXI.Container[]
            : [...model.assetsHolder.children] as PIXI.Container[];
        for (const child of targets) {
            GlobalEventDispatcher.getInstance().dispatchEvent("COPY_ORIENTATION", child);
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true, data: { imprinted: targets.map(t => t.name) } };
    }

    /** Starts the save; the main process writes the file and reports the outcome to the MCP tool. */
    private static async _save_scene(_p: any): Promise<Result> {
        const model = Model.getInstance();
        if (!model.assetsHolder) return { ok: false, error: "No scene is open." };
        if (Model.savingInProgress) return { ok: false, error: "A save is already in progress." };
        // As the editor's Save does: images are copied in, so the scene folder stands on its own
        await Interactions.saveScene({ exportAtlas: false, exportImages: true, sameLocation: true } as ExportType);
        return { ok: true };
    }

    private static async _generate_from_prompt({ prompt, apiKey }: { prompt: string; apiKey?: string }): Promise<Result> {
        const model = Model.getInstance();
        model.electron.fromBrowser({
            message: "aiHierarchyGenerate",
            payload: { prompt, apiKey: apiKey ?? "" },
        });
        return { ok: true, data: { status: "generating", message: "Scene generation started. The aiHierarchyResult message will update the scene when complete." } };
    }

    private static async _load_scene({ path }: { path: string }): Promise<Result> {
        const model = Model.getInstance();
        model.electron.fromBrowser({ message: "openScene", payload: { path } });
        return { ok: true };
    }

    private static async _set_stage_color({ color }: { color: number }): Promise<Result> {
        const model = Model.getInstance();
        StyleUtils.StageColor = color;
        applyStageBackground();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _set_resolution({ width, height }: { width: number; height: number }): Promise<Result> {
        AssetHolderController.getInstance().setResolution(width, height);
        GlobalEventDispatcher.getInstance().dispatchEvent("RESOLUTION_CHANGED");
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _rotate_orientation(_p: any): Promise<Result> {
        AssetHolderController.getInstance().rotateScreen();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _get_orientation(_p: any): Promise<Result> {
        const ahc = AssetHolderController.getInstance();
        const res = ahc.getResolution();
        return { ok: true, data: { orientation: ahc.getOrientation(), width: res.x, height: res.y } };
    }

    private static async _get_context(_p: any): Promise<Result> {
        const hm = HierarchyManager.getInstance();
        const hierarchy = hm.getHierarchy().map((c: any) => c.name ?? "?");
        const currentContainer = hierarchy.length > 0 ? hierarchy[hierarchy.length - 1] : "stage";
        const selected = SelectionManager.getInstance().getDragTargets().map((c: any) => c.name ?? "?");
        return { ok: true, data: { currentContainer, hierarchy, selected } };
    }

    private static async _focus_on_stage(_p: any): Promise<Result> {
        GlobalEventDispatcher.getInstance().dispatchEvent("FOCUS_ON_STAGE");
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _focus_on_item({ name }: { name: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        GlobalEventDispatcher.getInstance().dispatchEvent("FOCUS_ON_ITEM", view);
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // SKEW
    // ══════════════════════════════════════════════════════════════════════════

    private static async _set_skew({ name, skewX, skewY }: { name: string; skewX: number; skewY: number }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };
        ctrl.setSkew(skewX ?? 0, skewY ?? 0, true, true);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // ELEMENT FLAGS  (guide / editorOnly / locked / playOnStart / looping)
    // ══════════════════════════════════════════════════════════════════════════

    private static async _set_element_flags({ name, guide, editorOnly, locked, playOnStart, looping, usedInCode }: any): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = AssetsMap.get(view) as BaseController;
        if (!ctrl) return { ok: false, error: "No controller" };

        if (guide !== undefined) ctrl.guide = guide;
        if (editorOnly !== undefined) ctrl.editorOnly = editorOnly;
        if (locked !== undefined) ctrl.isLocked = locked;

        const cc = ctrl as ContainerController;
        if (playOnStart !== undefined && typeof cc.setPlayOnStartValue === "function") cc.setPlayOnStartValue(playOnStart);
        if (looping !== undefined && typeof cc.setLoopingValue === "function") cc.setLoopingValue(looping, true);
        if (usedInCode !== undefined && typeof cc.setUsedInCode === "function") cc.setUsedInCode(usedInCode, true);

        if (guide !== undefined || editorOnly !== undefined) {
            GlobalEventDispatcher.getInstance().dispatchEvent("PROPERTIES_CHANGED", { target: view, recordUndo: false });
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // TEMPLATE RENAME
    // ══════════════════════════════════════════════════════════════════════════

    private static async _rename_template({ oldName, newName }: { oldName: string; newName: string }): Promise<Result> {
        let templateName = oldName;
        // Allow passing an instance name instead of a template name
        if (!TemplatesManager.exists(oldName)) {
            const view = McpRenderer.findByName(oldName);
            const ctrl = view ? McpRenderer.ctrl(view) : undefined;
            const derived = (ctrl as any)?.templateName as string | undefined;
            if (derived && TemplatesManager.exists(derived)) {
                templateName = derived;
            } else {
                return { ok: false, error: `Template or instance "${oldName}" not found` };
            }
        }
        const capitalized = McpRenderer.templateCase(newName);
        if (TemplatesManager.exists(capitalized)) return { ok: false, error: `Template "${capitalized}" already exists` };
        TemplatesManager.replaceName(templateName, capitalized);
        GlobalEventDispatcher.getInstance().dispatchEvent("HIERARCHY_CHANGED");
        return { ok: true, data: { newName: capitalized } };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // FILTERS  (mirrors FiltersInspector.ts)
    // ══════════════════════════════════════════════════════════════════════════

    private static async _set_drop_shadow({ name, enabled, alpha, color, angle, blur, distance }: any): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };

        const current: PIXI.Filter[] = ctrl.getView()?.filters ?? [];

        if (enabled === false) {
            ctrl.setFilters(current.filter(f => !(f instanceof DropShadowFilter)));
        } else {
            const next = [...current];
            let dsf = next.find(f => f instanceof DropShadowFilter) as DropShadowFilter | undefined;
            if (!dsf) {
                dsf = new DropShadowFilter({ color: 0x000000, alpha: 0.5, blur: 5, distance: 10, rotation: 45, resolution: 2 });
                next.push(dsf);
            }
            if (alpha !== undefined) dsf.alpha = alpha;
            if (color !== undefined) dsf.color = color;
            if (angle !== undefined) dsf.rotation = angle;
            if (blur !== undefined) dsf.blur = blur;
            if (distance !== undefined) dsf.distance = distance;
            ctrl.setFilters(next);
        }

        GlobalEventDispatcher.getInstance().dispatchEvent("PROPERTIES_CHANGED", { target: view, recordUndo: false });
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _set_blur_filter({ name, enabled, blur }: any): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };

        const current: PIXI.Filter[] = ctrl.getView()?.filters ?? [];

        if (enabled === false) {
            ctrl.setFilters(current.filter(f => !(f instanceof BlurFilter)));
        } else {
            const next = [...current];
            let bf = next.find(f => f instanceof BlurFilter) as BlurFilter | undefined;
            if (!bf) {
                bf = new BlurFilter(blur ?? 5);
                next.push(bf);
            }
            if (blur !== undefined) bf.blur = blur;
            ctrl.setFilters(next);
        }

        GlobalEventDispatcher.getInstance().dispatchEvent("PROPERTIES_CHANGED", { target: view, recordUndo: false });
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _set_color_matrix_filter({ name, enabled, saturation }: any): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return { ok: false, error: "No controller" };

        const current: PIXI.Filter[] = ctrl.getView()?.filters ?? [];

        if (enabled === false) {
            ctrl.setFilters(current.filter(f => !(f instanceof ColorMatrixFilter)));
        } else {
            const next = [...current];
            let cmf = next.find(f => f instanceof ColorMatrixFilter) as ColorMatrixFilter | undefined;
            if (!cmf) {
                cmf = new ColorMatrixFilter();
                next.push(cmf);
            }
            if (saturation !== undefined) cmf.saturate(saturation);
            ctrl.setFilters(next);
        }

        GlobalEventDispatcher.getInstance().dispatchEvent("PROPERTIES_CHANGED", { target: view, recordUndo: false });
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // MASK  (mirrors MaskInspector.ts)
    // ══════════════════════════════════════════════════════════════════════════

    private static async _set_mask({ name, maskName }: { name: string; maskName?: string | null }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = AssetsMap.get(view) as ContainerController;
        if (!ctrl) return { ok: false, error: "No controller" };

        let maskView: PIXI.Container | null = null;
        if (maskName && maskName !== "none") {
            maskView = McpRenderer.findByName(maskName);
            if (!maskView) return { ok: false, error: `Mask element "${maskName}" not found` };
        }
        ctrl.setMask(maskView, true);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // SPINE PLAY-ON-START  (mirrors SpineInspector.ts)
    // ══════════════════════════════════════════════════════════════════════════

    private static async _set_spine_play_on_start({ name, playOnStart, animation, loop }: any): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);

        const findSpine = (v: PIXI.Container): SpineController | null => {
            const ctrl = AssetsMap.get(v);
            if (ctrl instanceof SpineController) return ctrl;
            for (const child of v.children) {
                const found = findSpine(child as PIXI.Container);
                if (found) return found;
            }
            return null;
        };
        const spineCtrl = findSpine(view);
        if (!spineCtrl) return { ok: false, error: "No spine element found" };

        // Validate before changing anything — an unknown name would be saved and fail at runtime
        const animations = spineCtrl.getAnimations();
        if (animation !== undefined && !animations.includes(animation)) {
            return { ok: false, error: `Unknown animation "${animation}". Available: ${animations.join(", ")}` };
        }
        if (playOnStart !== undefined) spineCtrl.setPlayOnStartValue(playOnStart, true);
        if (animation !== undefined) spineCtrl.setPlayOnStartAnimation(animation, true);
        if (loop !== undefined) spineCtrl.setPlayOnStartLoop(loop, true);

        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // CONTAINER TYPE  (mirrors NamesInspector.ts type dropdown)
    // ══════════════════════════════════════════════════════════════════════════

    // ══════════════════════════════════════════════════════════════════════════
    // NINE-SLICE
    // ══════════════════════════════════════════════════════════════════════════

    private static async _set_nine_slice({ name, left, top, right, bottom, width, height }: any): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = AssetsMap.get(view);
        if (!(ctrl as any)?.setType) return { ok: false, error: `"${name}" is not a sprite — nine-slice only applies to image elements` };
        const spriteCtrl = ctrl as any;

        const insetChanged = left !== undefined || top !== undefined || right !== undefined || bottom !== undefined;
        const alreadyNineSlice = spriteCtrl.getType?.() === "9slice";

        // Update inset options on the controller before (re)creating the NineSlicePlane
        if (insetChanged) {
            const current: number[] = spriteCtrl.getNineSliceOptions?.() ?? [40, 40, 40, 40];
            spriteCtrl.setNineSliceOptions([
                left   ?? current[0],
                top    ?? current[1],
                right  ?? current[2],
                bottom ?? current[3],
            ]);
        }

        // setType recreates the PIXI view when converting img→9slice, or when forced
        // (force=true when already 9slice and insets changed so SPRITE_TYPE_CHANGED fires
        //  and propagates the inset update to other template instances)
        spriteCtrl.setType("9slice", alreadyNineSlice && insetChanged);

        // view is stale after setType — get the freshly created NineSlicePlane
        const newView = spriteCtrl.getView() as PIXI.Container;
        if (width !== undefined) newView.width = width;
        if (height !== undefined) newView.height = height;
        // persists width/height to the current orientation slot and dispatches PROPERTIES_CHANGED
        // which propagates width/height to sibling template instances via setFromOriginal
        if (width !== undefined || height !== undefined) spriteCtrl.setCurrentTransform?.();

        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true, data: { width: newView.width, height: newView.height } };
    }

    private static async _set_container_type({ name, type }: { name: string; type: string }): Promise<Result> {
        const view = McpRenderer.findByName(name);
        if (!view) return McpRenderer.notFound(name);
        const ctrl = AssetsMap.get(view) as BaseController;
        if (!(ctrl instanceof ContainerController)) return { ok: false, error: `"${name}" is not a container` };
        if (!ContainerController.isAssetType(type)) {
            return { ok: false, error: `Invalid type "${type}". Valid values: ${ContainerController.assetTypes.join(", ")}` };
        }
        ctrl.type = type as import("./entities/ContainerController").AssetType;
        GlobalEventDispatcher.getInstance().dispatchEvent("PROPERTIES_CHANGED", { target: view, recordUndo: false });
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // TEST SCENE  — writes placements.json to ~/Documents/zStudioTest/
    // ══════════════════════════════════════════════════════════════════════════

    private static async _test_scene(_p: any): Promise<Result> {
        const model = Model.getInstance();
        if (!model.assetsHolder) return { ok: false, error: "No scene loaded" };
        await Interactions.saveScene(
            { exportAtlas: false, exportImages: true, sameLocation: false } as ExportType,
            "saveSceneTest"
        );
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // ALIGN / DISTRIBUTE  (mirrors PivotInspector.ts alignBtns via AlignDistribute)
    // ══════════════════════════════════════════════════════════════════════════

    private static async _align_elements({ names, alignment }: { names?: string[]; alignment: "left" | "center-x" | "right" | "top" | "center-y" | "bottom" }): Promise<Result> {
        let targets: PIXI.Container[];
        if (names && names.length > 0) {
            targets = names.map(n => McpRenderer.findByName(n)).filter(Boolean) as PIXI.Container[];
            if (targets.length === 0) return { ok: false, error: "None of the named elements were found" };
        } else {
            targets = SelectionManager.getInstance().getDragTargets();
        }
        if (targets.length === 0) return { ok: false, error: "No elements to align — pass names or select elements first" };

        switch (alignment) {
            case "left":     AlignDistribute.alignLeft(targets); break;
            case "center-x": AlignDistribute.alignVerticalCenter(targets); break;
            case "right":    AlignDistribute.alignRight(targets); break;
            case "top":      AlignDistribute.alignTop(targets); break;
            case "center-y": AlignDistribute.alignHorizontalCenter(targets); break;
            case "bottom":   AlignDistribute.alignBottom(targets); break;
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _distribute_elements({ names, axis }: { names?: string[]; axis: "horizontal" | "vertical" }): Promise<Result> {
        let targets: PIXI.Container[];
        if (names && names.length > 0) {
            targets = names.map(n => McpRenderer.findByName(n)).filter(Boolean) as PIXI.Container[];
            if (targets.length === 0) return { ok: false, error: "None of the named elements were found" };
        } else {
            targets = SelectionManager.getInstance().getDragTargets();
        }
        if (targets.length < 3) return { ok: false, error: "Need at least 3 elements to distribute" };

        if (axis === "horizontal") {
            AlignDistribute.distributeHorizontal(targets);
        } else {
            AlignDistribute.distributeVertical(targets);
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // TEXT OPERATIONS  (mirrors TextInspector.ts exact method calls)
    // ══════════════════════════════════════════════════════════════════════════

    private static _findTextController(name: string): { tc: TextController; tf: PIXI.Text; view: PIXI.Container } | { error: string } {
        const view = McpRenderer.findByName(name);
        if (!view) return { error: `Element "${name}" not found` };
        let foundCtrl: TextController | null = null;
        const tryFind = (v: PIXI.Container): boolean => {
            const ctrl = AssetsMap.get(v);
            if (ctrl instanceof TextController) { foundCtrl = ctrl; return true; }
            for (const child of v.children) { if (tryFind(child as PIXI.Container)) return true; }
            return false;
        };
        if (!tryFind(view)) return { error: `"${name}" is not a text element` };
        const tc = foundCtrl!;
        const tf = tc.getView() as unknown as PIXI.Text;
        return { tc, tf, view };
    }

    private static async _set_text_fill({ name, type, color, gradientColors }: {
        name: string;
        type: "solid" | "gradient";
        color?: number;
        gradientColors?: Array<{ color: number; percentage: number }>;
    }): Promise<Result> {
        const found = McpRenderer._findTextController(name);
        if ("error" in found) return { ok: false, error: found.error };
        const { tc, tf } = found;

        if (type === "solid") {
            if (color === undefined) return { ok: false, error: "color is required for solid fill" };
            tc.setSolidColorFill(color);
            tc.applyFill();
        } else {
            tc.setCurrentFillType("gradient");
            if (gradientColors && gradientColors.length > 0) {
                const gradientData = tc.getGradientData();
                if (gradientData) {
                    for (let i = 0; i < gradientColors.length; i++) {
                        gradientData.setColor(i, gradientColors[i].color);
                        gradientData.setPercentage(i, gradientColors[i].percentage);
                    }
                }
            }
            tc.applyFill();
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("TEXT_PROPERTIES_CHANGED", { target: tf, recordUndo: false });
        return { ok: true };
    }

    private static async _set_text_stroke({ name, color, thickness }: {
        name: string;
        color?: number;
        thickness?: number;
    }): Promise<Result> {
        const found = McpRenderer._findTextController(name);
        if ("error" in found) return { ok: false, error: found.error };
        const { tf } = found;

        if (color !== undefined) (tf as any).style.stroke = color;
        if (thickness !== undefined) (tf as any).style.strokeThickness = thickness;
        GlobalEventDispatcher.getInstance().dispatchEvent("TEXT_PROPERTIES_CHANGED", { target: tf, recordUndo: false });
        return { ok: true };
    }

    private static async _set_text_word_wrap({ name, enabled, width, breakWords }: {
        name: string;
        enabled?: boolean;
        width?: number;
        breakWords?: boolean;
    }): Promise<Result> {
        const found = McpRenderer._findTextController(name);
        if ("error" in found) return { ok: false, error: found.error };
        const { tc, tf } = found;

        if (enabled !== undefined) (tf as any).style.wordWrap = enabled;
        if (width !== undefined) (tf as any).style.wordWrapWidth = width;
        if (breakWords !== undefined) (tf as any).style.breakWords = breakWords;
        tc.updateHitArea(tf as any);
        GlobalEventDispatcher.getInstance().dispatchEvent("TEXT_PROPERTIES_CHANGED", { target: tf, recordUndo: false });
        return { ok: true };
    }

    private static async _set_text_drop_shadow({ name, enabled, alpha, color, angle, blur, distance }: {
        name: string;
        enabled?: boolean;
        alpha?: number;
        color?: number;
        angle?: number;
        blur?: number;
        distance?: number;
    }): Promise<Result> {
        const found = McpRenderer._findTextController(name);
        if ("error" in found) return { ok: false, error: found.error };
        const { tc, tf } = found;

        tc.saveStyleUndo();
        const style = (tf as any).style;
        if (enabled !== undefined) style.dropShadow = enabled;
        if (alpha !== undefined) style.dropShadowAlpha = alpha;
        if (color !== undefined) style.dropShadowColor = color;
        if (angle !== undefined) style.dropShadowAngle = angle;
        if (blur !== undefined) style.dropShadowBlur = blur;
        if (distance !== undefined) style.dropShadowDistance = distance;
        GlobalEventDispatcher.getInstance().dispatchEvent("TEXT_PROPERTIES_CHANGED", { target: tf, recordUndo: false });
        return { ok: true };
    }

    private static async _load_text_font_json({ name, path }: { name: string; path: string }): Promise<Result> {
        const found = McpRenderer._findTextController(name);
        if ("error" in found) return { ok: false, error: found.error };
        const { tc, tf } = found;

        await new Promise<void>((resolve) => {
            LoaderUtils.loadTextJson(path, tc, (_style: any) => {
                GlobalEventDispatcher.getInstance().dispatchEvent("TEXT_PROPERTIES_CHANGED", { target: tf, recordUndo: true });
                resolve();
            });
        });
        return { ok: true };
    }

    // ══════════════════════════════════════════════════════════════════════════
    // SPRITE OPERATIONS  (mirrors SpriteInspector.ts exact method calls)
    // ══════════════════════════════════════════════════════════════════════════

    private static _findSpriteController(name: string): { ctrl: SpriteController; view: PIXI.Container } | { error: string } {
        const view = McpRenderer.findByName(name);
        if (!view) return { error: `Element "${name}" not found` };
        const ctrl = AssetsMap.get(view);
        if (!(ctrl instanceof SpriteController)) return { error: `"${name}" is not a sprite element` };
        return { ctrl: ctrl as SpriteController, view };
    }

    private static async _replace_image({ name, path, resetTransforms }: { name: string; path: string; resetTransforms?: boolean }): Promise<Result> {
        const found = McpRenderer._findSpriteController(name);
        if ("error" in found) return { ok: false, error: found.error };
        const { view } = found;
        const parent = view.parent as PIXI.Container;

        await LoaderUtils.replaceImage(path, view as unknown as PIXI.Sprite);
        // The image takes the new file's name, and may be a new display object altogether
        const sprite = (parent.children.find(c => AssetsMap.get(c as PIXI.Container) instanceof SpriteController) ?? view) as PIXI.Container;
        const inherited = { image: McpRenderer.transformOf(sprite), parent: { name: parent.name, ...McpRenderer.transformOf(parent) } };
        if (resetTransforms) {
            McpRenderer.clearTransform(sprite);
            if (AssetsMap.get(parent)) McpRenderer.clearTransform(parent);
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        const texture = (sprite as any).texture as PIXI.Texture | undefined;
        return {
            ok: true,
            data: {
                name: sprite.name,
                path: McpRenderer.pathOf(sprite),
                width: texture?.width,
                height: texture?.height,
                ...(resetTransforms ? { cleared: inherited } : { inherited }),
            },
        };
    }

    /** An element's transform, leaving out anything at its default. */
    private static transformOf(view: PIXI.Container) {
        const round = (n: number) => Math.round(n * 1000) / 1000;
        const row: Record<string, number> = {};
        if (view.x) row.x = round(view.x);
        if (view.y) row.y = round(view.y);
        if (view.rotation) row.rotation = round(view.rotation);
        if (view.scale.x !== 1) row.scaleX = round(view.scale.x);
        if (view.scale.y !== 1) row.scaleY = round(view.scale.y);
        if (view.pivot.x) row.pivotX = round(view.pivot.x);
        if (view.pivot.y) row.pivotY = round(view.pivot.y);
        return row;
    }

    /** Every part under a component with its transform, so the transforms it ships with are known up front. */
    private static partsOf(from: PIXI.Container) {
        const parts: any[] = [];
        const visit = (parent: PIXI.Container) => {
            for (const child of parent.children as PIXI.Container[]) {
                const ctrl = AssetsMap.get(child) as any;
                if (!ctrl || child.name === "crosshair") continue;
                const row: any = { path: McpRenderer.pathOf(child), type: ctrl.type ?? "unknown", ...McpRenderer.transformOf(child) };
                const [p, l] = [ctrl.orientationProps?.get(Orientation.PORTRAIT), ctrl.orientationProps?.get(Orientation.LANDSCAPE)];
                if (p && l && ["x", "y", "scaleX", "scaleY", "rotation", "pivotX", "pivotY"].some(k => Math.abs((p[k] ?? 0) - (l[k] ?? 0)) > 0.001)) row.differsByOrientation = true;
                const texture = (child as any).texture as PIXI.Texture | undefined;
                if (texture && !(child instanceof PIXI.Text)) { row.artWidth = texture.width; row.artHeight = texture.height; }
                parts.push(row);
                visit(child);
            }
        };
        visit(from);
        return parts;
    }

    /** Back to no offset, rotation, scale or pivot, in both orientations and on every instance of the template. */
    private static clearTransform(view: PIXI.Container) {
        const ctrl = McpRenderer.ctrl(view);
        if (!ctrl) return;
        const parentCtrl = view.parent ? AssetsMap.get(view.parent as PIXI.Container) as ContainerController | undefined : undefined;
        const peers = (parentCtrl?.templateName ? TemplatesManager.getAllControllers(parentCtrl.templateName) : [])
            .map(c => c.getView()?.getChildByName(view.name!) as PIXI.Container | null)
            .map(v => v && McpRenderer.ctrl(v));
        ctrl.recordOrientation(true);
        for (const c of new Set([ctrl, ...peers])) {
            if (!c) continue;
            for (const o of [Orientation.PORTRAIT, Orientation.LANDSCAPE]) {
                Object.assign(OrientationUtils.getOrientationProps(c, o) ?? {}, { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, pivotX: 0, pivotY: 0 });
            }
        }
        ctrl.setPivot(new PIXI.Point(0, 0));
        ctrl.setTransform(0, 0, 0, 1, 1, true, true);
    }

    private static async _trim_image({ name }: { name: string }): Promise<Result> {
        const found = McpRenderer._findSpriteController(name);
        if ("error" in found) return { ok: false, error: found.error };
        const { ctrl } = found;

        if (!ctrl.filePath) return { ok: false, error: "Sprite has no file path to trim" };
        const success = await new Promise<boolean>((resolve) => {
            // silent: report back to the AI instead of opening a popup in front of the user
            UIUtils.trimImage(ctrl.filePath!, (ok: boolean) => resolve(ok), true);
        });
        if (!success) return { ok: false, error: "Nothing to trim — the image has no transparent border" };
        SelectionManager.applyListenersOnlyToSelection();
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }

    private static async _set_sprite_type({ name, type }: { name: string; type: "img" | "9slice" }): Promise<Result> {
        const found = McpRenderer._findSpriteController(name);
        if ("error" in found) return { ok: false, error: found.error };
        const { ctrl } = found;

        ctrl.setType(type);
        GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
        return { ok: true };
    }
}
