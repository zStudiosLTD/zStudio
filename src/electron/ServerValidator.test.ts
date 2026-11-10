/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));

import { app } from "electron";
import { ServerValidator, VersionStatus } from "./ServerValidator";

const respond = (body: any, ok = true) =>
  (global.fetch = jest.fn().mockResolvedValue({ ok, json: () => Promise.resolve(body) }) as any);

const config = (o: any = {}) => ({ appAvailiable: true, blockedVersions: [], zStudioParams: { p: 1 }, ...o });

describe("ServerValidator.validateServer", () => {
  const realFetch = global.fetch;
  beforeEach(() => {
    (app as any).isPackaged = true;
    (app.getVersion as jest.Mock).mockReturnValue("2.0.0");
    ServerValidator.serverConfig = null;
  });
  afterEach(() => {
    global.fetch = realFetch;
    (app as any).isPackaged = false;
  });

  it("is VALID and stores zStudioParams for an available, unblocked version", async () => {
    respond(config());
    await expect(ServerValidator.validateServer()).resolves.toBe(VersionStatus.VALID);
    expect(ServerValidator.serverConfig).toEqual({ p: 1 });
  });

  it("busts the cache with a random query param", async () => {
    respond(config());
    await ServerValidator.validateServer();
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toMatch(/config\.json\?rnd=0\.\d+/);
  });

  it("is APP_DOWN when the server marks the app unavailable", async () => {
    respond(config({ appAvailiable: false }));
    await expect(ServerValidator.validateServer()).resolves.toBe(VersionStatus.APP_DOWN);
  });

  it("is VERSION_BLOCKED when this version is blocked", async () => {
    respond(config({ blockedVersions: ["2.0.0"] }));
    await expect(ServerValidator.validateServer()).resolves.toBe(VersionStatus.VERSION_BLOCKED);
  });

  it("ignores availability and blocking in unpackaged (dev) builds", async () => {
    (app as any).isPackaged = false;
    respond(config({ appAvailiable: false, blockedVersions: ["2.0.0"] }));
    await expect(ServerValidator.validateServer()).resolves.toBe(VersionStatus.VALID);
  });

  it("is CLIENT_OFFLINE on a non-OK response", async () => {
    respond({}, false);
    await expect(ServerValidator.validateServer()).resolves.toBe(VersionStatus.CLIENT_OFFLINE);
  });

  it("fails open (VALID) when the request throws", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("offline")) as any;
    await expect(ServerValidator.validateServer()).resolves.toBe(VersionStatus.VALID);
  });
});
