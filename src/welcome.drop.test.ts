// The welcome screen: dropping a scene .json onto it opens that scene.
// welcome.html's script is inline, so the test loads the page and runs its script.
import * as fs from "fs";
import * as path from "path";
import { ELECTRON_MODES, installElectronBridge, makeDropEvent, makeFile } from "./test-utils/fileDrop";

let bridge: ReturnType<typeof installElectronBridge>;

beforeAll(() => {
  bridge = installElectronBridge();
  const html = fs.readFileSync(path.join(__dirname, "welcome.html"), "utf8");
  document.documentElement.innerHTML = html.replace(/<!DOCTYPE[^>]*>/i, "");
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  for (const code of inline) new Function(code)();
});

describe.each(ELECTRON_MODES)("welcome screen scene drop (%s)", (mode) => {
  const opened = () => bridge.fromBrowser.mock.calls.map((c: any[]) => c[0]).filter((d: any) => d.message === "openScene");
  beforeEach(() => bridge.fromBrowser.mockClear());

  it("opens a dropped scene JSON", () => {
    window.dispatchEvent(makeDropEvent([makeFile("/Users/me/scenes/level1/placements.json", mode)]));
    expect(opened()).toEqual([{ message: "openScene", payload: "/Users/me/scenes/level1/placements.json" }]);
  });

  it("ignores files that aren't scene JSON", () => {
    window.dispatchEvent(makeDropEvent([makeFile("/a/hero.png", mode), makeFile("/a/folder", mode)]));
    expect(opened()).toEqual([]);
  });

  it("opens each JSON when several files are dropped", () => {
    window.dispatchEvent(makeDropEvent([makeFile("/a/one.json", mode), makeFile("/a/pic.png", mode), makeFile("/a/two.json", mode)]));
    expect(opened().map((d: any) => d.payload)).toEqual(["/a/one.json", "/a/two.json"]);
  });
});
