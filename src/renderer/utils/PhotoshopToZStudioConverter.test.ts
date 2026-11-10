/** @jest-environment node */
jest.mock("electron", () => require("../../test-utils/mocks/electron"));

import { dialog } from "electron";
import { PhotoshopToZStudioConverter } from "./PhotoshopToZStudioConverter";

// A minimal Photoshop→Spine export: root → "panel" bone → "button" slot with an image.
const spineJson = (offset = 0) => ({
  bones: [
    { name: "root" },
    { name: "panel", parent: "root", x: 100 + offset, y: 50 },
    { name: "header", parent: "panel", x: 5, y: 6 },
  ],
  slots: [{ name: "button", bone: "panel", attachment: "button" }],
  skins: { default: { button: { button: { x: 10 + offset, y: 20, width: 40, height: 30 } } } },
});

const convert = (portrait: any = spineJson(), landscape: any = spineJson(1000)) =>
  PhotoshopToZStudioConverter.convert({ portraitJson: portrait, landscapeJson: landscape } as any);

describe("PhotoshopToZStudioConverter.convert", () => {
  afterEach(() => jest.clearAllMocks());

  it("throws without portrait or landscape data", () => {
    expect(() => PhotoshopToZStudioConverter.convert({ portraitJson: null, landscapeJson: spineJson() } as any)).toThrow(/Missing/);
    expect(() => PhotoshopToZStudioConverter.convert({ portraitJson: spineJson(), landscapeJson: null } as any)).toThrow(/Landscape/);
  });

  it("produces scene defaults", () => {
    const s = convert();
    expect(s).toMatchObject({ fps: 60, resolution: { x: 1920, y: 1080 }, fonts: [], atlas: false });
  });

  it("puts root-level bones on the stage as capitalized template instances with both orientations", () => {
    const s = convert();
    expect(s.stage!.children).toHaveLength(1);
    const panel: any = s.stage!.children[0];
    expect(panel).toMatchObject({ name: "Panel", instanceName: "panel", template: true });
    // Spine is y-up; zStudio is y-down.
    expect(panel.portrait).toMatchObject({ x: 100, y: -50 });
    expect(panel.landscape).toMatchObject({ x: 1100, y: -50 });
  });

  it("drops the Root template", () => {
    expect(convert().templates).not.toHaveProperty("Root");
  });

  it("turns slots into child instances and gives attached slots an image template", () => {
    const t = convert().templates;
    const childNames = t.Panel.children.map((c: any) => c.name);
    expect(childNames).toEqual(expect.arrayContaining(["Button", "Header"]));
    expect(t.Button.children[0]).toMatchObject({ type: "img", name: "Button_IMG", filePath: "images/button.png" });
  });

  it("uses attachment position for slot-created bones and centers the pivot on its size", () => {
    const button: any = convert().templates.Panel.children.find((c: any) => c.name === "Button");
    expect(button.portrait).toMatchObject({ x: 10, y: -20, pivotX: 20, pivotY: 15 });
    expect(button.landscape.x).toBe(1010);
  });

  it("warns and returns an empty stage when there are no bones (or only root)", () => {
    const empty = { bones: [], slots: [], skins: {} };
    expect(convert(empty, empty).stage!.children).toEqual([]);
    const rootOnly = { bones: [{ name: "root" }], slots: [], skins: {} };
    expect(convert(rootOnly, rootOnly).stage!.children).toEqual([]);
    expect(dialog.showMessageBox).toHaveBeenCalledTimes(2);
  });
});
