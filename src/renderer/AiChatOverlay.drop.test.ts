// Attaching files to the AI chat by dropping them on it or pasting them in the prompt.
import "../test-utils/load-renderer";
import { setupModel } from "../test-utils/model";
import { ELECTRON_MODES, installElectronBridge, makeDropEvent, makeFile, makePasteEvent } from "../test-utils/fileDrop";
import { AiChatOverlay } from "./AiChatOverlay";

const overlay = () => (AiChatOverlay.getInstance() as any);

describe.each(ELECTRON_MODES)("AI chat file attach (%s)", (mode) => {
  let bridge: ReturnType<typeof installElectronBridge>;
  const sent = (message: string) => bridge.fromBrowser.mock.calls.map((c: any[]) => c[0]).filter((d: any) => d.message === message);

  beforeEach(() => {
    const model = setupModel();
    bridge = installElectronBridge();
    model.electron = bridge;
  });

  it("attaches a single dropped file by its path", () => {
    overlay().el.dispatchEvent(makeDropEvent([makeFile("/Users/me/ref/mock.png", mode)]));
    expect(sent("chatAttachPaths")).toEqual([{ message: "chatAttachPaths", payload: { paths: ["/Users/me/ref/mock.png"] } }]);
  });

  it("attaches several dropped files", () => {
    overlay().el.dispatchEvent(makeDropEvent([makeFile("/a/one.png", mode), makeFile("/a/notes.txt", mode)]));
    expect(sent("chatAttachPaths")[0].payload.paths).toEqual(["/a/one.png", "/a/notes.txt"]);
  });

  it("does not let a drop on the chat also import into the scene", () => {
    const windowDrop = jest.fn();
    window.addEventListener("drop", windowDrop);
    overlay().el.dispatchEvent(makeDropEvent([makeFile("/a/one.png", mode)]));
    window.removeEventListener("drop", windowDrop);
    expect(windowDrop).not.toHaveBeenCalled();
  });

  it("attaches files copied in Finder/Explorer and pasted into the prompt", () => {
    const e = makePasteEvent([makeFile("/a/spec.md", mode)]);
    overlay().promptEl.dispatchEvent(e);
    expect(sent("chatAttachPaths")[0].payload.paths).toEqual(["/a/spec.md"]);
    expect(e.defaultPrevented).toBe(true);
  });

  it("asks the main process to save a pasted screenshot (no file on disk)", () => {
    const e = makePasteEvent([makeFile("", mode, { type: "image/png" })], [{ kind: "file", type: "image/png" }]);
    overlay().promptEl.dispatchEvent(e);
    expect(sent("chatAttachPaths")).toEqual([]);
    expect(sent("chatPasteImage")).toHaveLength(1);
  });

  it("lets plain text paste through", () => {
    const e = makePasteEvent([], [{ kind: "string", type: "text/plain" }]);
    overlay().promptEl.dispatchEvent(e);
    expect(bridge.fromBrowser).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });
});
