# Multi-chat Dot task routing (feature branch)

Status: architecture validation; not production-ready.

## User outcome

Any eligible ChatGPT conversation can delegate a task to the user's ChatGPT Dot. The Dot performs the work asynchronously. The completed result is delivered to the exact conversation that created the task. Multiple conversations may delegate concurrently without cross-delivery.

## Routing model

A task has an immutable `task_id`, an origin conversation subscription, a Dot worker subscription, and an owner identity.

1. The originating chat calls `create_task` with the task brief and asks ChatGPT to subscribe to `task.completed` filtered by that `task_id`.
2. The Dot has a persistent subscription to `task.created`. The event contains only a task ID and safe summary. The Dot calls `get_task` to retrieve the authoritative brief; this read tool is also a fallback for Dot runtimes that wake without exposing webhook payload data.
3. The Dot performs the task and calls `submit_result` with the same `task_id`, result, and evidence.
4. The server persists the result and emits `task.completed` only to the originating chat's matching subscription.
5. The originating chat receives the event and continues in that chat according to the user's subscription instruction.

The server must never broadcast a result to all chats or infer the origin from the latest activity. Every delivery is keyed by the exact task ID and a verified subscription identity.

## Required MCP surface

Tools:
- `create_task`: create an owner-scoped task with an idempotency key.
- `get_task`: return the authorized task brief and current state.
- `claim_task`: atomically claim a queued task, with lease expiry to prevent duplicate execution.
- `submit_result`: append a completion result once; repeated submissions with the same result are idempotent.
- `get_task_result`: retrieve the full result if the event payload is abbreviated.

Events:
- `task.created`: Dot-facing event, filterable by queue/worker identity.
- `task.completed`: origin-chat-facing event, filterable by task ID.
- Optional `task.failed`: origin-chat-facing terminal failure event.

## State and delivery requirements

- Persist subscriptions, callback URL, webhook secret, owner, event name, canonicalized filter arguments, expiry, verification state, and delivery attempts.
- Persist task origin, owner, state, timestamps, idempotency key, Dot claim lease, result reference, and immutable event IDs.
- Use compare-and-swap / transactional writes for task claiming and terminal state transitions.
- Verify callback challenges before activating subscriptions.
- Sign outbound callbacks with Standard Webhooks; preserve event IDs across retries and use a fresh timestamp/signature per attempt.
- Retry transient failures with bounded exponential backoff. Do not retry HTTP 410 or 413.
- Make subscription and task creation idempotent. Reject cross-owner task reads/writes and mismatched task/subscription filters.
- Keep event payloads small; provide read tools for full task and result content.
- Retain an auditable task state history, but do not log webhook secrets, private conversation URLs, or full sensitive prompts.

## Important platform caveat

OpenAI's MCP Events documentation says an event is delivered to the subscribed chat, which supports independent per-chat return routing. It also says Dots are eligible clients. However, recent public issue reports describe Dot-triggered runs that may not expose the webhook payload or may fail to produce a visible response even when callback delivery receives HTTP 200. Therefore:
- Dot must be instructed to call `get_task` by task ID rather than depend solely on event payload.
- A successful webhook HTTP 200 is not sufficient acceptance evidence.
- End-to-end acceptance requires observing the Dot claim and result submission, then observing a visible response in the exact originating chat.
- If the Dot event trigger itself does not run reliably in the target account, this design cannot guarantee automatic execution until the platform behavior is fixed or an alternative worker is authorized.

## Open technical gates before implementation

1. Confirm ChatGPT accepts the event catalog and `events/subscribe` lifecycle for both a Dot and two separate ordinary chats.
2. Confirm the exact callback hostname/address validation approach supported by Cloudflare Workers. Do not ship arbitrary callback fetching without SSRF protections, redirect blocking, and HTTPS enforcement.
3. Confirm durable scheduling/retry capability on the current Cloudflare deployment. A Worker request alone is not a durable background queue.
4. Confirm the current deployed OpenWayPoint instance can be upgraded safely without resetting its encrypted D1 vault or rotating its owner/data keys.

## Acceptance test

Use synthetic data and three independent clients: Chat A, Chat B, and one Dot.

- A creates task A; B creates task B.
- Dot receives both tasks, claims them independently, and submits results in reverse order.
- A receives only result A in Chat A; B receives only result B in Chat B.
- Replaying a webhook or repeating a result submission does not duplicate work or messages.
- Expired/revoked subscriptions stop delivery; transient failures retry safely.
- A final visible response appears in each original chat without copy/paste or manual forwarding.

No production deployment, existing database migration, credential rotation, or live subscription is authorized by this document.
