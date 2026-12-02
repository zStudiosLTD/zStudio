/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));

import { LicenseFeaturesManager } from "./LicenseFeaturesManager";

// zStudio is open source with no plans: local features are always on, and the
// cloud AI follows the sign-in state.
describe("LicenseFeaturesManager", () => {
  afterEach(() => {
    LicenseFeaturesManager.setSignedIn(false);
    LicenseFeaturesManager.onFeaturesChanged = null;
  });

  it.each([false, true])("local features are always on (signed in: %p)", (signedIn) => {
    LicenseFeaturesManager.setSignedIn(signedIn);
    for (const k of ["copyBetweenScenes", "photoshopImporter", "spineImporter", "mcpServer", "validationSupport"] as const) {
      expect(LicenseFeaturesManager.hasFeature(k)).toBe(true);
    }
    expect(LicenseFeaturesManager.hasFeature("watermarkExport")).toBe(false);
  });

  it("cloud features follow the sign-in state", () => {
    LicenseFeaturesManager.setSignedIn(false);
    expect(LicenseFeaturesManager.canUseAiGeneration()).toBe(false);
    expect(LicenseFeaturesManager.canUseAiChat()).toBe(false);
    LicenseFeaturesManager.setSignedIn(true);
    expect(LicenseFeaturesManager.canUseAiGeneration()).toBe(true);
    expect(LicenseFeaturesManager.canUseAiChat()).toBe(true);
  });

  it("setSignedIn notifies the window and the change callback", () => {
    const send = jest.fn();
    LicenseFeaturesManager.setWindow({ webContents: { send } } as any);
    const cb = jest.fn();
    LicenseFeaturesManager.onFeaturesChanged = cb;
    LicenseFeaturesManager.setSignedIn(true);
    const f = LicenseFeaturesManager.getLicenseFeatures();
    expect(f.aiGeneration).toBe(true);
    expect(send).toHaveBeenCalledWith("data-from-main", { message: "licenseFeatures", payload: f });
    expect(cb).toHaveBeenCalledWith(f);
  });

  it("features carry no plan or tier", () => {
    expect(Object.keys(LicenseFeaturesManager.getLicenseFeatures())).not.toContain("tier");
  });
});
