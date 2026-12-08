import { realpathSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fromProcessEnv, type EnvReader } from "@lidless-labs/effect-operator-kit";
import { registerConfigSecrets } from "./security.js";

export interface Config {
  baseUrl: string;
  apiKey: string;
  allowWrites: boolean;
  verifySsl: boolean;
  /** Optional PEM CA bundle (IMMICH_CA_CERT) trusted for Immich requests in addition to the default trust store. */
  caCertPath?: string;
  /** HTTP sessions cannot read or write host files. Undefined preserves stdio. */
  localFileAccess?: boolean;
  /** Canonical absolute upload directory, resolved at startup. Unset denies uploads. */
  uploadBaseDir?: string;
  /** Canonical absolute directory for CSV exports (IMMICH_EXPORT_DIR), resolved at startup. Unset denies exportTo. */
  exportDir?: string;
}

/** Resolve an operator-configured directory root once at startup, or fail with a clear message. */
function resolveDirRoot(key: string, raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  if (!isAbsolute(raw)) {
    throw new Error(`${key} must be an absolute path`);
  }
  try {
    const resolved = realpathSync(raw);
    if (!statSync(resolved).isDirectory()) throw new Error("not a directory");
    return resolved;
  } catch {
    throw new Error(`${key} must resolve to an existing directory`);
  }
}

/**
 * Kit `requiredString` trims values and uses `${key} is required`. Immich env
 * parsing keeps raw values (including trailing spaces) and repo-specific messages.
 */
function requiredEnvString(
  env: EnvReader,
  key: string,
  message: string,
): string {
  const raw = env.get(key);
  if (!raw) {
    throw new Error(message);
  }
  return raw;
}

/**
 * Kit `parseBooleanEnv` accepts yes/on/off, throws on invalid tokens, and treats
 * blank values as fallback. Immich only treats case-insensitive "true" or exact
 * "1" as true; any other defined value is false.
 */
function boolWithFallback(
  env: EnvReader,
  key: string,
  fallback: boolean,
): boolean {
  const raw = env.get(key);
  if (raw === undefined) {
    return fallback;
  }
  return raw.toLowerCase() === "true" || raw === "1";
}

/**
 * Normalize base URL so it always includes the `/api` path prefix.
 *
 * Immich v3 moved API endpoints under `/api/*`. Users commonly set
 * `IMMICH_BASE_URL` to just the server origin (e.g. `https://photos.example.com`)
 * without the `/api` suffix. This function appends `/api` if the URL
 * does not already end with it, so the SDK constructs correct paths like
 * `https://photos.example.com/api/search/smart` instead of
 * `https://photos.example.com/search/smart`.
 *
 * Accepts:
 *   "https://photos.example.com"         -> "https://photos.example.com/api"
 *   "https://photos.example.com/"        -> "https://photos.example.com/api"
 *   "https://photos.example.com/api"     -> "https://photos.example.com/api"
 *   "https://photos.example.com/api/"    -> "https://photos.example.com/api"
 *   "http://localhost:2283/api"           -> "http://localhost:2283/api"
 */
export function normalizeBaseUrl(raw: string): string {
  let url = raw.replace(/\/+$/, "");
  if (!url.endsWith("/api")) {
    url += "/api";
  }
  return url;
}

/**
 * Load Immich MCP config from process env. Uses kit `fromProcessEnv` for env
 * access; repo-local wrappers preserve Immich-specific messages and boolean rules.
 */
export function getConfig(): Config {
  const env = fromProcessEnv(process.env);

  const baseUrl = requiredEnvString(
    env,
    "IMMICH_BASE_URL",
    "IMMICH_BASE_URL is required (e.g. https://photos.example.com/api)",
  );

  const apiKey = requiredEnvString(env, "IMMICH_API_KEY", "IMMICH_API_KEY is required");

  const uploadBaseDir = resolveDirRoot("IMMICH_UPLOAD_BASE_DIR", env.get("IMMICH_UPLOAD_BASE_DIR"));
  const exportDir = resolveDirRoot("IMMICH_EXPORT_DIR", env.get("IMMICH_EXPORT_DIR"));

  const caCertPath = env.get("IMMICH_CA_CERT") || undefined;

  const config: Config = {
    baseUrl: normalizeBaseUrl(baseUrl),
    apiKey,
    uploadBaseDir,
    ...(exportDir ? { exportDir } : {}),
    allowWrites: boolWithFallback(env, "IMMICH_ALLOW_WRITES", false),
    verifySsl: boolWithFallback(env, "IMMICH_VERIFY_SSL", true),
    ...(caCertPath ? { caCertPath } : {}),
  };
  // Every entry point (stdio, HTTP, CLI) loads config here, so every output path redacts these.
  registerConfigSecrets(config);
  return config;
}
