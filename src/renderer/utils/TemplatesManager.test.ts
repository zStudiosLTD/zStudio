import "../../test-utils/load-renderer";
import { TemplatesManager, ControllerObj } from "./TemplatesManager";
import { ContainerController } from "../entities/ContainerController";
import { UndoManager, UndoTaskType } from "../UndoManager";
import { TimeLineAsset } from "../TimelineAsset";
import { AssetsMap } from "./AssetsMap";
import { makeContainer } from "../../test-utils";

// A real ContainerController is too heavy to construct; this passes `instanceof`
// checks and carries just what TemplatesManager reads.
const cc = (templateName: string, view = makeContainer()) => {
  const c = Object.create(ContainerController.prototype) as ContainerController;
  (c as any).templateName = templateName;
  (c as any).getView = () => view;
  (c as any).destroy = jest.fn();
  return c;
};

const timeline = (...ranges: [number, number][]) => {
  const t = new TimeLineAsset();
  ranges.forEach(([start, end]) => t.setKeyFrame(start, 0, 0, 0, 1, 1, 1, 0, 0, "none", end));
  return t;
};

describe("TemplatesManager", () => {
  beforeEach(() => {
    UndoManager.curreFrameTasks = [];
    UndoManager.tasks = [];
  });
  afterEach(() => {
    TemplatesManager.get().clear();
    AssetsMap.clear();
  });

  describe("addController / exists / getAllControllers / getAllKeys", () => {
    it("creates a template entry on first add and appends later instances", () => {
      const a = cc("btn");
      const b = cc("btn");
      TemplatesManager.addController("btn", a);
      TemplatesManager.addController("btn", b);
      TemplatesManager.addController("btn", a);
      expect(TemplatesManager.exists("btn")).toBe(true);
      expect(TemplatesManager.getAllControllers("btn")).toEqual([a, b]);
      expect(TemplatesManager.getAllKeys()).toEqual(["btn"]);
    });

    it("returns an empty list / undefined for unknown templates", () => {
      expect(TemplatesManager.exists("nope")).toBe(false);
      expect(TemplatesManager.getAllControllers("nope")).toEqual([]);
      expect(TemplatesManager.getCuePoints("nope")).toBeUndefined();
      expect(TemplatesManager.getChildTimeline("nope", "x")).toBeUndefined();
    });

    it("exposes cue points per template", () => {
      TemplatesManager.addController("btn", cc("btn"));
      TemplatesManager.getCuePoints("btn")!.set(5, "hit");
      expect(TemplatesManager.getCuePoints("btn")!.get(5)).toBe("hit");
    });
  });

  describe("isInstanceNameTaken", () => {
    const named = (name: string) => {
      const view = makeContainer();
      view.name = name;
      return view;
    };

    it("checks the paste location's children", () => {
      const parent = makeContainer();
      parent.addChild(named("btn"));
      expect(TemplatesManager.isInstanceNameTaken(parent, "btn")).toBe(true);
      expect(TemplatesManager.isInstanceNameTaken(parent, "other")).toBe(false);
    });

    it("checks every instance of the location's template, since the paste lands in all of them", () => {
      const onScreen = makeContainer();
      const other = makeContainer();
      other.addChild(named("btn"));
      const controller = cc("Shared", onScreen);
      AssetsMap.set(onScreen, controller);
      TemplatesManager.addController("Shared", controller);
      TemplatesManager.addController("Shared", cc("Shared", other));
      expect(TemplatesManager.isInstanceNameTaken(onScreen, "btn")).toBe(true);
    });
  });

  describe("child timelines", () => {
    beforeEach(() => TemplatesManager.addController("hero", cc("hero")));

    it("stores timelines under '<child>_<template>'", () => {
      const t = new TimeLineAsset();
      TemplatesManager.setChildTimeline("hero", "arm", t);
      expect(TemplatesManager.get().get("hero")!.childrenTimelines.get("arm_hero")).toBe(t);
      expect(TemplatesManager.getChildTimeline("hero", "arm")).toBe(t);
    });

    it("setChildTimeline is a no-op for an unknown template", () => {
      TemplatesManager.setChildTimeline("ghost", "arm", new TimeLineAsset());
      expect(TemplatesManager.exists("ghost")).toBe(false);
    });

    it("addChildTimeline seeds frame 0 from the container's current transform", () => {
      const mc = makeContainer("arm");
      mc.position.set(10, 20);
      mc.rotation = 0.5;
      mc.scale.set(2, 3);
      mc.alpha = 0.4;
      mc.skew.set(0.1, 0.2);
      TemplatesManager.addChildTimeline("hero", "arm", mc);
      const f = TemplatesManager.getChildTimeline("hero", "arm")!.frames.get(0)!;
      expect(f).toMatchObject({ x: 10, y: 20, rotation: 0.5, scaleX: 2, scaleY: 3, alpha: 0.4, easing: "none" });
      expect(f.skewX).toBeCloseTo(0.1);
    });

    it("addChildTimeline does not overwrite an existing timeline", () => {
      const t = new TimeLineAsset();
      TemplatesManager.setChildTimeline("hero", "arm", t);
      TemplatesManager.addChildTimeline("hero", "arm", makeContainer());
      expect(TemplatesManager.getChildTimeline("hero", "arm")).toBe(t);
    });

    it("removeChildTimeline deletes it and records an undo task that can restore it", () => {
      const t = new TimeLineAsset();
      TemplatesManager.setChildTimeline("hero", "arm", t);
      TemplatesManager.removeChildTimeline("hero", "arm");
      expect(TemplatesManager.getChildTimeline("hero", "arm")).toBeUndefined();
      const undo = UndoManager.curreFrameTasks[0];
      expect(undo.type).toBe(UndoTaskType.RESTORE_CHILD_TIMELINE);
      UndoManager.restoreChildTimeline(undo.data as any);
      expect(TemplatesManager.getChildTimeline("hero", "arm")).toBe(t);
    });

    it("removeChildTimeline for a missing child records nothing", () => {
      TemplatesManager.removeChildTimeline("hero", "missing");
      expect(UndoManager.curreFrameTasks).toHaveLength(0);
    });

    it("replaceChildTimeline moves the timeline to the renamed child", () => {
      const t = new TimeLineAsset();
      TemplatesManager.setChildTimeline("hero", "arm", t);
      TemplatesManager.replaceChildTimeline("hero", "arm", "leftArm");
      expect(TemplatesManager.getChildTimeline("hero", "arm")).toBeUndefined();
      expect(TemplatesManager.getChildTimeline("hero", "leftArm")).toBe(t);
      expect(UndoManager.curreFrameTasks[0].type).toBe(UndoTaskType.RESTORE_CHILD_TIMELINE);
    });

    it("getChildAnimationLength returns the last end frame of that child", () => {
      TemplatesManager.setChildTimeline("hero", "arm", timeline([0, 10], [11, 30]));
      expect(TemplatesManager.getChildAnimationLength("hero", "arm")).toBe(30);
      expect(TemplatesManager.getChildAnimationLength("hero", "leg")).toBe(0);
      expect(TemplatesManager.getChildAnimationLength("ghost", "arm")).toBe(0);
    });

    it("getTotalChildrenAnimsLength returns the longest child", () => {
      TemplatesManager.setChildTimeline("hero", "arm", timeline([0, 10]));
      TemplatesManager.setChildTimeline("hero", "leg", timeline([0, 45]));
      expect(TemplatesManager.getTotalChildrenAnimsLength("hero")).toBe(45);
      expect(TemplatesManager.getTotalChildrenAnimsLength("ghost")).toBe(0);
    });
  });

  describe("getUniqueInstanceCount", () => {
    it("counts distinct (parent template, child name) pairs", () => {
      const mk = (parentTemplate: string, childName: string) => {
        const parentView = makeContainer();
        AssetsMap.set(parentView, cc(parentTemplate, parentView));
        const child = makeContainer(childName);
        parentView.addChild(child);
        return cc("child", child);
      };
      // Two instances of "screen" both containing "btn" collapse to one unique slot.
      const controllers = [mk("screen", "btn"), mk("screen", "btn"), mk("popup", "btn"), mk("screen", "other")];
      expect(TemplatesManager.getUniqueInstanceCount(controllers)).toBe(3);
    });

    it("ignores unparented controllers", () => {
      expect(TemplatesManager.getUniqueInstanceCount([cc("x")])).toBe(0);
    });
  });

  describe("removeController", () => {
    it("destroys and removes one instance, keeping the template while others remain", async () => {
      const a = cc("btn");
      const b = cc("btn");
      TemplatesManager.addController("btn", a);
      TemplatesManager.addController("btn", b);
      await TemplatesManager.removeController(a);
      expect(a.destroy).toHaveBeenCalled();
      expect(TemplatesManager.getAllControllers("btn")).toEqual([b]);
    });

    it("drops the template entirely when its last instance is removed", async () => {
      const a = cc("btn");
      TemplatesManager.addController("btn", a);
      await TemplatesManager.removeController(a);
      expect(TemplatesManager.exists("btn")).toBe(false);
    });

    it("resolves without error for an unknown template", async () => {
      await expect(TemplatesManager.removeController(cc("ghost"))).resolves.toBeUndefined();
    });
  });

  describe("deleteTemplate", () => {
    it("removes the entry without destroying when destroy=false", async () => {
      const a = cc("btn");
      TemplatesManager.addController("btn", a);
      await TemplatesManager.deleteTemplate("btn");
      expect(TemplatesManager.exists("btn")).toBe(false);
      expect(a.destroy).not.toHaveBeenCalled();
    });

    it("destroys every instance when destroy=true", async () => {
      const a = cc("btn");
      const b = cc("btn");
      TemplatesManager.addController("btn", a);
      TemplatesManager.addController("btn", b);
      await TemplatesManager.deleteTemplate("btn", true);
      expect(a.destroy).toHaveBeenCalled();
      expect(b.destroy).toHaveBeenCalled();
    });
  });

  describe("replaceName", () => {
    it("renames the template, retargets instances and re-keys child timelines", () => {
      const a = cc("old");
      TemplatesManager.addController("old", a);
      const t = new TimeLineAsset();
      TemplatesManager.setChildTimeline("old", "arm", t);
      TemplatesManager.replaceName("old", "new");
      expect(TemplatesManager.exists("old")).toBe(false);
      expect(TemplatesManager.getAllControllers("new")).toEqual([a]);
      expect((a as any).templateName).toBe("new");
      expect(TemplatesManager.getChildTimeline("new", "arm")).toBe(t);
    });

    it("records an undo task unless told not to", () => {
      TemplatesManager.addController("a", cc("a"));
      TemplatesManager.replaceName("a", "b");
      expect(UndoManager.curreFrameTasks.map((t) => t.type)).toContain(UndoTaskType.RESTORE_TEMPLATE_NAME);
      UndoManager.curreFrameTasks = [];
      TemplatesManager.replaceName("b", "c", false);
      expect(UndoManager.curreFrameTasks).toHaveLength(0);
    });

    // Regression: keys are "<child>_<template>"; the template part must be swapped as a
    // suffix, not with String.replace (which would rename the "btn" inside "btnIcon").
    it("keeps child timelines when the child name contains the template name", () => {
      TemplatesManager.addController("btn", cc("btn"));
      const t = new TimeLineAsset();
      TemplatesManager.setChildTimeline("btn", "btnIcon", t);
      TemplatesManager.replaceName("btn", "button", false);
      expect(TemplatesManager.getChildTimeline("button", "btnIcon")).toBe(t);
    });
  });

  describe("copyAnimations", () => {
    it("deep-copies every child timeline onto the new template", () => {
      TemplatesManager.addController("src", cc("src"));
      TemplatesManager.addController("dst", cc("dst"));
      const t = timeline([0, 10], [11, 20]);
      TemplatesManager.setChildTimeline("src", "arm", t);
      TemplatesManager.copyAnimations("src", "dst");
      const copy = TemplatesManager.getChildTimeline("dst", "arm")!;
      expect(copy).not.toBe(t);
      expect([...copy.frames.keys()]).toEqual([0, 11]);
      expect(copy.frames.get(11)!.endFrame).toBe(20);
      // source untouched
      expect(TemplatesManager.getChildTimeline("src", "arm")).toBe(t);
    });

    it("copies timelines of children whose name contains the template name", () => {
      TemplatesManager.addController("btn", cc("btn"));
      TemplatesManager.addController("btn2", cc("btn2"));
      TemplatesManager.setChildTimeline("btn", "btnIcon", timeline([0, 5]));
      TemplatesManager.copyAnimations("btn", "btn2");
      expect(TemplatesManager.getChildTimeline("btn2", "btnIcon")).toBeDefined();
    });

    it("does nothing when the source has no timelines", () => {
      TemplatesManager.addController("dst", cc("dst"));
      expect(() => TemplatesManager.copyAnimations("ghost", "dst")).not.toThrow();
    });
  });

  it("ControllerObj starts empty", () => {
    const o = new ControllerObj();
    expect(o.controllers).toEqual([]);
    expect(o.cuePoints.size).toBe(0);
    expect(o.childrenTimelines.size).toBe(0);
  });
});
