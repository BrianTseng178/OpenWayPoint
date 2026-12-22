# Multi-chat Dot task routing

Status: MCP endpoint and scheduled outbox integration are implemented behind an explicit relay-configuration gate on the feature branch. Live ChatGPT/Dot callbacks, relay deployment, and account-level end-to-end behavior remain unverified.

## Required outcome

Any eligible ChatGPT conversation can independently delegate work to the user's ChatGPT Dot. Dot executes asynchronously. Its result returns to the exact conversation that created that task. Multiple conversations may delegate concurrently without cross-delivery.

## Correct MCP Events model

Do not use `app.message.created` as a presumed OpenWayPoint event. MCP Events defines the subscription protocol; the server defines its own application event names.

OpenWayPoint's intended event catalog is:
- `task.created`: a Dot worker's queue notification.
- `task.completed`: a result notification filtered to one originating task.
- `task.failed`: a terminal failure notification filtered to one originating task.

ChatGPT's MCP Events integration uses the authenticated MCP endpoint and the methods `events/list`, `events/subscribe`, and `events/unsubscribe`. The server advertises `events: {}` in `initialize` capabilities. ChatGPT supplies its own callback URL and `whsec_` signing secret during subscription. The server must verify the callback challenge before enabling delivery. Events are delivered to the ChatGPT conversation that owns the subscription.

Official reference: https://developers.openai.com/plugins/build/mcp-events

## Routing model

A task has an immutable `task_id`, owner identity, queue, origin subscription identity, state, idempotency key, and result reference.

1. Chat A calls `create_task` and receives `task_id` plus a one-time `origin_token`. Chat A subscribes to `task.completed` with both values; the server binds the task to that callback subscription.
2. Chat B independently creates another task and subscribes to its own `task_id`.
3. Dot maintains a persistent subscription to `task.created` for the owner's queue. The event payload contains only task ID and a short summary. Dot retrieves the authoritative task through `get_task`.
4. Dot claims each task and later calls `submit_task_result` with the matching task ID.
5. OpenWayPoint emits `task.completed` only to the matching origin subscription.
6. Chat A receives only A's result; Chat B receives only B's result.

Never broadcast task results to every chat, infer an origin from latest activity, or route by a mutable "current chat" value.

## Required MCP tools

- `create_task`: create an owner-scoped task with an idempotency key.
- `get_task`: return the authorized task brief and state.
- `claim_task`: atomically claim a queued task with a lease to prevent duplicate execution.
- `submit_task_result`: append a completion result once; exact retries are idempotent.
- `fail_task`: mark a claimed task as failed and notify only its originating chat.
- `get_task_result`: retrieve the full result if the event payload is abbreviated.

## State and delivery requirements

- Persist subscriptions, callback URL, signing secret, owner, event name, canonicalized filter arguments, expiration, verification state, and delivery attempts.
- Persist task origin, owner, state, timestamps, idempotency key, Dot claim lease, result reference, and immutable event IDs.
- Use compare-and-swap or transactional writes for task claiming and terminal state transitions.
- Sign callbacks using Standard Webhooks. Preserve event IDs across retries; create a fresh timestamp and signature per attempt.
- Keep event payloads under 256 KiB. Use small payloads and read tools for full task/result content.
- Retry transient failures with bounded exponential backoff. Do not retry HTTP 410 or 413.
- Make subscription, task creation, claim, and result submission idempotent.
- Recheck authorization at delivery time. Revoke or stop delivery when the underlying grant is revoked.
- Never log signing secrets, callback URLs, private conversation URLs, or full sensitive prompts.

## Security and infrastructure gates

1. Callback validation must require HTTPS, reject credentials/fragments, block private/local/reserved destinations, validate DNS at connection time, pin the validated destination for the connection, preserve TLS hostname verification, and refuse redirects. A normal Worker `fetch()` after a separate DNS lookup does not pin the address and is not sufficient by itself.
2. The current Worker persists the task/subscription/outbox state inside its existing encrypted single-row vault and drains the outbox with a one-minute Cron trigger. This provides durable retry across Worker invocations, but it is a bounded single-owner alpha design, not a high-throughput queue. The vault has a 340 KB total workspace limit; reject writes that exceed it. Do not claim high-scale queue guarantees.
3. Additive schema/deployment changes must preserve the existing encrypted vault, owner key, data key, instance hostname, and OAuth grants. Never rerun `init.sql` as a migration.
4. Verify ChatGPT subscription lifecycle separately in two ordinary chats and one Dot. HTTP 2xx only proves webhook receipt; it does not prove Dot execution or visible ChatGPT response.

## Implementation status on this branch

- `events.mjs` adds the intended event catalog, canonical JSON, deterministic subscription identity, secret validation, verification envelope, and Standard Webhooks signing primitives.
- `relay/secure-webhook.mjs` adds DNS resolution, public-IP validation, pinned Node HTTPS lookup, original-host TLS SNI, redirect refusal, timeouts, response limits, and callback challenge verification.
- `api/mcp-events-egress.mjs` adds a timestamped-HMAC-authenticated Vercel Node egress endpoint. It is not deployed or configured yet.
- `mcp-event-registry.mjs` adds per-chat subscriptions, callback verification, task creation/claim/completion, event filtering, retained-event replay, a retryable outbox with delivery leases, and one-time origin-token binding.
- `task-tools.mjs` exposes create/get/claim/submit/fail/result tools. `core.mjs` now wires these tools plus `events/list`, `events/subscribe`, and `events/unsubscribe` into the authenticated MCP endpoint. The server advertises event capability and task tools only when the secure relay configuration is present.
- `relay-client.mjs` signs Worker-to-Vercel relay requests and supports Vercel's automation protection-bypass header. `worker.mjs` adds a scheduled outbox processor; `settings.mjs` enables a one-minute Cron trigger and `install.mjs` persists the Worker origin for scheduled execution.
- `events.test.mjs`, `relay/secure-webhook.test.mjs`, `api/mcp-events-egress.test.mjs`, and `mcp-event-registry.test.mjs` cover the protocol primitives, task state transitions, routing filters, replay, and relay boundary.
- `.github/workflows/node-tests.yml` runs `node --test` for feature branches and pull requests. Latest GitHub Actions run on Node.js 24: 50 tests passed, 0 failed, including fail-closed QA deployment preflight coverage.
- `core.mjs` wires task tools and the MCP Events lifecycle. The Worker advertises `events` and task tools only when the relay URL and shared secret are configured.
- `worker.mjs` runs the persisted outbox on a one-minute Cron trigger. The Vercel relay is code-only and has not been deployed/configured; no live ChatGPT callback or Dot run has occurred.
- No production deployment, existing D1 migration, credential rotation, or merge has been performed.
- `validateCallbackUrl` is only a syntactic URL check. The separate Node relay adds DNS-pinned transport and must not be used until deployed with a strong HMAC secret and the Vercel protection-bypass secret.

## Acceptance test

Use synthetic data and three independent clients: Chat A, Chat B, and one Dot.

- A creates task A; B creates task B.
- Dot receives both tasks, claims them independently, and submits results in reverse order.
- A receives only result A in Chat A; B receives only result B in Chat B.
- Replaying a webhook or repeating a result submission does not duplicate work or messages.
- Expired/revoked subscriptions stop delivery; transient failures retry safely.
- A visible final response appears in each original chat without copy/paste or manual forwarding.

No production deployment, existing database migration, credential rotation, live subscription, or real business-data dispatch is authorized by this branch.

### Origin-chat isolation

A task's result subscription must prove that it originated from the chat that created the task. OAuth principals alone may be shared by multiple conversations, so they are not sufficient as the routing key.

- `create_task` returns a one-time 256-bit `originToken` alongside the task ID.
- OpenWayPoint stores the token hash in the encrypted task record.
- The `task.completed` and `task.failed` event filters require both `task_id` and `origin_token`.
- The first valid subscription binds the task to that exact subscription ID (which includes the callback URL). Other callback destinations cannot subscribe to the same task, even if they share the same OAuth principal.
- Dot's `get_task`, `claim_task`, and result submission responses never expose the origin token or its hash.
- The token is not included in event payloads. It is retained only in the originating chat's subscription arguments for refresh/unsubscribe.

This is a capability-based binding, not a reliance on the OAuth grant being unique per chat.
