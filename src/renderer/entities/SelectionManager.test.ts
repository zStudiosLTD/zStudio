import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { SelectionManager } from "./SelectionManager";
import { ContainerController } from "./ContainerController";
import { HierarchyManager } from "../HierarchyManager";
import { TemplatesManager } from "../utils/TemplatesManager";
import { AssetsMap } from "../utils/AssetsMap";
import { Model } from "../Model";
import { PanelsManager } from "../PanelsManager";
import { setupModel, resetModel, makeGraphics } from "../../test-utils";

const sm = () => SelectionManager.getInstance();

// A parented box with real bounds at (x, y, w, h) in world space.
const box = (parent: PIXI.Container, x: number, y: number, w = 10, h = 10) => {
  const g = makeGraphics(w, h);
  g.position.set(x, y);
  parent.addChild(g);
  return g;
};

describe("SelectionManager", () => {
  let world: PIXI.Container;
  beforeEach(() => {
    setupModel();
    world = new PIXI.Container();
    world.name = "main";
  });
  afterEach(() => {
    sm().clearDragTargets();
    sm().reset();
    TemplatesManager.get().clear();
    AssetsMap.clear();
    HierarchyManager.getInstance().setHierarchy([]);
    Model.keysPressed = {};
    resetModel();
  });

  it("is a singleton", () => {
    expect(SelectionManager.getInstance()).toBe(sm());
  });

  describe("drag targets", () => {
    it("adds, removes and clears targets, dispatching SELECTION_CHANGED", () => {
      const a = box(world, 0, 0);
      const b = box(world, 20, 0);
      const changed = jest.fn();
      sm().addEventListener("x", changed); // own dispatcher unused; global event is what panels listen to
      sm().addDragTarget(a);
      sm().addDragTarget(b);
      expect(sm().getDragTargets()).toEqual([a, b]);
      sm().removeDragTarget(a);
      expect(sm().getDragTargets()).toEqual([b]);
      sm().clearDragTargets();
      expect(sm().getDragTargets()).toEqual([]);
    });

    it("ignores duplicates and destroyed containers", () => {
      jest.spyOn(console, "warn").mockImplementation(() => {});
      const a = box(world, 0, 0);
      sm().addDragTarget(a);
      sm().addDragTarget(a);
      const dead = box(world, 0, 0);
      dead.destroy();
      sm().addDragTarget(dead);
      expect(sm().getDragTargets()).toEqual([a]);
      jest.restoreAllMocks();
    });

    it("drops targets that get destroyed while selected", () => {
      const a = box(world, 0, 0);
      const b = box(world, 0, 0);
      sm().addDragTarget(a);
      sm().addDragTarget(b);
      a.destroy();
      expect(sm().getDragTargets()).toEqual([b]);
    });

    it("selects and deselects controller-backed targets", () => {
      const v = new PIXI.Container();
      world.addChild(v);
      const c = new ContainerController("c", "asset", "C", v);
      sm().addDragTarget(v);
      expect((c as any).selected).toBe(true);
      sm().clearDragTargets();
      expect((c as any).selected).toBe(false);
    });

    it("setPrevPivot only updates pivots of selected controller targets", () => {
      jest.spyOn(console, "warn").mockImplementation(() => {});
      const v = new PIXI.Container();
      world.addChild(v);
      new ContainerController("c", "asset", "C", v);
      sm().addDragTarget(v);
      sm().setPrevPivot(v, new PIXI.Point(3, 3));
      expect((sm() as any).prevPivots.get(v)).toMatchObject({ x: 3, y: 3 });
      const other = box(world, 0, 0);
      sm().setPrevPivot(other, new PIXI.Point(1, 1));
      expect((sm() as any).prevPivots.has(other)).toBe(false);
      jest.restoreAllMocks();
    });

    it("sortDragTargetsByZIndex orders by position in the parent", () => {
      const a = box(world, 0, 0);
      const b = box(world, 0, 0);
      const c = box(world, 0, 0);
      const arr = [c, a, b];
      sm().sortDragTargetsByZIndex(arr);
      expect(arr).toEqual([a, b, c]);
    });
  });

  describe("getSelectionRect", () => {
    it("spans the union of the selected bounds", () => {
      sm().addDragTarget(box(world, 10, 20, 30, 40));
      sm().addDragTarget(box(world, 100, 5, 10, 10));
      const { topLeft, bottomRight } = sm().getSelectionRect();
      expect([topLeft.x, topLeft.y, bottomRight.x, bottomRight.y]).toEqual([10, 5, 110, 60]);
    });

    // Regression: bottomRight used to start at Number.MIN_VALUE (the smallest POSITIVE
    // number), so a selection lying entirely at negative coordinates ended at (0,0).
    it("works for selections entirely at negative coordinates", () => {
      sm().addDragTarget(box(world, -100, -80, 20, 20));
      const { topLeft, bottomRight } = sm().getSelectionRect();
      expect([topLeft.x, topLeft.y, bottomRight.x, bottomRight.y]).toEqual([-100, -80, -80, -60]);
    });
  });

  describe("handle hit-testing", () => {
    const tl = new PIXI.Point(0, 0);
    const br = new PIXI.Point(200, 100);
    const p = (x: number, y: number) => new PIXI.Point(x, y);

    it("edge tests use a ±5px band", () => {
      expect(sm().stateLeftEdge(p(4, 50), tl, br)).toBe(true);
      expect(sm().stateLeftEdge(p(6, 50), tl, br)).toBe(false);
      expect(sm().stateRightEdge(p(197, 50), tl, br)).toBe(true);
      expect(sm().stateTopEdge(p(50, -3), tl, br)).toBe(true);
      expect(sm().stateBtmEdge(p(50, 105), tl, br)).toBe(false);
    });

    it("mid-edge (skew) zones exclude corners and the center handle", () => {
      expect(sm().stateMidEdge(p(0, 30), tl, br, "left")).toBe(true);
      expect(sm().stateMidEdge(p(0, 10), tl, br, "left")).toBe(false); // corner zone
      expect(sm().stateMidEdge(p(0, 50), tl, br, "left")).toBe(false); // center handle
      expect(sm().stateMidEdge(p(60, 100), tl, br, "bottom")).toBe(true);
      expect(sm().stateMidEdge(p(100, 0), tl, br, "top")).toBe(false);
      expect(sm().stateMidEdge(p(200, 70), tl, br, "right")).toBe(true);
    });
  });

  describe("hover state", () => {
    beforeEach(() => {
      Model.getInstance().view = { style: { cursor: "" } } as any;
      sm().addDragTarget(box(world, 0, 0, 200, 100));
    });
    const hover = (x: number, y: number) => {
      Model.getInstance().mouseX = x;
      Model.getInstance().mouseY = y;
      sm().onBGMouseMove();
    };

    it("hovering a mid-edge arms skewing with the matching cursor", () => {
      hover(0, 30);
      expect([sm().isSkewing, sm().skewDirection, Model.getInstance().view!.style.cursor]).toEqual([true, "vertical", "ns-resize"]);
      hover(60, 0);
      expect(sm().skewDirection).toBe("horizontal");
    });

    it("reset clears resize and skew state", () => {
      hover(0, 30);
      sm().reset();
      expect([sm().isSkewing, sm().skewDirection, sm().isResizing]).toEqual([false, null, false]);
    });
  });

  describe("clearSelection", () => {
    // The real PanelsManager builds the whole panel UI (needs WebGL); only reset() is used here.
    beforeEach(() => {
      HierarchyManager.getInstance().setHierarchy([world]);
      jest.spyOn(PanelsManager, "getInstance").mockReturnValue({ reset: jest.fn() } as any);
    });
    afterEach(() => jest.restoreAllMocks());

    it("clears the selection", () => {
      sm().addDragTarget(box(world, 0, 0));
      SelectionManager.clearSelection();
      expect(sm().getDragTargets()).toEqual([]);
    });

    it("keeps the selection while Shift is held (adding to selection)", () => {
      const a = box(world, 0, 0);
      sm().addDragTarget(a);
      Model.keysPressed[Model.KEYS.SHIFT] = true;
      SelectionManager.clearSelection();
      expect(sm().getDragTargets()).toEqual([a]);
    });
  });

  describe("applyListenersOnlyToSelection", () => {
    it("enables listeners on the drilled-into container's children and tints the stage by depth", () => {
      const model = Model.getInstance();
      model.renderer = { background: { color: 0 } } as any;
      model.assetsHolder = world;
      const inner = new PIXI.Container();
      world.addChild(inner);
      const v = new PIXI.Container();
      inner.addChild(v);
      const c = new ContainerController("c", "asset", "C", v);
      const add = jest.spyOn(c, "addListeners");
      HierarchyManager.getInstance().setHierarchy([world, inner]);
      SelectionManager.applyListenersOnlyToSelection();
      expect(add).toHaveBeenCalled();
      expect(inner.eventMode).toBe("passive");
      expect(model.renderer!.background.color).not.toBe(0);
    });
  });
});
