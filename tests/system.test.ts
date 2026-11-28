import { describe, it, expect, beforeEach, vi } from "vitest";
import { installFakeSdk, resetFakeSdk, sdkCalls, mockSdkResponse, mockSdkError } from "./_fake-sdk.js";

installFakeSdk();

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getConfig } from "../src/config.js";
import { registerSystemTools } from "../src/tools/system.js";
import { _resetForTests } from "../src/security.js";

const cfg = { baseUrl: "https://x/api", apiKey: "k", allowWrites: false, verifySsl: true };

async function callTool(server: McpServer, name: string, args: Record<string, unknown> = {}) {
  const reg = (server as unknown as { _registeredTools: Record<string, { handler: (a: unknown, extra?: unknown) => Promise<unknown> }> })._registeredTools;
  const tool = reg[name];
  if (!tool) throw new Error(`tool ${name} not registered`);
  return tool.handler(args, {});
}

describe("system tools", () => {
  let server: McpServer;
  beforeEach(() => {
    resetFakeSdk();
    server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
    registerSystemTools(server, cfg);
  });

  it("immich_ping calls pingServer", async () => {
    mockSdkResponse("pingServer", { res: "pong" });
    const out = await callTool(server, "immich_ping");
    expect(sdkCalls[0]?.fn).toBe("pingServer");
    expect(JSON.stringify(out)).toContain("pong");
  });

  it("immich_get_server_version returns version, about, and release details", async () => {
    mockSdkResponse("getServerVersion", { major: 2, minor: 7, patch: 5 });
    mockSdkResponse("getAboutInfo", { version: "v2.7.5", build: "abc123" });
    mockSdkResponse("getVersionCheck", { checkedAt: "2026-01-01", releaseVersion: "v2.8.0" });

    const out = JSON.parse((await callTool(server, "immich_get_server_version") as { content: [{ text: string }] }).content[0].text);
    expect(out).toEqual({
      version: "2.7.5",
      about: { version: "v2.7.5", build: "abc123" },
      versionCheck: { checkedAt: "2026-01-01", releaseVersion: "v2.8.0" },
    });
    expect(sdkCalls.map((call) => call.fn)).toEqual(["getServerVersion", "getAboutInfo", "getVersionCheck"]);
  });

  it("immich_get_server_version reports an individual failed call without hiding other results", async () => {
    mockSdkResponse("getServerVersion", { major: 2, minor: 7, patch: 5 });
    mockSdkError("getAboutInfo", new Error("permission denied"));
    mockSdkResponse("getVersionCheck", { releaseVersion: "v2.8.0" });

    const out = JSON.parse((await callTool(server, "immich_get_server_version") as { content: [{ text: string }] }).content[0].text);
    expect(out).toEqual({
      version: "2.7.5",
      versionCheck: { releaseVersion: "v2.8.0" },
      errors: { about: "permission denied" },
    });
  });

  it.each([null, {}])("immich_get_server_version rejects malformed version response %j", async (version) => {
    mockSdkResponse("getServerVersion", version);
    mockSdkResponse("getAboutInfo", {});
    mockSdkResponse("getVersionCheck", {});

    const out = JSON.parse((await callTool(server, "immich_get_server_version") as { content: [{ text: string }] }).content[0].text);
    expect(out).toEqual({
      about: {},
      versionCheck: {},
      errors: { version: "Unexpected server version response" },
    });
  });

  it("immich_get_server_version reports all failed calls", async () => {
    mockSdkError("getServerVersion", new Error("version unavailable"));
    mockSdkError("getAboutInfo", new Error("about unavailable"));
    mockSdkError("getVersionCheck", new Error("check unavailable"));

    const result = await callTool(server, "immich_get_server_version") as {
      isError?: boolean;
      content: [{ text: string }];
    };
    expect(result.isError).toBe(true);
    const out = JSON.parse(result.content[0].text);
    expect(out).toEqual({
      errors: {
        version: "version unavailable",
        about: "about unavailable",
        versionCheck: "check unavailable",
      },
    });
  });

  it("redacts credentials and returns an error when every version call fails", async () => {
    const password = "server-version-password";
    vi.stubEnv("IMMICH_BASE_URL", `https://operator:${password}@photos.example.com/api`);
    vi.stubEnv("IMMICH_API_KEY", "server-version-api-key");
    try {
      const config = getConfig();
      server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
      registerSystemTools(server, config);
      for (const fn of ["getServerVersion", "getAboutInfo", "getVersionCheck"]) {
        mockSdkError(fn, new Error(`request to ${config.baseUrl} failed`));
      }

      const result = await callTool(server, "immich_get_server_version") as {
        isError?: boolean;
        content: Array<{ type: string; text: string }>;
      };
      const serialized = JSON.stringify(result);
      expect(result.isError).toBe(true);
      expect(serialized).not.toContain(password);
      expect(serialized).toContain("[REDACTED]");
    } finally {
      vi.unstubAllEnvs();
      _resetForTests();
    }
  });

  it("redacts a partial version failure containing the base URL and API key", async () => {
    const password = "partial-version-password";
    const credentialValue = ["partial", "version", "api", "key"].join("-");
    vi.stubEnv("IMMICH_BASE_URL", `https://operator:${password}@photos.example.com/api`);
    vi.stubEnv("IMMICH_API_KEY", credentialValue);
    try {
      const config = getConfig();
      server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
      registerSystemTools(server, config);
      mockSdkResponse("getServerVersion", { major: 2, minor: 7, patch: 5 });
      mockSdkError("getAboutInfo", new Error(`request to ${config.baseUrl} failed with ${config.apiKey}`));
      mockSdkResponse("getVersionCheck", { releaseVersion: "v2.8.0" });

      const result = await callTool(server, "immich_get_server_version") as {
        isError?: boolean;
        content: Array<{ type: string; text: string }>;
      };
      const serialized = JSON.stringify(result);
      expect(result.isError).toBeFalsy();
      expect(serialized).not.toContain(password);
      expect(serialized).not.toContain(credentialValue);
      expect(serialized).toContain("[REDACTED]");
    } finally {
      vi.unstubAllEnvs();
      _resetForTests();
    }
  });

  it("immich_get_server_info calls getServerConfig", async () => {
    mockSdkResponse("getServerConfig", { loginPageMessage: "" });
    await callTool(server, "immich_get_server_info");
    expect(sdkCalls.some((c) => c.fn === "getServerConfig")).toBe(true);
  });

  it("immich_get_server_statistics calls getServerStatistics", async () => {
    mockSdkResponse("getServerStatistics", { photos: 0, videos: 0 });
    await callTool(server, "immich_get_server_statistics");
    expect(sdkCalls[0]?.fn).toBe("getServerStatistics");
  });

  it("immich_get_capabilities calls getServerFeatures", async () => {
    mockSdkResponse("getServerFeatures", { search: true });
    await callTool(server, "immich_get_capabilities");
    expect(sdkCalls[0]?.fn).toBe("getServerFeatures");
  });

  it("immich_get_storage calls getStorage", async () => {
    mockSdkResponse("getStorage", { diskAvailable: "100GB" });
    await callTool(server, "immich_get_storage");
    expect(sdkCalls[0]?.fn).toBe("getStorage");
  });
});
