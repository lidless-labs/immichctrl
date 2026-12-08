import { promises as fs, mkdtempSync, realpathSync, rmSync, symlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installFakeSdk, resetFakeSdk, mockSdkResponse } from "./_fake-sdk.js";
installFakeSdk();
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerDuplicateFlowTools } from "../src/tools/duplicate-flows.js";
import type { Config } from "../src/config.js";

interface ToolResult {
  isError?: boolean;
  content: { text: string }[];
}

async function callTool(server: McpServer, name: string, args: Record<string, unknown> = {}) {
  const reg = (server as unknown as {
    _registeredTools: Record<string, { handler: (a: unknown, extra?: unknown) => Promise<unknown> }>;
  })._registeredTools;
  return (await reg[name]!.handler(args, {})) as ToolResult;
}

const mkAsset = (id: string, name: string, when: string) => ({
  id,
  originalFileName: name,
  fileCreatedAt: when,
  exifInfo: { fileSizeInByte: 500 },
  checksum: `sha1-${name}`,
});

function seedDuplicates(name = "a.jpg"): void {
  mockSdkResponse("getAllAlbums", []);
  mockSdkResponse("getAssetDuplicates", [
    {
      duplicateId: "g1",
      assets: [mkAsset("k1", name, "2024-01-01T00:00:00Z"), mkAsset("d1", name, "2024-06-01T00:00:00Z")],
    },
  ]);
}

function seedTrash(name = "orphan.jpg"): void {
  mockSdkResponse("searchAssets", {
    assets: {
      items: [
        { id: "t1", originalFileName: name, checksum: "sha1-ORPHAN", isTrashed: true, exifInfo: { fileSizeInByte: 100 }, fileCreatedAt: "2024-01-01T00:00:00Z" },
      ],
    },
  });
}

const exporters = [
  {
    tool: "immich_resolve_with_keep_strategy",
    args: { strategy: "byte_dupes_keep_oldest" },
    seed: seedDuplicates,
  },
  { tool: "immich_audit_trash", args: {}, seed: seedTrash },
] as const;

describe("CSV exportTo confinement", () => {
  let root: string;
  let outside: string;
  let cfg: Config;

  beforeEach(() => {
    resetFakeSdk();
    root = realpathSync(mkdtempSync(join(tmpdir(), "immich-export-root-")));
    outside = realpathSync(mkdtempSync(join(tmpdir(), "immich-export-outside-")));
    cfg = { baseUrl: "https://x/api", apiKey: "k", allowWrites: true, verifySsl: true, exportDir: root };
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  function server(config: Config = cfg): McpServer {
    const s = new McpServer({ name: "immich-mcp", version: "0.0.0-test" });
    registerDuplicateFlowTools(s, config);
    return s;
  }

  for (const { tool, args, seed } of exporters) {
    describe(tool, () => {
      it("writes a bare .csv file name inside IMMICH_EXPORT_DIR", async () => {
        seed();
        const out = await callTool(server(), tool, { ...args, exportTo: "plan.csv" });
        expect(out.isError, out.content[0]!.text).toBeFalsy();
        const body = JSON.parse(out.content[0]!.text) as { exportPath: string };
        expect(body.exportPath).toBe("plan.csv");
        const content = await fs.readFile(join(root, "plan.csv"), "utf8");
        expect(content.split("\n").length).toBeGreaterThan(1);
      });

      it("refuses ../ traversal and writes nothing", async () => {
        seed();
        const target = join(outside, "escape.csv");
        for (const exportTo of ["../escape.csv", `../${outside.split("/").pop()}/escape.csv`, "sub/../../escape.csv"]) {
          const out = await callTool(server(), tool, { ...args, exportTo });
          expect(out.isError, exportTo).toBe(true);
          expect(out.content[0]!.text, exportTo).toMatch(/IMMICH_EXPORT_DIR/);
        }
        expect(existsSync(target)).toBe(false);
        expect(existsSync(join(root, "..", "escape.csv"))).toBe(false);
      });

      it("refuses absolute paths outside the root and writes nothing", async () => {
        seed();
        const target = join(outside, "abs.csv");
        const out = await callTool(server(), tool, { ...args, exportTo: target });
        expect(out.isError).toBe(true);
        expect(out.content[0]!.text).toMatch(/IMMICH_EXPORT_DIR/);
        expect(existsSync(target)).toBe(false);
      });

      it("refuses an absolute path even when it points inside the root", async () => {
        seed();
        const target = join(root, "inside.csv");
        const out = await callTool(server(), tool, { ...args, exportTo: target });
        expect(out.isError).toBe(true);
        expect(existsSync(target)).toBe(false);
      });

      it("refuses nested names, backslashes, non-.csv names and dot names", async () => {
        seed();
        for (const exportTo of ["sub/plan.csv", "sub\\plan.csv", "plan.txt", "plan", ".csv", ".", "..", "plan.csv\0.txt"]) {
          const out = await callTool(server(), tool, { ...args, exportTo });
          expect(out.isError, exportTo).toBe(true);
        }
      });

      it("is denied when IMMICH_EXPORT_DIR is not configured", async () => {
        seed();
        const { exportDir: _unused, ...noRoot } = cfg;
        void _unused;
        const out = await callTool(server(noRoot), tool, { ...args, exportTo: "plan.csv" });
        expect(out.isError).toBe(true);
        expect(out.content[0]!.text).toMatch(/IMMICH_EXPORT_DIR is required/);
      });

      it("does not follow a symlink planted at the target name", async () => {
        seed();
        const victim = join(outside, "victim.csv");
        symlinkSync(victim, join(root, "plan.csv"));
        const out = await callTool(server(), tool, { ...args, exportTo: "plan.csv" });
        expect(out.isError).toBe(true);
        expect(existsSync(victim)).toBe(false);
      });

      it("refuses to overwrite and does not echo absolute paths", async () => {
        seed();
        await fs.writeFile(join(root, "plan.csv"), "pre-existing", "utf8");
        const out = await callTool(server(), tool, { ...args, exportTo: "plan.csv" });
        expect(out.isError).toBe(true);
        expect(out.content[0]!.text).toMatch(/already exists/);
        expect(out.content[0]!.text).not.toContain(root);
        expect(await fs.readFile(join(root, "plan.csv"), "utf8")).toBe("pre-existing");
      });

      it("replaces line breaks inside cells with a space", async () => {
        seed("evil\nname\r\n=cmd.jpg");
        const out = await callTool(server(), tool, { ...args, exportTo: "plan.csv" });
        expect(out.isError, out.content[0]!.text).toBeFalsy();
        const content = await fs.readFile(join(root, "plan.csv"), "utf8");
        const lines = content.split("\n").filter(Boolean);
        // header + exactly one data row: no cell may inject extra lines.
        expect(lines).toHaveLength(2);
        expect(content).not.toContain("\r");
        expect(content).toContain("evil name =cmd.jpg");
      });
    });
  }
});
