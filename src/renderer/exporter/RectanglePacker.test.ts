import * as PIXI from "pixi.js";
import { RectanglePacker } from "./RectanglePacker";
import { TextureData } from "./TextureData";

const rect = (x: number, y: number, w: number, h: number) => new PIXI.Rectangle(x, y, w, h);
const tex = (w: number, h: number, name = "t") =>
  new TextureData({ width: w, height: h } as unknown as PIXI.Sprite, name);

const overlaps = (a: PIXI.Rectangle, b: PIXI.Rectangle) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("RectanglePacker", () => {
  it("starts with one free rectangle covering the whole bin", () => {
    const p = new RectanglePacker(64, 32);
    expect(p.freeRectangles).toHaveLength(1);
    expect(p.freeRectangles[0]).toMatchObject({ x: 0, y: 0, width: 64, height: 32 });
  });

  describe("reset", () => {
    it("restores a single free rect and can resize the bin", () => {
      const p = new RectanglePacker(64, 64);
      p.placeRect(rect(0, 0, 10, 10));
      p.reset(128, 256);
      expect(p.binWidth).toBe(128);
      expect(p.binHeight).toBe(256);
      expect(p.freeRectangles).toHaveLength(1);
      expect(p.freeRectangles[0]).toMatchObject({ width: 128, height: 256 });
    });

    it("keeps the previous size when no dimensions are given", () => {
      const p = new RectanglePacker(64, 32);
      p.reset();
      expect(p.freeRectangles[0]).toMatchObject({ width: 64, height: 32 });
    });
  });

  describe("isContainedIn", () => {
    const p = new RectanglePacker(10, 10);
    it("is true for a rect fully inside another (including equal)", () => {
      expect(p.isContainedIn(rect(1, 1, 2, 2), rect(0, 0, 10, 10))).toBe(true);
      expect(p.isContainedIn(rect(0, 0, 10, 10), rect(0, 0, 10, 10))).toBe(true);
    });
    it("is false when any edge sticks out", () => {
      expect(p.isContainedIn(rect(5, 5, 6, 1), rect(0, 0, 10, 10))).toBe(false);
      expect(p.isContainedIn(rect(-1, 0, 2, 2), rect(0, 0, 10, 10))).toBe(false);
    });
  });

  describe("findPositionForNewNodeBestShortSideFit", () => {
    it("picks the free rect with the smallest leftover short side", () => {
      const p = new RectanglePacker(100, 100);
      p.freeRectangles = [rect(0, 0, 50, 50), rect(60, 0, 12, 40)];
      const out: any = {};
      p.findPositionForNewNodeBestShortSideFit(10, 10, out);
      expect(out.bestNode).toMatchObject({ x: 60, y: 0, width: 10, height: 10 });
      expect(out.score1).toBe(2);
    });

    it("returns an empty node when nothing fits", () => {
      const p = new RectanglePacker(5, 5);
      const out: any = {};
      p.findPositionForNewNodeBestShortSideFit(10, 10, out);
      expect(out.bestNode.height).toBe(0);
    });
  });

  describe("FindPositionForNewNodeBestAreaFit", () => {
    it("picks the free rect the node fills most", () => {
      const p = new RectanglePacker(100, 100);
      p.freeRectangles = [rect(0, 0, 100, 100), rect(0, 0, 20, 20)];
      const out: any = {};
      p.FindPositionForNewNodeBestAreaFit(10, 10, out);
      expect(out.score1).toBeCloseTo(100 / 400);
    });
  });

  describe("scoreRect", () => {
    it("flags failure with max scores when the rect does not fit", () => {
      const p = new RectanglePacker(5, 5);
      const r: any = p.scoreRect(10, 10, "");
      expect(r.failed).toBe(true);
      expect(r.score1).toBe(Number.MAX_VALUE);
    });

    it("returns a placed node when it fits", () => {
      const p = new RectanglePacker(50, 50);
      const r: any = p.scoreRect(10, 10, "area");
      expect(r.failed).toBeUndefined();
      expect(r.bestNode).toMatchObject({ x: 0, y: 0, width: 10, height: 10 });
    });
  });

  describe("splitFreeNode", () => {
    it("returns false and adds nothing when rects do not intersect", () => {
      const p = new RectanglePacker(100, 100);
      p.freeRectangles = [];
      expect(p.splitFreeNode(rect(0, 0, 10, 10), rect(20, 20, 5, 5))).toBe(false);
      expect(p.freeRectangles).toHaveLength(0);
    });

    it("splits a free rect into the leftover regions around the used rect", () => {
      const p = new RectanglePacker(100, 100);
      p.freeRectangles = [];
      expect(p.splitFreeNode(rect(0, 0, 100, 100), rect(40, 40, 20, 20))).toBe(true);
      // top, bottom, left, right
      expect(p.freeRectangles).toEqual([
        rect(0, 0, 100, 40),
        rect(0, 60, 100, 40),
        rect(0, 0, 40, 100),
        rect(60, 0, 40, 100),
      ]);
    });
  });

  describe("pruneFreeList", () => {
    it("removes free rects contained in others", () => {
      const p = new RectanglePacker(100, 100);
      p.freeRectangles = [rect(0, 0, 10, 10), rect(0, 0, 50, 50), rect(60, 60, 10, 10)];
      p.pruneFreeList();
      expect(p.freeRectangles).toEqual([rect(0, 0, 50, 50), rect(60, 60, 10, 10)]);
    });
  });

  describe("placeRect", () => {
    it("removes the used space from the free list", () => {
      const p = new RectanglePacker(100, 100);
      p.placeRect(rect(0, 0, 100, 50));
      expect(p.freeRectangles).toEqual([rect(0, 50, 100, 50)]);
    });
  });

  describe("insertRects", () => {
    it.each(["", "simple", "area"])("packs textures without overlap inside the bin (heuristic %p)", (h) => {
      const p = new RectanglePacker(128, 128);
      const textures = [tex(40, 40), tex(30, 60), tex(60, 20), tex(10, 10), tex(50, 50)];
      expect(p.insertRects(textures, h, 1)).toBe(true);
      const placed = textures.map((t) => t.textureRect!);
      placed.forEach((r) => {
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(128);
        expect(r.y + r.height).toBeLessThanOrEqual(128);
      });
      for (let i = 0; i < placed.length; i++)
        for (let j = i + 1; j < placed.length; j++) expect(overlaps(placed[i], placed[j])).toBe(false);
    });

    it("strips the padding back off the final texture rects", () => {
      const p = new RectanglePacker(64, 64);
      const t = tex(10, 20);
      p.insertRects([t], "", 2);
      expect(t.textureRect).toMatchObject({ width: 10, height: 20 });
    });

    it("does not pad a texture that already fills the bin", () => {
      const p = new RectanglePacker(32, 32);
      const t = tex(32, 32);
      expect(p.insertRects([t], "", 1)).toBe(true);
      expect(t.textureRect).toMatchObject({ x: 0, y: 0, width: 31, height: 31 });
    });

    it.each(["", "simple"])("returns false when textures don't fit (heuristic %p)", (h) => {
      const p = new RectanglePacker(32, 32);
      expect(p.insertRects([tex(20, 20), tex(20, 20)], h, 0)).toBe(false);
    });
  });
});
