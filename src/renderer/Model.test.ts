import { Model } from "./Model";
import { setupModel, resetModel } from "../test-utils";

describe("Model", () => {
  beforeEach(() => resetModel());
  afterEach(() => resetModel());

  describe("harness", () => {
    it("setupModel wires an assertable electron stub", () => {
      const model = setupModel();
      model.unsavedChanges = true;
      expect(model.electron.fromBrowser).toHaveBeenCalledWith({
        message: "unsaved_changes",
        payload: true,
      });
    });

    it("unsavedChanges does not re-dispatch when the value is unchanged", () => {
      const model = setupModel();
      model.unsavedChanges = true;
      model.electron.fromBrowser.mockClear();
      model.unsavedChanges = true; // same value
      expect(model.electron.fromBrowser).not.toHaveBeenCalled();
    });
  });

  describe("doubleClickThreshold", () => {
    it("is the base threshold at 60 fps", () => {
      Model.fps = 60;
      expect(setupModel().doubleClickThreshold).toBe(500);
    });

    it("scales up as fps drops", () => {
      Model.fps = 30;
      expect(setupModel().doubleClickThreshold).toBe(1000);
    });

    it("falls back to the base fps when fps is 0", () => {
      Model.fps = 0;
      expect(setupModel().doubleClickThreshold).toBe(500);
    });
  });

  describe("isInputFocused", () => {
    it("reports focus per-key and in aggregate", () => {
      const model = setupModel();
      expect(model.isInputFocused()).toBe(false);
      model.setInputFocused("nameField", true);
      expect(model.isInputFocused("nameField")).toBe(true);
      expect(model.isInputFocused("other")).toBe(false);
      expect(model.isInputFocused()).toBe(true);
      model.releaseInputFocus();
      expect(model.isInputFocused()).toBe(false);
    });
  });

  describe("isProFeatureOwned", () => {
    it("is false when no license or no key", () => {
      expect(Model.isProFeatureOwned({ key: "aiGeneration" as any }, null)).toBe(false);
      expect(Model.isProFeatureOwned({}, { aiGeneration: true } as any)).toBe(false);
    });

    it("reads the flag straight through", () => {
      expect(
        Model.isProFeatureOwned({ key: "aiGeneration" as any }, { aiGeneration: true } as any)
      ).toBe(true);
    });

    it("honors the invert flag", () => {
      expect(
        Model.isProFeatureOwned(
          { key: "aiGeneration" as any, invert: true },
          { aiGeneration: true } as any
        )
      ).toBe(false);
    });
  });
});
