# 安裝 OpenWayPoint，接續第一筆議題

[English](INSTALL.md) · [產品介紹](README.zh-TW.md) · [正式發布包 v0.1.0-alpha.2](https://github.com/BrianTseng178/OpenWayPoint/releases/tag/v0.1.0-alpha.2)

這是單人、自行部署的公開測試版。你會在自己的 Cloudflare 帳號建立私人看板，連接 ChatGPT，最後確認**從看板能回到當初討論的那一串對話**。

## 1. 先看你的 ChatGPT 能不能用

先別裝軟體。在要使用的帳號、工作區開啟 **ChatGPT 網頁版 → Plugins（外掛）→ ＋ → Add custom MCP server（新增自訂 MCP 伺服器）**。如果是舊版介面，可先看工作區是否有 **Settings（設定）→ Apps（應用程式）→ Create（建立）**。先不要建立。

- **找不到入口，或只允許搜尋、讀取？** 若你需要 ChatGPT 寫入議題，請先停在這裡。一般 App 可用不代表能寫入。若只想手動記錄，可繼續安裝網頁看板。
- **能連接自己的 HTTPS 伺服器、選 OAuth 並使用寫入動作嗎？** 檢查工作區權限。若已有可信任的自訂外掛，可查看是否有寫入動作，不必真的執行。權限不明先向管理員確認。
- **看得到表單只代表通過初篩。** 本專案曾用一個具備權限的 Plus 帳號完成讀寫；[OpenAI 官方文件](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)列出完整自訂 MCP 支援的方案為 Business、Enterprise/Edu，不能保證每個 Plus 帳號都能用。必須完成第 4–5 步的實際配對、寫入與獨立讀回，才能確認你的環境可用。請勿為本指南付費升級。

<details>
<summary>查看 ChatGPT 自訂 MCP 的實際表單</summary>

![選擇 OAuth 的空白自訂 MCP 表單，沒有顯示任何帳號資訊](docs/media/chatgpt-mcp-form.png)

</details>

## 2. 下載並核對正式發布包

以下以 **macOS「終端機」** 為例。同一個視窗內依序貼上各段指令，出錯就停。Linux 若沒有 `shasum`，可改用 `sha256sum -c SHA256SUMS`。不要在既有部署資料夾操作。

1. 從 [Node.js 官網](https://nodejs.org/en/download)選電腦適用的安裝程式，安裝 **Node.js 24 LTS** 最新修補版，內含 npm。重開終端機，下面兩行應分別顯示 `v24.x.x` 和 npm 版本。

```sh
node --version
npm --version
```

2. 建立私人資料夾。若資料夾已存在，**先停下**，確認是否已安裝過。

```sh
umask 077
mkdir "$HOME/openwaypoint-alpha2" && cd "$HOME/openwaypoint-alpha2"
```

3. 使用 [Release 的 Assets](https://github.com/BrianTseng178/OpenWayPoint/releases/tag/v0.1.0-alpha.2) 裡指定的 ZIP 和 SHA256SUMS，不選 GitHub 自動產生的 Source code。以下指令會直接下載並核對：

```sh
release="https://github.com/BrianTseng178/OpenWayPoint/releases/download/v0.1.0-alpha.2"
zip="OpenWayPoint-v0.1.0-alpha.2.zip"
curl -fL "$release/$zip" -o "$zip" &&
curl -fL "$release/SHA256SUMS" -o SHA256SUMS &&
shasum -a 256 -c SHA256SUMS
```

ZIP 顯示 **OK** 才繼續。預期的 SHA-256 為 `88b83011be00d7305bb20b29b9647cea4692c719e9ab3ed3db0f1ce56486802a`。不一致就**不要解壓或執行**。

```sh
unzip OpenWayPoint-v0.1.0-alpha.2.zip &&
cd OpenWayPoint-RC2-V24 &&
ls install.mjs
```

4. 將 Cloudflare 的部署工具 [Wrangler](https://developers.cloudflare.com/workers/wrangler/install-and-update/) 裝到獨立的本機資料夾。應看到 **4.96.0**。這裡使用安裝程式支援的工具路徑，不必全域安裝或使用管理員權限。

```sh
mkdir ../cli &&
npm install --prefix ../cli --no-fund --no-audit wrangler@4.96.0 &&
export OPENWAYPOINT_WRANGLER="$(cd ../cli && pwd)/node_modules/.bin/wrangler"
"$OPENWAYPOINT_WRANGLER" --version
```

## 3. 建立自己的看板

登入 [Cloudflare 後台](https://dash.cloudflare.com/)，確認使用 **Workers Free**、有空的 **D1** 資料庫名額，並且在 Workers & Pages 已啟用 **workers.dev** 子網域。帳號須能建立 Worker 與 D1；若要求付款就停下。

```sh
"$OPENWAYPOINT_WRANGLER" login
"$OPENWAYPOINT_WRANGLER" whoami
```

在瀏覽器登入，核對終端機列出的帳號。若有多個帳號，請先在自己的終端機設定 `export CLOUDFLARE_ACCOUNT_ID='YOUR_ACCOUNT_ID'`，把引號內文字換成正確帳號 ID。請勿分享含帳號資訊的終端機截圖。

```sh
node install.mjs --workers-free
```

確認帳號及方案後才輸入 **FREE**。這會建立**一個新 Worker 與一個新 D1 資料庫**。若 Wrangler 要求初始化，只確認 `New resources` 所列的新資料庫。等終端機顯示兩個網址：

| 輸出 | 用途 |
| --- | --- |
| **Board** | 在瀏覽器開啟，存成私人書籤。 |
| **MCP** | 配對時填入 ChatGPT，要完整保留結尾的 `/mcp`。 |

macOS 可用下列指令複製**擁有者金鑰**，畫面不會顯示內容：

```sh
pbcopy < .local/owner.txt
```

只把金鑰貼到自己的 **Board** 網址，按 **解鎖**。另存至私人密碼管理器，用完清除剪貼簿。不要貼到 ChatGPT。請妥善保管 `.local/` 與 `wrangler.json`。重新整理或關閉看板分頁會上鎖。只用網頁看板就跳過第 4 步。點 **＋新增** 並儲存，打開該筆後點 **編輯工作狀態／內容**，填寫必填欄位與下一步。想在不使用外掛的情況下接回 ChatGPT，也可把已核實的私人連結貼入 **原始 ChatGPT 對話網址（可稍後補）**；儲存後點 **接續已綁定對話**，確認回到同一串。

## 4. 配對 ChatGPT

1. 回到 ChatGPT 網頁版 **Plugins → ＋ → Add custom MCP server**，名稱填 **OpenWayPoint**，貼上 **MCP** 網址，選 **OAuth**。閱讀風險提示，確認是自己的伺服器後選 **Create as a plugin**。若出現 **Connect**，選擇連線。實際名稱可能因帳號而異。
2. 在已解鎖的看板選 **連線與備份 → 取得 ChatGPT 配對碼**，確認「重新配對」。**發新碼會撤銷這個看板原有的 ChatGPT 授權**。複製一次性配對碼，效期 15 分鐘。
3. 核對「授權工作連線」頁面的主機名稱與 Board 相同。輸入**配對碼**，不是擁有者金鑰或帳號密碼。按 **允許連線**，回 ChatGPT 完成授權。
4. 核對工具清單：`save_topic`、`find_topic`、`update_topic` 和 `change_topic_state`。這些工具可讀取及變更你的議題，但不能永久刪除。

![看板的「取得 ChatGPT 配對碼」入口，沒有顯示任何配對碼](docs/media/pairing-confirm.png)

## 5. 記下第一筆議題，再回到同一串對話

1. 在 ChatGPT 網頁版開一串會保留紀錄的一般對話，選取自己的 **OpenWayPoint** 外掛。先問：「假設有一款筆記 App，該先測試一次付費還是訂閱制？」
2. 等對話有獨立網址後，從**瀏覽器網址列**複製私人網址（`https://chatgpt.com/c/…`）。請勿建立公開分享連結。實測只說「這個先列為待討論」會建檔，**但該次沒有存到原串網址**。選取已配對的 **OpenWayPoint** 外掛（必要時輸入 `@` 選取），把下面方括號換成剛複製的網址再送出：

> 請用 OpenWayPoint 把這個列為待討論。標題：筆記 App 定價；領域：工作；類型：discussion；背景：一款虛構的筆記 App 正在比較一次付費與訂閱制；下一步：比較兩種定價對首次付費的影響。source 請填入 [貼上這串私人對話的網址]。只用 save_topic 新增一次，再以 find_topic 按 ID 讀回，回報標題、下一步和來源。

3. 若要求確認寫入，先核對內容。重開或重新整理看板，必要時再次解鎖。選 **待討論 → 筆記 App 定價**，核對只有一筆，且下一步正確。
4. 點 **接續已綁定對話** 或 **接續原對話**。在同一個 ChatGPT 帳號應能看見**相同的第一則訊息及網址**。這個按鈕只會開啟對話，不會自動發言。僅看到 ChatGPT 回覆「已儲存」不算通過。

## 常見問題

| 狀況 | 處理方式 |
| --- | --- |
| 找不到 `node`、`npm` 或 Wrangler | 裝好 Node 後重開終端機。若第 2 步之後換了視窗，用 `cd "$HOME/openwaypoint-alpha2/OpenWayPoint-RC2-V24"` 回到資料夾，重貼上方 `export OPENWAYPOINT_WRANGLER=…` 那行。 |
| 安裝程式拒絕現有資料夾，或部署檢查失敗 | 不要再裝第二份。核對現有 Worker、資料庫名稱和 `wrangler.json`。網域生效可能需要時間，詳見[維護文件](MAINTENANCE.md)。 |
| 配對過期或只能讀取 | 核對 `/mcp` 完整網址、帳號寫入權限。過期請發新碼重連；新碼無法解除帳號限制。 |
| 找不到議題或標題重複 | 核對選取的外掛，用 `find_topic` 搜尋原紀錄並清除看板篩選，不要重建。 |
| 沒有返回按鈕 | 原議題選 **編輯工作狀態／內容 → 原始 ChatGPT 對話網址（可稍後補）**，貼入私人網址並補齊必要欄位，再按 **儲存**。綁定前核實網址，已綁定的原始網址不能在編輯器改成另一串。連結不能復原已刪除的對話或授予存取權。 |

**解除連線：** 看板選 **連線與備份 → 撤銷 ChatGPT 連線**，再從 ChatGPT 移除外掛。議題會留在看板。

[隱私與資料保留](PRIVACY.md) · [安全通報](SECURITY.md) · [維護文件](MAINTENANCE.md) · [MIT 授權](LICENSE)
