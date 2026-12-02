import { StyleUtils, DefaultTheme } from "./StyleUtils";
import { ColorChanger } from "./ColorChanger";

// PIXI.TextStyle normalizes numeric fills to lowercase "#rrggbb" strings.
const hex = (n: number) => "#" + n.toString(16).padStart(6, "0");

describe("StyleUtils", () => {
  describe("getDepthTintedStageColor", () => {
    const saved = StyleUtils.StageColor;
    afterEach(() => (StyleUtils.StageColor = saved));

    it("returns the plain stage color at depth 0 (and for negative depth)", () => {
      expect(StyleUtils.getDepthTintedStageColor(0)).toBe(StyleUtils.StageColor);
      expect(StyleUtils.getDepthTintedStageColor(-2)).toBe(StyleUtils.StageColor);
    });

    it("lightens progressively per level of depth", () => {
      StyleUtils.StageColor = 0x000000 as any;
      const d1 = StyleUtils.getDepthTintedStageColor(1);
      const d3 = StyleUtils.getDepthTintedStageColor(3);
      expect(d1).toBe(ColorChanger.lightenTowardWhite(0, StyleUtils.StageDepthTintStep));
      expect(d3 & 0xff).toBeGreaterThan(d1 & 0xff);
    });
  });

  it("style and styleSelected return fresh TextStyle instances each call", () => {
    expect(StyleUtils.style).not.toBe(StyleUtils.style);
    expect(StyleUtils.style.fontSize).toBe(13);
    expect(StyleUtils.styleSelected.fill).toBe("#c4b5fd");
  });

  it("defaultNewTextItemStyle and inputTextStyle are built from Model.defaultFontStyle", () => {
    expect(StyleUtils.defaultNewTextItemStyle).toBeDefined();
    expect(StyleUtils.inputTextStyle).toBeDefined();
  });

  it.each(["textInputObj", "textInputObjComponent", "multiLineTextInputObjComponent"] as const)(
    "%s returns themed input/box config",
    (key) => {
      const obj = StyleUtils[key];
      expect(obj.box.default.fill).toBe(DefaultTheme.InputBGColor);
      expect(obj.box.focused.stroke!.color).toBe(DefaultTheme.AccentColor);
      expect(obj.input.color).toBe(StyleUtils.HtmlTheme.text);
    }
  );

  it("multiLineTextInputObjComponent is multiline", () => {
    expect(StyleUtils.multiLineTextInputObjComponent.input.multiline).toBe(true);
    expect(StyleUtils.textInputObj.input.multiline).toBeUndefined();
  });

  describe("getStyle", () => {
    it.each([
      ["btn", "ButtonColor"],
      ["textField", "TextFieldColor"],
      ["sprite", "SpriteColor"],
      ["anchor", "AnchoredColor"],
      ["asset", "ContainerColor"],
      ["animation", "ContainerColor"],
    ] as const)("colors %s with StyleUtils.%s", (type, colorKey) => {
      expect(StyleUtils.getStyle(type).fill).toBe(hex((StyleUtils as any)[colorKey]));
    });

    it("leaves the default fill for an unknown type", () => {
      expect(StyleUtils.getStyle("bogus" as any).fill).toBe(StyleUtils.style.fill);
    });
  });
});
