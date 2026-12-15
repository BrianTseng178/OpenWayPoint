# OpenWayPoint

**Stop starting over. Start moving forward.**

[繁體中文](README.zh-TW.md) · [Install](INSTALL.md) · [Public Alpha release](https://github.com/BrianTseng178/OpenWayPoint/releases/tag/v0.1.0-alpha.2)

OpenWayPoint is a self-hosted web board for picking up work you started in ChatGPT. Save a topic and its next step while the context is fresh. When you’re ready, find it on the board and return to the original conversation instead of searching your chat history or explaining it all again.

I built OpenWayPoint because I was using ChatGPT to save time, then spending that time finding old conversations and repeating decisions I’d already made. It's my first open-source project.

## From a paused conversation to your next step

**Monday:** You spend an hour discussing how to price a new product. Before you switch tasks, ask your connected OpenWayPoint plugin to save it as a discussion. Include the next step and the original ChatGPT conversation link when available.

**Friday:** Open **Discussions (待討論)** on your board and select **New product pricing strategy**. Review the next step, then click **Resume linked conversation (接續已綁定對話)** to return to Monday’s thread.

> **ChatGPT → save a topic → OpenWayPoint → resume the original conversation.** OpenWayPoint does not automatically scan your chat history. The return button requires a valid conversation link saved on the topic.

![Actual OpenWayPoint discussion board with the fictional pricing topic](docs/media/discussion-board.png)

<details>
<summary>See the topic details and the 12-second workflow demo</summary>

![Actual topic details with the next step and the Resume linked conversation button](docs/media/topic-detail.png)

![A real ChatGPT save confirmation, the OpenWayPoint discussion board, the resume button, and the original chat](docs/media/workflow.gif)

The demo uses fictional data. Account details and private URLs were removed. The current board uses Traditional Chinese.

</details>

## Try it

Example request after pairing: “Save this as a discussion called New product pricing strategy. Next step: compare the two models. Original conversation: [paste this chat’s private URL].” The current board interface is in Traditional Chinese.

1. **Deploy your own board.** Use Node.js, Cloudflare Wrangler, and a Cloudflare Workers Free account with an available D1 slot. Follow the [installation guide](INSTALL.md); there is no hosted signup.
2. **Connect ChatGPT if your account allows it.** Use the board’s one-time pairing code to connect a custom MCP plugin with write access. This was tested on one eligible Plus account; not every Plus account exposes those controls.
3. **Save a test topic.** Open it from your board and verify that its saved conversation link returns to the original chat. Without the plugin, you can still add and manage topics on the web board.

## What it does today

- Keeps discussions, tasks, weekly focus, and history in one place.
- Stores the next step and recorded updates so you can pick up where you left off.
- Archives and restores topics. Permanently deleting a topic requires the unlocked owner board and the exact title; the ChatGPT plugin cannot do it.

## Architecture and limits

The owner browser uses a separate key. ChatGPT connects through OAuth/PKCE over HTTPS. Each deployment runs its own Cloudflare Worker and encrypted D1 workspace; there is no shared hosted service or project telemetry endpoint.

This **single-owner Public Alpha** is not intended for sensitive customer records, credentials, or team workspaces. Claude is outside the supported scope. Deletion does not remove prior exports or Cloudflare snapshots.

[Install and pair](INSTALL.md) · [Release notes](RELEASE-NOTES.md) · [Privacy and retention](PRIVACY.md) · [Security and private reporting](SECURITY.md) · [MIT license](LICENSE) · [Third-party icon notices](LUCIDE-LICENSE)
