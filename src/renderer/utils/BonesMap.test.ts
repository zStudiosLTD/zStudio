import { BonesMap } from "./BonesMap";
import { makeContainer, destroyed } from "../../test-utils";

const bone = () => ({ isBone: true } as any);

describe("BonesMap", () => {
  afterEach(() => BonesMap.clear());

  it("stores and retrieves a bone controller by container", () => {
    const view = makeContainer();
    const b = bone();
    BonesMap.set(view, b);
    expect(BonesMap.get(view)).toBe(b);
    expect(BonesMap.has(view)).toBe(true);
    expect(BonesMap.getMap().size).toBe(1);
  });

  it("delete removes the entry", () => {
    const view = makeContainer();
    BonesMap.set(view, bone());
    BonesMap.delete(view);
    expect(BonesMap.has(view)).toBe(false);
  });

  it("clear empties the map", () => {
    BonesMap.set(makeContainer(), bone());
    BonesMap.set(makeContainer(), bone());
    BonesMap.clear();
    expect(BonesMap.getMap().size).toBe(0);
  });

  describe("destroyed / missing container guards", () => {
    it("ignores a destroyed container on set", () => {
      BonesMap.set(destroyed(makeContainer()), bone());
      expect(BonesMap.getMap().size).toBe(0);
    });

    it("hides entries whose container was destroyed later", () => {
      const view = makeContainer();
      BonesMap.set(view, bone());
      view.destroy();
      expect(BonesMap.get(view)).toBeUndefined();
      expect(BonesMap.has(view)).toBe(false);
    });

    it("tolerates null/undefined", () => {
      expect(() => BonesMap.set(null as any, bone())).not.toThrow();
      expect(BonesMap.get(undefined as any)).toBeUndefined();
      expect(BonesMap.has(null as any)).toBe(false);
      expect(() => BonesMap.delete(null as any)).not.toThrow();
    });
  });
});
