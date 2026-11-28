import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as sdk from "@immich/sdk";
import type { Config } from "../config.js";
import { asMcpError, asMcpResponse, surfaceError } from "./_util.js";

function permissionError(error: unknown, permission: string): unknown {
  if (
    error instanceof Error &&
    (error as Error & { status?: number }).status === 403
  ) {
    const upstreamMessage = (error as Error & { data?: { message?: string } }).data?.message;
    const message = upstreamMessage ? `${permission} (${upstreamMessage})` : permission;
    return Object.assign(new Error(`missing ${permission} permission`), {
      status: 403,
      data: { message },
    });
  }
  return error;
}

export function registerAccessTools(server: McpServer, _config: Config): void {
  server.tool(
    "immich_list_api_keys",
    "List API key metadata. Key secrets are never returned; requires apiKey.read.",
    {},
    async () => {
      try {
        const keys = await sdk.getApiKeys();
        if (!Array.isArray(keys)) {
          throw new Error("unexpected response from getApiKeys");
        }
        return asMcpResponse(keys.map(({ id, name, permissions, createdAt, updatedAt }) => ({
          id,
          name,
          permissions,
          createdAt,
          updatedAt,
        })));
      } catch (error) {
        return asMcpError(surfaceError(permissionError(error, "apiKey.read")));
      }
    },
  );

  server.tool(
    "immich_list_sessions",
    "List session metadata for this account. Tokens and other unlisted fields are never returned; requires session.read.",
    {},
    async () => {
      try {
        const sessions = await sdk.getSessions();
        if (!Array.isArray(sessions)) {
          throw new Error("unexpected response from getSessions");
        }
        return asMcpResponse(sessions.map(({
          id,
          deviceType,
          deviceOS,
          appVersion,
          createdAt,
          updatedAt,
          expiresAt,
          current,
        }) => ({
          id,
          deviceType,
          deviceOS,
          appVersion,
          createdAt,
          updatedAt,
          expiresAt,
          current,
        })));
      } catch (error) {
        return asMcpError(surfaceError(permissionError(error, "session.read")));
      }
    },
  );
}
