import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as sdk from "@immich/sdk";
import type { Config } from "../config.js";
import { Uuid } from "../types.js";
import { asMcpResponse, asMcpError, surfaceError, requireWrites, requireConfirm } from "./_util.js";

interface SharedLinkLike {
  id?: string;
  type?: string;
  description?: string | null;
  expiresAt?: string | null;
  allowDownload?: boolean;
  allowUpload?: boolean;
  showMetadata?: boolean;
  createdAt?: string;
  password?: string | null;
  album?: { id?: string; assetCount?: number } | null;
  assets?: unknown[] | null;
}

/**
 * Allowlist projection of a shared link. The raw DTO carries the link's access
 * key, token, password and slug, which must not reach a read-tier tool result.
 * Only `immich_create_shared_link` returns the key, since handing back the new
 * link is its purpose and it is write and confirm gated.
 */
export function summarizeSharedLink(link: unknown): Record<string, unknown> {
  const l = (link ?? {}) as SharedLinkLike;
  return {
    id: l.id,
    type: l.type,
    description: l.description,
    expiresAt: l.expiresAt,
    allowDownload: l.allowDownload,
    allowUpload: l.allowUpload,
    showMetadata: l.showMetadata,
    createdAt: l.createdAt,
    albumId: l.album?.id,
    // Album links carry their assets on the album, not on the link.
    assetCount: Array.isArray(l.assets) && l.assets.length > 0 ? l.assets.length : (l.album?.assetCount ?? 0),
    hasPassword: l.password != null,
  };
}

export function registerSharedLinkTools(server: McpServer, config: Config): void {
  server.tool("immich_list_shared_links", "List shared links (metadata only; the link key, token, password and slug are never returned).", {
    albumId: Uuid.optional(),
    id: Uuid.optional(),
  }, async (args) => {
    try {
      const links = await sdk.getAllSharedLinks(args);
      if (!Array.isArray(links)) throw new Error("unexpected response from getAllSharedLinks");
      return asMcpResponse(links.map(summarizeSharedLink));
    }
    catch (e) { return asMcpError(surfaceError(e)); }
  });

  server.tool("immich_get_shared_link", "Get one shared link (metadata only; the link key, token, password and slug are never returned).", { id: Uuid }, async ({ id }) => {
    try { return asMcpResponse(summarizeSharedLink(await sdk.getSharedLinkById({ id }))); }
    catch (e) { return asMcpError(surfaceError(e)); }
  });

  server.tool("immich_create_shared_link", "Create a shareable link to an album or asset set. Requires confirm: true.", {
    type: z.enum(["ALBUM", "INDIVIDUAL"]),
    albumId: Uuid.optional(),
    assetIds: z.array(Uuid).optional(),
    description: z.string().optional(),
    password: z.string().optional(),
    expiresAt: z.string().datetime().optional(),
    allowDownload: z.boolean().optional(),
    allowUpload: z.boolean().optional(),
    showMetadata: z.boolean().optional(),
    confirm: z.boolean().optional(),
  }, async ({ confirm, ...args }) => {
    try {
      requireWrites(config);
      requireConfirm("immich_create_shared_link", confirm);
      return asMcpResponse(await sdk.createSharedLink({ sharedLinkCreateDto: args as never }));
    } catch (e) { return asMcpError(surfaceError(e)); }
  });

  server.tool("immich_update_shared_link", "Edit a shared link's settings. Requires confirm: true.", {
    id: Uuid,
    description: z.string().optional(),
    password: z.string().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    allowDownload: z.boolean().optional(),
    allowUpload: z.boolean().optional(),
    showMetadata: z.boolean().optional(),
    confirm: z.boolean().optional(),
  }, async ({ id, confirm, ...rest }) => {
    try {
      requireWrites(config);
      requireConfirm("immich_update_shared_link", confirm);
      return asMcpResponse(summarizeSharedLink(await sdk.updateSharedLink({ id, sharedLinkEditDto: rest as never })));
    } catch (e) { return asMcpError(surfaceError(e)); }
  });

  server.tool("immich_delete_shared_link", "Delete a shared link. Requires confirm: true.", {
    id: Uuid,
    confirm: z.boolean().optional(),
  }, async ({ id, confirm }) => {
    try {
      requireWrites(config);
      requireConfirm("immich_delete_shared_link", confirm);
      await sdk.removeSharedLink({ id });
      return asMcpResponse({ deleted: id });
    } catch (e) { return asMcpError(surfaceError(e)); }
  });
}
