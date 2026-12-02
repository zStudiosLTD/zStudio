import "../../test-utils/load-renderer";
import { SpineData } from "../../Interfaces";
import { LoaderUtils } from "./LoaderUtils";

describe("LoaderUtils.loadSpine", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    global.fetch = originalFetch;
  });

  it("uses the legacy atlasPath when spineAtlas is absent", async () => {
    jest.useFakeTimers();
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      statusText: "test failure",
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    jest.spyOn(window, "alert").mockImplementation(() => undefined);
    const spineData = {
      type: "spine",
      name: "Hero",
      spineJson: "/scenes/hero.json",
      spineAtlas: "",
      atlasPath: "/scenes/hero.atlas",
      pngFiles: [],
      animations: [],
      skins: [],
      playOnStart: { value: false, animation: "", loop: false },
      filters: null,
    } as SpineData;

    await expect(LoaderUtils.loadSpine(spineData, jest.fn())).resolves.toBeUndefined();
    jest.advanceTimersByTime(500);

    expect(spineData.spineAtlas).toBe("/scenes/hero.atlas");
    expect(fetchMock).toHaveBeenCalledWith("/scenes/hero.atlas");
    expect(fetchMock).toHaveBeenCalledWith("/scenes/hero.json");
    expect(window.alert).toHaveBeenCalledWith("Error loading Spine Failed to fetch atlas: test failure");
  });
});

describe("LoaderUtils.alertLoadError", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("combines concurrent load errors into one alert", () => {
    jest.useFakeTimers();
    const alertMock = jest.spyOn(window, "alert").mockImplementation(() => undefined);

    LoaderUtils.alertLoadError("Error loading Spine missing-a.png");
    LoaderUtils.alertLoadError("Error loading Spine missing-b.png");

    expect(alertMock).not.toHaveBeenCalled();
    jest.advanceTimersByTime(500);
    expect(alertMock).toHaveBeenCalledTimes(1);
    expect(alertMock).toHaveBeenCalledWith(
      "Error loading Spine missing-a.png\n\nError loading Spine missing-b.png"
    );
  });
});
