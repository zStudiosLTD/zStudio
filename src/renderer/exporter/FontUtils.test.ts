import { FontUtils } from "./FontUtils";
import { Model } from "../Model";

const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ,.0123456789!?: ";
const DIGITS = "0123456789,.XMKBT ";

describe("FontUtils.getEmbeddedChars", () => {
  const model = Model.getInstance();
  afterEach(() => (model.serverConfig = null));

  it("embeds a compact numeric set for number-only text", () => {
    expect(FontUtils.getEmbeddedChars("1,000")).toBe(DIGITS);
  });

  it("treats x/X as a multiplier, not a letter", () => {
    expect(FontUtils.getEmbeddedChars("X5")).toBe(DIGITS + "X");
    expect(FontUtils.getEmbeddedChars("x10")).toBe(DIGITS + "x");
  });

  it("embeds the full alphabet for text containing letters, plus any extra symbols", () => {
    expect(FontUtils.getEmbeddedChars("Hello")).toBe(LETTERS);
    expect(FontUtils.getEmbeddedChars("Win!")).toBe(LETTERS + "!");
  });

  it("returns nothing for text with neither letters nor digits", () => {
    expect(FontUtils.getEmbeddedChars("")).toBe("");
    expect(FontUtils.getEmbeddedChars("!!")).toBe("");
  });

  it("adds every configured currency symbol if the text uses any of them", () => {
    model.serverConfig = { currencySymbols: ["$", "€", "£"] } as any;
    const chars = FontUtils.getEmbeddedChars("€5");
    expect(chars).toContain("$");
    expect(chars).toContain("£");
    expect(chars.split("€")).toHaveLength(2); // not duplicated
    expect(FontUtils.getEmbeddedChars("5")).not.toContain("$");
  });
});
