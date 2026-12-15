# v0.1.0-alpha.2 (RC2 candidate)
This release candidate extends the stable RC1 baseline.

- Reuses one topic transition core for owner web actions and OAuth MCP lifecycle operations, without a second state store or schema migration.
- Adds archive, unarchive, move to Trash and restore for the ChatGPT connection. Existing grants remain limited until authorized again.
- Permanent deletion is owner-web-only, requires Trash and exact title, and is not part of the AI tool schema. Browser confirmation and archived/trash tab indicators do not rely on translated labels.
- Same ID, history and optimistic version checks across reversible changes. Archive and Trash are excluded from regular lookups unless selected explicitly.
- Existing limits remain: eligible ChatGPT Plus accounts, single owner; no guarantee of immediate erasure from Cloudflare history, exports or ChatGPT. The archived and deleted states in this open-source version do not migrate any private deployment data or private integrations.

### V24 board alignment
Reuses the reference stylesheet, four-view navigation and layout with a neutral owner adapter to the existing encrypted Cloudflare workspace. No private records, project classification, or dedicated intelligence/knowledge integration are included. The login, owner connection/backup controls, and deletion actions remain environment-specific.
