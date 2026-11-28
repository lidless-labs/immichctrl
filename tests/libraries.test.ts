import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installFakeSdk, mockSdkError, mockSdkResponse, resetFakeSdk, sdkCalls } from "./_fake-sdk.js";

installFakeSdk();

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { LibraryResponseDto, LibraryStatsResponseDto } from "@immich/sdk";
import { readFileSync } from "node:fs";
import { createMcpServer } from "../src/server.js";

const id = "00000000-0000-0000-0000-000000000001";
const config = { baseUrl: "https://photos.example.com/api", apiKey: "k", allowWrites: false, verifySsl: true };

// Issue #20 explicitly requests the SDK list unchanged, including import paths.
const library = {
  id,
  name: "Example library",
  ownerId: "00000000-0000-0000-0000-000000000002",
  assetCount: 3,
  importPaths: ["/example/photos"],
  exclusionPatterns: ["**/*.tmp"],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  refreshedAt: null,
} satisfies LibraryResponseDto;

const statistics = { photos: 2, videos: 1, total: 3, usage: 1024 } satisfies LibraryStatsResponseDto;

describe("library tools through MCP", () => {
  let server: McpServer;
  let client: Client;

  beforeEach(async () => {
    resetFakeSdk();
    server = createMcpServer(config);
    client = new Client({ name: "library-test", version: "0.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterEach(async () => {
    await client.close();
    await server.close();
  });

  it("returns exactly the SDK library list, with no added fields", async () => {
    mockSdkResponse("getAllLibraries", [library]);
    const result = await client.callTool({ name: "immich_list_libraries", arguments: {} });
    expect(result).toEqual({ content: [{ type: "text", text: JSON.stringify([library], null, 2) }] });
    expect(sdkCalls).toEqual([{ fn: "getAllLibraries", args: [] }]);
  });

  it("returns an empty library list unchanged", async () => {
    mockSdkResponse("getAllLibraries", []);
    const result = await client.callTool({ name: "immich_list_libraries", arguments: {} });
    expect(result).toEqual({ content: [{ type: "text", text: "[]" }] });
  });

  it("returns exactly the SDK statistics for the requested UUID", async () => {
    mockSdkResponse("getLibraryStatistics", statistics);
    const result = await client.callTool({ name: "immich_get_library_statistics", arguments: { id } });
    expect(result).toEqual({ content: [{ type: "text", text: JSON.stringify(statistics, null, 2) }] });
    expect(sdkCalls).toEqual([{ fn: "getLibraryStatistics", args: [{ id }] }]);
  });

  it.each([{}, { id: "invalid" }, { id: 42 }])("rejects invalid statistics arguments before the SDK: %j", async (args) => {
    const result = await client.callTool({ name: "immich_get_library_statistics", arguments: args });
    expect(result.isError).toBe(true);
    expect(sdkCalls).toEqual([]);
  });

  it.each([
    ["immich_list_libraries", "getAllLibraries", {}],
    ["immich_get_library_statistics", "getLibraryStatistics", { id }],
  ] as const)("surfaces library.read permission errors for %s", async (name, fn, args) => {
    mockSdkError(fn, Object.assign(new Error("Forbidden"), { status: 403, data: { message: "Missing permission: library.read" } }));
    const result = await client.callTool({ name, arguments: args });
    expect(result).toEqual({ isError: true, content: [{ type: "text", text: "Immich forbidden (status 403) - API key lacks required permission: Missing permission: library.read" }] });
    expect(sdkCalls.map((call) => call.fn)).toEqual([fn]);
  });

  it("registers only the two read-only library tools with writes disabled", async () => {
    const { tools } = await client.listTools();
    const libraries = tools.filter((tool) => /librar/.test(tool.name));
    expect(libraries.map((tool) => tool.name).sort()).toEqual(["immich_get_library_statistics", "immich_list_libraries"]);
    for (const tool of libraries) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true });
    }
    expect(tools).toHaveLength(76);
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
    const documented = [...readme.split("## Tools\n")[1]!.split("## Configuration")[0]!.matchAll(/^- `([a-z_]+)`/gm)].map((match) => match[1]);
    expect(documented.sort()).toEqual(tools.map((tool) => tool.name).sort());
    expect(readme).toContain(`${tools.length} tools across 17 tool groups`);
  });
});
