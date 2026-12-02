import { MathUtils } from "./MathUtils";

describe("MathUtils", () => {
  describe("radiansToDegrees", () => {
    it("converts radians to degrees", () => {
      expect(MathUtils.radiansToDegrees(Math.PI)).toBeCloseTo(180);
    });

    it("returns 0 for NaN input", () => {
      expect(MathUtils.radiansToDegrees(NaN)).toBe(0);
    });
  });

  describe("degreesToRads", () => {
    it("converts degrees to radians", () => {
      expect(MathUtils.degreesToRads(180)).toBeCloseTo(Math.PI);
    });

    it("returns 0 for NaN input", () => {
      expect(MathUtils.degreesToRads(NaN)).toBe(0);
    });
  });

  describe("fixNumber", () => {
    it("rounds to two decimal places", () => {
      expect(MathUtils.fixNumber(1.23456)).toBe(1.23);
    });

    it("returns 0 for NaN input", () => {
      expect(MathUtils.fixNumber(NaN)).toBe(0);
    });
  });

  describe("fixStringNumber", () => {
    it("parses and rounds a numeric string", () => {
      expect(MathUtils.fixStringNumber("1.23456")).toBe(1.23);
    });

    it("returns 0 for a non-numeric string", () => {
      expect(MathUtils.fixStringNumber("abc")).toBe(0);
    });
  });
});
