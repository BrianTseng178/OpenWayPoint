# Install OpenWayPoint

## Before installing

1. Use a current supported Node.js runtime with built-in fetch and the official [Cloudflare Wrangler](https://developers.cloudflare.com/workers/wrangler/install-and-update/). The tested CLI pair is Node.js 25.7.0 and Wrangler 4.96.0. Check the current Node support policy before choosing a runtime; Node 24 LTS is a sensible default but has not been part of this run.
2. Verify the Workers Free plan, an available D1 database slot, and your workers.dev subdomain in Cloudflare. Do not upgrade or enter payment details to finish this guide.
3. Sign in interactively using Wrangler. The token must be able to create a Worker and D1 under the chosen account. If multiple accounts are available, set `CLOUDFLARE_ACCOUNT_ID` to the intended account in your private terminal, never in shared code. Use a separate account from unrelated production systems when possible.
4. Unzip into a fresh private directory. Never deploy over an existing config or share terminal screenshots showing private paths or account data.

```sh
wrangler login
wrangler whoami
node install.mjs --workers-free
```

Type `FREE` only after checking the plan and account. Wrangler may ask to confirm initializing the newly created D1; confirm only the fresh database shown by the installer. Allow time for the edge deployment. If readiness fails after creation, inspect the generated `wrangler.json` and the exact new Worker in Cloudflare instead of creating a duplicate. No automatic resource deletion is performed.

## Pair and verify

1. Open the board URL shown by the installer. Use the owner key in the local `.local/owner.txt` file only on this board. Keep it in a private password manager. Never enter it in ChatGPT or send it to support.
2. From the board, choose **連線與備份 → 取得 ChatGPT 配對碼**. This invalidates any existing ChatGPT authorizations and creates a one-time code valid for 15 minutes.
3. If your own Plus environment exposes private custom MCP setup, follow the relevant flow in [OpenAI's custom MCP connection guide](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt). Add the `/mcp` URL printed by the installer. On your own Worker authorization page, enter the one-time code, not the owner key. Finish the ChatGPT consent flow. OpenAI's general full custom MCP documentation lists Business and Enterprise/Edu; The final RC2 candidate was verified on one eligible Plus account; this is not a guarantee for other Plus accounts. If your Plus account lacks the required connector/write controls, do not buy a subscription to work around it; the board still works independently.
4. In a new chat, test one synthetic topic: save, read, update, then read again in another chat. Check its V2 and that V1 remains in history. ChatGPT may ask authorization for writes.

**Disconnect:** use **連線與備份 → 撤銷 ChatGPT 連線** on your own board and remove the connection in ChatGPT. The board invalidates access and refresh credentials and unused pairing codes; removing the app in ChatGPT also removes it from your interface. New pairing uses a fresh code and does not delete topics. Rotating the board owner key and rotating the data encryption key are different operations; do not change the data key in place.

## Upgrades and rollback

Keep the last tested source version, deployment ID, encrypted backup and key separately and privately. Review changes before deploying to the existing Worker. Do not reapply schema initialization to a used database. Rollback of code is distinct from restoring data. Do not restore a D1 Time Travel snapshot over the public live service: it may bring back old authorization state. For recovery, use a new instance and restore/verify under owner supervision; the in-app encrypted backup is tied to the original instance origin and key and is not a portable import. A plaintext JSON export is a reference copy, not an automatic restore.

## RC2 acceptance and RC1 rollback
Re-pair from the owner board if the earlier integration only lists three tools. The new authorization should list four tools, including change_topic_state. Readback from Archive or Trash must explicitly request that state. To verify on a new install, use one clearly named synthetic topic; archive, unarchive, move to Trash, and restore using the same ID. Only test permanent deletion on that disposable record after typing its exact title on the board. The RC2 test harness (`lifecycle-live.mjs`) accepts only an isolated synthetic QA deployment; it intentionally rotates the test connection and permanently deletes its test record. Do not aim it at an existing workspace.

For code rollback, return to the previous stable Worker or deploy its verified source without reinitializing D1. RC2 reuses the RC1 state model and encrypted record format; rollback does not reverse work that was intentionally deleted. RC1 OAuth grants retain their prior scope until an owner issues a new code and re-pairs.

## Open the board
Visit the printed board URL and unlock with the owner key. The browser keeps that key only in the current tab's memory. Use “連線與備份” to issue or revoke ChatGPT pairing and manage local exports or encrypted backups. The work board has four views: focus, discussion, tasks, and history; the historical intelligence integration of the private reference is not included.
