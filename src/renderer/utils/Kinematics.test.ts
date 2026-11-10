const dragTargets: any[] = [];
jest.mock("../entities/SelectionManager", () => ({
  SelectionManager: { getInstance: () => ({ getDragTargets: () => dragTargets }) },
}));

import { Kinematics } from "./Kinematics";
import { BonesMap } from "./BonesMap";
import { AssetsMap } from "./AssetsMap";
import { HierarchyManager } from "../HierarchyManager";
import { BoneController } from "../entities/BoneController";
import { makeContainer, makeControllerStub } from "../../test-utils";

describe("Kinematics.update", () => {
  let top: ReturnType<typeof makeContainer>;

  const bone = (x: number, y: number) => {
    const v = makeContainer();
    v.position.set(x, y);
    top.addChild(v);
    return new BoneController(v);
  };

  beforeEach(() => {
    top = makeContainer("top");
    const topCtrl = makeControllerStub({ view: top });
    (topCtrl as any).type = "animation";
    AssetsMap.set(top, topCtrl);
    HierarchyManager.getInstance().setHierarchy([top]);
    dragTargets.length = 0;
  });

  afterEach(() => {
    BonesMap.clear();
    AssetsMap.clear();
    HierarchyManager.getInstance().setHierarchy([]);
  });

  it("does nothing when no bones exist", () => {
    expect(() => Kinematics.update()).not.toThrow();
  });

  it("does nothing unless exactly one bone is being dragged", () => {
    const root = bone(0, 0);
    const child = bone(10, 0);
    child.setParentBone(root.getView());
    child.getView().x = 50;
    dragTargets.push(root.getView(), child.getView());
    Kinematics.update();
    expect(root.getView().x).toBe(0);
  });

  it("does nothing when the top asset is not an animation", () => {
    (AssetsMap.get(top) as any).type = "container";
    const root = bone(0, 0);
    const child = bone(10, 0);
    child.setParentBone(root.getView());
    child.getView().x = 50;
    dragTargets.push(child.getView());
    Kinematics.update();
    expect(root.getView().x).toBe(0);
  });

  it("pulls the parent bone toward a dragged child to preserve bone length", () => {
    const root = bone(0, 0);
    const child = bone(10, 0);
    child.setParentBone(root.getView());
    child.getView().x = 30; // stretched to 30, bone length is 10
    dragTargets.push(child.getView());
    Kinematics.update();
    const dx = child.getView().x - root.getView().x;
    const dy = child.getView().y - root.getView().y;
    expect(Math.hypot(dx, dy)).toBeCloseTo(10);
  });

  it("drags descendants of the dragged bone rigidly at their bone length", () => {
    const root = bone(0, 0);
    const mid = bone(10, 0);
    const tip = bone(20, 0);
    mid.setParentBone(root.getView());
    tip.setParentBone(mid.getView());
    mid.getView().position.set(10, 5);
    dragTargets.push(mid.getView());
    Kinematics.update();
    const dx = tip.getView().x - mid.getView().x;
    const dy = tip.getView().y - mid.getView().y;
    expect(Math.hypot(dx, dy)).toBeCloseTo(10);
  });
});
