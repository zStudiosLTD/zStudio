import * as PIXI from "pixi.js";
import { BackgroundClickTracker } from "./BackgroundClickTracker";
import { AssetsMap } from "./AssetsMap";
import { makeContainer, makeGraphics } from "../../test-utils";

const T = 500;

describe("BackgroundClickTracker", () => {
  let t: BackgroundClickTracker;
  beforeEach(() => {
    t = new BackgroundClickTracker();
  });

  it("fires on two quick clicks at the same spot", () => {
    expect(t.onDown(100, 100, 1000, false, T)).toBe(false);
    t.onUp(100, 100);
    expect(t.onDown(101, 99, 1200, false, T)).toBe(true);
  });

  it("does not fire when the clicks are too far apart in time", () => {
    t.onDown(100, 100, 1000, false, T);
    expect(t.onDown(100, 100, 1000 + T, false, T)).toBe(false);
  });

  it("does not fire when the clicks are in different places", () => {
    t.onDown(100, 100, 1000, false, T);
    expect(t.onDown(150, 100, 1100, false, T)).toBe(false);
  });

  it("a click on an asset between two background clicks cancels the pair", () => {
    t.onDown(100, 100, 1000, false, T);
    t.onDown(100, 100, 1100, true, T);
    expect(t.onDown(100, 100, 1200, false, T)).toBe(false);
  });

  it("a drag (selection box, pan) is not the first half of a double-click", () => {
    t.onDown(100, 100, 1000, false, T);
    t.onUp(160, 140);
    expect(t.onDown(100, 100, 1200, false, T)).toBe(false);
  });

  it("a triple-click goes up only once", () => {
    t.onDown(100, 100, 1000, false, T);
    expect(t.onDown(100, 100, 1100, false, T)).toBe(true);
    expect(t.onDown(100, 100, 1200, false, T)).toBe(false);
  });

  it("reset cancels a pending first click", () => {
    t.onDown(100, 100, 1000, false, T);
    t.reset();
    expect(t.onDown(100, 100, 1100, false, T)).toBe(false);
  });

  describe("isOverChild", () => {
    function setup(transform: (top: PIXI.Container) => void) {
      const top = makeContainer("top");
      const child = makeGraphics(100, 50);
      top.addChild(child);
      AssetsMap.set(child, {} as any);
      transform(top);
      return { top, child };
    }

    it("hits a child of a plain container and misses empty space", () => {
      const { top } = setup((c) => c.position.set(200, 200));
      expect(BackgroundClickTracker.isOverChild(top, 250, 220)).toBe(true);
      expect(BackgroundClickTracker.isOverChild(top, 150, 150)).toBe(false);
    });

    it("hits a child inside a flipped container", () => {
      const { top } = setup((c) => {
        c.position.set(200, 200);
        c.scale.x = -1; // child now spans x 100..200
      });
      expect(BackgroundClickTracker.isOverChild(top, 150, 220)).toBe(true);
      expect(BackgroundClickTracker.isOverChild(top, 250, 220)).toBe(false);
    });

    it("hits a child inside a rotated container", () => {
      const { top } = setup((c) => {
        c.position.set(200, 200);
        c.rotation = Math.PI / 2; // child now spans x 150..200, y 200..300
      });
      expect(BackgroundClickTracker.isOverChild(top, 175, 280)).toBe(true);
      expect(BackgroundClickTracker.isOverChild(top, 250, 220)).toBe(false);
    });

    it("ignores non-asset helpers and hidden children", () => {
      const top = makeContainer("top");
      const grid = makeGraphics(1000, 1000);
      top.addChild(grid);
      const hidden = makeGraphics(1000, 1000);
      hidden.visible = false;
      AssetsMap.set(hidden, {} as any);
      top.addChild(hidden);
      expect(BackgroundClickTracker.isOverChild(top, 10, 10)).toBe(false);
    });

    it("returns false for no container", () => {
      expect(BackgroundClickTracker.isOverChild(undefined, 0, 0)).toBe(false);
    });
  });
});
