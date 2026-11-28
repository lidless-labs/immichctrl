import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as sdk from "@immich/sdk";
import type { Config } from "../config.js";
import { Uuid } from "../types.js";
import { asMcpResponse, asMcpError, surfaceError } from "./_util.js";

export function registerLibraryTools(server: McpServer, _config: Config): void {
  server.tool(
    "immich_list_libraries",
    "List external libraries as returned by Immich, including import paths. Requires library.read permission.",
    {},
    async () => {
      try {
        return asMcpResponse(await sdk.getAllLibraries());
      } catch (e) {
        return asMcpError(surfaceError(e));
      }
    },
  );

  server.tool(
    "immich_get_library_statistics",
    "Get asset counts and storage usage for an external library. Requires library.read permission.",
    { id: Uuid },
    async ({ id }) => {
      try {
        return asMcpResponse(await sdk.getLibraryStatistics({ id }));
      } catch (e) {
        return asMcpError(surfaceError(e));
      }
    },
  );
}
