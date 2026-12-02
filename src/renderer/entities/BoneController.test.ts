import { BoneController } from "./BoneController";
import { BonesMap } from "../utils/BonesMap";
import { makeContainer } from "../../test-utils";

const boneAt = (x: number, y: number, rotation = 0) => {
  const v = makeContainer();
  v.position.set(x, y);
  v.rotation = rotation;
  return new BoneController(v);
};

describe("BoneController", () => {
  afterEach(() => BonesMap.clear());

  it("registers itself in BonesMap", () => {
    const b = boneAt(0, 0);
    expect(BonesMap.get(b.getView())).toBe(b);
  });

  it("setParentBone links parent/child and measures bone length", () => {
    const parent = boneAt(0, 0, 0.3);
    const child = boneAt(3, 4);
    child.setParentBone(parent.getView());
    expect(child.getParentBone()).toBe(parent);
    expect(parent.getChildBones()).toEqual([child]);
    expect(child.getBoneLength()).toBe(5);
    expect(child.getParentBoneAngle()).toBe(0.3);
  });

  it("setParentBone(null) detaches from the previous parent", () => {
    const parent = boneAt(0, 0);
    const child = boneAt(1, 0);
    child.setParentBone(parent.getView());
    child.setParentBone(null);
    expect(child.getParentBone()).toBeNull();
    expect(parent.getChildBones()).toEqual([]);
    expect(child.getBoneLength()).toBe(0);
    expect(child.getParentBoneAngle()).toBeUndefined();
  });

  it("re-parenting moves the child between parents and clears cached angles", () => {
    const a = boneAt(0, 0);
    const b = boneAt(10, 0);
    const child = boneAt(10, 10);
    child.setParentBone(a.getView());
    child.angleOffset = 1;
    child.rotationOffset = 2;
    child.setParentBone(b.getView());
    expect(a.getChildBones()).toEqual([]);
    expect(b.getChildBones()).toEqual([child]);
    expect(child.angleOffset).toBeUndefined();
    expect(child.rotationOffset).toBeUndefined();
    expect(child.getBoneLength()).toBe(10);
  });

  it("addChildBone does not add duplicates; removeChildBone removes", () => {
    const p = boneAt(0, 0);
    const c = boneAt(1, 1);
    p.addChildBone(c);
    p.addChildBone(c);
    expect(p.getChildBones()).toHaveLength(1);
    p.removeChildBone(c);
    expect(p.getChildBones()).toHaveLength(0);
  });

  it("updateChildBones re-measures lengths after a child moved", () => {
    const p = boneAt(0, 0);
    const c = boneAt(1, 0);
    c.setParentBone(p.getView());
    c.relativeAngleToParentBone = 0.5;
    c.getView().x = 7;
    p.updateChildBones();
    expect(c.getBoneLength()).toBe(7);
    expect(c.relativeAngleToParentBone).toBeUndefined();
  });

  it("resetFromRoot re-measures every bone below the branch root", () => {
    const pelvis = boneAt(0, 0);
    const thigh = boneAt(0, 10);
    const shin = boneAt(0, 20);
    thigh.setParentBone(pelvis.getView());
    shin.setParentBone(thigh.getView());
    shin.getView().y = 30;
    shin.resetFromRoot();
    expect(shin.getBoneLength()).toBe(20);
    expect(thigh.getChildBones()).toEqual([shin]);
  });
});
