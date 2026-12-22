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

The egress relay is deployed to a protected Vercel QA preview. The authenticated MCP endpoint, task tools, relay client, and scheduled outbox processor are integrated on the feature branch. The Worker is not yet configured to call the relay, and no live ChatGPT/Dot callback has been tested.

## Remaining implementation and deployment gates

1. The feature branch now includes task MCP tools, `events/list` / `subscribe` / `unsubscribe`, persistent subscription and task state in the existing encrypted D1 vault, callback challenge verification, a leased outbox, and scheduled retries.
2. The Node relay is deployed to a protected Vercel QA preview. The Worker still needs its one-time relay secret configuration.
3. Before any Worker deployment, `deployment-preflight.mjs` checks an explicit `ENVIRONMENT: 'qa'` marker, generated Worker identity, exact workers.dev endpoint, isolated D1 name/ID, absence of custom routes/domains, and expected Cron configuration.
4. Legacy installations without the explicit QA marker are classified as unknown and deployment is blocked. The preflight never silently upgrades an unknown installation to QA.
5. Run `node inspect-event-relay-target.mjs` to perform a read-only inspection. It reads only non-secret deployment metadata and never prints credentials.
6. After the target is proven to be isolated QA, run `node configure-event-relay.mjs` to configure the relay secret and deploy. No production deployment, migration, or key rotation is authorized by this workflow.
7. Test two independent chats and one Dot concurrently, including reverse-order completions, duplicates, expiry, revocation, retries, and visible replies. An HTTP 2xx is not sufficient.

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

Safe Worker configuration:
1. In the local OpenWayPoint installation folder, run `node inspect-event-relay-target.mjs`. This is read-only and prints only the Worker name, QA/unknown status, and reasons.
2. New installs created by the updated installer are marked `ENVIRONMENT: qa`. The preflight also checks that the Worker name, workers.dev origin, D1 database, routes/domains, and Cron trigger all match the isolated-install pattern.
3. Existing installations created before the QA marker was added are classified as `unknown`. The configuration script will refuse to deploy to them. Do not add the marker manually just to bypass this check.
4. Only if the diagnostic reports `safe: true`, run `node configure-event-relay.mjs`, accept the default isolated QA relay URL, and paste the Vercel Protection Bypass for Automation secret named `OpenWayPoint QA MCP event relay` when Wrangler prompts.
5. The configuration script re-runs the same preflight before any change, stores the secret only in Cloudflare Worker Secrets, deploys to the verified QA Worker, and waits for readiness.

The diagnostic never reads secret files, and the configuration script never writes secrets to source control or local config. The QA marker is generated by the installer; a legacy/unknown installation is not automatically promoted.
