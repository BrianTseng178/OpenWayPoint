# OpenWayPoint

**不再重新開始，讓工作持續向前。**

[English](README.md) · [安裝指南](INSTALL.md) · [公開測試版](https://github.com/BrianTseng178/OpenWayPoint/releases/tag/v0.1.0-alpha.2)

OpenWayPoint 是一個可自行部署的網頁看板，幫你接續在 ChatGPT 裡開始的工作。趁還記得，存下值得繼續的議題與下一步。等要繼續時，從看板找回原始對話，不必翻聊天紀錄，也不用重新交代背景。

我用 AI 是為了省時間，卻常花時間找舊對話，或把已經做過的思考再做一次。為了解決自己的問題，我開發了 OpenWayPoint。這是我的第一個開源專案。

## 從星期一中斷，到星期五接著做

**星期一：** 你和 ChatGPT 花了一小時討論新產品的定價。切換工作前，請已連接的 OpenWayPoint 外掛把它列為待討論，存下下一步和可用的原始對話連結。

**星期五：** 到看板的**待討論**找出「新產品定價策略」。看一眼下一步，再點**接續已綁定對話**，回到星期一的原串。

> **ChatGPT 記錄 → OpenWayPoint 看板管理 → 回到原串接續。** 不會自動掃描聊天紀錄；議題有儲存有效的原始連結，才能從看板回到原串。

![OpenWayPoint 的實際待討論頁面，使用虛構定價案例](docs/media/discussion-board.png)

<details>
<summary>查看議題詳情與 12 秒操作示範</summary>

![議題詳情：下一步行動與「接續已綁定對話」按鈕](docs/media/topic-detail.png)

![ChatGPT 確認記錄、開啟看板、點接續按鈕、回到同一對話](docs/media/workflow.gif)

示範來自實際操作，使用虛構資料；帳號畫面與私人網址都已移除。

</details>

## 怎麼開始？

配對後可以這樣說：「把這個列為待討論，標題是『新產品定價策略』。下一步：比較兩種定價。原始對話：[貼上本串網址]。」

1. **先部署自己的看板。** 準備 Node.js、Cloudflare Wrangler，以及有可用 D1 名額的 Cloudflare Workers 免費帳號。跟著[安裝指南](INSTALL.md)操作；目前沒有代管服務。
2. **帳號支援時再接 ChatGPT。** 用看板產生的一次性配對碼，連接可寫入的自訂 MCP 外掛。已在一個符合資格的 Plus 帳號實測，不是所有 Plus 都有同樣的連線權限。
3. **先存一筆測試議題。** 從看板打開它，確認能回到原串。沒有外掛時，仍可在網頁手動新增與管理。

## 目前能做什麼？

- 同一個看板管理待討論、待辦、本週聚焦及歷史紀錄。
- 保存下一步和更新紀錄，方便隔幾天接著做。
- 支援封存與復原。永久刪除須在擁有者解鎖的網頁輸入完整標題，ChatGPT 外掛不能執行。

## 架構與限制

網頁用獨立的擁有者金鑰；ChatGPT 透過 HTTPS 與 OAuth／PKCE 授權。每次部署有自己的 Cloudflare Worker 和加密保存的 D1 工作區，不經由共用代管服務，也沒有專案自己的遙測端點。

本版是**單一擁有者公開測試版**，不要存客戶敏感資料或金鑰。不支援團隊共用，Claude 不列入首版支援。永久刪除不會清除舊匯出或 Cloudflare 的歷史快照。

[安裝與配對](INSTALL.md) · [發布說明](RELEASE-NOTES.md) · [隱私與資料保留](PRIVACY.md) · [安全與私密通報](SECURITY.md) · [MIT 授權](LICENSE) · [第三方圖示授權](LUCIDE-LICENSE)
