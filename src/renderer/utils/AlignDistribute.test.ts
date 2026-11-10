import { AlignDistribute } from "./AlignDistribute";
import { AssetsMap } from "./AssetsMap";
import { makeContainer, makeParentedContainer, makeGraphics, makeControllerStub } from "../../test-utils";
import * as PIXI from "pixi.js";

// The real controller's setTransform does a lot; this one just applies the position.
const box = (parent: PIXI.Container, x: number, y: number, w: number, h: number) => {
  const g = makeGraphics(w, h);
  g.position.set(x, y);
  parent.addChild(g);
  const ctrl = makeControllerStub({ view: g }) as any;
  ctrl.recordOrientation = jest.fn();
  ctrl.setTransform = jest.fn((nx: number, ny: number) => g.position.set(nx, ny));
  AssetsMap.set(g, ctrl);
  return g;
};

describe("AlignDistribute", () => {
  let stage: PIXI.Container;
  beforeEach(() => {
    stage = makeParentedContainer("stage");
  });
  afterEach(() => AssetsMap.clear());

  it("all align methods no-op on an empty selection", () => {
    for (const fn of [
      AlignDistribute.alignLeft, AlignDistribute.alignRight, AlignDistribute.alignTop,
      AlignDistribute.alignBottom, AlignDistribute.alignHorizontalCenter, AlignDistribute.alignVerticalCenter,
    ]) expect(() => fn([])).not.toThrow();
  });

  it("alignLeft moves every target to the leftmost left edge", () => {
    const a = box(stage, 10, 0, 20, 20);
    const b = box(stage, 50, 30, 40, 20);
    AlignDistribute.alignLeft([a, b]);
    expect(a.x).toBeCloseTo(10);
    expect(b.x).toBeCloseTo(10);
    expect(b.y).toBeCloseTo(30);
  });

  it("alignRight lines up right edges", () => {
    const a = box(stage, 10, 0, 20, 20);
    const b = box(stage, 50, 0, 40, 20);
    AlignDistribute.alignRight([a, b]);
    expect(a.x + 20).toBeCloseTo(90);
    expect(b.x + 40).toBeCloseTo(90);
  });

  it("alignTop lines up top edges", () => {
    const a = box(stage, 0, 10, 20, 20);
    const b = box(stage, 30, 60, 20, 20);
    AlignDistribute.alignTop([a, b]);
    expect(b.y).toBeCloseTo(10);
    expect(b.x).toBeCloseTo(30);
  });

  it("alignBottom lines up bottom edges", () => {
    const a = box(stage, 0, 10, 20, 20);
    const b = box(stage, 30, 60, 20, 50);
    AlignDistribute.alignBottom([a, b]);
    expect(a.y + 20).toBeCloseTo(110);
    expect(b.y + 50).toBeCloseTo(110);
  });

  it("alignHorizontalCenter aligns vertical midpoints to the topmost midpoint", () => {
    const a = box(stage, 0, 0, 10, 20); // mid 10
    const b = box(stage, 0, 50, 10, 40); // mid 70
    AlignDistribute.alignHorizontalCenter([a, b]);
    expect(b.y + 20).toBeCloseTo(10);
  });

  it("alignVerticalCenter aligns horizontal midpoints to the leftmost midpoint", () => {
    const a = box(stage, 0, 0, 20, 10); // mid 10
    const b = box(stage, 100, 0, 40, 10); // mid 120
    AlignDistribute.alignVerticalCenter([a, b]);
    expect(b.x + 20).toBeCloseTo(10);
  });

  it("aligns correctly inside a scaled/offset parent (converts back to local space)", () => {
    const parent = makeContainer("p");
    parent.position.set(100, 0);
    parent.scale.set(2);
    stage.addChild(parent);
    const a = box(parent, 0, 0, 10, 10);
    const b = box(parent, 20, 0, 10, 10);
    AlignDistribute.alignLeft([a, b]);
    expect(b.x).toBeCloseTo(0);
  });

  it("records orientation and skips targets already aligned", () => {
    const a = box(stage, 0, 0, 10, 10);
    const b = box(stage, 30, 0, 10, 10);
    AlignDistribute.alignLeft([a, b]);
    expect((AssetsMap.get(a) as any).setTransform).not.toHaveBeenCalled();
    expect((AssetsMap.get(b) as any).recordOrientation).toHaveBeenCalledWith(true);
  });

  describe("distribute", () => {
    it("distributeHorizontal spaces the middle items evenly between the outer ones", () => {
      const a = box(stage, 0, 0, 5, 5);
      const c = box(stage, 100, 0, 5, 5);
      const b = box(stage, 90, 0, 5, 5);
      const d = box(stage, 10, 0, 5, 5);
      AlignDistribute.distributeHorizontal([a, c, b, d]);
      expect([a.x, d.x, b.x, c.x].map(Math.round)).toEqual([0, 33, 67, 100]);
    });

    it("distributeVertical spaces items evenly on y", () => {
      const a = box(stage, 0, 0, 5, 5);
      const b = box(stage, 0, 5, 5, 5);
      const c = box(stage, 0, 100, 5, 5);
      AlignDistribute.distributeVertical([c, a, b]);
      expect(b.y).toBeCloseTo(50);
    });

    it("needs at least three items", () => {
      const a = box(stage, 0, 0, 5, 5);
      const b = box(stage, 7, 0, 5, 5);
      AlignDistribute.distributeHorizontal([a, b]);
      AlignDistribute.distributeVertical([a, b]);
      expect(b.x).toBe(7);
    });
  });
});
