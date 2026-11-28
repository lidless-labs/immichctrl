import { describe, it, expect, beforeEach } from "vitest";
import { installFakeSdk, resetFakeSdk, sdkCalls, mockSdkResponse, mockSdkError } from "./_fake-sdk.js";

installFakeSdk();

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSystemTools } from "../src/tools/system.js";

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

  it("immich_get_server_version reports all failed calls", async () => {
    mockSdkError("getServerVersion", new Error("version unavailable"));
    mockSdkError("getAboutInfo", new Error("about unavailable"));
    mockSdkError("getVersionCheck", new Error("check unavailable"));

    const out = JSON.parse((await callTool(server, "immich_get_server_version") as { content: [{ text: string }] }).content[0].text);
    expect(out).toEqual({
      errors: {
        version: "version unavailable",
        about: "about unavailable",
        versionCheck: "check unavailable",
      },
    });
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
