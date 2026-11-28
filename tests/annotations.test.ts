import { describe, expect, it } from "vitest";
import { installFakeSdk } from "./_fake-sdk.js";

installFakeSdk();

import { assertToolAnnotations, type ToolAnnotations } from "@lidless-labs/effect-operator-kit";
import { annotationsForTier, TOOL_REGISTRY } from "../src/registry.js";
import { createMcpServer } from "../src/server.js";
import { asMcpError, asMcpResponse } from "../src/tools/_util.js";

const config = { baseUrl: "https://photos.example.com/api", apiKey: "k", allowWrites: true, verifySsl: true };

describe("kit tool annotations", () => {
  it("declares explicit hints on every registered tool and passes the kit audit", () => {
    const server = createMcpServer(config);
    const reg = (server as unknown as {
      _registeredTools: Record<string, { annotations?: ToolAnnotations }>;
    })._registeredTools;
    const byName = new Map(Object.entries(reg).map(([name, tool]) => [name, tool.annotations]));
    expect(byName.size).toBe(Object.keys(TOOL_REGISTRY.tiers).length);
    assertToolAnnotations(byName);
  });

  it("marks the two remove tools destructive even though their gate is requireWrites alone", () => {
    const server = createMcpServer(config);
    const reg = (server as unknown as {
      _registeredTools: Record<string, { annotations?: ToolAnnotations }>;
    })._registeredTools;
    for (const name of ["immich_remove_assets_from_album", "immich_remove_tag_from_assets"]) {
      expect(reg[name]?.annotations, name).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    }
  });

  it("requires approval annotations for public share links and host path uploads", () => {
    const server = createMcpServer(config);
    const reg = (server as unknown as {
      _registeredTools: Record<string, { annotations?: ToolAnnotations }>;
    })._registeredTools;
    for (const name of [
      "immich_create_shared_link",
      "immich_update_shared_link",
      "immich_upload_asset_from_path",
    ]) {
      expect(reg[name]?.annotations, name).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    }
  });

  it("marks update and delete tools idempotent", () => {
    const server = createMcpServer(config);
    const reg = (server as unknown as {
      _registeredTools: Record<string, { annotations?: ToolAnnotations }>;
    })._registeredTools;
    for (const [name, tool] of Object.entries(reg)) {
      if (/^immich_(update|delete)_/.test(name)) {
        expect(tool.annotations, name).toMatchObject({ idempotentHint: true });
      }
    }
  });

  it("keeps the three-tier meaning: reads read-only, safe writes non-destructive, destructive fail-closed", () => {
    expect(annotationsForTier("read")).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(annotationsForTier("safe-write")).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(annotationsForTier("destructive")).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    // A tier the registry does not know is treated as destructive.
    expect(annotationsForTier("bogus" as never)).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });
});

describe("asMcpResponse byte cap", () => {
  it("returns a small payload unchanged and content-only", () => {
    expect(asMcpResponse({ a: 1 })).toEqual({ content: [{ type: "text", text: JSON.stringify({ a: 1 }, null, 2) }] });
  });

  it("truncates an oversize payload with the kit marker and a structured flag", () => {
    const result = asMcpResponse({ rows: "é".repeat(80_000) });
    expect(Buffer.byteLength(JSON.stringify(result), "utf8")).toBeLessThanOrEqual(90_000);
    expect(result.content[0]!.text).toContain("[truncated: output was");
    expect(result.structuredContent).toMatchObject({ truncated: true, maxBytes: 90_000 });
    expect(result).not.toHaveProperty("details");
  });
});

describe("asMcpError byte cap", () => {
  it("keeps a short message as plain text with isError", () => {
    expect(asMcpError("nope")).toEqual({ isError: true, content: [{ type: "text", text: "nope" }] });
  });

  it("truncates an oversize message with the kit marker and keeps isError", () => {
    const result = asMcpError("x".repeat(200_000));
    expect(result.isError).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(result), "utf8")).toBeLessThanOrEqual(90_000);
    expect(result.content[0]!.text).toContain("[truncated: output was");
  });
});
