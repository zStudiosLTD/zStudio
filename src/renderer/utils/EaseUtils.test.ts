import { EaseUtils } from "./EaseUtils";

describe("EaseUtils", () => {
  describe("linear", () => {
    it("interpolates halfway between start and end", () => {
      expect(EaseUtils.linear(5, 0, 10, 10)).toBeCloseTo(5);
    });

    it("returns startVal at currentTime 0", () => {
      expect(EaseUtils.linear(0, 2, 10, 10)).toBeCloseTo(2);
    });
  });

  describe("getEaseFunction", () => {
    it("resolves a known ease type to its function", () => {
      expect(EaseUtils.getEaseFunction("linear")).toBe(EaseUtils.linear);
    });

    it("throws for an unknown ease type", () => {
      expect(() => EaseUtils.getEaseFunction("nope")).toThrow("Invalid ease type");
    });
  });
});
