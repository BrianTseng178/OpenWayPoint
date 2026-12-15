# OpenWayPoint maintenance

For first setup, use [Install](INSTALL.md) or [安裝指南](INSTALL.zh-TW.md). These notes cover **v0.1.0-alpha.2**. Do not run the new-install script against an existing deployment.

## A partial install is not a new install

The installer intentionally stops if a configuration or secret directory already exists. **Don't remove those files and retry.** Resource creation is not automatically reversed when an install fails.

1. Keep `.local/` and `wrangler.json` private. In Cloudflare, match the generated Worker name and D1 binding (`DB`) to the configuration. Look for the database named after the Worker with `-data` appended. If either is missing, resolve the original provisioning error before proceeding; don't initialize a used database.
2. If the Worker deployed but its readiness check timed out, allow the `workers.dev` hostname to become active. From the installation directory, run this **read-only** check with your own Worker origin (no path or trailing slash). It sends no owner key and expects anonymous MCP access to be rejected:

```sh
node --input-type=module -e 'import {checkDeployment} from "./deployment-check.mjs"; console.log(await checkDeployment(process.argv[1]))' 'https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev'
```

3. A printed `/mcp` URL indicates that OAuth discovery and the anonymous-access check passed, not that pairing or writes work. Use its origin as the Board URL and resume at the unlock step. An issuer mismatch is a stop condition. Do not enter a key or pairing code on an unverified hostname.

## Updates, backups and rollback

- Keep the verified source, deployment ID, private configuration and encrypted backup. Keep the owner key and encryption material separately in secure storage. The owner key is not the data encryption key. Do not replace the data key in place.
- Review changes against the deployed version. For a code rollback, return to the previously verified Worker version with the same D1 binding, instance origin and correct secrets. **Do not rerun `init.sql`.** Code rollback does not restore deleted work.
- An in-app encrypted backup is bound to the original instance origin and key. Import adds only missing topics, does not overwrite existing topics and respects current deletion markers. The restore request limit is 480,000 bytes including its JSON envelope. A plaintext JSON export is a reference copy, not an automatic restore.
- A direct D1 snapshot restore can reintroduce revoked authorizations and old records. Never restore it over a public live endpoint. Keep the service offline for owner-supervised recovery and verify the database, access state and retained deletion choices before serving traffic. An isolated recovery copy cannot simply be imported under another origin or key. See [privacy and retention](PRIVACY.md) and [security](SECURITY.md).

## RC1 → RC2 compatibility

The same record model and encrypted format are used. Existing RC1 authorizations keep their original scope. If only three tools appear, the owner must issue a **new** code and re-pair to enable `change_topic_state`. This revokes previous access, refresh credentials and unredeemed pairing codes. A fresh grant exposes four tools; see the [release notes](RELEASE-NOTES.md).

On an isolated instance with disposable data, verify the same topic ID across archive, unarchive, move to Trash and restore. Read archived or trashed topics by explicitly requesting the corresponding state (`archived` or `trash`); ordinary lookups show active topics. Check the latest revision before each change. Permanent deletion is owner-web-only and requires typing the exact title in Trash.

**Never run `lifecycle-live.mjs` against an existing workspace.** This QA harness rotates the test connection and permanently deletes its synthetic record. Local, non-deployment checks from the release directory:

```sh
node --test lifecycle-compat.test.mjs parity-profile.test.mjs
```

These tests are not a substitute for live pairing and independent readback.
