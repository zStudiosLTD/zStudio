import "../../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { McpRenderer } from "../../McpRenderer";
import { ContainerController } from "../../entities/ContainerController";
import { HierarchyManager } from "../../HierarchyManager";
import { SelectionManager } from "../../entities/SelectionManager";
import { TemplatesManager } from "../TemplatesManager";
import { AssetsMap } from "../AssetsMap";
import { BonesMap } from "../BonesMap";
import { UndoManager } from "../../UndoManager";
import { Model } from "../../Model";
import { PanelsManager } from "../../PanelsManager";
import { setupModel, resetModel } from "../../../test-utils";

// The character-animation MCP tools, driven through McpRenderer.handle() against real
// controllers and timelines (see utils/rig).

const call = (tool: string, payload: any = {}) => McpRenderer.handle(tool, payload);

// puppet (Puppet, animation):
//   body ── upperArm ── foreArm ── hand
//        └── thigh ── shin ── foot
// Pivots at the top of each bone; the arm hangs in front of the torso.
const PARTS: [string, number, number, [number, number, number, number]][] = [
    ["body", 0, 0, [0, 0, 40, 100]],
    ["upperArm", 20, 10, [-5, 0, 10, 40]],
    ["foreArm", 20, 50, [-5, 0, 10, 40]],
    ["hand", 20, 90, [-5, 0, 10, 12]],
    ["thigh", 20, 100, [-6, 0, 12, 50]],
    ["shin", 20, 150, [-6, 0, 12, 50]],
    ["foot", 20, 200, [-4, 0, 24, 8]],
];

describe("character animation tools", () => {
    let holder: PIXI.Container;
    let puppet: PIXI.Container;

    const container = (parent: PIXI.Container, name: string, template: string, type: any = "asset") => {
        const v = new PIXI.Container();
        v.name = name;
        parent.addChild(v);
        new ContainerController(name, type, template, v);
        return v;
    };
    const timeline = (name: string) => TemplatesManager.getChildTimeline("Puppet", name)!;
    const view = (name: string) => puppet.getChildByName(name) as PIXI.Container;

    beforeAll(() => {
        jest.spyOn(PanelsManager, "getInstance").mockReturnValue(new Proxy({}, { get: () => jest.fn() }) as any);
    });
    afterAll(() => jest.restoreAllMocks());

    beforeEach(() => {
        setupModel();
        Model.getInstance().currentFrame = 0;
        UndoManager.tasks = [];
        UndoManager.redoTasks = [];
        UndoManager.curreFrameTasks = [];
        holder = new PIXI.Container();
        holder.name = "main";
        new PIXI.Container().addChild(holder);
        new ContainerController("main", "none", "Main", holder);
        HierarchyManager.getInstance().setHierarchy([holder]);
        puppet = container(holder, "puppet", "Puppet", "animation");
        container(holder, "crate", "Crate");
        for (const [name, x, y, [x0, y0, w, h]] of PARTS) {
            const v = container(puppet, name, name.charAt(0).toUpperCase() + name.slice(1));
            const g = new PIXI.Graphics();
            g.beginFill(0xffffff).drawRect(x0, y0, w, h).endFill();
            v.addChild(g);
            v.position.set(x, y);
            timeline(name).setKeyFrame(0, x, y, 0, 1, 1, 1, 0, 0, "linear", 0);
        }
    });

    afterEach(() => {
        SelectionManager.getInstance().clearDragTargets();
        TemplatesManager.get().clear();
        AssetsMap.clear();
        BonesMap.clear();
        HierarchyManager.getInstance().setHierarchy([]);
        resetModel();
    });

    describe("rig_character", () => {
        it("returns the bone tree and IK chains, and leaves the scene and the editor's bones alone", async () => {
            const r = await call("rig_character", { name: "puppet" });
            expect(r.ok).toBe(true);
            expect(r.data.root).toBe("body");
            expect(r.data.tree.split("\n")).toEqual(["body [root]", "  upperArm", "    foreArm", "      hand", "  thigh", "    shin", "      foot"]);
            expect(r.data.ikChains).toEqual({ hand: ["upperArm", "foreArm", "hand"], foot: ["thigh", "shin", "foot"] });
            expect(BonesMap.getMap().size).toBe(0);
            expect((Model.getInstance() as any)._unsavedChanges).toBe(false);
        });

        it("applies hierarchy fixes", async () => {
            const fixed = await call("rig_character", { name: "Puppet", hierarchy: '{"hand":"body"}' });
            expect(fixed.data.tree).toMatch(/\n {2}hand\b/);
            expect(fixed.data.ikChains).toEqual({ foot: ["thigh", "shin", "foot"] });
        });

        it("explains what's wrong", async () => {
            expect((await call("rig_character", { name: "nobody" })).error).toMatch(/not found/);
            expect((await call("rig_character", { name: "crate" })).error).toMatch(/set_container_type/);
            expect((await call("rig_character", { name: "puppet", hierarchy: "{oops" })).error).toMatch(/JSON object string/);
            expect((await call("rig_character", { name: "puppet", restFrom: "nobody" })).error).toMatch(/not found/);
        });
    });

    describe("animate_character", () => {
        const crouch = JSON.stringify({
            frames: 30,
            keys: [
                { f: 0, ease: "easeInOut", ik: { foot: "rest" } },
                { f: 15, ease: "easeInOut", root: [0, 20, 5], j: { upperArm: 40, foreArm: -30 }, ik: { foot: "rest" } },
                { f: 29, reset: true, ik: { foot: "rest" } },
            ],
        });

        it("with tolerance 0, writes a keyframe on every frame and reports a clean joint check", async () => {
            const r = await call("animate_character", { name: "puppet", spec: crouch, tolerance: 0 });
            expect(r.ok).toBe(true);
            expect(r.data).toMatchObject({ template: "Puppet", frames: 30, keyframes: { total: 30 * PARTS.length, perPartMin: 30, perPartMax: 30, ofAllFrames: "100%" } });
            expect(r.data.check).toMatchObject({ maxDriftPx: 0, pass: true });
            expect(r.warnings).toBeUndefined();
            const keys = [...timeline("hand").getAllFrames().keys()].sort((a, b) => a - b); // tolerance 0: every frame
            expect(keys).toEqual(Array.from({ length: 30 }, (_, i) => i));
            expect(timeline("hand").getFrame(3)!.endFrame).toBe(3);
            expect(timeline("hand").getFrame(29)!.endFrame).toBe(29);
            // The pinned foot stays put while the body dips
            for (const f of [0, 7, 15, 22]) {
                expect(timeline("foot").getFrame(f)!.x).toBeCloseTo(20, 6);
                expect(timeline("foot").getFrame(f)!.y).toBeCloseTo(200, 6);
            }
            expect(timeline("body").getFrame(15)!.y).toBeCloseTo(20);
            expect((Model.getInstance() as any)._unsavedChanges).toBe(true);
        });

        it("is one undo step: every part's timeline is queued in the same group", async () => {
            await call("animate_character", { name: "puppet", spec: crouch });
            expect(UndoManager.curreFrameTasks.filter(t => t.type === "undoTimelineChange")).toHaveLength(PARTS.length);
        });

        it("by default keys only where the editor's tween would stray, with real easings, and stays within tolerance", async () => {
            const swing = JSON.stringify({
                frames: 61,
                keys: [{ f: 0, ease: "easeInOut" }, { f: 30, ease: "easeInOut", j: { upperArm: -150, foreArm: 90 }, root: [10, 0, 0] }, { f: 60 }],
            });
            const r = await call("animate_character", { name: "puppet", spec: swing });
            expect(r.ok).toBe(true);
            // the legs and body only translate: a tween reproduces that from very few keys
            expect([...timeline("foot").getAllFrames().keys()].length).toBeLessThanOrEqual(5);
            // the swinging arm needs more, but far from every frame
            const armKeys = [...timeline("foreArm").getAllFrames().keys()].length;
            expect(armKeys).toBeGreaterThan(3);
            expect(armKeys).toBeLessThan(40);
            expect(r.data.keyframes.total).toBeLessThan(61 * PARTS.length * 0.5);
            const easings = [...timeline("foreArm").getAllFrames().values()].map(k => k.easing);
            expect(easings.some(e => e !== "linear")).toBe(true);
            // measured as the editor plays it: within ~2x the 1px tolerance at the joints
            expect(r.data.check.maxDriftPx).toBeLessThanOrEqual(2);
            // a looser tolerance writes fewer keys and drifts more
            const loose = await call("animate_character", { name: "puppet", spec: swing, tolerance: 6 });
            expect(loose.data.keyframes.total).toBeLessThan(r.data.keyframes.total);
            expect(loose.data.check.maxDriftPx).toBeGreaterThan(r.data.check.maxDriftPx);
        });

        it("measures from another template's rest pose with rig.restFrom", async () => {
            // Bake a pose, then bake again from it: without restFrom the second bake would
            // treat the crouched frame 0 as rest. With restFrom = an untouched copy it doesn't.
            const original = container(holder, "original", "Original", "animation");
            for (const [name, x, y, [x0, y0, w, h]] of PARTS) {
                const v = container(original, name, name.charAt(0).toUpperCase() + name.slice(1) + "O");
                v.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(x0, y0, w, h).endFill());
                v.position.set(x, y);
                TemplatesManager.getChildTimeline("Original", name)!.setKeyFrame(0, x, y, 0, 1, 1, 1, 0, 0, "linear", 0);
            }
            const held = (extra: object) => JSON.stringify({ ...extra, frames: 2, keys: [{ f: 0, j: { upperArm: 30 } }, { f: 1 }] });
            await call("animate_character", { name: "puppet", spec: held({}) });
            await call("animate_character", { name: "puppet", spec: held({}) });
            const drifted = timeline("upperArm").getFrame(0)!.rotation;
            expect(drifted).toBeCloseTo((60 * Math.PI) / 180); // measured from the already-rotated frame 0
            const r = await call("animate_character", { name: "puppet", spec: held({ rig: { restFrom: "Original" } }) });
            expect(r.ok).toBe(true);
            expect(timeline("upperArm").getFrame(0)!.rotation).toBeCloseTo((30 * Math.PI) / 180);
        });

        it("passes IK reach problems on as warnings", async () => {
            const spec = JSON.stringify({ frames: 2, keys: [{ f: 0, root: [0, -30, 0], ik: { foot: "rest" } }, { f: 1, root: [0, -30, 0], ik: { foot: "rest" } }] });
            const r = await call("animate_character", { name: "puppet", spec });
            expect(r.warnings).toEqual([{ code: "ik_reach", msg: expect.stringMatching(/out of reach by 30\.0px/) }]);
        });

        it("returns spec errors without touching the timelines", async () => {
            const r = await call("animate_character", { name: "puppet", spec: '{"frames":10,"keys":[{"f":0,"j":{"tail":5}}]}' });
            expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/Unknown parts in j\/place: tail/) });
            expect([...timeline("hand").getAllFrames().keys()]).toEqual([0]);
        });
    });

    describe("check_animation", () => {
        it("measures detachment in a hand-keyed animation, including between keys", async () => {
            // Swing the upper arm 90° but leave the forearm where it was: it comes apart
            timeline("upperArm").setKeyFrame(0, 20, 10, 0, 1, 1, 1, 0, 0, "linear", 19);
            timeline("upperArm").setKeyFrame(20, 20, 10, -Math.PI / 2, 1, 1, 1, 0, 0, "linear", 20);
            timeline("foreArm").setKeyFrame(20, 20, 50, 0, 1, 1, 1, 0, 0, "linear", 20);
            timeline("foreArm").setEndFrame(0, 19);
            const r = await call("check_animation", { name: "puppet" });
            expect(r.ok).toBe(true);
            expect(r.data.frames).toBe(21);
            expect(r.data.maxDriftPx).toBeGreaterThan(50);
            expect(r.data.worst).toEqual({ frame: 20, part: "foreArm" });
            expect(r.data.pass).toBe(false);
        });
    });

    describe("preview_animation", () => {
        it("fails cleanly when there is no renderer", async () => {
            (Model.getInstance() as any).renderer = undefined;
            const r = await call("preview_animation", { name: "puppet" });
            expect(r).toEqual({ ok: false, error: expect.stringMatching(/graphics context/) });
        });
    });
});
