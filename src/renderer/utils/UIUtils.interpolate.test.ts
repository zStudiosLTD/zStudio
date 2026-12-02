import { UIUtils } from "./UIUtils";
import { AssetProps } from "../TimelineAsset";
import { makeParentedContainer } from "../../test-utils";

// Focused on the keyframe interpolation math only — the pure core of UIUtils.
// interpolate() mutates a real PIXI.Container (built headlessly via the harness);
// interpolateObj() writes into a plain matrix-carrying object.

const props = (o: Partial<Record<keyof AssetProps, number | string>>): AssetProps => {
  const p = new AssetProps();
  Object.assign(p, o);
  return p;
};

describe("UIUtils.interpolate", () => {
  it("lands exactly on the start transform at the start frame", () => {
    const view = makeParentedContainer();
    UIUtils.interpolate(view, 0, 10, 0, props({ x: 100, y: 50 }), props({ x: 200, y: 150 }), "linear");
    expect(view.x).toBeCloseTo(100);
    expect(view.y).toBeCloseTo(50);
  });

  it("lands exactly on the end transform at the end frame", () => {
    const view = makeParentedContainer();
    UIUtils.interpolate(view, 0, 10, 10, props({ x: 100 }), props({ x: 200 }), "linear");
    expect(view.x).toBeCloseTo(200);
  });

  it("interpolates linearly at the midpoint", () => {
    const view = makeParentedContainer();
    UIUtils.interpolate(view, 0, 10, 5, props({ x: 0, alpha: 0 }), props({ x: 100, alpha: 1 }), "linear");
    expect(view.x).toBeCloseTo(50);
    expect(view.alpha).toBeCloseTo(0.5);
  });

  it("takes the shortest rotational path across the -π/π wrap", () => {
    const view = makeParentedContainer();
    // 170° → -170° is +20° the short way, not -340° the long way.
    const start = (170 * Math.PI) / 180;
    const end = (-170 * Math.PI) / 180;
    UIUtils.interpolate(view, 0, 10, 5, props({ rotation: start }), props({ rotation: end }), "linear");
    // Halfway along the +20° short arc = 180° = π (normalized).
    const normalized = ((view.rotation % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    expect(normalized).toBeCloseTo(Math.PI);
  });

  it("marks the view visible after interpolating", () => {
    const view = makeParentedContainer();
    view.visible = false;
    UIUtils.interpolate(view, 0, 10, 5, props({}), props({}), "linear");
    expect(view.visible).toBe(true);
  });
});

describe("UIUtils.interpolateObj", () => {
  const blankObj = () => ({
    x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, alpha: 1, pivotX: 0, pivotY: 0,
    a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0,
  });

  it("interpolates scalar fields and derives a matrix", () => {
    const obj = blankObj();
    UIUtils.interpolateObj(obj, 0, 10, 10, props({ x: 0, scaleX: 1 }), props({ x: 40, scaleX: 3 }), "linear");
    expect(obj.x).toBeCloseTo(40);
    expect(obj.scaleX).toBeCloseTo(3);
    // Pure scale with no rotation → matrix.a equals scaleX.
    expect(obj.a).toBeCloseTo(3);
    expect(obj.tx).toBeCloseTo(40);
  });
});
