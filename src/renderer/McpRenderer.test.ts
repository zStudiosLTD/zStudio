import "../test-utils/load-renderer";
import * as fs from "fs";
import * as path from "path";
import * as PIXI from "pixi.js";
import { McpRenderer } from "./McpRenderer";
import { ContainerController } from "./entities/ContainerController";
import { SpriteController } from "./entities/SpriteController";
import { AssetHolderController, Orientation } from "./AssetHolderController";
import { HierarchyManager } from "./HierarchyManager";
import { SelectionManager } from "./entities/SelectionManager";
import { TemplatesManager } from "./utils/TemplatesManager";
import { AssetsMap } from "./utils/AssetsMap";
import { StyleUtils } from "./utils/StyleUtils";
import { OrientationUtils, OrientationProps } from "./utils/OrientationUtils";
import { UndoManager } from "./UndoManager";
import { Model } from "./Model";
import { Interactions } from "./Interactions";
import { PanelsManager } from "./PanelsManager";
import { LoaderUtils } from "./utils/LoaderUtils";
import { setupModel, resetModel } from "../test-utils";

// McpRenderer executes MCP tool calls inside the renderer. These tests drive
// McpRenderer.handle() — the same entry point main.ts's "mcp-request" listener uses —
// against real controllers.

const call = (tool: string, payload: any = {}) => McpRenderer.handle(tool, payload);

describe("McpRenderer", () => {
  let holder: PIXI.Container;

  // Scene: main ─┬─ box (Box)
  //              └─ walker (Walker, animation) ── leg (Leg)
  const container = (parent: PIXI.Container, name: string, template: string, type: any = "asset") => {
    const v = new PIXI.Container();
    v.name = name;
    parent.addChild(v);
    new ContainerController(name, type, template, v);
    return v;
  };

  // Selecting an element re-renders the panels; the real PanelsManager can't be built
  // headless (its inspectors load textures), so tools only see a do-nothing stub.
  beforeAll(() => {
    jest.spyOn(PanelsManager, "getInstance").mockReturnValue(new Proxy({}, { get: () => jest.fn() }) as any);
  });
  afterAll(() => jest.restoreAllMocks());

  beforeEach(() => {
    setupModel();
    Model.getInstance().currentFrame = 0;
    (AssetHolderController.getInstance() as any).orientation = Orientation.LANDSCAPE;
    UndoManager.tasks = [];
    UndoManager.redoTasks = [];
    UndoManager.curreFrameTasks = [];
    holder = new PIXI.Container();
    holder.name = "main";
    new PIXI.Container().addChild(holder);
    new ContainerController("main", "none", "Main", holder);
    HierarchyManager.getInstance().setHierarchy([holder]);
    container(holder, "box", "Box");
    const walker = container(holder, "walker", "Walker", "animation");
    container(walker, "leg", "Leg");
  });

  afterEach(() => {
    SelectionManager.getInstance().clearDragTargets();
    TemplatesManager.get().clear();
    AssetsMap.clear();
    HierarchyManager.getInstance().setHierarchy([]);
    resetModel();
  });

  it("every tool the MCP server forwards has a handler here", () => {
    const src = fs.readFileSync(path.join(__dirname, "../electron/McpServer.ts"), "utf-8");
    const forwarded = new Set([...src.matchAll(/(?:this\.call\(|ipcCall\(this\.win, )"([a-z_]+)"/g)].map((m) => m[1]));
    expect(forwarded.size).toBeGreaterThan(50);
    const missing = [...forwarded].filter((n) => typeof (McpRenderer as any)["_" + n] !== "function");
    expect(missing).toEqual([]);
  });

  it("unknown tools and thrown errors come back as { ok: false }", async () => {
    expect(await call("no_such_tool")).toEqual({ ok: false, error: "Unknown tool: no_such_tool" });
    const spy = jest.spyOn(McpRenderer as any, "_get_frame").mockRejectedValue(new Error("boom"));
    expect(await call("get_frame")).toEqual({ ok: false, error: "boom" });
    spy.mockRestore();
  });

  describe("inspection", () => {
    it("list_elements reports every element with its path, omitting default transforms", async () => {
      const { data } = await call("list_elements");
      const byName = Object.fromEntries(data.map((e: any) => [e.name, e]));
      expect(byName.box).toEqual({ name: "box", path: "box", templateName: "Box", type: "asset", x: 0, y: 0 });
      expect(byName.walker).toMatchObject({ path: "walker", children: 1 });
      expect(byName.leg.path).toBe("walker/leg");
      (holder.getChildByName("box") as PIXI.Container).scale.set(2, 2);
      expect((await call("list_elements")).data.find((e: any) => e.name === "box")).toMatchObject({ scaleX: 2, scaleY: 2 });
    });

    it("list_elements with a parent lists only its direct children, or more with depth", async () => {
      const walker = holder.getChildByName("walker") as PIXI.Container;
      container(holder.getChildByName("walker") as PIXI.Container, "arm", "Arm");
      container(walker.getChildByName("leg") as PIXI.Container, "foot", "Foot");
      expect((await call("list_elements", { parent: "walker" })).data.map((e: any) => e.name)).toEqual(["leg", "arm"]);
      expect((await call("list_elements", { parent: "walker", depth: 2 })).data.map((e: any) => e.path)).toEqual(["walker/leg", "walker/leg/foot", "walker/arm"]);
      expect((await call("list_elements", { parent: "root" })).data.map((e: any) => e.name)).toEqual(["box", "walker"]);
      expect((await call("list_elements", { parent: "ghost" })).ok).toBe(false);
    });

    it("resolves slash paths from the current context or the scene root", async () => {
      const walker = holder.getChildByName("walker") as PIXI.Container;
      container(walker.getChildByName("leg") as PIXI.Container, "foot", "Foot");
      expect((await call("get_element", { name: "walker/leg/foot" })).data).toMatchObject({ name: "foot", path: "walker/leg/foot" });
      expect((await call("get_element", { name: "leg/foot" })).data.name).toBe("foot"); // unique first segment
      HierarchyManager.getInstance().setHierarchy([holder, walker]);
      expect((await call("get_element", { name: "leg/foot" })).data.name).toBe("foot"); // relative to context
      expect((await call("get_element", { name: "walker/ghost" })).ok).toBe(false);
    });

    it("refuses a name used under different parents instead of guessing", async () => {
      const a = container(holder, "reelsA", "ReelsA");
      const b = container(holder, "reelsB", "ReelsB");
      container(a, "strip", "StripA");
      container(b, "strip", "StripB");
      const r = await call("set_transform", { name: "strip", x: 5 });
      expect(r.ok).toBe(false);
      expect(r.error).toMatch(/"reelsA\/strip".*"reelsB\/strip".*path/);
      expect((await call("set_transform", { name: "reelsB/strip", x: 5 })).ok).toBe(true);
      expect(b.getChildByName("strip")!.x).toBe(5);
      expect(a.getChildByName("strip")!.x).toBe(0);
    });

    it("treats the same child of several instances of one template as one element", async () => {
      container(container(holder, "btnA", "Btn"), "upState", "Up");
      container(container(holder, "btnB", "Btn"), "upState", "Up");
      expect((await call("get_element", { name: "upState" })).ok).toBe(true);
    });

    it("get_element returns details or a not-found error", async () => {
      expect((await call("get_element", { name: "walker" })).data).toMatchObject({ name: "walker", type: "animation", templateName: "Walker" });
      expect(await call("get_element", { name: "ghost" })).toEqual({ ok: false, error: 'Element "ghost" not found' });
    });

    describe("get_global_position", () => {
      const rect = (parent: PIXI.Container, x: number, y: number, w: number, h: number, name?: string) => {
        const g = new PIXI.Graphics().beginFill(0xffffff).drawRect(x, y, w, h).endFill();
        if (name) g.name = name;
        parent.addChild(g);
        return g;
      };
      let walker: PIXI.Container;
      let leg: PIXI.Container;

      beforeEach(() => {
        AssetHolderController.getInstance().getResolution().set(1000, 500);
        walker = holder.getChildByName("walker") as PIXI.Container;
        leg = walker.getChildByName("leg") as PIXI.Container;
        walker.position.set(100, 50);
        walker.scale.set(2);
        leg.position.set(10, 20);
        rect(leg, 0, 0, 30, 40);
      });

      it("converts through scaled, nested parents to stage coordinates", async () => {
        const { data } = await call("get_global_position", { name: "walker/leg" });
        expect(data).toMatchObject({ path: "walker/leg", x: 120, y: 90, onScreen: "inside" });
        expect(data.bounds).toEqual({ x: 120, y: 90, width: 60, height: 80 });
        expect(data.stage).toMatchObject({ width: 1000, height: 500 });
      });

      it("is not affected by the editor's zoom and pan", async () => {
        holder.position.set(333, 77);
        holder.scale.set(0.37);
        const { data } = await call("get_global_position", { name: "walker/leg" });
        expect([data.x, data.y]).toEqual([120, 90]);
        expect(data.bounds).toEqual({ x: 120, y: 90, width: 60, height: 80 });
      });

      it("reports whether the bounds are on screen", async () => {
        walker.x = 1000; // leg spans 1020-1080 on a 1000-wide stage
        expect((await call("get_global_position", { name: "walker/leg" })).data.onScreen).toBe("outside");
        walker.x = 950; // 970-1030
        expect((await call("get_global_position", { name: "walker/leg" })).data.onScreen).toBe("partial");
      });

      it("counts an element flush with the screen edge as inside, under any zoom", async () => {
        walker.scale.set(1);
        leg.position.set(0, 0);
        walker.position.set(970, 460); // leg is 30x40, so it ends exactly at 1000x500
        for (const zoom of [1, 0.37, 0.7594015075477789, 1.18]) {
          holder.position.set(363.6667207856586, 314.7861519684461);
          holder.scale.set(zoom);
          expect((await call("get_global_position", { name: "walker/leg" })).data.onScreen).toBe("inside");
        }
      });

      it("combines visibility and alpha with every ancestor", async () => {
        walker.alpha = 0.5;
        leg.alpha = 0.5;
        expect((await call("get_global_position", { name: "walker/leg" })).data).toMatchObject({ visible: true, alpha: 0.25 });
        walker.visible = false;
        expect((await call("get_global_position", { name: "walker/leg" })).data.visible).toBe(false);
        expect(walker.visible).toBe(false);
      });

      it("leaves editor overlays out of the bounds and restores them", async () => {
        const crosshair = rect(leg, -500, -500, 25, 25, "crosshair");
        const empty = container(holder, "empty", "Empty");
        const emptyCrosshair = rect(empty, 0, 0, 25, 25, "crosshair");

        expect((await call("get_global_position", { name: "walker/leg" })).data.bounds).toEqual({ x: 120, y: 90, width: 60, height: 80 });
        expect((await call("get_global_position", { name: "empty" })).data).toMatchObject({ bounds: null, onScreen: null });
        expect([crosshair.visible, emptyCrosshair.visible]).toEqual([true, true]);
      });

      it("returns a not-found error", async () => {
        expect(await call("get_global_position", { name: "ghost" })).toEqual({ ok: false, error: 'Element "ghost" not found' });
      });
    });

    describe("capture_scene", () => {
      let render: jest.Mock;
      let seen: { x: number; y: number; scale: number; grid: boolean };
      let pixels: jest.SpyInstance;
      const picture = ([r, g, b]: number[]) => ({ data: Uint8ClampedArray.from([r, g, b, 255, r, g, b, 255]) });
      const BLACK = [0, 0, 0];

      beforeEach(() => {
        AssetHolderController.getInstance().getResolution().set(1000, 500);
        const model = Model.getInstance();
        model.assetsHolder = holder;
        const grid = new PIXI.Graphics();
        grid.name = "btmLinesHolder";
        holder.addChild(grid);
        render = jest.fn(() => { seen = { x: holder.x, y: holder.y, scale: holder.scale.x, grid: grid.visible }; });
        model.renderer = { render, extract: { canvas: () => document.createElement("canvas") } } as any;
        pixels = jest.spyOn(CanvasRenderingContext2D.prototype, "getImageData").mockReturnValue(picture([74, 74, 74]) as any);
      });

      afterEach(() => pixels.mockRestore());

      afterEach(() => { Model.getInstance().renderer = undefined; });

      it("renders the stage alone at a small default size, then restores the editor view", async () => {
        holder.position.set(333, 77);
        holder.scale.set(0.37);
        const grid = holder.getChildByName("btmLinesHolder") as PIXI.Graphics;

        const { ok, data } = await call("capture_scene");

        expect(ok).toBe(true);
        expect(data.mimeType).toBe("image/jpeg");
        expect(data.base64).toBeTruthy();
        expect(data.base64).not.toContain("data:");
        expect(data.image).toEqual({ width: 512, height: 256 });
        expect(data.stage).toMatchObject({ width: 1000, height: 500 });
        // During the render: no zoom or pan, grid hidden
        expect(seen).toEqual({ x: 0, y: 0, scale: 0.512, grid: false });
        // Afterwards: as the user left it
        expect([holder.x, holder.y, holder.scale.x, grid.visible]).toEqual([333, 77, 0.37, true]);
      });

      it("honors maxSize but never upscales", async () => {
        expect((await call("capture_scene", { maxSize: 128 })).data.image).toEqual({ width: 128, height: 64 });
        AssetHolderController.getInstance().getResolution().set(300, 200);
        expect((await call("capture_scene", { maxSize: 1024 })).data.image).toEqual({ width: 300, height: 200 });
      });

      it("restores the editor view when rendering fails", async () => {
        holder.position.set(333, 77);
        render.mockImplementation(() => { throw new Error("context lost"); });
        expect(await call("capture_scene")).toEqual({ ok: false, error: "context lost" });
        expect(holder.x).toBe(333);
      });

      describe("when graphics fail", () => {
        const stage = StyleUtils.StageColor;
        afterEach(() => { (StyleUtils as any).StageColor = stage; });

        it("retries a black image on a non-black stage, and returns the good one", async () => {
          (StyleUtils as any).StageColor = 0x1d1a26;
          pixels.mockReturnValueOnce(picture(BLACK) as any);
          const r = await call("capture_scene");
          expect(r.ok).toBe(true);
          expect(pixels).toHaveBeenCalledTimes(2);
          expect(render).toHaveBeenCalledTimes(2);
        });

        it("returns an error, not a black image, when it stays black", async () => {
          (StyleUtils as any).StageColor = 0x1d1a26;
          pixels.mockReturnValue(picture(BLACK) as any);
          const r = await call("capture_scene");
          expect(r.ok).toBe(false);
          expect(r.error).toMatch(/Could not capture/);
          expect(r.data).toBeUndefined();
          expect(render).toHaveBeenCalledTimes(3);
        });

        it("returns an error when the graphics context is lost, without rendering", async () => {
          (Model.getInstance().renderer as any).gl = { isContextLost: () => true };
          const r = await call("capture_scene");
          expect(r.ok).toBe(false);
          expect(render).not.toHaveBeenCalled();
        });

        it("recovers when the context comes back", async () => {
          let lost = true;
          (Model.getInstance().renderer as any).gl = { isContextLost: () => lost };
          setTimeout(() => { lost = false; }, 50);
          expect((await call("capture_scene")).ok).toBe(true);
        });

        it("accepts a black image on a black stage", async () => {
          (StyleUtils as any).StageColor = 0;
          pixels.mockReturnValue(picture(BLACK) as any);
          expect((await call("capture_scene")).ok).toBe(true);
        });

        it("still restores the editor view after failing", async () => {
          (StyleUtils as any).StageColor = 0x1d1a26;
          holder.position.set(333, 77);
          holder.scale.set(0.37);
          pixels.mockReturnValue(picture(BLACK) as any);
          await call("capture_scene");
          expect([holder.x, holder.y, holder.scale.x]).toEqual([333, 77, 0.37]);
        });
      });

      it("reports a missing scene", async () => {
        Model.getInstance().assetsHolder = undefined;
        expect(await call("capture_scene")).toEqual({ ok: false, error: "No scene loaded" });
      });
    });

    it("prefers a child of the current context when names collide", async () => {
      const walker = holder.getChildByName("walker") as PIXI.Container;
      const innerBox = container(walker, "box", "InnerBox");
      HierarchyManager.getInstance().setHierarchy([holder, walker]);
      expect((await call("get_element", { name: "box" })).data.templateName).toBe("InnerBox");
      expect(innerBox).toBeTruthy();
    });

    it("get_scene exports the live scene", async () => {
      Model.getInstance().assetsHolder = holder;
      const { ok, data } = await call("get_scene");
      expect(ok).toBe(true);
      expect(data.stage.children.map((c: any) => c.instanceName)).toEqual(["box", "walker"]);
    });
  });

  describe("editing", () => {
    it("set_transform changes only the given fields and is undoable", async () => {
      await call("set_transform", { name: "box", x: 40 });
      const box = holder.getChildByName("box") as PIXI.Container;
      expect([box.x, box.y, box.scale.x]).toEqual([40, 0, 1]);
    });

    it("set_alpha clamps to 0..1", async () => {
      await call("set_alpha", { name: "box", alpha: 5 });
      expect(holder.getChildByName("box")!.alpha).toBe(1);
      await call("set_alpha", { name: "box", alpha: -1 });
      expect(holder.getChildByName("box")!.alpha).toBe(0);
    });

    it("set_visibility and rename_element", async () => {
      await call("set_visibility", { name: "box", visible: false });
      expect(holder.getChildByName("box")!.visible).toBe(false);
      await call("rename_element", { name: "box", newName: "panel" });
      expect(holder.getChildByName("panel")).toBeTruthy();
      // same rules as the UI name field
      expect((await call("rename_element", { name: "panel", newName: "walker" })).error).toMatch(/unique/);
      expect((await call("rename_element", { name: "panel", newName: "crosshair" })).error).toMatch(/reserved/);
      expect((await call("rename_element", { name: "panel", newName: " " })).ok).toBe(false);
    });

    it("raise_element / lower_element reorder siblings", async () => {
      const order = () => holder.children.map((c) => c.name).filter((n) => n !== "crosshair");
      await call("raise_element", { name: "box" });
      expect(order()).toEqual(["walker", "box"]);
      await call("lower_element", { name: "box" });
      expect(order()).toEqual(["box", "walker"]);
    });

    it("raise_element / lower_element reorder every instance of the template", async () => {
      // Two instances of one template, each with the same three children
      const instance = (name: string) => {
        const v = container(holder, name, "Shared");
        for (const n of ["a", "b", "c"]) container(v, n, `Part${n}`);
        return v;
      };
      const [first, second] = [instance("first"), instance("second")];
      const order = (v: PIXI.Container) => v.children.map((c) => c.name).filter((n) => n !== "crosshair");

      await call("raise_element", { name: "first/a" });
      expect(order(first)).toEqual(["b", "a", "c"]);
      expect(order(second)).toEqual(["b", "a", "c"]);

      await call("lower_element", { name: "second/c" });
      expect(order(first)).toEqual(["b", "c", "a"]);
      expect(order(second)).toEqual(["b", "c", "a"]);
    });

    it("enter_container / exit_container move the editing context", async () => {
      await call("enter_container", { name: "walker" });
      expect(HierarchyManager.getInstance().getTop().name).toBe("walker");
      await call("exit_container");
      expect(HierarchyManager.getInstance().getHierarchy()).toHaveLength(1);
    });

    it("set_element_flags sets guide/editorOnly/locked/looping", async () => {
      await call("set_element_flags", { name: "box", guide: true, editorOnly: true, locked: true, looping: true, playOnStart: false, usedInCode: false });
      const c = AssetsMap.get(holder.getChildByName("box") as PIXI.Container) as ContainerController;
      expect([c.guide, c.editorOnly, c.isLocked, c.getLoopingValue(), c.getPlayOnStartValue(), c.getUsedInCode()]).toEqual([true, true, true, true, false, false]);
    });

    it("set_container_type validates the type", async () => {
      expect((await call("set_container_type", { name: "box", type: "btn" })).ok).toBe(true);
      expect((AssetsMap.get(holder.getChildByName("box") as PIXI.Container) as ContainerController).type).toBe("btn");
      expect((await call("set_container_type", { name: "box", type: "img" })).error).toMatch(/Invalid type/);
    });

    it("rename_template accepts a template or instance name and capitalizes", async () => {
      expect(await call("rename_template", { oldName: "box", newName: "crate" })).toEqual({ ok: true, data: { newName: "Crate" } });
      expect(TemplatesManager.exists("Crate")).toBe(true);
      expect((await call("rename_template", { oldName: "Crate", newName: "walker" })).error).toMatch(/already exists/);
      expect((await call("rename_template", { oldName: "nope", newName: "x" })).ok).toBe(false);
    });

    it("imprint_orientation targets named elements over the selection", async () => {
      Model.getInstance().assetsHolder = holder;
      expect((await call("imprint_orientation", { names: ["leg"] })).data).toEqual({ imprinted: ["leg"] });
      expect((await call("imprint_orientation", { names: ["leg", "ghost"] })).error).toMatch(/ghost/);
      expect((await call("imprint_orientation")).data.imprinted).toEqual(expect.arrayContaining(["box", "walker"])); // no names, no selection → top level
    });

    it("undo reverts the last committed change", async () => {
      const box = holder.getChildByName("box") as PIXI.Container;
      await call("set_transform", { name: "box", x: 99 }); // set_transform takes its own undo snapshot
      expect(box.x).toBe(99);
      UndoManager.update(10);
      await call("undo");
      expect(box.x).toBe(0);
    });
  });

  describe("change results and warnings", () => {
    // box gets a 100x50 rectangle on a 1000x500 landscape stage
    let box: PIXI.Container;
    beforeEach(() => {
      AssetHolderController.getInstance().getResolution().set(1000, 500);
      box = holder.getChildByName("box") as PIXI.Container;
      box.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 0, 100, 50).endFill());
    });
    const codes = (r: any) => (r.warnings ?? []).map((w: any) => w.code);

    it("set_transform reports where the element ended up, with no warnings when all is well", async () => {
      const r = await call("set_transform", { name: "box", x: 200, y: 100 });
      expect(r).toMatchObject({ ok: true, result: { bounds: { x: 200, y: 100, w: 100, h: 50 }, onScreen: "inside", visible: true, parent: "root" } });
      expect(r.warnings).toBeUndefined();
    });

    it("warns when an element goes partly or fully off screen, saying by how much", async () => {
      const partly = await call("set_transform", { name: "box", x: 930 });
      expect(codes(partly)).toEqual(["PARTLY_OFF_SCREEN"]);
      expect(partly.warnings![0].msg).toMatch(/right edge 30px past 1000/);
      expect(codes(await call("set_transform", { name: "box", x: 2000 }))).toEqual(["OFF_SCREEN"]);
    });

    it("warns when a hidden parent keeps the element invisible, naming the parent", async () => {
      const walker = holder.getChildByName("walker") as PIXI.Container;
      const leg = walker.getChildByName("leg") as PIXI.Container;
      leg.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 0, 10, 10).endFill());
      walker.alpha = 0;
      const r = await call("set_transform", { name: "walker/leg", x: 5 });
      expect(r.result.visible).toBe(false);
      expect(r.warnings!.find((w: any) => w.code === "HIDDEN")!.msg).toMatch(/parent "walker"/);
    });

    it("warns about extreme scale and content with no size", async () => {
      expect(codes(await call("set_transform", { name: "box", scaleX: 20, scaleY: 20, x: 0, y: 0 }))).toContain("EXTREME_SCALE");
      expect(codes(await call("set_transform", { name: "box", scaleX: 0, scaleY: 0 }))).toContain("ZERO_SIZE");
    });

    it("warns when a sibling has the same name", async () => {
      container(holder, "box", "Box");
      expect(codes(await call("set_transform", { name: "box", x: 1 }))).toContain("NAME_CLASH");
    });

    it("set_size returns the outcome along with the new size", async () => {
      const r = await call("set_size", { name: "box", width: 200 });
      expect(r).toMatchObject({ ok: true, data: { width: 200, height: 100 }, result: { bounds: { w: 200, h: 100 } } });
    });

    it("warns when an image failed to load", async () => {
      const sprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
      sprite.name = "hero.png";
      box.addChild(sprite);
      const r = await call("set_transform", { name: "box", x: 10 });
      expect(r.warnings!.find((w: any) => w.code === "TEXTURE_MISSING")!.msg).toMatch(/1 image.*"hero\.png"/);
    });

    it("warns when a text element is empty", async () => {
      const t = new PIXI.Text("");
      box.addChild(t);
      expect(codes(await call("set_transform", { name: "box", x: 10 }))).toContain("EMPTY_TEXT");
      t.text = "Play";
      expect(codes(await call("set_transform", { name: "box", x: 10 }))).not.toContain("EMPTY_TEXT");
    });

    describe("the other orientation", () => {
      // landscape stage is 1000x500, so portrait is 500x1000
      const portrait = (v: PIXI.Container, o: Partial<OrientationProps>) =>
        (AssetsMap.get(v) as ContainerController).orientationProps.set(Orientation.PORTRAIT, Object.assign(new OrientationProps(), o));

      it("warns only when the element would be entirely off the rotated screen", async () => {
        portrait(box, { x: 600, y: 100 }); // 600-700 on a 500-wide portrait screen
        expect(codes(await call("set_transform", { name: "box", x: 10 }))).toContain("OFF_SCREEN_OTHER_ORIENTATION");
        portrait(box, { x: 450, y: 100 }); // partly on screen: no warning
        expect(codes(await call("set_transform", { name: "box", x: 10 }))).not.toContain("OFF_SCREEN_OTHER_ORIENTATION");
      });

      it("goes through the parents' portrait transforms", async () => {
        const walker = holder.getChildByName("walker") as PIXI.Container;
        const inner = container(box, "inner", "Inner");
        inner.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 0, 10, 10).endFill());
        portrait(box, { x: 100, y: 100, scaleX: 10, scaleY: 10 });
        portrait(inner, { x: 30, y: 0 }); // 100 + 30*10 = 400: on screen
        expect(codes(await call("set_transform", { name: "box/inner", x: 1 }))).not.toContain("OFF_SCREEN_OTHER_ORIENTATION");
        portrait(inner, { x: 50, y: 0 }); // 100 + 50*10 = 600: off the 500-wide screen
        expect(codes(await call("set_transform", { name: "box/inner", x: 1 }))).toContain("OFF_SCREEN_OTHER_ORIENTATION");
        void walker;
      });

      it("stays quiet for anchored elements and orientations never laid out", async () => {
        expect(codes(await call("set_transform", { name: "box", x: 10 }))).not.toContain("OFF_SCREEN_OTHER_ORIENTATION");
        portrait(box, { x: 900, y: 100, isAnchored: true });
        expect(codes(await call("set_transform", { name: "box", x: 10 }))).not.toContain("OFF_SCREEN_OTHER_ORIENTATION");
      });
    });

    it("suggests the closest name when an element isn't found", async () => {
      expect((await call("set_transform", { name: "bxo", x: 1 })).error).toBe('Element "bxo" not found — did you mean "box"?');
      expect((await call("set_transform", { name: "completelyDifferent", x: 1 })).error).toBe('Element "completelyDifferent" not found');
    });
  });

  describe("animation", () => {
    beforeEach(() => HierarchyManager.getInstance().setHierarchy([holder, holder.getChildByName("walker") as PIXI.Container]));

    it("set_keyframe records the element's current transform at a frame", async () => {
      TemplatesManager.getChildTimeline("Walker", "leg")!.setKeyFrame(10, 0, 0, 0, 1, 1, 1, 0, 0, "none", 20);
      const leg = (holder.getChildByName("walker") as PIXI.Container).getChildByName("leg") as PIXI.Container;
      leg.x = 77;
      await call("set_keyframe", { name: "leg", frame: 10 });
      expect(TemplatesManager.getChildTimeline("Walker", "leg")!.getFrame(10)!.x).toBe(77);
      expect(Model.getInstance().currentFrame).toBe(0); // restored
    });

    it("set_keyframe creates a new keyframe, splitting the segment it lands in", async () => {
      const leg = (holder.getChildByName("walker") as PIXI.Container).getChildByName("leg") as PIXI.Container;
      const tl = () => TemplatesManager.getChildTimeline("Walker", "leg")!;
      tl().setKeyFrame(10, 0, 0, 0, 1, 1, 1, 0, 0, "linear", 20);
      leg.x = 55;
      expect(await call("set_keyframe", { name: "leg", frame: 6 })).toEqual({ ok: true, data: { frame: 6 } });
      expect([...tl().getAllFrames().keys()].sort((a, b) => a - b)).toEqual([0, 6, 10]);
      expect(tl().getFrame(6)!.x).toBe(55);
      expect(tl().getFrame(6)!.endFrame).toBe(9); // stops before the next keyframe
      expect(tl().getFrame(0)!.endFrame).toBe(5); // previous segment now ends right before it
    });

    it("list_keyframes returns the element's keyframes", async () => {
      TemplatesManager.getChildTimeline("Walker", "leg")!.setKeyFrame(10, 5, 0, 0, 1, 1, 1, 0, 0, "linear", 20);
      const { data } = await call("list_keyframes", { name: "leg" });
      expect(data.map((k: any) => k.frame)).toEqual([0, 10]);
    });

    it("delete_keyframe removes a keyframe", async () => {
      TemplatesManager.getChildTimeline("Walker", "leg")!.setKeyFrame(10, 5, 0, 0, 1, 1, 1, 0, 0, "linear", 20);
      expect(await call("delete_keyframe", { name: "leg", frame: 10 })).toEqual({ ok: true });
      expect(TemplatesManager.getChildTimeline("Walker", "leg")!.getFrame(10)).toBeUndefined();
    });

    it("set_easing updates the segment's keyframe and rejects unknown easings", async () => {
      TemplatesManager.getChildTimeline("Walker", "leg")!.setKeyFrame(10, 5, 0, 0, 1, 1, 1, 0, 0, "none", 20);
      expect((await call("set_easing", { name: "leg", frame: 15, easing: "easeOut" })).ok).toBe(true);
      expect(TemplatesManager.getChildTimeline("Walker", "leg")!.getFrame(10)!.easing).toBe("easeOut");
      expect((await call("set_easing", { name: "leg", frame: 15, easing: "wobble" })).error).toMatch(/Invalid easing/);
    });

    it("cue points can be added, listed and deleted on the current template", async () => {
      await call("add_cue_point", { frame: 5, label: "hit" });
      expect((await call("list_cue_points")).data).toEqual([{ frame: 5, label: "hit" }]);
      await call("delete_cue_point", { frame: 5 });
      expect((await call("list_cue_points")).data).toEqual([]);
    });

    it("set_fps rounds and clamps, get_frame reports the current frame", async () => {
      const saved = Model.targetFPS;
      expect((await call("set_fps", { fps: 0.2 })).data).toEqual({ fps: 1 });
      expect((await call("set_fps", { fps: 29.6 })).data).toEqual({ fps: 30 });
      Model.targetFPS = saved;
      Model.getInstance().currentFrame = 4;
      expect((await call("get_frame")).data).toEqual({ frame: 4 });
    });
  });

  describe("hierarchy and templates", () => {
    const ctrlOf = (v: PIXI.DisplayObject) => AssetsMap.get(v as PIXI.Container) as ContainerController;
    const names = (p: PIXI.Container) => p.children.map((c) => c.name).filter((n) => n !== "crosshair");
    // MOVE_ASSET and the other template-propagation listeners, as renderer.ts sets them up
    beforeAll(() => TemplatesManager.init());
    // Re-applying selection listeners tints the renderer background by drill-down depth
    beforeEach(() => { (Model.getInstance() as any).renderer = { background: { color: 0 }, width: 800, height: 600 }; });

    it("move_element reparents an element and reports refused moves", async () => {
      const walker = holder.getChildByName("walker") as PIXI.Container;
      expect(await call("move_element", { name: "box", parent: "walker" })).toMatchObject({ ok: true, data: { name: "box", parent: "walker" }, result: { parent: "walker" } });
      expect(names(walker)).toContain("box");
      expect(names(holder)).not.toContain("box");
      expect((await call("move_element", { name: "box", parent: "root" })).data).toEqual({ name: "box", parent: "main" });
      expect((await call("move_element", { name: "walker", parent: "leg" })).error).toMatch(/into itself/);
      expect((await call("move_element", { name: "box", parent: "ghost" })).error).toMatch(/not found/);
    });

    it("duplicate_template makes a copy with its own template", async () => {
      const { ok, data } = await call("duplicate_template", { name: "box" });
      expect(ok).toBe(true);
      expect(data.templateName).not.toBe("Box");
      expect(ctrlOf(holder.getChildByName(data.name)!).templateName).toBe(data.templateName);
    });

    it("list_templates and instantiate_template mirror the Library panel", async () => {
      const templates = (await call("list_templates")).data;
      const box = templates.find((t: any) => t.templateName === "Box");
      expect(box).toMatchObject({ type: "asset", instances: ["box"] });
      // editor internals stay hidden: the crosshair marker and the copy/paste buffer template
      expect(templates.find((t: any) => t.templateName === "Walker").children).toEqual(["leg"]);
      expect(templates.map((t: any) => t.templateName)).not.toContain("copyClipBoard");

      const { ok, data } = await call("instantiate_template", { template: "Box", name: "box2", x: 30, y: 40 });
      expect(ok).toBe(true);
      const view = holder.getChildByName("box2") as PIXI.Container;
      expect([ctrlOf(view).templateName, view.x, view.y]).toEqual(["Box", 30, 40]);
      expect(data).toEqual({ name: "box2", templateName: "Box" });
      expect((await call("instantiate_template", { template: "Nope" })).ok).toBe(false);
    });

    it("delete_template removes every instance, but not while inside one", async () => {
      HierarchyManager.getInstance().setHierarchy([holder, holder.getChildByName("walker") as PIXI.Container]);
      expect((await call("delete_template", { template: "Walker" })).error).toMatch(/Exit/);
      HierarchyManager.getInstance().setHierarchy([holder]);
      expect(await call("delete_template", { template: "Box" })).toEqual({ ok: true, data: { deletedInstances: 1 } });
      expect(names(holder)).not.toContain("box");
      expect((await call("delete_template", { template: "main" })).ok).toBe(false);
    });

    it("create_container applies name, template name and position, and refuses taken names", async () => {
      const r = await call("create_container", { name: "reels", templateName: "reelsTemplate", x: 10, y: 20 });
      expect(r).toMatchObject({ ok: true, data: { name: "reels", templateName: "ReelsTemplate", path: "reels" }, result: { parent: "root" } });
      expect(r.warnings).toBeUndefined(); // an empty container having no size is normal
      const view = holder.getChildByName("reels") as PIXI.Container;
      expect([ctrlOf(view).templateName, view.x, view.y]).toEqual(["ReelsTemplate", 10, 20]);
      expect((await call("create_container", { name: "reels" })).error).toMatch(/unique/);
      expect((await call("create_container", { templateName: "ReelsTemplate" })).error).toMatch(/already exists/);
    });

    it("duplicate_element returns the copy, optionally renamed and placed", async () => {
      const { ok, data } = await call("duplicate_element", { name: "box", newName: "box2", x: 50 });
      expect(ok).toBe(true);
      expect(data).toMatchObject({ name: "box2", templateName: "Box" });
      expect(holder.getChildByName("box2")!.x).toBe(50);
      expect((await call("duplicate_element", { name: "box", newName: "walker" })).error).toMatch(/unique/);
    });

    it("wrap_elements names the wrapper and its template", async () => {
      const r = await call("wrap_elements", { names: ["box"], name: "group", templateName: "GroupTemplate" });
      expect(r.data).toMatchObject({ name: "group", templateName: "GroupTemplate", path: "group" });
      expect(names(holder.getChildByName("group") as PIXI.Container)).toEqual(["box"]);
    });

    it("import_image waits for the element and names it", async () => {
      const load = jest.spyOn(PIXI.Assets, "load").mockResolvedValue(PIXI.Texture.WHITE as any);
      const loadImage = jest.spyOn(LoaderUtils, "loadImage").mockImplementation((_p: string, cb?: Function) => {
        const wrapper = container(HierarchyManager.getInstance().getTop(), "instance_1", "Template1");
        const sprite = new PIXI.Sprite();
        wrapper.addChild(sprite);
        cb?.(sprite);
      });
      expect((await call("import_image", { path: "/a/logo.png", name: "logo", templateName: "LogoTemplate", x: 3 })).data)
        .toEqual({ name: "logo", templateName: "LogoTemplate", path: "logo" });
      expect(holder.getChildByName("logo")!.x).toBe(3);

      load.mockRejectedValueOnce(new Error("404"));
      expect((await call("import_image", { path: "/a/missing.png" })).error).toMatch(/Could not load image/);
      HierarchyManager.getInstance().setHierarchy([holder, holder.getChildByName("logo") as PIXI.Container]);
      jest.spyOn(McpRenderer as any, "isLeafHolder").mockReturnValueOnce(true);
      expect((await call("import_image", { path: "/a/b.png" })).error).toMatch(/cannot take children/);
      expect(loadImage).toHaveBeenCalledTimes(1);
      load.mockRestore();
      loadImage.mockRestore();
    });

    it("import_spine returns the new element with its animations and skins", async () => {
      const spy = jest.spyOn(LoaderUtils, "loadSpine").mockImplementation(async () => { container(holder, "instance_2", "Template2"); });
      const spineData: any = { name: "Hero", animations: ["run"], skins: ["default"] };
      expect((await call("import_spine", { spineData, name: "hero" })).data)
        .toEqual({ name: "hero", templateName: "Template2", path: "hero", animations: ["run"], skins: ["default"] });
      spy.mockImplementation(async () => {});
      expect((await call("import_spine", { spineData })).error).toMatch(/failed/);
      spy.mockRestore();
    });

    describe("create_component images", () => {
      const sceneData = () => ({
        templates: { Thing: { children: [{ type: "asset", name: "Inner", instanceName: "up" }] }, Inner: { children: [{ type: "img", filePath: "a.png" }] } },
        stage: { children: [{ name: "Thing", instanceName: "thing" }] },
      });

      it("returns only once they have loaded", async () => {
        let view: PIXI.Container;
        const spy = jest.spyOn(TemplatesManager, "pasteFromSceneData").mockImplementation((_d: any, top) => {
          view = container(top, "thing", "Thing");
          setTimeout(() => view.addChild(new PIXI.Sprite(PIXI.Texture.EMPTY)), 40);
          return true;
        });
        const result = await call("create_component", { component: "toggle", sceneData: sceneData() });
        expect(result.ok).toBe(true);
        expect(view!.children.some((c) => c instanceof PIXI.Sprite)).toBe(true);
        spy.mockRestore();
      });

      it("doesn't mistake text labels for loaded images", async () => {
        let view: PIXI.Container;
        const spy = jest.spyOn(TemplatesManager, "pasteFromSceneData").mockImplementation((_d: any, top) => {
          view = container(top, "thing", "Thing");
          view.addChild(new PIXI.Text("label")); // here at once, like a component's labels
          setTimeout(() => view.addChild(new PIXI.Sprite(PIXI.Texture.EMPTY)), 40);
          return true;
        });
        await call("create_component", { component: "toggle", sceneData: sceneData() });
        expect(view!.children.some((c) => c instanceof PIXI.Sprite && !(c instanceof PIXI.Text))).toBe(true);
        spy.mockRestore();
      });

      it("reports images that never arrive", async () => {
        const spy = jest.spyOn(TemplatesManager, "pasteFromSceneData").mockImplementation((_d: any, top) => {
          container(top, "thing", "Thing");
          return true;
        });
        const wait = jest.spyOn(McpRenderer as any, "waitUntil").mockResolvedValue(false);
        const result = await call("create_component", { component: "toggle", sceneData: sceneData() });
        expect(result).toEqual({ ok: false, error: 'Component "thing" was added, but its images did not finish loading' });
        wait.mockRestore();
        spy.mockRestore();
      });
    });

    it("save_scene copies images into the scene folder, like the editor's Save", async () => {
      Model.getInstance().assetsHolder = holder;
      Model.savingInProgress = false;
      const save = jest.spyOn(Interactions, "saveScene").mockResolvedValue(undefined as any);
      await call("save_scene");
      expect(save).toHaveBeenCalledWith(expect.objectContaining({ exportImages: true, sameLocation: true }));
      save.mockRestore();
    });

    describe("component transforms", () => {
      const pasted = (build: (v: PIXI.Container) => void) => jest.spyOn(TemplatesManager, "pasteFromSceneData").mockImplementation((_d: any, top) => {
        const v = container(top, "thing", "Thing");
        build(v);
        return true;
      });
      const data = () => ({ templates: {}, stage: { children: [{ name: "Thing", instanceName: "thing" }] } });

      it("create_component reports every part's transforms, omitting defaults", async () => {
        const spy = pasted((v) => {
          const up = container(v, "upState", "Up");
          up.position.set(161, 78); up.scale.set(0.26); up.pivot.set(10, 20);
          container(v, "plain", "Plain");
        });
        const { parts } = (await call("create_component", { component: "toggle", sceneData: data() })).data;
        expect(parts.find((p: any) => p.path === "thing/upState")).toMatchObject({ x: 161, y: 78, scaleX: 0.26, scaleY: 0.26, pivotX: 10, pivotY: 20 });
        expect(Object.keys(parts.find((p: any) => p.path === "thing/plain"))).toEqual(["path", "type"]);
        spy.mockRestore();
      });

      it("create_component flags parts placed differently per orientation", async () => {
        const spy = pasted((v) => {
          const up = container(v, "upState", "Up");
          const c = AssetsMap.get(up) as any;
          OrientationUtils.getOrientationProps(c, Orientation.LANDSCAPE)!.x = 0;
          OrientationUtils.getOrientationProps(c, Orientation.PORTRAIT)!.x = 99;
        });
        const { parts } = (await call("create_component", { component: "toggle", sceneData: data() })).data;
        expect(parts.find((p: any) => p.path === "thing/upState").differsByOrientation).toBe(true);
        spy.mockRestore();
      });

      describe("replace_image", () => {
        let state: PIXI.Container;
        let replace: jest.SpyInstance;
        const sprite = (parent: PIXI.Container, name: string) => {
          const c = new SpriteController(PIXI.Texture.WHITE, name, `/old/${name}`, "img");
          const v = c.getView()!; v.name = name; parent.addChild(v);
          return v;
        };
        beforeEach(() => {
          const btn = container(holder, "btn", "Btn");
          state = container(btn, "upState", "Up");
          state.position.set(161, 78); state.scale.set(0.26); state.pivot.set(35, 34);
          (AssetsMap.get(state) as any).setTransform(161, 78, 0, 0.26, 0.26, false, false);
          sprite(state, "old.png");
          replace = jest.spyOn(LoaderUtils, "replaceImage").mockImplementation(async (_p: string, s: any) => { s.name = "new.png"; });
        });
        afterEach(() => replace.mockRestore());

        it("returns the new name and art size, and reports inherited transforms", async () => {
          const { ok, data: d } = await call("replace_image", { name: "btn/upState/old.png", path: "/art/new.png" });
          expect(ok).toBe(true);
          expect(d).toMatchObject({ name: "new.png", path: "btn/upState/new.png" });
          expect(d.width).toBeGreaterThan(0);
          expect(d.inherited.parent).toMatchObject({ name: "upState", x: 161, y: 78, scaleX: 0.26, pivotX: 35 });
          expect([state.x, state.scale.x]).toEqual([161, 0.26]); // untouched by default
        });

        it("resetTransforms clears the wrapper in both orientations", async () => {
          const { data: d } = await call("replace_image", { name: "btn/upState/old.png", path: "/art/new.png", resetTransforms: true });
          expect([state.x, state.y, state.scale.x, state.scale.y, state.pivot.x, state.pivot.y]).toEqual([0, 0, 1, 1, 0, 0]);
          expect(d.cleared.parent).toMatchObject({ x: 161, scaleX: 0.26 });
          for (const o of [Orientation.PORTRAIT, Orientation.LANDSCAPE]) {
            expect(OrientationUtils.getOrientationProps(AssetsMap.get(state) as any, o)).toMatchObject({ x: 0, y: 0, scaleX: 1, scaleY: 1, pivotX: 0, pivotY: 0 });
          }
        });

        it("resetTransforms reaches every instance of the template", async () => {
          const twin = container(holder, "btn2", "Btn");
          const twinState = container(twin, "upState", "Up");
          twinState.position.set(161, 78); twinState.scale.set(0.26);
          OrientationUtils.getOrientationProps(AssetsMap.get(twinState) as any, Orientation.PORTRAIT)!.x = 500;
          await call("replace_image", { name: "btn/upState/old.png", path: "/art/new.png", resetTransforms: true });
          expect(OrientationUtils.getOrientationProps(AssetsMap.get(twinState) as any, Orientation.PORTRAIT)).toMatchObject({ x: 0, scaleX: 1 });
        });
      });
    });

    it("create_component pastes the component and numbers repeat copies", async () => {
      const sceneData = () => ({ templates: {}, stage: { children: [{ name: "Thing", instanceName: "thing" }] } });
      const spy = jest.spyOn(TemplatesManager, "pasteFromSceneData").mockImplementation((data: any, top) => {
        container(top, data.stage.children[0].instanceName, data.stage.children[0].name);
        return true;
      });
      expect((await call("create_component", { component: "toggle", sceneData: sceneData() })).data).toMatchObject({ name: "thing", templateName: "Thing_1" });
      expect((await call("create_component", { component: "toggle", sceneData: sceneData() })).data.name).toBe("thing2");
      expect((await call("create_component", { component: "toggle", sceneData: sceneData(), name: "myToggle" })).data.name).toBe("myToggle");
      spy.mockReturnValue(false);
      expect((await call("create_component", { component: "toggle", sceneData: sceneData() })).error).toMatch(/refused/);
      spy.mockRestore();
    });
  });

  describe("size, anchoring and redo", () => {
    it("set_size scales to a pixel size, keeping the aspect ratio when given one side", async () => {
      const box = holder.getChildByName("box") as PIXI.Container;
      const w = box.width, h = box.height;
      await call("set_size", { name: "box", width: w * 2 });
      expect([box.scale.x, box.scale.y]).toEqual([2, 2]);
      await call("set_size", { name: "box", width: w, height: h * 3 });
      expect([box.scale.x, box.scale.y]).toEqual([1, 3]);
      expect((await call("set_size", { name: "box" })).ok).toBe(false);
    });

    it("set_screen_anchor toggles anchoring for the current orientation at frame 0", async () => {
      const c = AssetsMap.get(holder.getChildByName("box") as PIXI.Container) as ContainerController;
      expect((await call("set_screen_anchor", { name: "box", anchored: true })).data).toMatchObject({ anchored: true, orientation: Orientation.LANDSCAPE });
      expect([c.isAnchored, c.anchorType]).toEqual([true, "center"]);
      await call("set_screen_anchor", { name: "box", anchored: false });
      expect([c.isAnchored, c.anchorType]).toEqual([false, "none"]);
      expect((await call("set_screen_anchor", { name: "leg", anchored: true })).error).toMatch(/animation/);
      Model.getInstance().currentFrame = 3;
      expect((await call("set_screen_anchor", { name: "box", anchored: true })).error).toMatch(/frame 0/);
    });

    it("redo re-applies an undone change", async () => {
      expect((await call("redo")).error).toMatch(/Nothing to redo/);
      const box = holder.getChildByName("box") as PIXI.Container;
      await call("set_transform", { name: "box", x: 99 });
      UndoManager.update(10);
      await call("undo");
      expect(box.x).toBe(0);
      expect(await call("redo")).toEqual({ ok: true });
      expect(box.x).toBe(99);
    });
  });

  describe("layout", () => {
    it("align_elements and distribute_elements validate their input", async () => {
      expect((await call("align_elements", { names: ["ghost"], alignment: "left" })).ok).toBe(false);
      expect((await call("distribute_elements", { names: ["box"], axis: "horizontal" })).ok).toBe(false);
    });
  });
});
