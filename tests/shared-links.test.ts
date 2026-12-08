import { beforeEach, describe, expect, it } from "vitest";
import { installFakeSdk, resetFakeSdk, mockSdkResponse } from "./_fake-sdk.js";
installFakeSdk();
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerSharedLinkTools } from "../src/tools/shared-links.js";

const ID = "11111111-1111-4111-8111-111111111111";
const ALBUM = "22222222-2222-4222-8222-222222222222";
const SECRET_KEY = "KEY-secret-base64url-value";
const SECRET_PASSWORD = "hunter2-link-password";
const SECRET_SLUG = "my-private-slug";

const link = (over: Record<string, unknown> = {}) => ({
  id: ID,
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

const cfg = { baseUrl: "https://x/api", apiKey: "k", allowWrites: true, verifySsl: true };

async function call(name: string, args: Record<string, unknown>) {
  const server = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
  registerSharedLinkTools(server, cfg);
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
    const text = await call("immich_list_shared_links", {});
    expectNoSecrets(text);
    const rows = JSON.parse(text) as Record<string, unknown>[];
    expect(rows[0]).toEqual({
      id: ID,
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

  it("immich_get_shared_link returns the same allowlist", async () => {
    mockSdkResponse("getSharedLinkById", link());
    const text = await call("immich_get_shared_link", { id: ID });
    expectNoSecrets(text);
    expect(JSON.parse(text)).toMatchObject({ id: ID, hasPassword: true, albumId: ALBUM, assetCount: 2 });
  });

  it("immich_update_shared_link does not echo the key or password back", async () => {
    mockSdkResponse("updateSharedLink", link());
    const text = await call("immich_update_shared_link", { id: ID, description: "x", confirm: true });
    expectNoSecrets(text);
  });

  it("immich_create_shared_link still returns the key, since returning the link is its purpose", async () => {
    mockSdkResponse("createSharedLink", link());
    const text = await call("immich_create_shared_link", { type: "ALBUM", albumId: ALBUM, confirm: true });
    expect(text).toContain(SECRET_KEY);
  });
});
