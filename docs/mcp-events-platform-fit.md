# Platform fit: MCP Events on OpenWayPoint

Research date: 2026-12-22.

## Confirmed from first-party documentation

### OpenAI MCP Events
- MCP Events is available in eligible ChatGPT web/desktop cloud conversations and with Dots.
- The MCP server advertises `events` in `initialize` capabilities and implements `events/list`, `events/subscribe`, and `events/unsubscribe` on the authenticated MCP endpoint.
- ChatGPT supplies a webhook URL and a `whsec_` signing secret.
- The server must send a signed verification challenge and compare the echoed challenge before activating a subscription.
- Deliveries use Standard Webhooks headers and are processed asynchronously by ChatGPT after a 2xx receipt.
- Events are delivered to the subscribed conversation; this is the mechanism needed for per-chat return routing.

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
- The documented `startTls()` API does not support `expectedServerHostname`; therefore connecting to a pre-resolved IP does not provide the documented way to preserve the callback hostname for TLS verification.
- A regular `fetch()` to a hostname after separately resolving and checking DNS does not pin that resolved IP for the actual connection, leaving a DNS rebinding / time-of-check-to-time-of-use gap.
- OpenAI's MCP Events guidance explicitly requires validating destination addresses at connection time, connecting to the validated address while preserving original hostname TLS verification, and refusing redirects.

Sources:
- https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/
- https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/#opportunistic-tls-starttls
- https://developers.openai.com/plugins/build/mcp-events

## Decision

Use Cloudflare Queues for durable task/event delivery and retry buffering. This fits the existing Cloudflare deployment and is available on the user's current Workers Free setup, subject to daily operation and 24-hour retention limits.

Do not implement arbitrary callback delivery using an unrestricted Worker `fetch()`. The current Worker runtime does not expose the documented DNS-pinned HTTPS transport required by OpenAI's guidance.

Before wiring `events/subscribe`, select and validate a safe outbound transport. Candidate paths:
1. A small Node.js egress service with a custom DNS lookup / pinned-IP HTTPS agent and TLS SNI preserved, called only by the Worker through authenticated service-to-service requests.
2. A trusted, fixed callback-domain allowlist only if OpenAI confirms the exact callback hostnames and the security review accepts that constrained policy. Do not guess callback domains or silently weaken the requirement.

The egress service must not accept arbitrary caller-supplied destinations from unauthenticated users. It should receive only owner-authorized subscription records, enforce HTTPS and public-IP checks, pin the validated address for each connection, reject redirects, cap body/response size and timeout, and sign requests using per-subscription secrets.

## Implementation sequence

1. Complete and test MCP Events protocol primitives (current branch).
2. Add the task model and task MCP tools, with per-task idempotency and owner checks.
3. Add Cloudflare Queue producer/consumer bindings and a dead-letter queue to fresh-install configuration; provide a separate additive migration path for existing installs.
4. Implement the secure egress transport and callback challenge verification.
5. Wire `events/list`, `events/subscribe`, `events/unsubscribe` and initialize capability advertisement.
6. Test two ordinary chats and one Dot concurrently with synthetic tasks, reverse-order completions, duplicates, expiry, revocation, and retry/DLQ behavior.
7. Deploy only to an isolated test instance. Do not migrate the existing user instance or rotate keys until the test passes.

## Non-goals

- Do not use `app.message.created` as a presumed event name.
- Do not broadcast results to all conversations.
- Do not use a single shared Dot conversation as the result destination.
- Do not treat HTTP 2xx as proof that Dot executed or that ChatGPT visibly responded.
