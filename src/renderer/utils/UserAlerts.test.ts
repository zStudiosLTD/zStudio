import { userAlert } from "./UserAlerts";

describe("userAlert", () => {
  afterEach(() => {
    delete (window as any).electron;
    jest.restoreAllMocks();
  });

  it("hands the message to the main process instead of blocking the scene", () => {
    const fromBrowser = jest.fn();
    (window as any).electron = { fromBrowser };
    const alertSpy = jest.spyOn(window, "alert").mockImplementation(() => {});
    userAlert("Error loading Spine x");
    userAlert("Careful", "warning");
    expect(fromBrowser).toHaveBeenCalledWith({ message: "userNotice", payload: { message: "Error loading Spine x", type: "error" } });
    expect(fromBrowser).toHaveBeenCalledWith({ message: "userNotice", payload: { message: "Careful", type: "warning" } });
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("falls back to alert() outside Electron", () => {
    const alertSpy = jest.spyOn(window, "alert").mockImplementation(() => {});
    userAlert("plain");
    expect(alertSpy).toHaveBeenCalledWith("plain");
  });
});
