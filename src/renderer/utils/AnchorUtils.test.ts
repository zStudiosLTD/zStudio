const canvasBounds = { x: 0, y: 0, width: 100, height: 100 };
jest.mock("../AssetHolderController", () => ({
  AssetHolderController: { getInstance: () => ({ getCanvasBounds: () => canvasBounds }) },
}));

import * as PIXI from "pixi.js";
import { AnchorUtils } from "./AnchorUtils";
import { makeContainer } from "../../test-utils";

// Canvas stage sits at (50, 20) in world space; the view lives in a sibling parent at (10, 10).
const W = 200;
const H = 100;
const setup = () => {
  const world = makeContainer("world");
  const canvasStage = makeContainer("canvas");
  canvasStage.position.set(50, 20);
  const parent = makeContainer("parent");
  parent.position.set(10, 10);
  world.addChild(canvasStage, parent);
  const view = makeContainer("view");
  parent.addChild(view);
  return { canvasStage, view };
};

// World-space position of the view after anchoring.
const worldPos = (view: PIXI.Container) => view.getGlobalPosition(new PIXI.Point());

describe("AnchorUtils", () => {
  it.each([
    ["anchorTopLeft", 0, 0],
    ["anchorTop", W / 2, 0],
    ["anchorTopRight", W, 0],
    ["anchorLeft", 0, H / 2],
    ["anchorCenter", W / 2, H / 2],
    ["anchorRight", W, H / 2],
    ["anchorBottomLeft", 0, H],
    ["anchorBottom", W / 2, H],
    ["anchorBottomRight", W, H],
  ] as const)("%s places the view at that canvas point", (fn, cx, cy) => {
    const { canvasStage, view } = setup();
    (AnchorUtils as any)[fn](view, 0, 0, canvasStage, W, H);
    const p = worldPos(view);
    expect(p.x).toBeCloseTo(50 + cx);
    expect(p.y).toBeCloseTo(20 + cy);
  });

  it("applies percentage offsets relative to the renderer size", () => {
    const { canvasStage, view } = setup();
    AnchorUtils.anchorCenter(view, 0.1, -0.2, canvasStage, W, H);
    const p = worldPos(view);
    expect(p.x).toBeCloseTo(50 + W / 2 + 20);
    expect(p.y).toBeCloseTo(20 + H / 2 - 20);
  });

  it("is a no-op for a missing view", () => {
    const { canvasStage } = setup();
    expect(() => AnchorUtils.anchorCenter(undefined as any, 0, 0, canvasStage, W, H)).not.toThrow();
  });

  it("getAnchorTopLeftPercentages returns the view position as fractions of the canvas", () => {
    const view = makeContainer();
    view.position.set(25, 50);
    expect(AnchorUtils.getAnchorTopLeftPercentages(view)).toEqual({ x: 0.25, y: 0.5 });
  });
});
