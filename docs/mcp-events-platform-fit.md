# Platform fit: MCP Events on OpenWayPoint

Research and implementation status: 2026-12-22.

## Confirmed from first-party documentation

### OpenAI MCP Events
- MCP Events is available in eligible ChatGPT web/desktop cloud conversations and with Dots.
- The MCP server advertises `events` in `initialize` capabilities and implements `events/list`, `events/subscribe`, and `events/unsubscribe` on the authenticated MCP endpoint.
- ChatGPT supplies its own webhook URL and a `whsec_` signing secret.
- The server must send a signed verification challenge and compare the echoed challenge before activating a subscription.
- Deliveries use Standard Webhooks headers. A 2xx response acknowledges receipt; ChatGPT processes the event asynchronously.
- Events are delivered to the subscribed conversation. This is the intended per-chat return-routing mechanism.

Source: https://developers.openai.com/plugins/build/mcp-events

### Cloudflare Queues
- Queues are available on Workers Free and Paid.
- Workers Free includes 10,000 queue operations per day and up to 10,000 queues per account.
- Free-plan message retention is 24 hours; paid plans allow configurable retention up to 14 days.
- Queues provide batching, retries, delays, and dead-letter queues.
- Queue messages are limited to 128 KB; use task IDs and small payloads, not full prompts/results.

Sources:
- https://developers.cloudflare.com/changelog/post/2026-02-04-queues-free-plan/
- https://developers.cloudflare.com/queues/platform/limits/
- https://developers.cloudflare.com/queues/configuration/dead-letter-queues/

### Cloudflare outbound transport limitation
- Workers provide outbound TCP sockets through `cloudflare:sockets`.
- TLS sockets verify the certificate against the hostname passed to `connect()`.
- The documented `startTls()` API does not support overriding the expected server hostname; connecting directly to a pre-resolved IP therefore does not provide the required way to preserve the callback hostname for TLS verification.
- A regular Worker `fetch()` after separately resolving and checking DNS does not pin that resolved IP for the actual connection, leaving a DNS rebinding / time-of-check-to-time-of-use gap.
- OpenAI's MCP Events guidance explicitly requires validating destination addresses at connection time, connecting to the validated address while preserving original hostname TLS verification, and refusing redirects.

Sources:
- https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/
- https://developers.openai.com/plugins/build/mcp-events

## Current implementation direction

Use Cloudflare Queues for durable task/event delivery and retry buffering. This fits the existing Cloudflare deployment and is available on Workers Free, subject to daily operation and 24-hour retention limits.

Use a separate Node.js HTTPS egress relay for callback delivery. The feature branch now includes:
- `relay/secure-webhook.mjs`: DNS lookup of all A/AAAA answers, rejection unless every address is public, a custom Node HTTPS lookup callback that pins the checked IPs for the socket connection, explicit TLS `servername` for the original callback hostname, no redirects, 10-second timeout, and an 8 KiB response cap.
- `api/mcp-events-egress.mjs`: a Vercel Node function that accepts only timestamped HMAC-authenticated requests from the OpenWayPoint Worker and forwards the signed callback.
- `relay/secure-webhook.test.mjs` and `api/mcp-events-egress.test.mjs`: unit tests for IP classification, DNS pinning, TLS hostname, challenge verification, and relay authentication.

The egress relay is code-only at this point. It has not been deployed, configured with a relay secret, or called by a live Worker. It is not yet wired into the MCP endpoint.

## Remaining implementation gates

1. Add the Cloudflare Queue producer/consumer bindings and dead-letter queue to the fresh-install configuration; provide a separate additive migration path for existing installs.
2. Deploy the Node relay to an isolated Vercel preview and configure a unique shared secret on both sides. Do not expose this secret in source control or logs.
3. Wire the Worker to authenticate and call only the fixed relay URL. The Worker must never forward a user-supplied arbitrary URL directly.
4. Implement task storage and task MCP tools: `create_task`, `get_task`, `claim_task`, `submit_result`, and `get_task_result`.
5. Implement `events/list`, `events/subscribe`, `events/unsubscribe`, persistent subscription storage, challenge verification, event queueing, and signed delivery.
6. Advertise `events: {}` in `initialize` only when the complete event lifecycle is available.
7. Test two ordinary chats and one Dot concurrently with synthetic tasks, reverse-order completions, duplicates, expiry, revocation, retries, and DLQ behavior.
8. Deploy only to an isolated test instance. Do not migrate the existing user instance or rotate keys until the test passes.

## Non-goals

- Do not use `app.message.created` as a presumed event name.
- Do not broadcast results to all conversations.
- Do not use a single shared Dot conversation as the result destination.
- Do not treat HTTP 2xx as proof that Dot executed or that ChatGPT visibly responded.


## Dot execution reliability gate

OpenAI's documentation confirms that MCP Events can be used in eligible Dots and that ChatGPT follows the user's configured instructions after receiving an event. This does not guarantee that every event will produce a visible reply or that a Dot will call the expected tools.

Recent community reports describe cases where callback verification and HTTP 2xx delivery succeeded but a Dot did not visibly run or reply. These are reports, not an official statement of platform behavior:
- https://community.openai.com/t/mcp-events-verified-subscription-and-webhook-http-200-but-dot-task-never-runs/1404198
- https://github.com/openai/codex/issues/55116

Therefore the acceptance gate must distinguish:
1. Callback delivery accepted (HTTP 2xx).
2. Dot event-triggered run actually started.
3. Dot retrieved the correct task and performed the requested work.
4. Dot submitted a result.
5. The original subscribed chat received and displayed the completion event.

Only steps 2–5 establish the intended user outcome. If Dot execution is unavailable or unreliable in the target account, do not represent MCP Events as a working background worker. Reconsider the execution mechanism while preserving per-chat result routing.

## Protocol details checked against current OpenAI guidance

- Event payload schemas describe the event's `data` object; application data belongs under `data`, not as arbitrary top-level fields.
- The top-level event envelope contains `eventId`, `name`, ISO-8601 `timestamp`, `data`, and `cursor`.
- The verification envelope is a protocol control payload: `{type: "verification", challenge: "..."}`.
- The `webhook-id` header must equal the event envelope's `eventId`.
- `events/unsubscribe` identifies the subscription by the original event name, arguments, and callback URL; it does not send the signing secret.
- A 2xx callback response acknowledges receipt only; ChatGPT processes the event asynchronously.

Source: https://developers.openai.com/plugins/build/mcp-events


## Isolated QA relay deployment

A Vercel preview deployment has been created for the egress function. It is protected by Vercel Deployment Protection; it is not a production alias.

- Preview endpoint: `https://owp-gate0-bf54ec2e6b-cy3y9vcq8-brian-b7ae.vercel.app/api/mcp-events-egress`
- Deployment state: READY.
- A Vercel Protection Bypass for Automation secret named `OpenWayPoint QA MCP event relay` has been created with `isEnvVar=true`.
- The relay API uses `EGRESS_RELAY_SECRET` when configured; for this isolated QA deployment it can fall back to Vercel's `VERCEL_AUTOMATION_BYPASS_SECRET` environment variable.
- The Worker client uses the same fallback and sends the bypass secret in `x-vercel-protection-bypass` plus an HMAC signature. This single-secret arrangement is only for isolated QA; production should use separate HMAC and bypass secrets.

One-time Worker configuration:
1. Open the Vercel project settings, go to Deployment Protection → Protection Bypass for Automation, and copy the secret with note `OpenWayPoint QA MCP event relay`.
2. In the local OpenWayPoint installation folder, run `node configure-event-relay.mjs`.
3. Confirm the exact Worker name only after verifying that the local `wrangler.json` targets the isolated QA instance (the script refuses to continue without this confirmation).
4. Accept the default isolated QA relay URL and paste the Vercel secret into Wrangler's interactive secret prompt.
5. The script stores the relay URL in the local Wrangler config, stores the secret only in Cloudflare Worker secrets, deploys the Worker, and waits for readiness.

The script does not print or write the secret to the repository or local config. This step changes only the selected Worker instance; it does not change production data or OAuth grants.
