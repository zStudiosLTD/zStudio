import { NextFrameUtil } from "./NextFrameUtil";

describe("NextFrameUtil.scheduleActionForNextFrame", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    NextFrameUtil.actions.clear();
  });

  it("defers the callback instead of calling it synchronously", () => {
    const cb = jest.fn();
    NextFrameUtil.scheduleActionForNextFrame("rendering", cb);
    expect(cb).not.toHaveBeenCalled();
    jest.runAllTimers();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("collapses repeated requests of the same action type into one call", () => {
    const first = jest.fn();
    const second = jest.fn();
    NextFrameUtil.scheduleActionForNextFrame("rendering", first);
    NextFrameUtil.scheduleActionForNextFrame("rendering", second);
    jest.runAllTimers();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it("runs different action types independently", () => {
    const a = jest.fn();
    const b = jest.fn();
    NextFrameUtil.scheduleActionForNextFrame("rendering", a);
    NextFrameUtil.scheduleActionForNextFrame("selecting", b);
    jest.runAllTimers();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("allows the same action to be scheduled again after it has run", () => {
    const cb = jest.fn();
    NextFrameUtil.scheduleActionForNextFrame("rendering", cb);
    jest.runAllTimers();
    NextFrameUtil.scheduleActionForNextFrame("rendering", cb);
    jest.runAllTimers();
    expect(cb).toHaveBeenCalledTimes(2);
  });
});
