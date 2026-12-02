let currentOrientation = "landscape";
jest.mock("../AssetHolderController", () => ({
  Orientation: { PORTRAIT: "portrait", LANDSCAPE: "landscape" },
  AssetHolderController: { getInstance: () => ({ getOrientation: () => currentOrientation }) },
}));

import { OrientationUtils, OrientationProps } from "./OrientationUtils";
import { AssetsMap } from "./AssetsMap";
import { AnchorConsts } from "./AnchorUtils";
import { makeContainer, makeControllerStub } from "../../test-utils";

const controller = (view = makeContainer()) => {
  const c = makeControllerStub({ view }) as any;
  c.orientationProps = new Map<string, OrientationProps>();
  c.recordOrientation = jest.fn();
  c.copyOrientationToOtherInstances = jest.fn();
  c.setTransform = jest.fn();
  AssetsMap.set(view, c);
  return c;
};

const props = (o: Partial<OrientationProps>) => Object.assign(new OrientationProps(), o);

describe("OrientationProps", () => {
  it("has identity defaults", () => {
    const p = new OrientationProps();
    expect(p).toMatchObject({ x: 0, y: 0, scaleX: 1, scaleY: 1, alpha: 1, visible: true, isAnchored: false, anchorType: AnchorConsts.NONE });
  });
});

describe("OrientationUtils", () => {
  afterEach(() => {
    AssetsMap.clear();
    currentOrientation = "landscape";
  });

  describe("getOrientationProps", () => {
    it("returns existing props untouched", () => {
      const c = controller();
      const p = props({ x: 5 });
      c.orientationProps.set("portrait", p);
      expect(OrientationUtils.getOrientationProps(c, "portrait" as any)).toBe(p);
    });

    it("imprints a missing portrait from landscape and stores it", () => {
      const c = controller();
      c.orientationProps.set("landscape", props({ x: 1, y: 2, rotation: 3, alpha: 0.5, isAnchored: true, anchorType: AnchorConsts.TOP, skewX: 0.1 }));
      const p = OrientationUtils.getOrientationProps(c, "portrait" as any);
      expect(p).toMatchObject({ x: 1, y: 2, rotation: 3, alpha: 0.5, isAnchored: true, anchorType: AnchorConsts.TOP, skewX: 0.1 });
      expect(c.orientationProps.get("portrait")).toBe(p);
    });

    it("imprints a missing landscape from portrait", () => {
      const c = controller();
      c.orientationProps.set("portrait", props({ x: 9 }));
      expect(OrientationUtils.getOrientationProps(c, "landscape" as any).x).toBe(9);
    });

    it("creates defaults instead of copying when imprint is false", () => {
      const c = controller();
      c.orientationProps.set("landscape", props({ x: 9 }));
      expect(OrientationUtils.getOrientationProps(c, "portrait" as any, false).x).toBe(0);
    });
  });

  describe("copyOrientationPropsRecrsive", () => {
    it("copies the current orientation onto the other one, recursively, and re-applies transforms", () => {
      const parentView = makeContainer();
      const childView = makeContainer();
      parentView.addChild(childView);
      const parent = controller(parentView);
      const child = controller(childView);
      parent.orientationProps.set("landscape", props({ x: 10, width: 50, visible: false }));
      child.orientationProps.set("landscape", props({ y: 7 }));

      OrientationUtils.copyOrientationPropsRecrsive(parent);

      expect(parent.orientationProps.get("portrait")).toMatchObject({ x: 10, width: 50, visible: false });
      expect(child.orientationProps.get("portrait")).toMatchObject({ y: 7 });
      expect(parent.recordOrientation).toHaveBeenCalledWith(false);
      expect(parent.copyOrientationToOtherInstances).toHaveBeenCalled();
      expect(child.setTransform).toHaveBeenCalled();
      expect(parent.setTransform).toHaveBeenCalled();
    });

    it("copies portrait onto landscape when in portrait mode", () => {
      currentOrientation = "portrait";
      const c = controller();
      c.orientationProps.set("portrait", props({ x: 3 }));
      c.orientationProps.set("landscape", props({ x: 99 }));
      OrientationUtils.copyOrientationPropsRecrsive(c);
      expect(c.orientationProps.get("landscape").x).toBe(3);
    });
  });

  describe("are2SetsOfOrientationsEqual", () => {
    const set = (x: number) => new Map([["landscape", props({ x })], ["portrait", props({ x })]]);
    it("is true for deep-equal maps", () => {
      expect(OrientationUtils.are2SetsOfOrientationsEqual(set(1), set(1))).toBe(true);
    });
    it("is false for differing values, sizes, keys, or missing maps", () => {
      expect(OrientationUtils.are2SetsOfOrientationsEqual(set(1), set(2))).toBe(false);
      expect(OrientationUtils.are2SetsOfOrientationsEqual(set(1), new Map([["landscape", props({ x: 1 })]]))).toBe(false);
      expect(
        OrientationUtils.are2SetsOfOrientationsEqual(
          new Map([["a", props({})]]),
          new Map([["b", props({})]])
        )
      ).toBe(false);
      expect(OrientationUtils.are2SetsOfOrientationsEqual(undefined as any, set(1))).toBe(false);
    });
  });

  describe("areOrientationPropsEqual", () => {
    it("compares landscape vs portrait on one controller", () => {
      const c = controller();
      expect(OrientationUtils.areOrientationPropsEqual(c)).toBe(false);
      c.orientationProps.set("landscape", props({ x: 1 }));
      c.orientationProps.set("portrait", props({ x: 1 }));
      expect(OrientationUtils.areOrientationPropsEqual(c)).toBe(true);
      c.orientationProps.get("portrait").x = 2;
      expect(OrientationUtils.areOrientationPropsEqual(c)).toBe(false);
    });
  });

  describe("duplicateOrientationsProps", () => {
    it("returns a deep-enough copy that does not share objects with the source", () => {
      const c = controller();
      const land = props({ x: 1, width: 20, skewY: 0.3 });
      c.orientationProps.set("landscape", land);
      const copy = OrientationUtils.duplicateOrientationsProps(c);
      expect(copy.get("landscape")).toMatchObject({ x: 1, width: 20, skewY: 0.3 });
      expect(copy.get("landscape")).not.toBe(land);
      // a missing orientation stays missing so it can later inherit from the other one
      expect(copy.has("portrait")).toBe(false);
    });
  });
});
