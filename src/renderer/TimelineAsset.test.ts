import { AssetProps, TimeLineAsset } from "./TimelineAsset";

describe("AssetProps", () => {
  it("has sensible defaults", () => {
    const p = new AssetProps();
    expect(p.scaleX).toBe(1);
    expect(p.scaleY).toBe(1);
    expect(p.alpha).toBe(1);
    expect(p.easing).toBe("none");
    expect(p.hasExplicitSkew).toBe(false);
  });

  describe("hasExplicitSkew inference", () => {
    it("flips true only when skew is set to a non-zero value", () => {
      const p = new AssetProps();
      p.skewX = 0;
      expect(p.hasExplicitSkew).toBe(false);
      p.skewX = 0.5;
      expect(p.hasExplicitSkew).toBe(true);
    });

    it("stays false when skewY is set to zero", () => {
      const p = new AssetProps();
      p.skewY = 0;
      expect(p.hasExplicitSkew).toBe(false);
    });

    it("can be forced directly (file-load path)", () => {
      const p = new AssetProps();
      p.hasExplicitSkew = true;
      expect(p.hasExplicitSkew).toBe(true);
    });
  });
});

describe("TimeLineAsset", () => {
  const propsAt = (frame: number, overrides: Partial<Record<string, number | string>> = {}) => {
    const asset = new TimeLineAsset();
    asset.setKeyFrame(
      frame,
      (overrides.x as number) ?? 10,
      (overrides.y as number) ?? 20,
      (overrides.rotation as number) ?? 0,
      1, 1, 1, 0, 0,
      (overrides.easing as string) ?? "linear"
    );
    return asset;
  };

  describe("setKeyFrame", () => {
    it("stores a keyframe with startFrame and endFrame equal to the frame by default", () => {
      const asset = propsAt(5);
      const f = asset.getFrame(5)!;
      expect(f.startFrame).toBe(5);
      expect(f.endFrame).toBe(5);
      expect(f.x).toBe(10);
      expect(f.easing).toBe("linear");
    });

    it("honors an explicit endFrame override", () => {
      const asset = new TimeLineAsset();
      asset.setKeyFrame(5, 0, 0, 0, 1, 1, 1, 0, 0, "linear", 12);
      expect(asset.getFrame(5)!.endFrame).toBe(12);
    });
  });

  describe("duplicateFramesObject (undo snapshot)", () => {
    it("produces a deep copy that is decoupled from the original", () => {
      const asset = propsAt(0, { x: 100 });
      const snapshot = asset.duplicateFramesObject();

      // Mutating the live frame must not touch the snapshot — this is the
      // invariant undo relies on (CLAUDE.md: snapshot before mutating).
      asset.getFrame(0)!.x = 999;

      expect(snapshot.get(0)).not.toBe(asset.getFrame(0));
      expect(snapshot.get(0)!.x).toBe(100);
    });

    it("preserves hasExplicitSkew across the copy", () => {
      const asset = new TimeLineAsset();
      const f = asset.setKeyFrame(0, 0, 0, 0, 1, 1, 1, 0, 0, "none");
      f.skewX = 0.3; // sets hasExplicitSkew
      const snapshot = asset.duplicateFramesObject();
      expect(snapshot.get(0)!.hasExplicitSkew).toBe(true);
    });
  });

  describe("setEasing / setEndFrame", () => {
    it("updates an existing frame", () => {
      const asset = propsAt(3);
      asset.setEasing(3, "bounce");
      asset.setEndFrame(3, 9);
      expect(asset.getFrame(3)!.easing).toBe("bounce");
      expect(asset.getFrame(3)!.endFrame).toBe(9);
    });

    it("is a no-op for a frame that does not exist", () => {
      const asset = propsAt(3);
      expect(() => asset.setEasing(99, "bounce")).not.toThrow();
      expect(asset.getFrame(99)).toBeUndefined();
    });
  });

  describe("getPrevKeyFrame / getNextKeyFrame", () => {
    const build = () => {
      const asset = new TimeLineAsset();
      asset.setKeyFrame(0, 0, 0, 0, 1, 1, 1, 0, 0, "linear");
      asset.setKeyFrame(10, 0, 0, 0, 1, 1, 1, 0, 0, "linear");
      asset.setKeyFrame(20, 0, 0, 0, 1, 1, 1, 0, 0, "linear");
      return asset;
    };

    it("returns the keyframe at or before the given frame", () => {
      const asset = build();
      expect(asset.getPrevKeyFrame(15)).toBe(asset.getFrame(10));
      expect(asset.getPrevKeyFrame(10)).toBe(asset.getFrame(10));
    });

    it("returns the keyframe at or after the given frame", () => {
      const asset = build();
      expect(asset.getNextKeyFrame(11)).toBe(asset.getFrame(20));
      expect(asset.getNextKeyFrame(10)).toBe(asset.getFrame(10));
    });
  });

  describe("setFrameProps", () => {
    it("walks backward to the nearest existing keyframe and updates it", () => {
      const asset = new TimeLineAsset();
      asset.setKeyFrame(5, 0, 0, 0, 1, 1, 1, 0, 0, "linear");
      // Frame 8 has no keyframe; update should land on frame 5.
      asset.setFrameProps(8, 42, 43, 0, 2, 2, 0.5, 1, 1);
      const f = asset.getFrame(5)!;
      expect(f.x).toBe(42);
      expect(f.scaleX).toBe(2);
      expect(f.alpha).toBe(0.5);
    });
  });

  describe("deleteFrame / restoreFramesObject", () => {
    it("deletes a frame and restores a whole snapshot", () => {
      const asset = propsAt(0);
      const snapshot = asset.duplicateFramesObject();
      asset.deleteFrame(0);
      expect(asset.getFrame(0)).toBeUndefined();
      asset.restoreFramesObject(snapshot);
      expect(asset.getFrame(0)).toBeDefined();
    });
  });
});
