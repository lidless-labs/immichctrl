import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as sdk from "@immich/sdk";
import type { Config } from "../config.js";
import { redact } from "../security.js";
import { asMcpResponse, asMcpError, surfaceError } from "./_util.js";

export function registerSystemTools(server: McpServer, _config: Config): void {
  server.tool("immich_ping", "Verify Immich connectivity and return server pong.", {}, async () => {
    try {
      const res = await sdk.pingServer();
      return asMcpResponse(res);
    } catch (e) {
      return asMcpError(surfaceError(e));
    }
  });

  server.tool(
    "immich_get_server_version",
    "Return the Immich server version, build details, and latest known release.",
    {},
    async () => {
      const [versionResult, aboutResult, versionCheckResult] = await Promise.allSettled([
        Promise.resolve().then(() => sdk.getServerVersion()),
        Promise.resolve().then(() => sdk.getAboutInfo()),
        Promise.resolve().then(() => sdk.getVersionCheck()),
      ]);
      const result: {
        version?: string;
        about?: Awaited<ReturnType<typeof sdk.getAboutInfo>>;
        versionCheck?: Awaited<ReturnType<typeof sdk.getVersionCheck>>;
        errors?: Record<string, string>;
      } = {};
      const errors: Record<string, string> = {};

      if (versionResult.status === "fulfilled") {
        const version = versionResult.value;
        if (
          version !== null &&
          typeof version === "object" &&
          typeof version.major === "number" &&
          typeof version.minor === "number" &&
          typeof version.patch === "number"
        ) {
          result.version = `${version.major}.${version.minor}.${version.patch}`;
        } else {
          errors.version = "Unexpected server version response";
        }
      } else {
        errors.version = redact(surfaceError(versionResult.reason));
      }
      if (aboutResult.status === "fulfilled") result.about = aboutResult.value;
      else errors.about = redact(surfaceError(aboutResult.reason));
      if (versionCheckResult.status === "fulfilled") result.versionCheck = versionCheckResult.value;
      else errors.versionCheck = redact(surfaceError(versionCheckResult.reason));

      if (Object.keys(errors).length > 0) result.errors = errors;
      if (Object.keys(errors).length === 3) return asMcpError(JSON.stringify({ errors }));
      return asMcpResponse(result);
    },
  );

  server.tool(
    "immich_get_server_info",
    "Return Immich server config (login page, OAuth, theme, etc.).",
    {},
    async () => {
      try {
        const res = await sdk.getServerConfig();
        return asMcpResponse(res);
      } catch (e) {
        return asMcpError(surfaceError(e));
      }
    },
  );

  server.tool(
    "immich_get_server_statistics",
    "Photo, video, and user counts plus per-user storage usage.",
    {},
    async () => {
      try {
        const res = await sdk.getServerStatistics();
        return asMcpResponse(res);
      } catch (e) {
        return asMcpError(surfaceError(e));
      }
    },
  );

  server.tool(
    "immich_get_capabilities",
    "List enabled Immich features (search, ML, OAuth, etc.).",
    {},
    async () => {
      try {
        const res = await sdk.getServerFeatures();
        return asMcpResponse(res);
      } catch (e) {
        return asMcpError(surfaceError(e));
      }
    },
  );

  server.tool(
    "immich_get_storage",
    "Return server storage (used, available, total) and storage template.",
    {},
    async () => {
      try {
        const res = await sdk.getStorage();
        return asMcpResponse(res);
      } catch (e) {
        return asMcpError(surfaceError(e));
      }
    },
  );
}
