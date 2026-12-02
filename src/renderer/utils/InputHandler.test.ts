import { InputHandler } from "./InputHandler";
import { Model } from "../Model";

const press = (key: string, o: KeyboardEventInit = {}) => window.dispatchEvent(new KeyboardEvent("keydown", { key, ...o }));
const release = (key: string, o: KeyboardEventInit = {}) => window.dispatchEvent(new KeyboardEvent("keyup", { key, ...o }));

describe("InputHandler", () => {
  const input = InputHandler.getInstance();
  const listen = (event: string) => {
    const fn = jest.fn();
    input.addEventListener(event, fn);
    return fn;
  };

  afterEach(() => {
    Model.keysPressed = {};
  });

  it("is a singleton", () => {
    expect(InputHandler.getInstance()).toBe(input);
  });

  it.each([
    ["c", "copySelection"],
    ["v", "pasteSelection"],
    ["x", "cutSelection"],
    ["z", "undo"],
    ["y", "redo"],
    ["a", "selectAll"],
    ["d", "duplicateTemplate"],
    ["]", "raiseChildIndex"],
    ["[", "lowerChildIndex"],
    ["b", "breakSelection"],
    ["t", "openDevTools"],
  ])("Cmd/Ctrl+%s dispatches %s", (key, event) => {
    const meta = listen(event);
    press(key, { metaKey: true });
    press(key.toUpperCase(), { ctrlKey: true });
    input.removeEventListener(event, meta);
    expect(meta).toHaveBeenCalledTimes(2);
  });

  it("Cmd+Shift+Z is redo, not undo", () => {
    const undo = listen("undo");
    const redo = listen("redo");
    press("z", { metaKey: true, shiftKey: true });
    input.removeEventListener("undo", undo);
    input.removeEventListener("redo", redo);
    expect(redo).toHaveBeenCalled();
    expect(undo).not.toHaveBeenCalled();
  });

  it("Cmd+S saves with images to the same location", () => {
    const save = listen("saveScene");
    press("s", { metaKey: true });
    input.removeEventListener("saveScene", save);
    expect(save).toHaveBeenCalledWith({ exportImages: true, exportAtlas: false, sameLocation: true });
  });

  it("plain keys don't trigger shortcuts", () => {
    const copy = listen("copySelection");
    press("c");
    input.removeEventListener("copySelection", copy);
    expect(copy).not.toHaveBeenCalled();
  });

  it("tracks pressed keys and dispatches keyDown/keyup", () => {
    const down = listen("keyDown");
    const up = listen("keyup");
    press("ArrowLeft");
    expect(Model.keysPressed["ArrowLeft"]).toBe(true);
    release("ArrowLeft");
    expect(Model.keysPressed["ArrowLeft"]).toBe(false);
    input.removeEventListener("keyDown", down);
    input.removeEventListener("keyup", up);
    expect(down).toHaveBeenCalledWith("ArrowLeft");
    expect(up).toHaveBeenCalledWith("ArrowLeft");
  });

  it("releasing Meta clears all pressed keys (macOS swallows keyups while Meta is held)", () => {
    press("Shift");
    press("a");
    release("Meta", { code: "MetaLeft" });
    expect(Model.keysPressed).toEqual({});
  });

  it("window blur clears all pressed keys", () => {
    press("Shift");
    window.dispatchEvent(new Event("blur"));
    expect(Model.keysPressed).toEqual({});
  });

  it("calls per-key keyup listeners until unregistered", () => {
    const cb = jest.fn();
    input.regiterForKeyUp("Escape", cb);
    release("Escape");
    input.unregisterForKeyUp("Escape", cb);
    release("Escape");
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith("Escape");
  });

  it("unregistering an unknown key/callback is harmless", () => {
    expect(() => input.unregisterForKeyUp("nope", jest.fn())).not.toThrow();
  });
});
