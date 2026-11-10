// Test stub for src/renderer/components/text-input.js.
//
// The real file is authored as a raw ESM `.js` module (`import ... from 'pixi.js'`),
// which ts-jest doesn't transform, so importing anything that transitively pulls it
// in (Panel → ComponenetUtils → text-input) blows up with "Cannot use import
// statement outside a module". It's a PIXI-based DOM text field with no logic worth
// exercising in a unit test, so jest.config.js maps it to this inert stand-in.
import { Container } from "pixi.js";

export default class TextInput extends Container {
  text = "";
  constructor(_styles?: unknown) {
    super();
  }
  // Methods real code calls on it — no-ops are fine for logic tests.
  setText(_text?: string): void {}
  getText(): string {
    return "";
  }
  setInputStyle(_key: string, _value: unknown): void {}
  focus(): void {}
  blur(): void {}
}
