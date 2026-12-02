// Headless PIXI factories for unit tests.
//
// PIXI scene-graph objects (Container, Sprite, Graphics, Text) can be built
// without a WebGL renderer — only Application/Renderer need a real GPU context.
// Graphics and Text do touch a 2D canvas, which jest.setup.ts stubs via
// jest-canvas-mock. So everything here works headlessly under jsdom.
//
// Use these instead of `new PIXI.Container()` directly so tests read uniformly
// and so `.destroyed` fixtures (the source of the recurring crash-guard bugs)
// are easy to produce.
import * as PIXI from "pixi.js";

/** A bare container, optionally named. */
export function makeContainer(name?: string): PIXI.Container {
  const c = new PIXI.Container();
  if (name !== undefined) c.name = name;
  return c;
}

/**
 * A container already attached to a throwaway parent. Needed whenever code
 * under test calls `view.updateTransform()`, which reads `this.parent.transform`
 * — a detached container has no parent and throws. In the real app every view
 * is parented, so this matches production more closely than a bare container.
 */
export function makeParentedContainer(name?: string): PIXI.Container {
  const child = makeContainer(name);
  makeContainer("test-parent").addChild(child);
  return child;
}

/** A sprite backed by the shared empty texture — no GPU upload. */
export function makeSprite(name?: string): PIXI.Sprite {
  const s = new PIXI.Sprite(PIXI.Texture.EMPTY);
  if (name !== undefined) s.name = name;
  return s;
}

/** A graphics object with a drawn rect, so it has real bounds. */
export function makeGraphics(w = 10, h = 10, color = 0xffffff): PIXI.Graphics {
  const g = new PIXI.Graphics();
  g.beginFill(color).drawRect(0, 0, w, h).endFill();
  return g;
}

/** A text object (uses the mocked 2D canvas for measurement). */
export function makeText(text = "text"): PIXI.Text {
  return new PIXI.Text(text);
}

/**
 * Build a nested container tree from a spec, returning a lookup by name.
 *
 *   const { root, byName } = makeTree({ name: "root", children: [{ name: "a" }] });
 *   byName.get("a");
 */
export interface TreeSpec {
  name: string;
  children?: TreeSpec[];
}

export function makeTree(spec: TreeSpec): {
  root: PIXI.Container;
  byName: Map<string, PIXI.Container>;
} {
  const byName = new Map<string, PIXI.Container>();
  const build = (node: TreeSpec): PIXI.Container => {
    const c = makeContainer(node.name);
    byName.set(node.name, c);
    node.children?.forEach((child) => c.addChild(build(child)));
    return c;
  };
  return { root: build(spec), byName };
}

/** Destroy a display object and return it (handy for `.destroyed` fixtures). */
export function destroyed<T extends PIXI.Container>(obj: T): T {
  obj.destroy();
  return obj;
}
