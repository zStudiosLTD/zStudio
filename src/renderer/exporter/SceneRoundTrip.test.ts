import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { EditorImport } from "../importer/EditorImport";
import { SceneExporter, ExporterResult } from "./SceneExporter";
import { ContainerController } from "../entities/ContainerController";
import { TemplatesManager } from "../utils/TemplatesManager";
import { AssetsMap } from "../utils/AssetsMap";
import { SceneData } from "../../Interfaces";
import { setupModel, resetModel } from "../../test-utils";

// End-to-end save/load: SceneData → EditorImport (real controllers) → SceneExporter → SceneData.
// This mirrors the scene-load sequence in MainMsgReceiver minus its timers, and the
// export path Interactions.createJsonCopyOfHierarchy uses (root wrapped in a controller).
// Sprites/Spine/particles load files from disk and are not covered here.

const orient = (x = 0, y = 0, extra: any = {}) => ({
  x, y, rotation: 0, scaleX: 1, scaleY: 1, alpha: 1, pivotX: 0, pivotY: 0, visible: true, isAnchored: false, ...extra,
});

const inst = (type: string, name: string, instanceName: string, portrait = orient(), landscape = orient(), extra: any = {}) => ({
  type, name, instanceName, template: true, guide: false, editorOnly: false, filters: {}, portrait, landscape, ...extra,
});

const fixture = (): SceneData =>
  ({
    stage: {
      type: "Container",
      name: "stage",
      children: [
        inst("asset", "Screen", "screen"),
        inst("animation", "Walker", "walker", orient(5, 5), orient(5, 5)),
      ],
    },
    templates: {
      Screen: {
        type: "asset",
        name: "Screen",
        children: [
          inst("btn", "Btn", "okBtn", orient(10, 20), orient(30, 40, { scaleX: 2, alpha: 0.5 })),
          inst("btn", "Btn", "cancelBtn", orient(10, 80), orient(30, 90), { guide: true, usedInCode: false, editorOnly: true }),
        ],
      },
      Btn: {
        type: "btn",
        name: "Btn",
        children: [
          { type: "textField", name: "label", text: "OK", x: 3, y: 4, size: 22, fontName: "Arial", color: 0xff0000, align: "center", filters: {} },
        ],
      },
      Walker: { type: "animation", name: "Walker", children: [inst("asset", "Leg", "leg")] },
      Leg: { type: "asset", name: "Leg", children: [] },
    },
    animTracks: {
      leg_Walker: [
        { chilName: "leg", parentTemplate: "Walker", keyFrame: true, currentFrame: 0, endFrame: 9, x: 0, y: 0, easing: "none" },
        { chilName: "leg", parentTemplate: "Walker", keyFrame: true, currentFrame: 10, endFrame: 20, x: 50, y: 0, easing: "linear" },
      ],
    },
    cuePoints: { Walker: { 10: "step" } },
  } as any);

const load = async (scene: SceneData): Promise<PIXI.Container> => {
  const root = new PIXI.Container();
  new ContainerController("root", "none", "Root", root);
  for (const child of scene.stage!.children) await EditorImport.loadHierarchy(child, scene.templates, root);
  if (scene.animTracks) EditorImport.loadAnimations(scene.animTracks);
  if (scene.cuePoints) EditorImport.loadCuePoints(scene.cuePoints);
  return root;
};

const save = (root: PIXI.Container): Promise<SceneData> =>
  new Promise((resolve) =>
    new SceneExporter().init(root, { exportAtlas: false, exportImages: false, sameLocation: true }, (r: ExporterResult) =>
      resolve(JSON.parse(r.hierarchy_json!))
    )
  );

const clearScene = () => {
  TemplatesManager.get().clear();
  AssetsMap.clear();
};

describe("scene save/load round-trip", () => {
  let saved: SceneData;

  beforeEach(async () => {
    const model = setupModel();
    (model as any).renderer = {}; // import only checks it exists
    saved = await save(await load(fixture()));
  });
  afterEach(() => {
    clearScene();
    resetModel();
  });

  it("keeps stage instances and their template references", () => {
    expect(saved.stage!.children.map((c: any) => [c.instanceName, c.name, c.type])).toEqual([
      ["screen", "Screen", "asset"],
      ["walker", "Walker", "animation"],
    ]);
  });

  it("stores each template once with its own children", () => {
    expect(Object.keys(saved.templates).sort()).toEqual(["Btn", "Leg", "Screen", "Walker"]);
    expect(saved.templates.Screen.children.map((c: any) => c.instanceName)).toEqual(["okBtn", "cancelBtn"]);
    expect(saved.templates.Btn.children).toHaveLength(1);
  });

  it("keeps both portrait and landscape transforms", () => {
    const ok: any = saved.templates.Screen.children[0];
    expect(ok.portrait).toMatchObject({ x: 10, y: 20, scaleX: 1, alpha: 1 });
    expect(ok.landscape).toMatchObject({ x: 30, y: 40, scaleX: 2, alpha: 0.5 });
  });

  it("keeps per-instance flags (guide, editorOnly, usedInCode)", () => {
    const [ok, cancel]: any[] = saved.templates.Screen.children;
    expect(ok).toMatchObject({ guide: false, editorOnly: false, usedInCode: true });
    expect(cancel).toMatchObject({ guide: true, editorOnly: true, usedInCode: false });
  });

  it("keeps text content and style", () => {
    expect(saved.templates.Btn.children[0]).toMatchObject({
      type: "textField", name: "label", text: "OK", x: 3, y: 4, size: 22, fontName: "Arial", align: "center", color: "#ff0000",
    });
  });

  it("keeps animation keyframes, durations and easing", () => {
    const track = saved.animTracks!.leg_Walker;
    expect(track).toHaveLength(21); // one entry per frame up to the last end frame
    expect(track[0]).toMatchObject({ keyFrame: true, currentFrame: 0, endFrame: 9, x: 0, easing: "none" });
    expect(track[10]).toMatchObject({ keyFrame: true, currentFrame: 10, endFrame: 20, x: 50, easing: "linear" });
    expect(track[5]).toEqual({}); // in-between frames carry no data
  });

  it("keeps cue points", () => {
    expect(saved.cuePoints).toEqual({ Walker: { 10: "step" } });
  });

  it("writes scene-level metadata", () => {
    expect(saved).toMatchObject({ atlas: false, fonts: [], fps: expect.any(Number), exportFormat: "png" });
    expect(saved.resolution.x).toBeGreaterThanOrEqual(saved.resolution.y);
  });

  it("is stable: loading and re-saving a saved scene changes nothing", async () => {
    clearScene();
    const again = await save(await load(saved));
    expect(again).toEqual(saved);
  });
});

describe("scene import edge cases", () => {
  beforeEach(() => {
    const model = setupModel();
    (model as any).renderer = {};
  });
  afterEach(() => {
    clearScene();
    resetModel();
  });

  it("does not recurse forever on a template that contains itself", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(console, "warn").mockImplementation(() => {});
    const scene: any = {
      stage: { children: [inst("asset", "Loop", "loop")] },
      templates: { Loop: { type: "asset", name: "Loop", children: [inst("asset", "Loop", "inner")] } },
    };
    const root = await load(scene);
    const loop = root.getChildByName("loop") as PIXI.Container;
    expect(loop.getChildByName("inner")).toBeTruthy();
    const innerKids = (loop.getChildByName("inner") as PIXI.Container).children.filter((c) => c.name !== "crosshair");
    expect(innerKids).toHaveLength(0);
    jest.restoreAllMocks();
  });

  it("ignores unknown asset types", async () => {
    const root = await load({ stage: { children: [{ type: "mystery", name: "x", filters: {} }] }, templates: {} } as any);
    expect(root.children.filter((c) => c.name !== "crosshair")).toHaveLength(0);
  });

  it("refuses to import without a renderer", async () => {
    (setupModel() as any).renderer = undefined;
    await expect(load({ stage: { children: [inst("asset", "A", "a")] }, templates: {} } as any)).rejects.toThrow(/Renderer/);
  });

  it("an empty scene saves as an empty stage", async () => {
    const saved = await save(await load({ stage: { children: [] }, templates: {} } as any));
    expect(saved.stage!.children).toEqual([]);
    expect(saved.templates).toEqual({});
  });
});
