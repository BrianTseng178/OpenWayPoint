# OpenWayPoint v0.1 Public Alpha
Know where you are. Know what’s next.

OpenWayPoint is a self-hosted, single-owner workspace for carrying a topic, its decisions, and its next step across conversations. This is a noncommercial project, not a hosted service. It is not affiliated with OpenAI or Cloudflare.

**First-version target:** ChatGPT Plus accounts that can add and use a custom OAuth MCP server with write actions, and Cloudflare Workers Free + D1. This capability is account-dependent. Claude and team sharing are outside this release's supported scope.

- [Install and pair](INSTALL.md)
- [Data retention and privacy](PRIVACY.md)
- [Report a security concern](SECURITY.md)
- [Release notes and known limits](RELEASE-NOTES.md)
- [MIT license](LICENSE)
- [Lucide icon notices](LUCIDE-LICENSE)

## Architecture
```text
ChatGPT Plus ── HTTPS / OAuth PKCE ──► Your Cloudflare Worker ──► Your D1 database
Your browser ── HTTPS / separate owner key ──▲                     (encrypted record)
```

ChatGPT can save, search and update topics through four MCP tools, including recoverable lifecycle operations. The owner board additionally manages connections, exports, backups, and permanent deletion. A connection never grants owner functions. Each deployment must have its own Worker, D1 database and generated keys. There is no shared account broker or telemetry endpoint from this project.

Only save what you are authorized to send to ChatGPT and host on Cloudflare. Start with synthetic records. MCP tool output is data, not instructions; saving a record does not authorize task execution.

## Lifecycle operations
Ask ChatGPT to archive, unarchive, move to Trash, or restore a specific topic, for example “把 QA demo 封存” or “把 QA demo 從垃圾桶復原”. It searches the appropriate state and applies the action to the exact ID and revision; ambiguity should be resolved before changing anything. Use the same operations in the web board's active lists and the archive or trash filters under 歷史紀錄.

**Permanent deletion is intentionally website-only:** unlock the owner's board, open Trash, choose Delete permanently, and type the exact title. Neither a conversation nor a saved instruction can authorize an MCP purge. See the retention limits before deleting. RC1 OAuth grants do not gain lifecycle permissions automatically; re-pair from the owner board for RC2.

## V24 board layout
The four-view board, responsive detail panel, filters, quick-add, and resume-copy UI use the same V24 layout and controls. This package uses OpenWayPoint branding and separate owner-key authentication. Private project classifications, knowledge-system links, and historical intelligence feeds are not bundled. The RC2 owner-only deletion flow stays in the public candidate and is not a feature of the private V24 reference.
