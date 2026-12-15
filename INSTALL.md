# Your first OpenWayPoint topic

[繁體中文](INSTALL.zh-TW.md) · [Overview](README.md) · [Release v0.1.0-alpha.2](https://github.com/BrianTseng178/OpenWayPoint/releases/tag/v0.1.0-alpha.2)

This is a self-hosted, single-owner alpha. You'll set up a private board on your own Cloudflare account, connect ChatGPT and check that **one saved topic takes you back to the conversation where it began**. Board labels are in Traditional Chinese.

## 1. Check ChatGPT before you install anything

On **ChatGPT web** in the account and workspace you intend to use, open **Plugins → + → Add custom MCP server**. On the legacy interface, check **Settings → Apps → Create** if available in your workspace. Stop before creating anything.

- **No custom server option, or only search/read access?** Stop here if you need ChatGPT to save topics. Ordinary app access is not enough. You can still choose to install just the web board and enter topics manually.
- **Can you connect your own HTTPS server with OAuth and use write actions?** Check your workspace permissions. If you already have a trusted custom app, check whether it offers a write action; don't run it to check. If policy is unclear, confirm with your admin first.
- **Seeing the form is only a preliminary check.** One eligible Plus account passed this project's read/write test. [OpenAI's documentation](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) lists full custom MCP support for Business and Enterprise/Edu, not a guarantee for every Plus user. Only a successful connection, save and independent readback in steps 4–5 confirm your setup. Don't buy an upgrade for this guide.

<details>
<summary>See the actual ChatGPT custom MCP form</summary>

![The empty custom MCP form with OAuth selected and no account information](docs/media/chatgpt-mcp-form.png)

</details>

## 2. Get the verified release

These commands are for **macOS Terminal**. Use one window, one block at a time. If anything fails, stop. On Linux use `sha256sum -c SHA256SUMS` if `shasum` isn't installed. Do not use an existing deployment folder.

1. Install the latest **Node.js 24 LTS** patch from [Node.js](https://nodejs.org/en/download) using the installer for your computer; npm comes with it. Reopen Terminal and verify you see `v24.x.x` and an npm version.

```sh
node --version
npm --version
```

2. Create a private folder. If it already exists, **stop** and check for an earlier installation.

```sh
umask 077
mkdir "$HOME/openwaypoint-alpha2" && cd "$HOME/openwaypoint-alpha2"
```

3. Download the **named ZIP and SHA256SUMS** under [Release assets](https://github.com/BrianTseng178/OpenWayPoint/releases/tag/v0.1.0-alpha.2), not GitHub's auto-generated “Source code”. The following block downloads and checks both for you:

```sh
release="https://github.com/BrianTseng178/OpenWayPoint/releases/download/v0.1.0-alpha.2"
zip="OpenWayPoint-v0.1.0-alpha.2.zip"
curl -fL "$release/$zip" -o "$zip" &&
curl -fL "$release/SHA256SUMS" -o SHA256SUMS &&
shasum -a 256 -c SHA256SUMS
```

Continue only if the ZIP reports **OK**. The expected SHA-256 is `88b83011be00d7305bb20b29b9647cea4692c719e9ab3ed3db0f1ce56486802a`. A mismatch means **do not extract or run it**.

```sh
unzip OpenWayPoint-v0.1.0-alpha.2.zip &&
cd OpenWayPoint-RC2-V24 &&
ls install.mjs
```

4. Install [Wrangler](https://developers.cloudflare.com/workers/wrangler/install-and-update/), Cloudflare's deployment tool, in a separate local folder. Expect **4.96.0**. This uses the installer's supported CLI path; no global installation or administrator access is needed.

```sh
mkdir ../cli &&
npm install --prefix ../cli --no-fund --no-audit wrangler@4.96.0 &&
export OPENWAYPOINT_WRANGLER="$(cd ../cli && pwd)/node_modules/.bin/wrangler"
"$OPENWAYPOINT_WRANGLER" --version
```

## 3. Create your board

In your [Cloudflare dashboard](https://dash.cloudflare.com/), confirm **Workers Free**, an available **D1** database slot and an active **workers.dev** subdomain under Workers & Pages. If asked to pay, stop. Use an account where you can create a Worker and a D1 database.

```sh
"$OPENWAYPOINT_WRANGLER" login
"$OPENWAYPOINT_WRANGLER" whoami
```

Sign in through the browser and verify the account shown in Terminal. If you have several accounts, set `export CLOUDFLARE_ACCOUNT_ID='YOUR_ACCOUNT_ID'` with the correct ID privately before continuing. Never share terminal screenshots containing account details.

```sh
node install.mjs --workers-free
```

Type **FREE** only after checking the account and plan. This creates **one new Worker and one new D1 database**. If Wrangler asks to initialize a database, confirm only the new name printed under `New resources`. Wait for two addresses:

| Output | Where it goes |
| --- | --- |
| **Board** | Open this in your browser. Bookmark it privately. |
| **MCP** | Enter this exact HTTPS URL ending in `/mcp` in ChatGPT. |

On macOS, copy the **owner key** without printing it:

```sh
pbcopy < .local/owner.txt
```

Paste it only into your **Board** address → **解鎖** (Unlock), and save a copy in a private password manager. Clear your clipboard afterwards. Never put it in ChatGPT. Keep `.local/` and `wrangler.json` private. Reloading or closing the board tab locks it. For **board-only** use, skip step 4. Choose **＋新增**, save a topic, then open it and choose **編輯工作狀態／內容**. Fill the required fields and the next step. To connect it to a chat without the plugin, also paste its verified private URL into **原始 ChatGPT 對話網址（可稍後補）**. Save, then click **接續已綁定對話** and verify the same chat opens.

## 4. Pair ChatGPT

1. In ChatGPT web, return to **Plugins → + → Add custom MCP server**. Name it **OpenWayPoint**, paste the **MCP** address, choose **OAuth**, review the risk notice and choose **Create as a plugin** only for your own server. Choose **Connect** if prompted. Labels may vary by account.
2. In the unlocked board, open **連線與備份 → 取得 ChatGPT 配對碼** (Connections & backups → Get pairing code). Confirm **重新配對**. **Issuing a code revokes any previous ChatGPT connection** to this board. Copy the new single-use code within 15 minutes.
3. Verify the **授權工作連線** (Authorize) page has the same hostname as your Board. Enter the **pairing code**, not your owner key or account password. Click **允許連線** and finish consent in ChatGPT.
4. Review the tools. Expect `save_topic`, `find_topic`, `update_topic` and `change_topic_state`. These allow reading and modifying your topics, but not permanent deletion.

![The real board menu: Get ChatGPT pairing code, with no code shown](docs/media/pairing-confirm.png)

## 5. Save one topic and return to this exact chat

1. Start a regular, saved conversation in ChatGPT web. Send a first message, for example: *“For a fictional notebook app, should we test a one-time purchase or a subscription?”*
2. Once the chat has its own address, copy the **private address from the browser bar** (`https://chatgpt.com/c/…`). Do not create a public Share link. In our live test, asking only “save this for discussion” created the record **without** its URL. Select your connected **OpenWayPoint** plugin (type `@` and choose it if needed), then paste the URL into the prompt below:

> Use OpenWayPoint to save this for discussion. Title: Notebook pricing. Area: Work. Kind: discussion. Context: A fictional notebook app is considering a one-time purchase or a subscription. Next: Compare how each affects the first purchase. Set source to [paste this chat's private URL here]. Use save_topic once, then find_topic by ID and report the saved title, next step and source.

3. Review any write prompt. On the board, reopen or refresh and unlock if necessary. Select **待討論** (Discussions) → **Notebook pricing**. Check there is **one** matching record and its next step is correct.
4. Click **接續已綁定對話** or **接續原對話**. You should see the **same original message and address** while signed in to the same ChatGPT account. This opens the chat; it does not send a new message. A “saved” chat reply alone is not a pass.

## If something goes wrong

| Symptom | What to do |
| --- | --- |
| `node`, `npm` or Wrangler not found | Reopen Terminal after installing Node. If you closed the window after step 2, return to `cd "$HOME/openwaypoint-alpha2/OpenWayPoint-RC2-V24"` and repeat just the `export OPENWAYPOINT_WRANGLER=…` line. |
| Installer refuses the folder, or deployment readiness fails | Do not start a second install. Check the existing Worker and database names against `wrangler.json`. DNS activation may take time; see [recovery](MAINTENANCE.md). |
| Pairing expired or read-only | Check the exact `/mcp` URL and write permissions. If the code is expired, issue a new one and reconnect. A fresh code cannot override account restrictions. |
| Topic missing or title taken | Check the selected plugin, search the existing topic with `find_topic` and clear board filters before retrying. Do not save a second copy. |
| No return link | On that same topic choose **編輯工作狀態／內容** → **原始 ChatGPT 對話網址（可稍後補）**. Paste the verified private URL, complete any required context fields and **儲存**. Verify before binding; a bound original cannot be replaced in the editor. A link cannot restore a deleted chat or grant access. |

**Disconnect:** on the board choose **連線與備份 → 撤銷 ChatGPT 連線**, then remove the plugin in ChatGPT. Topics remain on the board.

[Privacy & retention](PRIVACY.md) · [Security](SECURITY.md) · [Maintenance](MAINTENANCE.md) · [MIT license](LICENSE)
