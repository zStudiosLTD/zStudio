/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));
jest.mock("./FileUtils", () => ({ FileUtils: {} }));
jest.mock("./LicenseFeaturesManager", () => ({ LicenseFeaturesManager: {} }));
jest.mock("../renderer/utils/PhotoshopToZStudioConverter", () => ({ PhotoshopToZStudioConverter: {} }));

import * as fs from "fs";
import * as path from "path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadSkills, getSkillIndex, getSkillsDir } from "./AiSkills";
import { McpServer } from "./McpServer";

// Guards the prompts zStudio hands to AI clients: the MCP tool list (sent on every
// in-app chat turn) and the mini skills in assets/ai-skills (loaded on demand via
// get_zstudio_docs). Keeps them correct and small.

// ≈ tokens using the usual 4-chars-per-token rule of thumb.
const tokens = (s: string) => Math.round(s.length / 4);

// Budgets — raise deliberately if something genuinely needs to grow.
const SKILL_BUDGET = 1_500;
const INDEX_BUDGET = 1_500;
const TOOL_LIST_BUDGET = 10_000;
const TOOL_BUDGET = 300;

const skills = loadSkills();
let tools: { name: string; description?: string; inputSchema: any }[];
// Actions run through run_action: name → argument names
let actionArgs: Record<string, string[]>;

beforeAll(async () => {
  const mcp = (new McpServer() as any).makeMcp();
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await mcp.connect(serverSide);
  const client = new Client({ name: "prompt-check", version: "1" });
  await client.connect(clientSide);
  tools = (await client.listTools()).tools as any;
  const names = JSON.parse(((await client.callTool({ name: "describe_actions", arguments: {} })).content as any)[0].text).data
    .map((l: string) => l.split(":")[0]);
  const specs = JSON.parse(((await client.callTool({ name: "describe_actions", arguments: { actions: names } })).content as any)[0].text).data;
  actionArgs = Object.fromEntries(specs.map((a: any) => [a.action, Object.keys(a.args)]));
});

describe("AI skills", () => {
  it("are found in assets/ai-skills", () => {
    expect(getSkillsDir()).toBe(path.resolve(__dirname, "../../assets/ai-skills"));
    expect(skills.length).toBeGreaterThan(20);
  });

  it("each has a unique name matching its file, a description, and a body", () => {
    expect(new Set(skills.map((s) => s.name)).size).toBe(skills.length);
    for (const s of skills) {
      expect(fs.existsSync(path.join(getSkillsDir(), s.area, `${s.name}.md`))).toBe(true);
      expect({ name: s.name, ok: s.description.length > 15 && s.description.length < 160 && s.body.length > 100 })
        .toEqual({ name: s.name, ok: true });
    }
  });

  it("each stays under the per-skill budget", () => {
    for (const s of skills) expect({ name: s.name, small: tokens(s.body) < SKILL_BUDGET }).toEqual({ name: s.name, small: true });
  });

  it("the index stays small and lists every skill", () => {
    const index = getSkillIndex(skills);
    expect(tokens(index)).toBeLessThan(INDEX_BUDGET);
    for (const s of skills) expect(index).toContain(`- ${s.name}: `);
  });

  it("references to other skills point at skills that exist", () => {
    const names = new Set(skills.map((s) => s.name));
    const bad: string[] = [];
    for (const s of skills) {
      for (const [, ref] of s.body.matchAll(/skill `([a-z0-9-]+)`/g)) if (!names.has(ref)) bad.push(`${s.name} → ${ref}`);
    }
    expect(bad).toEqual([]);
  });

  it("have no leftover numbered section references", () => {
    const bad = skills.filter((s) => /§\d|Section \d/.test(s.body)).map((s) => s.name);
    expect(bad).toEqual([]);
  });

  it("example tool calls use real tools and real argument names", () => {
    const schemas: Record<string, string[]> = { ...actionArgs, ...Object.fromEntries(tools.map((t) => [t.name, Object.keys(t.inputSchema.properties ?? {})])) };
    const problems: string[] = [];
    for (const s of skills) {
      for (const [, name, args] of s.body.matchAll(/\b([a-z]+(?:_[a-z]+)+)\s*\(([^()\n]*)\)/g)) {
        if (!schemas[name]) continue; // prose like instance_xxxx(...)
        for (const [, key] of args.matchAll(/\b([A-Za-z_]+)\s*=/g)) {
          if (!schemas[name].includes(key)) problems.push(`${s.name}: ${name}(${key}=…)`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe("MCP tool list", () => {
  it("moves the long tail behind run_action, discoverable via describe_actions", () => {
    // Skills write actions like tools (set_blur_filter(...)); the server routes them via run_action
    expect(Object.keys(actionArgs).length).toBeGreaterThan(30);
    expect(tools.map((t) => t.name)).not.toContain("set_blur_filter");
  });

  it("stays under the per-turn token budget", () => {
    expect(tokens(JSON.stringify(tools))).toBeLessThan(TOOL_LIST_BUDGET);
  });

  it("each tool has a description and stays under its own budget", () => {
    for (const t of tools) {
      expect({ name: t.name, described: (t.description ?? "").length > 10, small: tokens(JSON.stringify(t)) < TOOL_BUDGET })
        .toEqual({ name: t.name, described: true, small: true });
    }
  });

  it("tool names are unique", () => {
    expect(new Set(tools.map((t) => t.name)).size).toBe(tools.length);
  });

  // Non-Claude clients (Antigravity/Gemini, OpenAI-based tools…) are stricter about
  // function schemas than Claude. Keep the advertised schemas to the portable subset.
  it("tool names fit every major client's naming rules", () => {
    for (const t of tools) expect(t.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
  });

  it("schemas avoid JSON-Schema features strict clients reject", () => {
    const banned = ["$schema", "exclusiveMinimum", "exclusiveMaximum", "anyOf", "oneOf", "allOf", "$ref", "additionalProperties"];
    const found: string[] = [];
    const walk = (n: any, tool: string) => {
      if (Array.isArray(n)) return n.forEach((x) => walk(x, tool));
      if (!n || typeof n !== "object") return;
      for (const [k, v] of Object.entries(n)) {
        if (banned.includes(k)) found.push(`${tool}: ${k}`);
        if (k === "type" && Array.isArray(v)) found.push(`${tool}: type[]`);
        walk(v, tool);
      }
    };
    for (const t of tools) walk(t.inputSchema, t.name);
    expect(found).toEqual([]);
  });
});
