// Lightweight controller stub for unit tests.
//
// A real BaseController does heavy work in its constructor (ColorChanger,
// StyleUtils, InputHandler wiring, event listeners) and drags in most of the
// renderer. For tests that only need a controller as a value — AssetsMap
// entries, UndoManager task payloads, selection lists — this fake stands in
// with just the fields such code reads. Cast is intentional: it is not a real
// BaseController, only enough of one for the code under test.
//
// When a test genuinely needs real controller behavior, construct the real
// class instead; this is the cheap default, not a replacement for it.
import * as PIXI from "pixi.js";
import type { BaseController } from "../renderer/entities/BaseController";
import { makeContainer } from "./pixi";

let counter = 0;

export interface ControllerStubFields {
  view: PIXI.Container;
  uniqueId: string;
  selected: boolean;
  disabled: boolean;
}

/**
 * Build a fake controller. Pass overrides for any field, or a `view` to bind an
 * existing container:
 *
 *   const view = makeContainer("hero");
 *   const ctrl = makeControllerStub({ view });
 *   AssetsMap.set(view, ctrl);
 */
export function makeControllerStub(
  overrides: Partial<ControllerStubFields> = {}
): BaseController {
  const view = overrides.view ?? makeContainer(`stub-${counter++}`);
  const stub = {
    view,
    getView: () => view,
    uniqueId: overrides.uniqueId ?? `stub-controller-${counter++}`,
    selected: overrides.selected ?? false,
    disabled: overrides.disabled ?? false,
  };
  return stub as unknown as BaseController;
}
