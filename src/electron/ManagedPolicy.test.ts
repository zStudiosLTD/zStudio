/** @jest-environment node */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { loadPolicy, policyFilePath } from "./ManagedPolicy";

let tmp: string;
const policyFile = (content: string) => {
  const p = path.join(tmp, "policy.json");
  fs.writeFileSync(p, content);
  return p;
};
const none = () => path.join(tmp, "missing.json");
const ALL_OFF = { disableTelemetry: false, disableAutoUpdate: false, disableMcpServer: false, disableCloudFeatures: false };
const ALL_ON = { disableTelemetry: true, disableAutoUpdate: true, disableMcpServer: true, disableCloudFeatures: true };

beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zstudio-policy-")); });
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("policyFilePath", () => {
  it("uses an admin-only location on each platform", () => {
    expect(policyFilePath("darwin", {})).toBe("/Library/Application Support/zStudio/policy.json");
    expect(policyFilePath("win32", { ProgramData: "D:\\ProgramData" })).toBe("D:\\ProgramData\\zStudio\\policy.json");
    expect(policyFilePath("win32", {})).toBe("C:\\ProgramData\\zStudio\\policy.json");
    expect(policyFilePath("linux", {})).toBe("/etc/zstudio/policy.json");
  });
});

describe("loadPolicy", () => {
  it("allows everything when there is no policy (unmanaged machine)", () => {
    expect(loadPolicy(none(), {})).toEqual({ policy: ALL_OFF, managed: false });
  });

  it("reads each switch from the policy file", () => {
    const r = loadPolicy(policyFile(JSON.stringify({ disableTelemetry: true, disableMcpServer: true })), {});
    expect(r.managed).toBe(true);
    expect(r.policy).toEqual({ ...ALL_OFF, disableTelemetry: true, disableMcpServer: true });
  });

  it("only accepts literal true (no truthy strings)", () => {
    const r = loadPolicy(policyFile(JSON.stringify({ disableTelemetry: "yes", disableAutoUpdate: 1 })), {});
    expect(r.policy).toEqual(ALL_OFF);
  });

  it("ignores unknown keys", () => {
    expect(loadPolicy(policyFile(JSON.stringify({ somethingElse: true })), {}).policy).toEqual(ALL_OFF);
  });

  it.each([["invalid JSON", "{ nope"], ["not an object", "[true]"], ["null", "null"]])("fails closed on %s", (_l, content) => {
    const r = loadPolicy(policyFile(content), {});
    expect(r.policy).toEqual(ALL_ON);
    expect(r.error).toMatch(/all network features are disabled/);
  });

  it.each([
    ["ZSTUDIO_DISABLE_TELEMETRY", "disableTelemetry"],
    ["ZSTUDIO_DISABLE_AUTO_UPDATE", "disableAutoUpdate"],
    ["ZSTUDIO_DISABLE_MCP_SERVER", "disableMcpServer"],
    ["ZSTUDIO_DISABLE_CLOUD_FEATURES", "disableCloudFeatures"],
  ])("%s turns on %s", (envName, key) => {
    for (const v of ["1", "true", "YES", "on"]) {
      const r = loadPolicy(none(), { [envName]: v });
      expect(r.policy).toEqual({ ...ALL_OFF, [key]: true });
      expect(r.managed).toBe(true);
    }
  });

  it("ignores env values that aren't on", () => {
    expect(loadPolicy(none(), { ZSTUDIO_DISABLE_TELEMETRY: "0", ZSTUDIO_DISABLE_MCP_SERVER: "false" }).policy).toEqual(ALL_OFF);
  });

  it("can't be loosened by the environment: env only adds restrictions", () => {
    const r = loadPolicy(policyFile(JSON.stringify({ disableCloudFeatures: true })), { ZSTUDIO_DISABLE_CLOUD_FEATURES: "0", ZSTUDIO_DISABLE_TELEMETRY: "1" });
    expect(r.policy).toEqual({ ...ALL_OFF, disableCloudFeatures: true, disableTelemetry: true });
  });
});
