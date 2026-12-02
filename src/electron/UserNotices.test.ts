jest.mock("electron", () => require("../test-utils/mocks/electron"));

import { dialog } from "electron";
import { MCP_ACTIVE_WINDOW_MS, McpActivity, ask, hasNotices, noticesBlock, notify, takeNotices, userNoticesForTests } from "./UserNotices";

describe("UserNotices", () => {
  let clock = 1_000_000;
  beforeEach(() => {
    userNoticesForTests.reset();
    clock = 1_000_000;
    userNoticesForTests.setClock(() => clock);
    (dialog.showMessageBox as jest.Mock).mockReset().mockResolvedValue({ response: 0 });
  });
  afterAll(() => userNoticesForTests.reset());

  describe("McpActivity", () => {
    it("is inactive until a call, active during it and for a while after", () => {
      expect(McpActivity.isActive()).toBe(false);
      McpActivity.begin();
      clock += 10 * 60_000; // a long call stays active
      expect(McpActivity.isActive()).toBe(true);
      McpActivity.end();
      clock += MCP_ACTIVE_WINDOW_MS - 1;
      expect(McpActivity.isActive()).toBe(true);
      clock += 1;
      expect(McpActivity.isActive()).toBe(false);
    });

    it("counts overlapping calls, and an extra end() can't go negative", () => {
      McpActivity.begin();
      McpActivity.begin();
      McpActivity.end();
      clock += MCP_ACTIVE_WINDOW_MS * 2;
      expect(McpActivity.isActive()).toBe(true);
      McpActivity.end();
      McpActivity.end();
      McpActivity.begin();
      expect(McpActivity.isActive()).toBe(true);
    });
  });

  describe("notify", () => {
    it("shows a dialog when no AI is working", () => {
      const win: any = {};
      notify({ type: "error", message: "boom" }, win);
      expect(dialog.showMessageBox).toHaveBeenCalledWith(win, { type: "error", message: "boom" });
      expect(hasNotices()).toBe(false);
    });

    it("queues instead while MCP is active, with title and detail", () => {
      McpActivity.begin();
      notify({ type: "error", title: "Import", message: "Region not found", detail: "coin_gold_dd" });
      expect(dialog.showMessageBox).not.toHaveBeenCalled();
      expect(takeNotices()).toEqual(["Import: Region not found: coin_gold_dd"]);
      expect(takeNotices()).toEqual([]);
    });

    it("folds repeats into a count, collapses whitespace, and caps length and number", () => {
      McpActivity.begin();
      for (let i = 0; i < 5; i++) notify({ message: "Error loading Spine\n\nRegion not found" });
      notify({ message: "x".repeat(2000) });
      const n = takeNotices();
      expect(n[0]).toBe("Error loading Spine Region not found (×5)");
      expect(n[1].length).toBeLessThan(700);
      for (let i = 0; i < 30; i++) notify({ message: `m${i}` });
      const many = takeNotices();
      expect(many).toHaveLength(20);
      expect(many[19]).toBe("m29"); // the newest are kept
    });

    it("survives a dialog that doesn't return a promise", () => {
      (dialog.showMessageBox as jest.Mock).mockReturnValue(undefined);
      expect(() => notify({ message: "x" })).not.toThrow();
    });
  });

  describe("ask", () => {
    const question = { type: "warning" as const, message: "Replace it?", buttons: ["Replace", "Cancel"], mcpResponse: 1 };

    it("asks the user when no AI is working", async () => {
      (dialog.showMessageBox as jest.Mock).mockResolvedValue({ response: 0 });
      await expect(ask(question)).resolves.toEqual({ response: 0, fromMcp: false });
      expect((dialog.showMessageBox as jest.Mock).mock.calls[0][0]).not.toHaveProperty("mcpResponse");
    });

    it("answers with mcpResponse during MCP work, and tells the AI what was chosen", async () => {
      McpActivity.begin();
      await expect(ask(question)).resolves.toEqual({ response: 1, fromMcp: true });
      expect(dialog.showMessageBox).not.toHaveBeenCalled();
      expect(takeNotices()[0]).toMatch(/Replace it\? → answered "Cancel" automatically/);
    });
  });

  it("noticesBlock is null when empty, else one text block that empties the queue", () => {
    expect(noticesBlock()).toBeNull();
    McpActivity.begin();
    notify({ message: "a" });
    notify({ message: "b" });
    const b = noticesBlock()!;
    expect(b.type).toBe("text");
    expect(b.text).toMatch(/instead of showing popups/);
    expect(b.text).toMatch(/- a\n- b$/);
    expect(noticesBlock()).toBeNull();
  });
});
