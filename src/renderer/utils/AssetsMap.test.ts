import { AssetsMap } from "./AssetsMap";
import { makeContainer, makeControllerStub, destroyed } from "../../test-utils";

describe("AssetsMap", () => {
  afterEach(() => AssetsMap.clear());

  it("stores and retrieves a controller by its container", () => {
    const view = makeContainer("hero");
    const ctrl = makeControllerStub({ view });
    AssetsMap.set(view, ctrl);
    expect(AssetsMap.get(view)).toBe(ctrl);
    expect(AssetsMap.has(view)).toBe(true);
  });

  it("returns undefined for an unknown container", () => {
    expect(AssetsMap.get(makeContainer())).toBeUndefined();
    expect(AssetsMap.has(makeContainer())).toBe(false);
  });

  it("deletes an entry", () => {
    const view = makeContainer();
    AssetsMap.set(view, makeControllerStub({ view }));
    AssetsMap.delete(view);
    expect(AssetsMap.has(view)).toBe(false);
  });

  // The recurring crash class from the fragility map (commit 409e48c): every
  // method must no-op on a destroyed container rather than touch it.
  describe("destroyed-container guards", () => {
    it("set() ignores a destroyed container", () => {
      const view = destroyed(makeContainer());
      AssetsMap.set(view, makeControllerStub({ view }));
      expect(AssetsMap.getMap().size).toBe(0);
    });

    it("get() returns undefined once the container is destroyed after insertion", () => {
      const view = makeContainer();
      AssetsMap.set(view, makeControllerStub({ view }));
      view.destroy();
      expect(AssetsMap.get(view)).toBeUndefined();
      expect(AssetsMap.has(view)).toBe(false);
    });

    it("tolerates null/undefined without throwing", () => {
      expect(() => AssetsMap.set(null as any, makeControllerStub())).not.toThrow();
      expect(AssetsMap.get(null as any)).toBeUndefined();
      expect(AssetsMap.has(undefined as any)).toBe(false);
      expect(() => AssetsMap.delete(null as any)).not.toThrow();
    });
  });
});
