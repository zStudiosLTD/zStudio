import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { UIUtils } from "./UIUtils";
import { UndoManager, UndoTaskType } from "../UndoManager";
import { AssetsMap } from "./AssetsMap";
import { AssetProps } from "../TimelineAsset";
import { makeContainer, makeText, makeControllerStub } from "../../test-utils";

// UIUtils.interpolate has its own spec (UIUtils.interpolate.test.ts); this covers
// the rest of the self-contained helpers. The asset-lifecycle methods (deleteAsset,
// breakSelection, wrapWithContainer, duplicateDisplayObject, ...) need the full
// controller graph and are not unit-tested here.

const props = (o: Partial<AssetProps>) => Object.assign(new AssetProps(), o);

// Container views reserve index 0 for btmLinesHolder, so reorder tests mirror that.
const parentWithKids = (...names: string[]) => {
  const parent = makeContainer("parent");
  const lines = makeContainer("btmLinesHolder");
  parent.addChild(lines);
  const kids = names.map((n) => parent.addChild(makeContainer(n)));
  const order = () => parent.children.map((c) => c.name);
  return { parent, kids, order };
};

describe("UIUtils", () => {
  beforeEach(() => {
    UndoManager.curreFrameTasks = [];
    UndoManager.tasks = [];
  });
  afterEach(() => AssetsMap.clear());

  it("getTopLeftPoint returns the min x and min y across targets", () => {
    const a = makeContainer();
    a.position.set(10, 50);
    const b = makeContainer();
    b.position.set(30, 5);
    expect(UIUtils.getTopLeftPoint([a, b])).toEqual({ x: 10, y: 5 });
    expect(UIUtils.getTopLeftPoint([])).toEqual({ x: Infinity, y: Infinity });
  });

  describe("interpolateObj", () => {
    const view = () => ({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, alpha: 1, pivotX: 0, pivotY: 0, a: 0, b: 0, c: 0, d: 0, tx: 0, ty: 0 });

    it("interpolates all props linearly", () => {
      const v = view();
      UIUtils.interpolateObj(v, 0, 10, 5, props({ x: 0, alpha: 0, scaleX: 1 }), props({ x: 100, alpha: 1, scaleX: 3 }));
      expect(v.x).toBeCloseTo(50);
      expect(v.alpha).toBeCloseTo(0.5);
      expect(v.scaleX).toBeCloseTo(2);
    });

    it("writes a matching transform matrix", () => {
      const v = view();
      UIUtils.interpolateObj(v, 0, 1, 1, props({}), props({ x: 7, y: 9, scaleX: 2, scaleY: 3 }));
      expect(v).toMatchObject({ a: 2, d: 3, tx: 7, ty: 9 });
      expect(v.b).toBeCloseTo(0);
    });
  });

  it("copyStyle returns an independent TextStyle with the same values", () => {
    const s = new PIXI.TextStyle({ fontSize: 31, fill: "#ff0000", fontFamily: "Courier", wordWrap: true, wordWrapWidth: 120 });
    const c = UIUtils.copyStyle(s);
    expect(c).not.toBe(s);
    expect(c.fontSize).toBe(31);
    expect(c.fill).toBe(s.fill);
    expect(c.wordWrapWidth).toBe(120);
    c.fontSize = 5;
    expect(s.fontSize).toBe(31);
  });

  describe("child ordering", () => {
    it("moveChildUp raises one step and records undo", () => {
      const { parent, kids, order } = parentWithKids("a", "b", "c");
      UIUtils.moveChildUp(parent, kids[0]);
      expect(order()).toEqual(["btmLinesHolder", "b", "a", "c"]);
      expect(UndoManager.curreFrameTasks[0].type).toBe(UndoTaskType.UNDO_MOVE_CHILD_UP);
    });

    it("moveChildUp stays put at the top", () => {
      const { parent, kids, order } = parentWithKids("a", "b");
      UIUtils.moveChildUp(parent, kids[1], false);
      expect(order()).toEqual(["btmLinesHolder", "a", "b"]);
      expect(UndoManager.curreFrameTasks).toHaveLength(0);
    });

    it("moveChildDown lowers one step but never below index 1", () => {
      const { parent, kids, order } = parentWithKids("a", "b");
      UIUtils.moveChildDown(parent, kids[1], false);
      expect(order()).toEqual(["btmLinesHolder", "b", "a"]);
      UIUtils.moveChildDown(parent, kids[1], false);
      expect(order()).toEqual(["btmLinesHolder", "b", "a"]);
    });

    it("moveChildUp/Down ignore destroyed containers", () => {
      const { parent, kids } = parentWithKids("a", "b");
      kids[0].destroy();
      expect(() => UIUtils.moveChildUp(parent, kids[0])).not.toThrow();
      expect(() => UIUtils.moveChildDown(parent, kids[0])).not.toThrow();
      expect(UndoManager.curreFrameTasks).toHaveLength(0);
    });

    it("reorderChild places a child before/after a reference child", () => {
      const { parent, kids, order } = parentWithKids("a", "b", "c", "d");
      UIUtils.reorderChild(parent, kids[3], kids[0], false, false);
      expect(order()).toEqual(["btmLinesHolder", "d", "a", "b", "c"]);
      UIUtils.reorderChild(parent, kids[3], kids[2], true, false);
      expect(order()).toEqual(["btmLinesHolder", "a", "b", "c", "d"]);
    });

    it("reorderChild records the original index so undo can put it back", () => {
      const { parent, kids, order } = parentWithKids("a", "b", "c");
      UIUtils.reorderChild(parent, kids[2], kids[0], false);
      const undo = UndoManager.curreFrameTasks[0];
      expect(undo.type).toBe(UndoTaskType.UNDO_MOVE_CHILD_TO_INDEX);
      UndoManager.undoMoveChildToIndex(undo.data as any);
      expect(order()).toEqual(["btmLinesHolder", "a", "b", "c"]);
    });

    it("reorderChild is a no-op when reordering relative to itself", () => {
      const { parent, kids, order } = parentWithKids("a", "b");
      UIUtils.reorderChild(parent, kids[0], kids[0], true);
      expect(order()).toEqual(["btmLinesHolder", "a", "b"]);
    });
  });

  describe("focus dimming", () => {
    it("dims everything except the focused container's ancestry, and restores on removeAllEffects", () => {
      const root = makeContainer("root");
      const branch = root.addChild(makeContainer("branch"));
      const focused = branch.addChild(makeContainer("focused"));
      const sibling = branch.addChild(makeContainer("sibling"));
      const other = root.addChild(makeContainer("other"));
      other.alpha = 0.8;

      UIUtils.applyEffectToAllExcept(focused, root);
      expect(root.alpha).toBe(1);
      expect(branch.alpha).toBe(1);
      expect(focused.alpha).toBe(1);
      expect(sibling.alpha).toBe(0.5);
      expect(other.alpha).toBe(0.5);

      UIUtils.removeAllEffects(root);
      expect(sibling.alpha).toBe(1);
      expect(other.alpha).toBe(0.8);
    });

    it("does not dim text objects", () => {
      const root = makeContainer();
      const focused = root.addChild(makeContainer());
      const text = root.addChild(makeText("hi"));
      UIUtils.applyEffectToAllExcept(focused, root);
      expect(text.alpha).toBe(1);
    });

    it("dims a subtree once at its top, not again for each descendant", () => {
      const root = makeContainer();
      const focused = root.addChild(makeContainer());
      const other = root.addChild(makeContainer());
      const nested = other.addChild(makeContainer());
      UIUtils.applyEffectToAllExcept(focused, root);
      expect(other.alpha).toBe(0.5);
      expect(nested.alpha).toBe(1);
    });
  });

  it("recursivelySetChildrenAlpha forces alpha 1 on drill-in and restores on drill-out", () => {
    const root = makeContainer();
    root.alpha = 0.3;
    const child = root.addChild(makeContainer());
    child.alpha = 0.6;
    UIUtils.recursivelySetChildrenAlpha(root, 1);
    expect([root.alpha, child.alpha]).toEqual([1, 1]);
    UIUtils.recursivelySetChildrenAlpha(root, -1);
    expect(root.alpha).toBeCloseTo(0.3);
    expect(child.alpha).toBeCloseTo(0.6);
  });

  it("getGlobalRotation sums rotations up the parent chain", () => {
    const a = makeContainer();
    a.rotation = 0.1;
    const b = a.addChild(makeContainer());
    b.rotation = 0.2;
    const c = b.addChild(makeContainer());
    c.rotation = 0.3;
    expect(UIUtils.getGlobalRotation(c)).toBeCloseTo(0.6);
  });

  it("drawX returns a graphic of the requested size", () => {
    const g = UIUtils.drawX(40, 20);
    const b = g.getLocalBounds();
    expect(b.width).toBeGreaterThanOrEqual(40);
    expect(b.height).toBeGreaterThanOrEqual(20);
  });

  it("removeAllStageListeners calls removeListeners on every controller in the tree", () => {
    const root = makeContainer();
    const child = root.addChild(makeContainer());
    const rootCtrl = makeControllerStub({ view: root }) as any;
    const childCtrl = makeControllerStub({ view: child }) as any;
    rootCtrl.removeListeners = jest.fn();
    childCtrl.removeListeners = jest.fn();
    AssetsMap.set(root, rootCtrl);
    AssetsMap.set(child, childCtrl);
    UIUtils.removeAllStageListeners(root);
    expect(rootCtrl.removeListeners).toHaveBeenCalled();
    expect(childCtrl.removeListeners).toHaveBeenCalled();
    expect(() => UIUtils.removeAllStageListeners(undefined)).not.toThrow();
  });

  describe("removeAllListenersRecursive", () => {
    it("removes listeners, runs cleanup hooks, destroys and detaches children", () => {
      const root = makeContainer();
      const rootHandler = jest.fn();
      root.on("pointerdown", rootHandler);
      const child = root.addChild(makeContainer()) as any;
      child.customRemoveAllListeners = jest.fn();
      UIUtils.removeAllListenersRecursive(root);
      root.emit("pointerdown" as any);
      expect(rootHandler).not.toHaveBeenCalled();
      expect(child.customRemoveAllListeners).toHaveBeenCalled();
      expect(child.destroyed).toBe(true);
      expect(root.children).toHaveLength(0);
    });

    it("removes an attached HTML overlay", () => {
      const root = makeContainer() as any;
      const el = document.createElement("input");
      document.body.appendChild(el);
      root.htmlElement = el;
      UIUtils.removeAllListenersRecursive(root);
      expect(el.parentNode).toBeNull();
      expect(root.htmlElement).toBeNull();
    });

    it("is a no-op on a destroyed container", () => {
      const root = makeContainer();
      root.destroy();
      expect(() => UIUtils.removeAllListenersRecursive(root)).not.toThrow();
    });
  });
});
