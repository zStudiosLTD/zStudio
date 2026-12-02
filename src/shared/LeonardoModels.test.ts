import { LEONARDO_MODELS, DEFAULT_MODEL_ID, DEFAULT_TRANSPARENT_MODEL_ID } from "./LeonardoModels";

describe("LeonardoModels", () => {
  it("has unique ids", () => {
    const ids = LEONARDO_MODELS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("default models exist in the list and support transparency", () => {
    for (const id of [DEFAULT_MODEL_ID, DEFAULT_TRANSPARENT_MODEL_ID]) {
      const m = LEONARDO_MODELS.find((x) => x.id === id);
      expect(m).toBeDefined();
      expect(m!.supportsTransparency).toBe(true);
    }
  });

  it("every model has a name and a valid speed", () => {
    for (const m of LEONARDO_MODELS) {
      expect(m.name.trim()).not.toBe("");
      expect(["fast", "medium", "quality"]).toContain(m.speed);
    }
  });
});
