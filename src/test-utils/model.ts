// Model harness for unit tests.
//
// `Model` is a singleton with a private constructor, so tests can't `new` it and
// can't get a truly fresh copy between tests. Instead, `setupModel()` returns the
// shared instance wired with safe test defaults (notably an `electron` stub — the
// real one is the Electron IPC bridge, and `set unsavedChanges` calls
// `electron.fromBrowser`), and `resetModel()` clears the mutable state that leaks
// between tests. Call them in beforeEach/afterEach.
import { Model } from "../renderer/Model";
import * as PIXI from "pixi.js";

export interface ModelStubOptions {
  /** Attach a real bare stage container (default: true). */
  withStage?: boolean;
}

/** IPC bridge stub — `fromBrowser` is a jest.fn so tests can assert on messages. */
export function makeElectronStub() {
  return {
    fromBrowser: jest.fn(),
    onMessage: jest.fn(),
  };
}

/**
 * Return the Model singleton with test-safe defaults. The returned `electron`
 * is a jest.fn stub you can assert against:
 *
 *   const model = setupModel();
 *   model.unsavedChanges = true;
 *   expect(model.electron.fromBrowser).toHaveBeenCalled();
 */
export function setupModel(options: ModelStubOptions = {}): Model {
  const { withStage = true } = options;
  const model = Model.getInstance();
  model.electron = makeElectronStub();
  if (withStage && !model.stage) {
    model.stage = new PIXI.Container();
  }
  return model;
}

/** Reset the mutable singleton state that would otherwise bleed across tests. */
export function resetModel(): void {
  const model = Model.getInstance();
  model.electron = makeElectronStub();
  model.stage = undefined;
  model.assetsHolder = undefined;
  model.linesHolder = undefined;
  model.scenePath = undefined;
  model.currentFrame = 0;
  model.currentLayer = 0;
  model.mouseX = 0;
  model.mouseY = 0;
  model.mouseDown = false;
  model.currentCopiedContainers = [];
  model.panelsMap.clear();
  model.nameToPanelMap.clear();
  model.focusMap.clear();
  model.unsavedChanges = false;
  Model.keysPressed = {};
}
