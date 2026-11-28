import { beforeEach, describe, expect, it } from "vitest";
import { installFakeSdk, mockSdkError, mockSdkResponse, resetFakeSdk, sdkCalls } from "./_fake-sdk.js";

installFakeSdk();

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAccessTools } from "../src/tools/access.js";

const config = { baseUrl: "https://photos.example.com/api", apiKey: "test-key", allowWrites: false, verifySsl: true };

async function callTool(server: McpServer, name: string) {
  const tools = (server as unknown as {
    _registeredTools: Record<string, { handler: (args: unknown, extra?: unknown) => Promise<unknown> }>;
  })._registeredTools;
  return tools[name]!.handler({}, {});
}

function responseText(result: unknown): string {
  return (result as { content: Array<{ text: string }> }).content[0]!.text;
}

function makeServer(): McpServer {
  const server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
  registerAccessTools(server, config);
  return server;
}

describe("access tools", () => {
  beforeEach(resetFakeSdk);

  it("lists API key metadata and drops secrets and fields outside the allowlist", async () => {
    mockSdkResponse("getApiKeys", [{
      id: "key-id",
      name: "automation",
      permissions: ["asset.read"],
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-02T00:00:00.000Z",
      ["secret"]: "filtered-secret-sentinel",
      key: "filtered-key-sentinel",
      ["token"]: "filtered-token-sentinel",
    }]);

    const result = await callTool(makeServer(), "immich_list_api_keys");
    expect(sdkCalls[0]?.fn).toBe("getApiKeys");
    expect(JSON.parse(responseText(result))).toEqual([{
      id: "key-id",
      name: "automation",
      permissions: ["asset.read"],
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-02T00:00:00.000Z",
    }]);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("filtered-secret-sentinel");
    expect(serialized).not.toContain("filtered-key-sentinel");
    expect(serialized).not.toContain("filtered-token-sentinel");
  });

  it("lists session metadata and drops tokens and fields outside the allowlist", async () => {
    mockSdkResponse("getSessions", [{
      id: "session-id",
      deviceType: "web",
      deviceOS: "Linux",
      appVersion: "1.2.3",
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-02T00:00:00.000Z",
      expiresAt: "2025-02-01T00:00:00.000Z",
      current: true,
      ["token"]: "filtered-token-sentinel",
      accessToken: "filtered-access-token-sentinel",
      isPendingSyncReset: true,
    }]);

    const result = await callTool(makeServer(), "immich_list_sessions");
    expect(sdkCalls[0]?.fn).toBe("getSessions");
    expect(JSON.parse(responseText(result))).toEqual([{
      id: "session-id",
      deviceType: "web",
      deviceOS: "Linux",
      appVersion: "1.2.3",
      createdAt: "2025-01-01T00:00:00.000Z",
      updatedAt: "2025-01-02T00:00:00.000Z",
      expiresAt: "2025-02-01T00:00:00.000Z",
      current: true,
    }]);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("filtered-token-sentinel");
    expect(serialized).not.toContain("filtered-access-token-sentinel");
  });

  it("returns an empty list when the API has no keys or sessions", async () => {
    mockSdkResponse("getApiKeys", []);
    mockSdkResponse("getSessions", []);

    expect(JSON.parse(responseText(await callTool(makeServer(), "immich_list_api_keys")))).toEqual([]);
    expect(JSON.parse(responseText(await callTool(makeServer(), "immich_list_sessions")))).toEqual([]);
  });

  it.each([
    ["immich_list_api_keys", "getApiKeys"],
    ["immich_list_sessions", "getSessions"],
  ])("returns a clear error for a non-list %s response", async (tool, sdkMethod) => {
    mockSdkResponse(sdkMethod, { unexpected: true });
    const result = await callTool(makeServer(), tool) as { isError?: boolean };
    expect(result.isError).toBe(true);
    expect(responseText(result)).toBe(`unexpected response from ${sdkMethod}`);
  });

  it.each([
    ["immich_list_api_keys", "getApiKeys", "apiKey.read"],
    ["immich_list_sessions", "getSessions", "session.read"],
  ])("names the required permission when %s receives a 403", async (tool, sdkMethod, permission) => {
    mockSdkError(sdkMethod, Object.assign(new Error("forbidden"), {
      status: 403,
      data: { message: "permission denied by Immich" },
    }));
    const result = await callTool(makeServer(), tool) as { isError?: boolean };
    expect(result.isError).toBe(true);
    expect(responseText(result)).toContain(`API key lacks required permission: ${permission} (permission denied by Immich)`);
  });

  it("passes non-403 API errors through the standard surfaceError path", async () => {
    mockSdkError("getApiKeys", Object.assign(new Error("server failure"), {
      status: 500,
      data: { message: "upstream is unavailable" },
    }));
    const result = await callTool(makeServer(), "immich_list_api_keys") as { isError?: boolean };
    expect(result.isError).toBe(true);
    expect(responseText(result)).toBe("Immich server error 500: upstream is unavailable");
  });
});
