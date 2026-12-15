# OpenWayPoint

**不再重新開始，讓工作持續向前。**

[English](README.md) · [先查帳號資格與安裝](INSTALL.zh-TW.md) · [公開測試版](https://github.com/BrianTseng178/OpenWayPoint/releases/tag/v0.1.0-alpha.2)

OpenWayPoint 是一個可自行部署的網頁看板，幫你接續在 ChatGPT 裡開始的工作。趁還記得，存下值得繼續的議題與下一步。等要繼續時，從看板找回原始對話，不必翻聊天紀錄，也不用重新交代背景。

我用 AI 是為了省時間，卻常花時間找舊對話，或把已經做過的思考再做一次。為了解決自己的問題，我開發了 OpenWayPoint。這是我的第一個開源專案。

**部署前先查：** 你的 ChatGPT 帳號能不能新增自訂 OAuth MCP 外掛，並讓它寫入？[先看繁中安裝前檢查](INSTALL.zh-TW.md)。如果只用網頁看板，不必連外掛。

![12 秒實際操作：貼上原串網址、列為待討論、看板定位並回到同一串](docs/media/workflow.gif)

## 從星期一中斷，到星期五接著做

**星期一：** 你和 ChatGPT 花了一小時討論新產品的定價。切換工作前，從瀏覽器網址列複製本串的私人網址，在請外掛「列為待討論」的同一則指令貼上它和下一步。

**星期五：** 到看板的**待討論**找出「新產品定價策略」。看一眼下一步，再點**接續已綁定對話**，回到星期一的原串。

> **ChatGPT 記錄 → OpenWayPoint 看板管理 → 回到原串接續。** 不會自動掃描聊天紀錄；實測只說「列為待討論」有存議題，但沒有存原串網址。要回原串，請把網址一併貼上並驗證。

![OpenWayPoint 的實際待討論頁面，使用虛構定價案例](docs/media/discussion-board.png)

<details>
<summary>查看待辦列表、下一步、回原串按鈕與版本歷史</summary>

![真實待辦列表，含不同的虛構工作](docs/media/task-board.png)

![議題詳情：下一步、接續已綁定對話、展開的 V1/V2 更新歷史](docs/media/topic-detail.png)

畫面取自實際操作，使用虛構資料，未顯示帳號畫面或私人網址。

</details>

## 怎麼開始？

配對後可以這樣說：「把這個列為待討論，標題是『新產品定價策略』。下一步：比較兩種定價。原始對話：[貼上本串網址]。」

1. **先部署自己的看板。** 準備 Node.js、Cloudflare Wrangler，以及有可用 D1 名額的 Cloudflare Workers 免費帳號。跟著[安裝指南](INSTALL.zh-TW.md)操作；目前沒有代管服務。
2. **帳號支援時再接 ChatGPT。** 用看板產生的一次性配對碼，連接可寫入的自訂 MCP 外掛。已在一個符合資格的 Plus 帳號實測，不是所有 Plus 都有同樣的連線權限。
3. **先存一筆測試議題。** 從看板打開它，確認能回到原串。沒有外掛時，仍可在網頁手動新增與管理。

## 目前能做什麼？

- 同一個看板管理待討論、待辦、本週聚焦及歷史紀錄。
- 保存下一步和更新紀錄，方便隔幾天接著做。
- 支援封存與復原。永久刪除須在擁有者解鎖的網頁輸入完整標題，ChatGPT 外掛不能執行。

## 哪裡不順，歡迎告訴我

我先做給自己用，也想知道你會拿它接續什麼工作。如果第一次用卡了，歡迎[開一筆 Issue](https://github.com/BrianTseng178/OpenWayPoint/issues/new)，用虛構案例描述你卡在哪一步。不要貼私人連結或金鑰；安全問題請走[私密通報](SECURITY.md)。

## 架構與限制

網頁用獨立的擁有者金鑰；ChatGPT 透過 HTTPS 與 OAuth／PKCE 授權。每次部署有自己的 Cloudflare Worker 和加密保存的 D1 工作區，不經由共用代管服務，也沒有專案自己的遙測端點。

本版是**單一擁有者公開測試版**，不要存客戶敏感資料或金鑰。不支援團隊共用，Claude 不列入首版支援。永久刪除不會清除舊匯出或 Cloudflare 的歷史快照。

[安裝與配對](INSTALL.zh-TW.md) · [發布說明](RELEASE-NOTES.md) · [維護指南](MAINTENANCE.md) · [隱私與資料保留](PRIVACY.md) · [安全與私密通報](SECURITY.md) · [MIT 授權](LICENSE) · [第三方圖示授權](LUCIDE-LICENSE)
