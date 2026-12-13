/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));

import { app } from "electron";
import { Analytics } from "./Analytics";
import { ManagedPolicy } from "./ManagedPolicy";

const THIRTY_MINUTES = 30 * 60 * 1000;

describe("Analytics", () => {
  let fetchMock: jest.Mock;
  const previousFetch = global.fetch;

  const sentRequests = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
  const sentEvents = () => sentRequests().flatMap((r) => r.events);

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2026-11-06T12:00:00Z") });
    fetchMock = jest.fn(async () => ({ status: 204 }));
    global.fetch = fetchMock as any;
    (app as any).isPackaged = true;
    const state = Analytics as any;
    state.sessionId = "";
    state.lastEventAt = 0;
    state.pendingEvents = [];
    state.flushTimer = null;
    // Release builds load these from assets/analytics.json (written by CI); tests set them directly.
    state.configLoaded = true;
    state.measurement_id = "G-TEST";
    state.api_secret = "test-secret";
    delete process.env.ZSTUDIO_DISABLE_TELEMETRY;
    ManagedPolicy.resetForTests(); // policy (incl. env vars) is read once, at startup
  });

  afterEach(() => {
    jest.useRealTimers();
    global.fetch = previousFetch;
    (app as any).isPackaged = false;
  });

  describe("credentials", () => {
    it("sends nothing when no analytics credentials are configured", async () => {
      const state = Analytics as any;
      state.measurement_id = "";
      state.api_secret = "";
      await Analytics.trackAppOpen();
      expect(fetchMock).not.toHaveBeenCalled();
    });
    it("respects the in-app opt-out, persists it, and drops queued events", async () => {
      expect(Analytics.isUserEnabled()).toBe(true);
      Analytics.setUserEnabled(false);
      expect(Analytics.isUserEnabled()).toBe(false);
      expect((Analytics as any).pendingEvents).toEqual([]);
      await Analytics.trackAppOpen();
      expect(fetchMock).not.toHaveBeenCalled();
      Analytics.setUserEnabled(true);
      await Analytics.trackAppOpen();
      expect(fetchMock).toHaveBeenCalled();
    });

    it("sends nothing when the user opts out", async () => {
      process.env.ZSTUDIO_DISABLE_TELEMETRY = "1";
      ManagedPolicy.resetForTests();
      await Analytics.trackAppOpen();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("session fields", () => {
    it("adds a session id and engagement time so GA4 counts an active user", async () => {
      await Analytics.trackAppOpen();
      expect(sentEvents()[0]).toMatchObject({
        name: "app_open",
        params: { session_id: String(Math.floor(Date.now() / 1000)), engagement_time_msec: 1 },
      });
    });

    it("keeps the session and reports the time since the previous event", async () => {
      await Analytics.trackAppOpen();
      jest.advanceTimersByTime(5000);
      await Analytics.trackNewCanvas();
      const [first, second] = sentEvents();
      expect(second.params.session_id).toBe(first.params.session_id);
      expect(second.params.engagement_time_msec).toBe(5000);
    });

    it("starts a new session after 30 idle minutes and doesn't count them as engagement", async () => {
      await Analytics.trackAppOpen();
      jest.advanceTimersByTime(THIRTY_MINUTES + 1);
      await Analytics.trackNewCanvas();
      const [first, second] = sentEvents();
      expect(second.params.session_id).not.toBe(first.params.session_id);
      expect(second.params.engagement_time_msec).toBe(1);
    });

    it("stays in the session at exactly 30 minutes", async () => {
      await Analytics.trackAppOpen();
      jest.advanceTimersByTime(THIRTY_MINUTES);
      await Analytics.trackNewCanvas();
      const [first, second] = sentEvents();
      expect(second.params.session_id).toBe(first.params.session_id);
    });
  });

  describe("MCP tool events", () => {
    it("batches calls into one request after the flush interval", async () => {
      Analytics.trackMcpToolCalled("set_size", "ok");
      Analytics.trackMcpToolCalled("save_scene", "error");
      expect(fetchMock).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(30_000);

      expect(sentRequests()).toHaveLength(1);
      expect(sentEvents().map((e) => [e.name, e.params.tool, e.params.result])).toEqual([
        ["mcp_tool_called", "set_size", "ok"],
        ["mcp_tool_called", "save_scene", "error"],
      ]);
    });

    it("never exceeds GA4's limit of 25 events per request", async () => {
      for (let i = 0; i < 60; i++) Analytics.trackMcpToolCalled("set_size", "ok");
      await jest.advanceTimersByTimeAsync(30_000);

      expect(sentEvents()).toHaveLength(60);
      for (const request of sentRequests()) expect(request.events.length).toBeLessThanOrEqual(25);
    });

    it("sends queued calls before the app quits", async () => {
      Analytics.trackMcpToolCalled("set_size", "ok");
      await Analytics.trackSessionEnd(120);

      expect(sentEvents().map((e) => e.name).sort()).toEqual(["mcp_tool_called", "session_end"]);
      await jest.advanceTimersByTimeAsync(30_000);
      expect(sentEvents()).toHaveLength(2);
    });

    it("sends nothing from dev builds", async () => {
      (app as any).isPackaged = false;
      Analytics.trackMcpToolCalled("set_size", "ok");
      await jest.advanceTimersByTimeAsync(30_000);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("carries on when a send fails", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      fetchMock.mockRejectedValueOnce(new Error("offline"));
      Analytics.trackMcpToolCalled("set_size", "ok");
      await jest.advanceTimersByTimeAsync(30_000);

      Analytics.trackMcpToolCalled("set_alpha", "ok");
      await jest.advanceTimersByTimeAsync(30_000);
      expect(sentEvents().map((e) => e.params.tool)).toEqual(["set_size", "set_alpha"]);
      jest.restoreAllMocks();
    });
  });
});
