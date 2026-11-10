import { ColorChanger } from "./ColorChanger";

describe("ColorChanger", () => {
  describe("rgbToHsv / hsvToRgb", () => {
    it.each([
      [[255, 0, 0], [0, 1, 1]],
      [[0, 255, 0], [1 / 3, 1, 1]],
      [[0, 0, 255], [2 / 3, 1, 1]],
      [[0, 0, 0], [0, 0, 0]],
      [[255, 255, 255], [0, 0, 1]],
    ])("rgbToHsv(%p) = %p", (rgb, hsv) => {
      const out = ColorChanger.rgbToHsv(rgb[0], rgb[1], rgb[2]);
      out.forEach((v, i) => expect(v).toBeCloseTo(hsv[i]));
    });

    it("handles the magenta wrap (g < b while red is max)", () => {
      const [h] = ColorChanger.rgbToHsv(255, 0, 128);
      expect(h).toBeGreaterThan(0.9);
    });

    it.each([
      [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0],
      [0, 255, 255], [255, 0, 255], [12, 200, 77], [128, 128, 128],
    ])("round-trips rgb(%i,%i,%i)", (r, g, b) => {
      const [h, s, v] = ColorChanger.rgbToHsv(r, g, b);
      expect(ColorChanger.hsvToRgb(h, s, v)).toEqual([r, g, b]);
    });
  });

  describe("contrastingInverse (grid lines over the stage background)", () => {
    it.each([
      ["the default dark grey", 0x4a4a4a, 0xb5b5b5],
      ["black", 0x000000, 0xffffff],
      ["white", 0xffffff, 0x000000],
      ["red", 0xff0000, 0x00ffff],
      ["blue", 0x0000ff, 0xffff00],
    ])("inverts %s", (_label, background, expected) => {
      expect(ColorChanger.contrastingInverse(background)).toBe(expected);
    });

    it.each([
      ["mid grey", 0x808080],
      ["light mid grey", 0x9a9a9a],
      ["dark mid grey", 0x6e6e6e],
      ["green", 0x00ff00],
    ])("uses black or white when %s would invert to a look-alike", (_label, background) => {
      expect([0x000000, 0xffffff]).toContain(ColorChanger.contrastingInverse(background));
    });

    it("always leaves the lines visible", () => {
      for (let i = 0; i < 2000; i++) {
        const background = Math.floor(Math.random() * 0x1000000);
        const line = ColorChanger.contrastingInverse(background);
        expect(ColorChanger.contrastRatio(background, line)).toBeGreaterThanOrEqual(ColorChanger.MIN_LINE_CONTRAST);
      }
    });
  });

  describe("lightenTowardWhite", () => {
    it("returns the same color at amount 0 and white at amount 1", () => {
      expect(ColorChanger.lightenTowardWhite(0x336699, 0)).toBe(0x336699);
      expect(ColorChanger.lightenTowardWhite(0x336699, 1)).toBe(0xffffff);
    });

    it("blends each channel halfway at 0.5", () => {
      expect(ColorChanger.lightenTowardWhite(0x000000, 0.5)).toBe(0x808080);
    });

    it("clamps amount to [0,1]", () => {
      expect(ColorChanger.lightenTowardWhite(0x123456, -3)).toBe(0x123456);
      expect(ColorChanger.lightenTowardWhite(0x123456, 9)).toBe(0xffffff);
    });
  });

  describe("getRandomSimilarColor", () => {
    afterEach(() => jest.restoreAllMocks());

    it("returns the base color when the random hue shift is zero", () => {
      jest.spyOn(Math, "random").mockReturnValue(0.5);
      expect(ColorChanger.getRandomSimilarColor(0x3399cc)).toBe(0x3399cc);
    });

    it("keeps saturation and value while shifting hue", () => {
      jest.spyOn(Math, "random").mockReturnValue(1);
      const c = ColorChanger.getRandomSimilarColor(0xff0000, 0.2);
      const [, s, v] = ColorChanger.rgbToHsv((c >> 16) & 255, (c >> 8) & 255, c & 255);
      expect(s).toBeCloseTo(1);
      expect(v).toBeCloseTo(1);
      expect(c).not.toBe(0xff0000);
    });

    it("wraps a negative hue back into range", () => {
      jest.spyOn(Math, "random").mockReturnValue(0);
      const c = ColorChanger.getRandomSimilarColor(0xff0000, 0.2);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(0xffffff);
    });
  });

  describe("createGradientTexture", () => {
    const pixels = (tex: any) => tex.baseTexture.resource.data as Uint8Array;

    it("produces a width x 1 texture", () => {
      const t = ColorChanger.createGradientTexture(0x000000, 0xffffff, 0, 1, 8);
      expect(t.width).toBe(8);
      expect(t.height).toBe(1);
    });

    it("is solid left color before stop1 and right color after stop2", () => {
      const t = ColorChanger.createGradientTexture(0xff0000, 0x0000ff, 0.25, 0.75, 5);
      const d = pixels(t);
      expect([...d.slice(0, 4)]).toEqual([255, 0, 0, 255]);
      expect([...d.slice(16, 20)]).toEqual([0, 0, 255, 255]);
      expect([...d.slice(8, 12)]).toEqual([128, 0, 128, 255]); // midpoint
    });

    it("clamps out-of-range and inverted control points", () => {
      const t = ColorChanger.createGradientTexture(0x000000, 0xffffff, -1, -2, 3);
      const d = pixels(t);
      // both stops collapse to 0, so everything after the first pixel is the right color
      expect(d[0]).toBe(0);
      expect(d[4]).toBe(255);
    });
  });
});
