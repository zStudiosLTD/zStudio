import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { ContainerController } from "./ContainerController";
import { AssetHolderController, Orientation } from "../AssetHolderController";
import { SelectionManager } from "./SelectionManager";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { TemplatesManager } from "../utils/TemplatesManager";
import { AssetsMap } from "../utils/AssetsMap";
import { UndoManager, UndoTaskType } from "../UndoManager";
import { Model } from "../Model";
import { setupModel, resetModel } from "../../test-utils";

// Real ContainerController/BaseController instances (they construct headlessly).
// Orientation is driven by poking AssetHolderController's private field, since its
// public setter also re-lays-out the canvas and talks to the main process.
const setOrientation = (o: Orientation) => ((AssetHolderController.getInstance() as any).orientation = o);

const stage = () => {
  const s = new PIXI.Container();
  s.name = "main";
  new PIXI.Container().addChild(s); // updateTransform needs a parent
  return s;
};

// A template instance `parentName` (of template `parentTemplate`) with one child instance.
const nested = (root: PIXI.Container, parentTemplate = "Screen", parentType: any = "asset", childName = "btn") => {
  const parentView = new PIXI.Container();
  root.addChild(parentView);
  const parent = new ContainerController(parentTemplate.toLowerCase(), parentType, parentTemplate, parentView);
  const childView = new PIXI.Container();
  childView.name = childName;
  parentView.addChild(childView);
  const child = new ContainerController(childName, "btn", "Btn", childView);
  return { parent, child, parentView, childView };
};

const commit = () => UndoManager.update(10);

describe("ContainerController / BaseController", () => {
  let root: PIXI.Container;
  beforeEach(() => {
    setupModel();
    Model.getInstance().currentFrame = 0;
    setOrientation(Orientation.LANDSCAPE);
    UndoManager.tasks = [];
    UndoManager.redoTasks = [];
    UndoManager.curreFrameTasks = [];
    root = stage();
  });
  afterEach(() => {
    SelectionManager.getInstance().clearDragTargets();
    TemplatesManager.get().clear();
    AssetsMap.clear();
    resetModel();
  });

  it("isAssetType accepts template types but not 'none' or leaf types", () => {
    expect(ContainerController.isAssetType("btn")).toBe(true);
    expect(ContainerController.isAssetType("animation")).toBe(true);
    expect(ContainerController.isAssetType("none")).toBe(false);
    expect(ContainerController.isAssetType("img")).toBe(false);
  });

  describe("construction", () => {
    it("registers in AssetsMap and TemplatesManager and names the view", () => {
      const view = new PIXI.Container();
      const c = new ContainerController("hero", "asset", "Hero", view);
      expect(AssetsMap.get(view)).toBe(c);
      expect(view.name).toBe("hero");
      expect(TemplatesManager.getAllControllers("Hero")).toEqual([c]);
    });

    it("adds a small crosshair to an empty container so it is clickable", () => {
      const view = new PIXI.Container();
      new ContainerController("x", "asset", "X", view);
      expect(view.children.map((c) => c.name)).toEqual(["crosshair"]);
    });

    it("seeds a child timeline in the parent template when created inside one", () => {
      const { childView } = nested(root);
      childView.x = 7;
      expect(TemplatesManager.getChildTimeline("Screen", "btn")).toBeDefined();
    });

    it("records the starting transform in the current orientation once parented", () => {
      const view = new PIXI.Container();
      view.position.set(12, 34);
      root.addChild(view);
      const c = new ContainerController("a", "asset", "A", view);
      expect(c.orientationProps.get(Orientation.LANDSCAPE)).toMatchObject({ x: 12, y: 34 });
    });

    it("ignores transforms while unparented (controllers are created after parenting)", () => {
      const view = new PIXI.Container();
      const c = new ContainerController("a", "asset", "A", view);
      c.setTransform(5, 5, 0, 1, 1, false, false);
      expect(view.x).toBe(0);
    });
  });

  describe("setTransform", () => {
    it("moves the view and stores the transform for the current orientation only", () => {
      const { child, childView } = nested(root);
      setOrientation(Orientation.PORTRAIT);
      child.setTransform(5, 6, 0.5, 2, 3, false, false);
      expect([childView.x, childView.y, childView.rotation, childView.scale.x, childView.scale.y]).toEqual([5, 6, 0.5, 2, 3]);
      expect(child.orientationProps.get(Orientation.PORTRAIT)).toMatchObject({ x: 5, y: 6, rotation: 0.5, scaleX: 2, scaleY: 3 });
      expect(child.orientationProps.get(Orientation.LANDSCAPE)).toMatchObject({ x: 0, y: 0 });
    });

    it("is ignored while locked, and locking disables interaction", () => {
      const { child, childView } = nested(root);
      child.isLocked = true;
      child.setTransform(50, 50, 0, 1, 1, false, false);
      expect(childView.x).toBe(0);
      expect(childView.eventMode).toBe("none");
      child.isLocked = false;
      expect(childView.eventMode).toBe("static");
    });

    it("dispatches PROPERTIES_CHANGED when propagating", () => {
      const { child, childView } = nested(root);
      const h = jest.fn();
      GlobalEventDispatcher.getInstance().addEventListener("PROPERTIES_CHANGED", h);
      child.setTransform(1, 1, 0, 1, 1, true, false);
      GlobalEventDispatcher.getInstance().removeEventListener("PROPERTIES_CHANGED", h);
      expect(h).toHaveBeenCalledWith({ target: childView, recordUndo: false });
    });
  });

  describe("undo / redo of transforms", () => {
    it("records one undo task per gesture with before and after states", () => {
      const { child } = nested(root);
      child.recordOrientation(false);
      child.setTransform(10, 0, 0, 1, 1, false, true);
      child.setTransform(20, 0, 0, 1, 1, false, true); // same drag gesture
      expect(UndoManager.curreFrameTasks).toHaveLength(1);
      const data: any = UndoManager.curreFrameTasks[0].data;
      expect(UndoManager.curreFrameTasks[0].type).toBe(UndoTaskType.RESTORE_TRANSFORM);
      expect(data.prevOrientationProps.get("landscape").x).toBe(0);
      expect(data.afterOrientationProps.get("landscape").x).toBe(20);
    });

    // Drag gestures: onDragStart snapshots, moves don't record, onDragEnd records once.
    const drag = (child: ContainerController, view: PIXI.Container, toX: number, toY: number) => {
      SelectionManager.getInstance().addDragTarget(view);
      child.onDragStart({});
      view.position.set(toX, toY);
      child.onDragEnd();
    };

    it("a click without movement records no undo step", () => {
      const { child, childView } = nested(root);
      child.setTransform(30, 30, 0, 1, 1, false, false);
      drag(child, childView, 30, 30);
      expect(UndoManager.curreFrameTasks).toHaveLength(0);
    });

    it("dragging an asset onto the origin is undoable", () => {
      const { child, childView } = nested(root);
      child.setTransform(30, 30, 0, 1, 1, false, false);
      drag(child, childView, 0, 0);
      commit();
      UndoManager.undo();
      expect([childView.x, childView.y]).toEqual([30, 30]);
    });

    it("undo keeps an untouched orientation inheriting from the edited one", () => {
      const { child, childView } = nested(root);
      child.setTransform(10, 10, 0, 1, 1, false, false); // only landscape edited so far
      child.recordOrientation(false);
      child.setTransform(50, 50, 0, 1, 1, false, true);
      commit();
      UndoManager.undo();
      setOrientation(Orientation.PORTRAIT);
      child.setTransformByOrientation(false);
      expect([childView.x, childView.y]).toEqual([10, 10]);
    });

    it("undo restores the original transform and redo re-applies the move", () => {
      const { child, childView } = nested(root);
      child.recordOrientation(false);
      child.setTransform(42, 7, 0, 1, 1, false, true);
      commit();
      UndoManager.undo();
      expect([childView.x, childView.y]).toEqual([0, 0]);
      UndoManager.redo();
      expect([childView.x, childView.y]).toEqual([42, 7]);
    });

    it("alpha and skew changes are undoable too", () => {
      const { child, childView } = nested(root);
      child.recordOrientation(false);
      child.setAlpha(0.25, false, true);
      commit();
      child.recordOrientation(false);
      child.setSkew(0.2, 0.1, false, true);
      commit();
      UndoManager.undo();
      expect(childView.skew.x).toBeCloseTo(0);
      UndoManager.undo();
      expect(childView.alpha).toBe(1);
    });
  });

  describe("orientations", () => {
    it("setTransformByOrientation applies the stored props for the active orientation", () => {
      const { child, childView } = nested(root);
      child.setTransform(100, 0, 0, 1, 1, false, false); // landscape
      setOrientation(Orientation.PORTRAIT);
      child.setTransform(0, 200, 0, 1, 1, false, false); // portrait
      setOrientation(Orientation.LANDSCAPE);
      child.setTransformByOrientation(false);
      expect([childView.x, childView.y]).toEqual([100, 0]);
      setOrientation(Orientation.PORTRAIT);
      child.setTransformByOrientation(false);
      expect([childView.x, childView.y]).toEqual([0, 200]);
    });

    it("a never-edited orientation inherits the other one", () => {
      const view = new PIXI.Container();
      root.addChild(view);
      const c = new ContainerController("a", "asset", "A", view);
      c.setTransform(9, 9, 0, 1, 1, false, false);
      c.orientationProps.delete(Orientation.PORTRAIT);
      setOrientation(Orientation.PORTRAIT);
      c.setTransformByOrientation(false);
      expect(view.x).toBe(9);
    });

    it("anchoring is stored per orientation", () => {
      const { child } = nested(root);
      setOrientation(Orientation.PORTRAIT);
      child.isAnchored; // touch portrait first so it doesn't inherit landscape later
      setOrientation(Orientation.LANDSCAPE);
      child.isAnchored = true;
      expect(child.isAnchored).toBe(true);
      setOrientation(Orientation.PORTRAIT);
      expect(child.isAnchored).toBe(false);
    });

    it("copyOrientationToOtherInstances shares the child's orientation with the same child in other parent instances", () => {
      const a = nested(root, "Screen");
      const b = nested(root, "Screen");
      a.child.setTransform(33, 44, 0, 1, 1, false, false);
      a.child.copyOrientationToOtherInstances();
      b.child.setTransformByOrientation(false);
      expect([b.childView.x, b.childView.y]).toEqual([33, 44]);
    });
  });

  describe("other properties", () => {
    it("setPivot / setAlpha / setSkew / setVisible update view and orientation props", () => {
      const { child, childView } = nested(root);
      child.setPivot(new PIXI.Point(3, 4));
      child.setAlpha(0.5, false, false);
      child.rotate; // eslint-disable-line no-unused-expressions
      child.setSkew(0.3, 0.1, false, false);
      child.setVisible(false, false, false);
      const p = child.orientationProps.get(Orientation.LANDSCAPE)!;
      expect([childView.pivot.x, childView.pivot.y, childView.alpha, childView.visible]).toEqual([3, 4, 0.5, false]);
      expect(p).toMatchObject({ pivotX: 3, pivotY: 4, alpha: 0.5, skewX: 0.3, skewY: 0.1, visible: false });
      expect(childView.skew.x).toBeCloseTo(-0.3);
      expect(childView.skew.y).toBeCloseTo(0.1);
    });

    it("setAlpha while dimmed for drill-down updates the remembered alpha, not the visible one", () => {
      const { child, childView } = nested(root);
      childView.alpha = 0.5;
      (childView as any).prevAlpha = 1;
      child.setAlpha(0.8, false, false);
      expect(childView.alpha).toBe(0.5);
      expect((childView as any).prevAlpha).toBe(0.8);
    });

    it("setName renames, dispatches NAME_CHANGED and can be undone", () => {
      const { child, childView } = nested(root);
      const h = jest.fn();
      GlobalEventDispatcher.getInstance().addEventListener("NAME_CHANGED", h);
      child.setName("okButton");
      GlobalEventDispatcher.getInstance().removeEventListener("NAME_CHANGED", h);
      expect(childView.name).toBe("okButton");
      expect(h).toHaveBeenCalledWith({ oldName: "btn", newName: "okButton", target: childView });
      commit();
      UndoManager.undo();
      expect(childView.name).toBe("btn");
    });

    it("playOnStart / looping / usedInCode flags", () => {
      const { child } = nested(root);
      expect([child.getPlayOnStartValue(), child.getLoopingValue(), child.getUsedInCode()]).toEqual([true, false, true]);
      const h = jest.fn();
      GlobalEventDispatcher.getInstance().addEventListener("TIMELINE_PROPERTIES_CHANGED", h);
      child.setPlayOnStartValue(false);
      child.setLoopingValue(true, true);
      GlobalEventDispatcher.getInstance().removeEventListener("TIMELINE_PROPERTIES_CHANGED", h);
      child.setUsedInCode(false);
      expect([child.getPlayOnStartValue(), child.getLoopingValue(), child.getUsedInCode()]).toEqual([false, true, false]);
      expect(h).toHaveBeenCalledTimes(2);
    });

    it("setMask sets and clears the mask", () => {
      const { child, childView } = nested(root);
      const m = new PIXI.Graphics();
      child.setMask(m);
      expect(childView.mask).toBe(m);
      child.setMask(null);
      expect(childView.mask).toBeNull();
    });

    it("containsSingleVisual is false for a container with only nested containers", () => {
      const { parent } = nested(root);
      expect(parent.containsSingleVisual()).toBe(false);
    });

    it("getStyleType follows the asset type", () => {
      expect(nested(root).child.getStyleType()).toBe("btn");
    });
  });

  describe("inside an animation", () => {
    it("parentIsAnimationItem is true only under an 'animation' template", () => {
      expect(nested(root, "Screen", "asset").child.parentIsAnimationItem()).toBe(false);
      expect(nested(root, "Walker", "animation", "leg").child.parentIsAnimationItem()).toBe(true);
    });

    it("transforms update the current keyframe instead of orientation props", () => {
      const { child, childView } = nested(root, "Walker", "animation", "leg");
      const before = { ...child.orientationProps.get(Orientation.LANDSCAPE)! };
      child.setTransform(25, 0, 0, 1, 1, false, false);
      child.setFrameProps();
      expect(child.orientationProps.get(Orientation.LANDSCAPE)).toMatchObject({ x: before.x });
      expect(TemplatesManager.getChildTimeline("Walker", "leg")!.getFrame(0)!.x).toBe(25);
      expect(childView.x).toBe(25);
    });

    it("records an animation-frame undo task", () => {
      const { child } = nested(root, "Walker", "animation", "leg");
      child.recordOrientation(false);
      child.setTransform(25, 0, 0, 1, 1, false, true);
      expect(UndoManager.curreFrameTasks[0].type).toBe(UndoTaskType.UNDO_ANIM_TRANSFORM_FRAME);
    });

    it("ignores alpha/skew/pivot edits on frames that are not keyframes", () => {
      const { child, childView } = nested(root, "Walker", "animation", "leg");
      Model.getInstance().currentFrame = 5;
      child.setAlpha(0.1, false, false);
      child.setPivot(new PIXI.Point(9, 9));
      expect(childView.alpha).toBe(1);
      expect(childView.pivot.x).toBe(0);
    });
  });

  describe("keyboard nudging", () => {
    it("arrow keys move the selected asset by one pixel", () => {
      const { child, childView } = nested(root);
      SelectionManager.getInstance().addDragTarget(childView);
      child.onRightPressed("ArrowRight");
      child.onDownPressed("ArrowDown");
      expect([childView.x, childView.y]).toEqual([1, 1]);
      child.onLeftPressed("ArrowLeft");
      child.onUpPressed("ArrowUp");
      expect([childView.x, childView.y]).toEqual([0, 0]);
    });

    it("does nothing for unselected or locked assets", () => {
      const { child, childView } = nested(root);
      child.onRightPressed("ArrowRight");
      expect(childView.x).toBe(0);
      SelectionManager.getInstance().addDragTarget(childView);
      child.isLocked = true;
      child.onRightPressed("ArrowRight");
      expect(childView.x).toBe(0);
    });
  });

  describe("destroy / restore", () => {
    it("detaches the view and unregisters it, then restore puts it back at the index", () => {
      const { child, parentView, childView } = nested(root);
      const sibling = new PIXI.Container();
      parentView.addChild(sibling);
      child.destroy();
      expect(childView.parent).toBeNull();
      expect(AssetsMap.get(childView)).toBeUndefined();
      expect(child.getLastParent()).toBe(parentView);
      child.restore(1);
      expect(parentView.getChildIndex(childView)).toBe(1);
    });

    it("restore(-1) appends", () => {
      const { child, parentView, childView } = nested(root);
      parentView.addChild(new PIXI.Container());
      child.destroy();
      child.restore(-1);
      expect(parentView.children[parentView.children.length - 1]).toBe(childView);
    });

    it("destroy clears anchoring in both orientations", () => {
      const { child } = nested(root);
      child.isAnchored = true;
      child.destroy();
      expect(child.orientationProps.get(Orientation.LANDSCAPE)!.isAnchored).toBe(false);
    });
  });
});
