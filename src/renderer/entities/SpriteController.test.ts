import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { SpriteController } from "./SpriteController";
import { SelectionManager } from "./SelectionManager";
import { AssetsMap } from "../utils/AssetsMap";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { setupModel, resetModel } from "../../test-utils";

// A real (CPU-side) texture with a known size — no GPU upload happens in tests.
const texture = (w = 100, h = 50) => {
  const t = PIXI.Texture.from(document.createElement("canvas"));
  t.orig.width = w;
  t.orig.height = h;
  t.frame.width = w;
  t.frame.height = h;
  t.updateUvs();
  return t;
};

const sprite = (type: "img" | "9slice" = "img", w = 100, h = 50) =>
  new SpriteController(texture(w, h), "bg.png", "/assets/bg.png", type);

describe("SpriteController", () => {
  beforeEach(() => setupModel());
  afterEach(() => {
    SelectionManager.getInstance().clearDragTargets();
    AssetsMap.clear();
    resetModel();
  });

  it("creates a plain sprite at the origin, registered and named", () => {
    const c = sprite();
    const v = c.getView()!;
    expect(v).toBeInstanceOf(PIXI.Sprite);
    expect([v.name, v.x, v.y, c.filePath, c.getType()]).toEqual(["bg.png", 0, 0, "/assets/bg.png", "img"]);
    expect(AssetsMap.get(v)).toBe(c);
    expect(c.isVisual()).toBe(true);
  });

  it("creates a nine-slice plane with the default 40px borders", () => {
    const c = sprite("9slice");
    const v = c.getView() as PIXI.NineSlicePlane;
    expect(v).toBeInstanceOf(PIXI.NineSlicePlane);
    expect([v.leftWidth, v.topHeight, v.rightWidth, v.bottomHeight]).toEqual([40, 40, 40, 40]);
    expect([v.width, v.height]).toEqual([100, 50]);
  });

  describe("setNineSliceOptions", () => {
    it("updates the plane's borders and notifies other instances", () => {
      const c = sprite("9slice");
      const h = jest.fn();
      GlobalEventDispatcher.getInstance().addEventListener("NINE_SLICE_OPTIONS_CHANGED", h);
      c.setNineSliceOptions([1, 2, 3, 4]);
      GlobalEventDispatcher.getInstance().removeEventListener("NINE_SLICE_OPTIONS_CHANGED", h);
      const v = c.getView() as PIXI.NineSlicePlane;
      expect([v.leftWidth, v.topHeight, v.rightWidth, v.bottomHeight]).toEqual([1, 2, 3, 4]);
      expect(c.getNineSliceOptions()).toEqual([1, 2, 3, 4]);
      expect(h).toHaveBeenCalledTimes(1);
    });

    it("rejects anything but four values", () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      const c = sprite("9slice");
      c.setNineSliceOptions([1, 2]);
      expect(c.getNineSliceOptions()).toEqual([40, 40, 40, 40]);
      jest.restoreAllMocks();
    });

    it("remembers options on a plain sprite for when it becomes nine-slice", () => {
      const c = sprite();
      c.setNineSliceOptions([5, 5, 5, 5]);
      c.setType("9slice");
      expect((c.getView() as PIXI.NineSlicePlane).leftWidth).toBe(5);
    });
  });

  describe("setType / replaceImage", () => {
    // A button-like container: background image under a text label.
    const button = () => {
      const parent = new PIXI.Container();
      const c = sprite();
      parent.addChild(c.getView()!);
      const label = new PIXI.Text("OK");
      parent.addChild(label);
      return { parent, c, label };
    };

    it("switches between plain and nine-slice in place, keeping the name and the controller", () => {
      const { parent, c } = button();
      c.setType("9slice");
      const v = c.getView()!;
      expect(v).toBeInstanceOf(PIXI.NineSlicePlane);
      expect([v.name, v.parent]).toEqual(["bg.png", parent]);
      expect(AssetsMap.get(v)).toBe(c);
      c.setType("img");
      expect(c.getView()).toBeInstanceOf(PIXI.Sprite);
    });

    it("keeps its stacking position among siblings", () => {
      const { parent, c, label } = button();
      c.setType("9slice");
      expect(parent.children).toEqual([c.getView(), label]);
    });

    it("replaceImage swaps the texture and renames after the new file, keeping stacking order", () => {
      const { parent, c, label } = button();
      const t = texture(10, 10);
      c.replaceImage("/assets/new/hover.png", t, "img", true);
      expect(c.getView()!.name).toBe("hover.png");
      expect((c.getView() as PIXI.Sprite).texture).toBe(t);
      expect(parent.children).toEqual([c.getView(), label]);
    });

    it("drops the old view from the selection", () => {
      const { c } = button();
      const old = c.getView()!;
      SelectionManager.getInstance().addDragTarget(old);
      c.setType("9slice");
      expect(SelectionManager.getInstance().getDragTargets()).not.toContain(old);
    });

    it("is a no-op for the same type unless forced", () => {
      const { c } = button();
      const v = c.getView();
      c.setType("img");
      expect(c.getView()).toBe(v);
      c.setType("img", true);
      expect(c.getView()).not.toBe(v);
    });
  });

  it("isSprite / containsSprite", () => {
    const c = sprite();
    expect(SpriteController.isSprite(c.getView()!)).toBe(true);
    expect(SpriteController.isSprite(new PIXI.AnimatedSprite([PIXI.Texture.WHITE]))).toBe(false);
    expect(SpriteController.isSprite(new PIXI.Container())).toBe(false);
    const holder = new PIXI.Container();
    expect(SpriteController.containsSprite(holder)).toBe(false);
    holder.addChild(c.getView()!);
    expect(SpriteController.containsSprite(holder)).toBe(true);
  });
});
