// Regression tests for "imported asset isn't clickable until you drill in and out".
// The container hitArea used to be a stored copy of getLocalBounds(), so content that
// arrived after listeners were applied (late-loading textures on paste/Photoshop/component
// import, text edits) was pruned from hit-testing.
import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { LoaderUtils } from "../utils/LoaderUtils";
import { HierarchyManager } from "../HierarchyManager";
import { TemplatesManager } from "../utils/TemplatesManager";
import { AssetsMap } from "../utils/AssetsMap";
import { SelectionManager } from "./SelectionManager";
import { setupModel, resetModel, makeGraphics } from "../../test-utils";
import * as StageBackground from "../utils/StageBackground";
import { Updatables } from "../utils/Updatables";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const orient = { x: 200, y: 200, rotation: 0, scaleX: 1, scaleY: 1, alpha: 1, pivotX: 0, pivotY: 0, visible: true };
const texture = () => PIXI.RenderTexture.create({ width: 100, height: 50 });

function makeStage() {
  const model = setupModel();
  (model as any).renderer = { width: 800, height: 600, view: {}, background: {} };
  const holder = new PIXI.Container();
  holder.name = "main";
  holder.eventMode = "dynamic";
  model.stage!.addChild(holder);
  model.assetsHolder = holder;
  HierarchyManager.getInstance().setHierarchy([holder]);
  const root = new PIXI.Container();
  root.addChild(model.stage!);
  const hitAt = (x: number, y: number) => {
    Updatables.frame++; // each probe is a new frame, as in the app's tick loop
    root.getBounds(); // refresh world transforms, as a render would
    return new PIXI.EventBoundary(root).hitTest(x, y);
  };
  return { model, holder, hitAt };
}

describe("asset hit areas", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    SelectionManager.getInstance().clearDragTargets();
    TemplatesManager.get().clear();
    AssetsMap.clear();
    HierarchyManager.getInstance().setHierarchy([]);
    (setupModel() as any).renderer = undefined;
    resetModel();
  });

  it("a dropped image is clickable right after import", async () => {
    const { model, holder, hitAt } = makeStage();
    jest.spyOn(PIXI.Assets, "load").mockResolvedValue(texture() as any);
    model.mouseX = 300;
    model.mouseY = 300;
    LoaderUtils.loadImage("/x/foo.png");
    await wait(0);
    const c = holder.children[holder.children.length - 1];
    expect(hitAt(350, 320)).toBe(c);
  });

  it("a pasted component whose texture loads late is clickable over its whole image", async () => {
    const { holder, hitAt } = makeStage();
    // Resolves after pasteFromSceneData's 100ms listener re-apply has already run.
    jest.spyOn(PIXI.Assets, "load").mockImplementation(
      () => new Promise((r) => setTimeout(() => r(texture()), 300)) as any
    );
    const scene: any = {
      stage: { children: [{ type: "asset", name: "Hero", instanceName: "hero_1", portrait: orient, landscape: orient }] },
      templates: { Hero: { children: [{ type: "img", filePath: "/x/a.png", x: 0, y: 0 }] } },
    };
    TemplatesManager.pasteFromSceneData(scene, holder, -1, false);
    await wait(400);
    const c = holder.getChildByName("hero_1") as PIXI.Container;
    expect(hitAt(210, 210)).toBe(c); // inside the 25x25 placeholder
    expect(hitAt(280, 240)).toBe(c); // image body, outside the placeholder
    expect(hitAt(320, 240)).toBeNull(); // past the image's right edge
  });

  it("content that grows after listeners were applied stays clickable", () => {
    const { holder, hitAt } = makeStage();
    const { Interactions } = require("../Interactions");
    Interactions.createContainer();
    const c = holder.children[holder.children.length - 1] as PIXI.Container;
    c.position.set(0, 0);
    expect(hitAt(100, 10)).toBeNull();
    c.addChild(makeGraphics(200, 20)); // e.g. a text edit making the field wider
    expect(hitAt(100, 10)).toBe(c);
  });

  it("computes an asset's bounds at most once per frame however many hit-tests run", () => {
    const { holder, hitAt } = makeStage();
    const { Interactions } = require("../Interactions");
    Interactions.createContainer();
    const c = holder.children[holder.children.length - 1] as PIXI.Container;
    c.addChild(makeGraphics(200, 20));
    hitAt(0, 0);
    const spy = jest.spyOn(c, "getLocalBounds");
    for (let i = 0; i < 50; i++) c.hitArea!.contains(i, 5);
    expect(spy).toHaveBeenCalledTimes(0); // same frame as the probe above: cached
    Updatables.frame++;
    c.hitArea!.contains(1, 1);
    c.hitArea!.contains(2, 2);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("re-applying listeners does not stack duplicate pointerdown handlers", async () => {
    const { holder } = makeStage();
    jest.spyOn(PIXI.Assets, "load").mockResolvedValue(texture() as any);
    LoaderUtils.loadImage("/x/foo.png");
    await wait(0);
    const c = holder.children[holder.children.length - 1];
    const before = c.listenerCount("pointerdown");
    for (let i = 0; i < 5; i++) SelectionManager.applyListenersOnlyToSelection();
    expect(c.listenerCount("pointerdown")).toBe(before);
  });

  it("a throw while applying listeners does not disable later applies", () => {
    makeStage();
    const spy = jest.spyOn(StageBackground, "applyStageBackground").mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(() => SelectionManager.applyListenersOnlyToSelection()).toThrow("boom");
    expect((SelectionManager as any).applyingListeners).toBe(false);
    SelectionManager.applyListenersOnlyToSelection();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
