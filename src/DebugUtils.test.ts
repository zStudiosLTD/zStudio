import { DebugUtils } from "./DebugUtils";

describe("DebugUtils", () => {
  const saved = { LOG: DebugUtils.LOG, WARN: DebugUtils.WARN, ERROR: DebugUtils.ERROR };
  let log: jest.SpyInstance, warn: jest.SpyInstance, error: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(console, "log").mockImplementation(() => {});
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    error = jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    Object.assign(DebugUtils, saved);
    delete (window as any).Model;
    jest.restoreAllMocks();
  });

  it("forwards to the console when its flag is on", () => {
    DebugUtils.LOG = DebugUtils.WARN = DebugUtils.ERROR = true;
    DebugUtils.log("a", 1);
    DebugUtils.warn("b");
    DebugUtils.error("c");
    expect(log).toHaveBeenCalledWith("a", 1);
    expect(warn).toHaveBeenCalledWith("b");
    expect(error).toHaveBeenCalledWith("c");
  });

  it("is silent when its flag is off", () => {
    DebugUtils.LOG = DebugUtils.WARN = DebugUtils.ERROR = false;
    DebugUtils.log("a");
    DebugUtils.warn("b");
    DebugUtils.error("c");
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("suppresses log in a packaged release build", () => {
    DebugUtils.LOG = true;
    (window as any).Model = { isReleaseVersion: true };
    DebugUtils.log("hidden");
    expect(log).not.toHaveBeenCalled();
  });
});
