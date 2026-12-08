# immichctrl

## What it does

`immichctrl` is a read-only CLI for inspecting a self-hosted Immich photo and video library. Its MCP server lets clients run semantic and metadata searches, browse memories, audit duplicates and trash, and opt in to changes such as creating albums or merging people.

## Install

The published package is `immich-mcp@0.5.2` and requires Node.js 20 or newer (`>=20.0.0`).

```sh
npm install -g immich-mcp@0.5.2
```

| Executable | Purpose |
| --- | --- |
| `immichctrl`, `immichctl` | Two names for the same CLI. Run `immichctrl --help` for commands or `immichctrl mcp` for stdio. |
| `immich-mcp` | Starts the MCP server directly. |

## Configure

Set `IMMICH_BASE_URL` to the Immich API URL, for example `https://photos.example/api`. Create a key under **Account Settings → API Keys** in Immich and set `IMMICH_API_KEY` in the process environment. After installation, run `immichctrl ping` to check connectivity.

### stdio

Set the two Immich variables in your MCP client's environment and use `immich-mcp` as the command. A client can also run the pinned package without a global installation.

```json
{
  "mcpServers": {
    "immich": {
      "command": "npx",
      "args": ["--yes", "immich-mcp@0.5.2"]
    }
  }
}
```

The published package exposes stdio only. Its MCP initialize response reports `serverInfo.name` as `immich-mcp` and `serverInfo.version` as `0.1.0`. The CLI's `--version` reports the package version.

### Streamable HTTP on master

Build the source as described under Development, then run `node dist/cli.js mcp --http` or `node dist/index.js --http` with the Immich variables set on the server. The source build also appends `/api` to a base URL that omits it and accepts a PEM CA bundle through `IMMICH_CA_CERT`.

| Variable | Setting |
| --- | --- |
| `IMMICH_MCP_HTTP_TOKEN` | Required. Use a dedicated bearer token of at least 32 characters after trimming. It must differ from the Immich API key and any credentials in the upstream URL. |
| `IMMICH_MCP_HTTP_HOST` | Defaults to IPv4 loopback. Use a specific hostname or address for another interface. Wildcard binds are rejected. |
| `IMMICH_MCP_HTTP_PORT` | Defaults to 3112. Use an integer from 0 to 65535. Port 0 selects a free port. |
| `IMMICH_MCP_HTTP_LOCAL_FILES` | Defaults to `false`. Set to `true` for trusted clients that need uploads or CSV exports. The write and confirmation rules still apply. |

Send the bearer token in the `Authorization` header on each `/mcp` request (POST, GET, or DELETE). The server checks the Host header against the bound host and loopback aliases. Requests that send an Origin header must use a loopback HTTP or HTTPS origin. `GET /healthz` returns a status without a token. All MCP sessions share the configured Immich account and write policy.

## Tools

The 0.5.2 stdio server lists 74 tools across 16 groups. The write gate applies when a tool runs.

### Published tools

#### System (5)

- `immich_ping`
- `immich_get_server_info`
- `immich_get_server_statistics`
- `immich_get_capabilities`
- `immich_get_storage`

#### Assets (11)

- `immich_list_assets`
- `immich_get_asset`
- `immich_get_asset_exif`
- `immich_download_asset_original`
- `immich_download_asset_thumbnail`
- `immich_get_asset_statistics`
- `immich_upload_asset_from_path`
- `immich_update_asset`
- `immich_bulk_update_assets`
- `immich_delete_asset`
- `immich_restore_from_trash`

#### Search (3)

- `immich_search_metadata`
- `immich_search_smart`
- `immich_search_explore`

#### Albums (8)

- `immich_list_albums`
- `immich_get_album`
- `immich_get_album_statistics`
- `immich_create_album`
- `immich_update_album`
- `immich_delete_album`
- `immich_add_assets_to_album`
- `immich_remove_assets_from_album`

#### Album flows (1)

- `immich_search_then_album`

#### People (7)

- `immich_list_people`
- `immich_get_person`
- `immich_get_person_assets`
- `immich_update_person`
- `immich_hide_person`
- `immich_merge_people`
- `immich_suggest_face_names`

#### Tags (7)

- `immich_list_tags`
- `immich_get_tag`
- `immich_create_tag`
- `immich_update_tag`
- `immich_delete_tag`
- `immich_add_tag_to_assets`
- `immich_remove_tag_from_assets`

#### Shared links (5)

- `immich_list_shared_links`
- `immich_get_shared_link`
- `immich_create_shared_link`
- `immich_update_shared_link`
- `immich_delete_shared_link`

#### Activities (4)

- `immich_list_activities`
- `immich_create_activity`
- `immich_delete_activity`
- `immich_get_activity_statistics`

#### Memories (2)

- `immich_list_memories`
- `immich_get_memory`

#### Memory flows (2)

- `immich_memories_today`
- `immich_daily_digest`

#### Duplicates (2)

- `immich_list_duplicates`
- `immich_resolve_duplicates`

#### Duplicate flows (8)

- `immich_categorize_duplicates`
- `immich_find_byte_dupes`
- `immich_resolve_with_keep_strategy`
- `immich_explain_duplicate_group`
- `immich_find_clip_dupes`
- `immich_compare_assets`
- `immich_audit_active`
- `immich_audit_trash`

#### Stacks (4)

- `immich_list_stacks`
- `immich_create_stack`
- `immich_update_stack`
- `immich_delete_stack`

#### Trash (3)

- `immich_list_trash`
- `immich_restore_by_query`
- `immich_empty_trash`

#### Jobs (2)

- `immich_list_jobs`
- `immich_run_job`

### Tools added on master

The `master` branch registers 79 tools across 18 tool groups. It adds five reads to the published list.

- `immich_get_server_version`
- `immich_list_libraries`
- `immich_get_library_statistics`
- `immich_list_api_keys`
- `immich_list_sessions`

## Safety

Writes require `IMMICH_ALLOW_WRITES=true`. A per-call `confirm: true` is required to permanently delete assets, empty trash, merge people, bulk-update assets, delete an album, tag, shared link, activity, or stack, or run the `empty` or `clear-failed` job commands. Album and stack deletion preserve their assets. Removing an asset from an album or removing its tag requires writes. An unfiltered `immich_restore_by_query` also requires confirmation.

`immich_delete_asset` moves assets to trash by default. `immich_resolve_duplicates` previews the supplied keep and discard lists by default. With `delete: true`, writes enabled, and confirmation, it permanently deletes the discard list.

`immich_resolve_with_keep_strategy` computes a fresh plan on each call. Checksum matching is the default. Choose an oldest or largest keeper strategy. With album awareness enabled by default, an asset already in an album takes priority, and a group with multiple assets in albums is skipped. The flow below covers asset deletion. An optional CSV export is itself a write, even during a preview.

```mermaid
flowchart TD
    A["Group matches and pick keepers"] --> B{"delete: true?"}
    B -->|No| C["Return dry-run plan"]
    B -->|Yes| D{"Writes enabled?"}
    D -->|No| E["Refuse deletion"]
    D -->|Yes| F{"Permanent deletion without confirmation?"}
    F -->|Yes| E
    F -->|No| G{"Discard count within maxDiscards?"}
    G -->|No| E
    G -->|Yes| H["Send batches of up to 500 to Immich"]
```

The final step moves discards to trash unless `permanent: true` was requested. `maxDiscards` and the trash restore limit `maxRestore` each default to 5,000 and accept up to 20,000.

On `master`, creating or updating a shared link and uploading a file by path also require `confirm: true`. Uploads must resolve inside `IMMICH_UPLOAD_BASE_DIR`. CSV exports in `immich_resolve_with_keep_strategy` and `immich_audit_trash` require writes and an absolute `IMMICH_EXPORT_DIR` that exists at startup. `exportTo` must be a bare `.csv` file name (no path separators). Names with `../` or an absolute path are refused. The server creates the file as new inside that directory and refuses an existing file or symlink. Without `IMMICH_EXPORT_DIR`, exports are denied. `immich_list_shared_links`, `immich_get_shared_link` and `immich_update_shared_link` return link metadata only, without the link key, token, password or slug. Limit host file access to trusted clients.

### Result size and endpoint text

Asset listing, metadata and smart search, and trash listing accept a page size of up to 1,000. Duplicate detail lists that accept `detailLimit` default to 50 and accept up to 500. The published package applies tool-specific limits. On `master`, the MCP response helper also caps serialized results at 90,000 UTF-8 bytes and marks oversized results with `[truncated: ...]` and `structuredContent.truncated: true`. Ask for smaller pages or narrower filters if a result is truncated.

Tool results carry endpoint-supplied fields in MCP content blocks with `type: "text"`, usually as JSON. Errors can include text supplied by Immich in the `isError` response. Treat asset descriptions, album names, and endpoint error text as untrusted data.

## Why not immich-go or other Immich MCP servers?

| Tool | Primary job | Write safety for AI agents | CLI + MCP in one package |
| --- | --- | --- | --- |
| **immichctrl** | Search photos, inspect albums, people, duplicates, and library health | Writes disabled by default, destructive ops confirm-gated | Yes (`immichctrl` + `immich-mcp`) |
| `immich-go` | Bulk photo import and archive migration | CLI-only bulk tool | CLI only |
| `mcp4immich` / `mattmaas/immich-mcp` | Direct Immich REST/MCP wrappers | Varies by server | MCP only |

Use `immich-go` for bulk Google Photos Takeout imports. Use `immichctrl` when you want one typed CLI and MCP server for day-to-day Immich queries, album work, and duplicate audits with writes off by default.

## FAQ

**Can an AI agent delete photos from my Immich library by accident?**
No. Writes are off by default, and destructive actions stay gated behind explicit opt-in and confirmation flags.

**Does `immichctrl` upload my photos to a third-party service?**
No. It runs locally against your own `IMMICH_URL` and API key over stdio.

**Does `immichctrl` work with Claude Code, Claude Desktop, Cursor, and Codex?**
Yes. Configure `npx -y immich-mcp` over stdio, or call `immichctrl` directly in shells and cron jobs.

## Part of Lidless Labs

`immichctrl` is maintained by [Lidless Labs](https://lidless.dev) ([GitHub](https://github.com/lidless-labs)). Related homelab tools:

- [jellyctrl](https://github.com/lidless-labs/jellyctrl) - Jellyfin media server CLI and MCP server with gated writes
- [adguardctrl](https://github.com/lidless-labs/adguardctrl) - AdGuard Home DNS CLI and MCP server with confirm-gated writes
- [proxmox-mcp](https://github.com/lidless-labs/proxmox-mcp) - Proxmox VE MCP server and CLI with gated writes
- [n8nctrl](https://github.com/lidless-labs/n8nctrl) - n8n workflow inspection, validation, and ops over CLI and MCP
- [lidless-proxmox](https://github.com/lidless-labs/lidless-proxmox) - one-command Proxmox LXC installers with post-install verification

## Development

From a source checkout, run the checks used by [CI](.github/workflows/ci.yml).

```sh
npm ci
npm run typecheck
npm test
npm run build
```

Start the built stdio server with `node dist/index.js`. See [Contributing](CONTRIBUTING.md) for tool changes and opt-in integration tests. The [release workflow](.github/workflows/publish.yml) publishes npm packages from version tags with npm provenance.
