/** @jest-environment node */
// Both preloads must expose getPathForFile (webUtils.getPathForFile) as window.electron's
// replacement for File.path. The scene editor and welcome screen run in <webview>s with
// webview-preload; the main window and auth window use preload. Missing it in either one
// breaks dragging files into that page.
const exposed: Record<string, any> = {};
const getPathForFile = jest.fn((f: any) => f?.__path ?? "");
jest.mock("electron", () => ({
  contextBridge: { exposeInMainWorld: (key: string, api: any) => { exposed[key] = api; } },
  ipcRenderer: { send: jest.fn(), sendToHost: jest.fn(), on: jest.fn(), removeListener: jest.fn() },
  webUtils: { getPathForFile },
}));

describe.each([["preload (main window)", "./preload"], ["webview-preload (scene editor, welcome)", "./webview-preload"]])("%s", (_label, mod) => {
  beforeEach(() => {
    delete exposed.electron;
    getPathForFile.mockClear();
    jest.isolateModules(() => require(mod));
  });

  it("exposes getPathForFile on window.electron", () => {
    expect(typeof exposed.electron.getPathForFile).toBe("function");
  });

  it("answers with webUtils.getPathForFile", () => {
    const file = { __path: "/Users/me/art/hero.png" };
    expect(exposed.electron.getPathForFile(file)).toBe("/Users/me/art/hero.png");
    expect(getPathForFile).toHaveBeenCalledWith(file);
  });

  it("returns \"\" for a file with no path on disk", () => {
    expect(exposed.electron.getPathForFile({})).toBe("");
  });
});
