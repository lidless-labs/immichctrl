import { describe, it, expect, beforeEach } from "vitest";
import { installFakeSdk, resetFakeSdk, sdkCalls, mockSdkResponse } from "./_fake-sdk.js";
installFakeSdk();
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSharedLinkTools } from "../src/tools/shared-links.js";

const cfgRead = { baseUrl: "https://x/api", apiKey: "k", allowWrites: false, verifySsl: true };
const cfgWrite = { ...cfgRead, allowWrites: true };
const UUID_A = "00000000-0000-0000-0000-000000000001";

async function callTool(server: McpServer, name: string, args: Record<string, unknown> = {}) {
  const reg = (server as unknown as { _registeredTools: Record<string, { handler: (a: unknown, extra?: unknown) => Promise<unknown> }> })._registeredTools;
  return reg[name]!.handler(args, {});
}

describe("shared link tools - reads", () => {
  let server: McpServer;
  beforeEach(() => {
    resetFakeSdk();
    server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
    registerSharedLinkTools(server, cfgRead);
  });
  it("immich_list_shared_links calls getAllSharedLinks", async () => {
    mockSdkResponse("getAllSharedLinks", []);
    await callTool(server, "immich_list_shared_links");
    expect(sdkCalls[0]?.fn).toBe("getAllSharedLinks");
  });
  it("immich_get_shared_link calls getSharedLinkById", async () => {
    mockSdkResponse("getSharedLinkById", { id: UUID_A });
    await callTool(server, "immich_get_shared_link", { id: UUID_A });
    expect(sdkCalls[0]?.fn).toBe("getSharedLinkById");
  });
});

describe("shared link tools - gates", () => {
  it("immich_create_shared_link refuses without writes", async () => {
    resetFakeSdk();
    const server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
    registerSharedLinkTools(server, cfgRead);
    const out = await callTool(server, "immich_create_shared_link", { type: "ALBUM", albumId: UUID_A }) as { isError?: boolean };
    expect(out.isError).toBe(true);
  });
  it("immich_create_shared_link calls createSharedLink with writes", async () => {
    resetFakeSdk();
    mockSdkResponse("createSharedLink", { id: UUID_A });
    const server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
    registerSharedLinkTools(server, cfgWrite);
    const out = await callTool(server, "immich_create_shared_link", { type: "ALBUM", albumId: UUID_A, confirm: true }) as { isError?: boolean };
    expect(out.isError).toBeFalsy();
    expect(sdkCalls[0]?.fn).toBe("createSharedLink");
  });
  it("immich_create_shared_link refuses without confirm", async () => {
    resetFakeSdk();
    const server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
    registerSharedLinkTools(server, cfgWrite);
    const out = await callTool(server, "immich_create_shared_link", { type: "ALBUM", albumId: UUID_A }) as { isError?: boolean };
    expect(out.isError).toBe(true);
    expect(sdkCalls).toHaveLength(0);
  });
  it("immich_update_shared_link calls updateSharedLink", async () => {
    resetFakeSdk();
    mockSdkResponse("updateSharedLink", { id: UUID_A });
    const server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
    registerSharedLinkTools(server, cfgWrite);
    const out = await callTool(server, "immich_update_shared_link", { id: UUID_A, allowDownload: false, confirm: true }) as { isError?: boolean };
    expect(out.isError).toBeFalsy();
    expect(sdkCalls[0]?.fn).toBe("updateSharedLink");
  });
  it("immich_update_shared_link refuses without confirm", async () => {
    resetFakeSdk();
    const server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
    registerSharedLinkTools(server, cfgWrite);
    const out = await callTool(server, "immich_update_shared_link", { id: UUID_A, allowDownload: false }) as { isError?: boolean };
    expect(out.isError).toBe(true);
    expect(sdkCalls).toHaveLength(0);
  });
  it("immich_delete_shared_link refuses without confirm", async () => {
    resetFakeSdk();
    const server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
    registerSharedLinkTools(server, cfgWrite);
    const out = await callTool(server, "immich_delete_shared_link", { id: UUID_A }) as { isError?: boolean };
    expect(out.isError).toBe(true);
  });
  it("immich_delete_shared_link with confirm proceeds", async () => {
    resetFakeSdk();
    mockSdkResponse("removeSharedLink", undefined);
    const server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
    registerSharedLinkTools(server, cfgWrite);
    const out = await callTool(server, "immich_delete_shared_link", { id: UUID_A, confirm: true }) as { isError?: boolean };
    expect(out.isError).toBeFalsy();
    expect(sdkCalls[0]?.fn).toBe("removeSharedLink");
  });
});

const LINK_ID = "11111111-1111-4111-8111-111111111111";
const ALBUM = "22222222-2222-4222-8222-222222222222";
const SECRET_KEY = "KEY-secret-base64url-value";
const SECRET_PASSWORD = "hunter2-link-password";
const SECRET_SLUG = "my-private-slug";

const link = (over: Record<string, unknown> = {}) => ({
  id: LINK_ID,
  key: SECRET_KEY,
  token: "TOKEN-secret-value",
  password: SECRET_PASSWORD,
  slug: SECRET_SLUG,
  type: "ALBUM",
  description: "family trip",
  expiresAt: null,
  allowDownload: true,
  allowUpload: false,
  showMetadata: true,
  createdAt: "2024-01-01T00:00:00.000Z",
  userId: "33333333-3333-4333-8333-333333333333",
  album: { id: ALBUM, albumName: "Trip", assets: [{ id: "a" }] },
  assets: [{ id: "a1" }, { id: "a2" }],
  ...over,
});


async function callAndRead(name: string, args: Record<string, unknown>) {
  const server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
  registerSharedLinkTools(server, cfgWrite);
  const reg = (server as unknown as {
    _registeredTools: Record<string, { handler: (a: unknown, extra?: unknown) => Promise<unknown> }>;
  })._registeredTools;
  const out = (await reg[name]!.handler(args, {})) as { isError?: boolean; content: { text: string }[] };
  expect(out.isError, out.content[0]?.text).toBeFalsy();
  return out.content[0]!.text;
}

function expectNoSecrets(text: string): void {
  for (const secret of [SECRET_KEY, SECRET_PASSWORD, SECRET_SLUG, "TOKEN-secret-value"]) {
    expect(text).not.toContain(secret);
  }
  const forbidden = new Set(["key", "token", "password", "slug"]);
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      for (const [k, child] of Object.entries(v)) {
        expect(forbidden.has(k), `field ${k}`).toBe(false);
        walk(child);
      }
    }
  };
  walk(JSON.parse(text));
}

describe("shared link tools output", () => {
  beforeEach(() => resetFakeSdk());

  it("immich_list_shared_links returns an allowlist with no key, token, password or slug", async () => {
    mockSdkResponse("getAllSharedLinks", [link(), link({ id: "44444444-4444-4444-8444-444444444444", password: null, album: undefined, type: "INDIVIDUAL" })]);
    const text = await callAndRead("immich_list_shared_links", {});
    expectNoSecrets(text);
    const rows = JSON.parse(text) as Record<string, unknown>[];
    expect(rows[0]).toEqual({
      id: LINK_ID,
      type: "ALBUM",
      description: "family trip",
      expiresAt: null,
      allowDownload: true,
      allowUpload: false,
      showMetadata: true,
      createdAt: "2024-01-01T00:00:00.000Z",
      albumId: ALBUM,
      assetCount: 2,
      hasPassword: true,
    });
    expect(rows[1]).toMatchObject({ hasPassword: false, type: "INDIVIDUAL" });
  });

  it("reports the album's asset count for album links, whose own assets list is empty", async () => {
    mockSdkResponse("getSharedLinkById", link({ assets: [], album: { id: ALBUM, assetCount: 42 } }));
    const text = await callAndRead("immich_get_shared_link", { id: LINK_ID });
    expect(JSON.parse(text)).toMatchObject({ albumId: ALBUM, assetCount: 42 });
  });

  it("immich_get_shared_link returns the same allowlist", async () => {
    mockSdkResponse("getSharedLinkById", link());
    const text = await callAndRead("immich_get_shared_link", { id: LINK_ID });
    expectNoSecrets(text);
    expect(JSON.parse(text)).toMatchObject({ id: LINK_ID, hasPassword: true, albumId: ALBUM, assetCount: 2 });
  });

  it("immich_update_shared_link does not echo the key or password back", async () => {
    mockSdkResponse("updateSharedLink", link());
    const text = await callAndRead("immich_update_shared_link", { id: LINK_ID, description: "x", confirm: true });
    expectNoSecrets(text);
  });

  it("immich_create_shared_link still returns the key, since returning the link is its purpose", async () => {
    mockSdkResponse("createSharedLink", link());
    const text = await callAndRead("immich_create_shared_link", { type: "ALBUM", albumId: ALBUM, confirm: true });
    expect(text).toContain(SECRET_KEY);
  });
});
