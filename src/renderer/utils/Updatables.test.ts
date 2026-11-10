import { Updatables } from "./Updatables";

describe("Updatables", () => {
  afterEach(() => Updatables.updatables.clear());

  it("calls update(dt) on every registered object", () => {
    const a = { update: jest.fn() };
    const b = { update: jest.fn() };
    Updatables.addUpdateAble(a);
    Updatables.addUpdateAble(b);
    Updatables.update(16);
    expect(a.update).toHaveBeenCalledWith(16);
    expect(b.update).toHaveBeenCalledWith(16);
  });

  it("registering the same object twice only updates it once per tick", () => {
    const a = { update: jest.fn() };
    Updatables.addUpdateAble(a);
    Updatables.addUpdateAble(a);
    Updatables.update(1);
    expect(a.update).toHaveBeenCalledTimes(1);
  });

  it("removeUpdateAble stops updates", () => {
    const a = { update: jest.fn() };
    Updatables.addUpdateAble(a);
    Updatables.removeUpdateAble(a);
    Updatables.update(1);
    expect(a.update).not.toHaveBeenCalled();
  });

  it("an object can remove itself during its own update", () => {
    const b = { update: jest.fn() };
    const a: { update: jest.Mock } = { update: jest.fn(() => Updatables.removeUpdateAble(a)) };
    Updatables.addUpdateAble(a);
    Updatables.addUpdateAble(b);
    expect(() => Updatables.update(1)).not.toThrow();
    expect(b.update).toHaveBeenCalledTimes(1);
    Updatables.update(1);
    expect(a.update).toHaveBeenCalledTimes(1);
  });

  it("init computes the frame interval from fps", () => {
    Updatables.init(50);
    expect(Updatables.fpsInterval).toBe(20);
    expect(Updatables.startTime).toBe(Updatables.then);
  });
});
