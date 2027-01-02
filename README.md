<p align="center">
  <img src="public/brand/logo-120.png" width="96" alt="Pity Counts 吉祥物">
</p>

<h1 align="center">Pity Counts 抽卡分析</h1>

<p align="center">
  原神 · 崩壞：星穹鐵道 · 絕區零<br>
  <a href="https://www.pitycounts.app.dreamsworld.top/"><strong>開啟網站</strong></a> ·
  <a href="https://www.pitycounts.app.dreamsworld.top/import">匯入紀錄</a> ·
  <a href="https://www.pitycounts.app.dreamsworld.top/guide">常見問題</a> ·
  <a href="docs/DEPLOY.md">自行部署</a>
</p>

這個卡池已經墊了幾抽？上一次小保底有沒有歪？平均花幾抽才能拿到一個 UP？Pity Counts 會按遊戲、帳號和卡池整理你的抽卡紀錄，讓你從總覽一路查到每一抽。

支援繁體中文、簡體中文與英文。用手機或電腦開啟瀏覽器即可使用，分析這三款遊戲的紀錄無需註冊。

## 第一次使用

1. 開啟[匯入紀錄](https://www.pitycounts.app.dreamsworld.top/import)，選擇遊戲、伺服器和裝置。依頁面指引讀取遊戲內的抽卡紀錄連結，或選擇「從檔案匯入」。
2. 在「確認匯入」查看各卡池的新增筆數、日期範圍和四星、五星紀錄。核對帳號後再確認儲存，重複紀錄會自動合併。
3. 回到「總覽」查看保底進度、出金分佈、每月抽數和小保底勝率。點進卡池可查看歷史明細。
4. 在「匯出與轉移」保存一份檔案，或到[設定與備份](https://www.pitycounts.app.dreamsworld.top/settings)連結 Google 雲端硬碟。

> [!IMPORTANT]
> 抽卡紀錄連結含有臨時金鑰 `AuthKey`，約 24 小時後失效。請勿把完整連結貼到公開討論區、GitHub Issues 或截圖中。

### 從其他工具搬家

| 資料來源 | 可匯入的檔案 |
| --- | --- |
| UIGF 相容工具 | UIGF v2.2 至 v4.x 的 JSON 檔 |
| 星穹鐵道紀錄工具 | SRGF v1.0，或 Star Rail Station 的 `.xlsx`、`.csv`、`.json` |
| Paimon.moe | `.xlsx` 或 `paimon-moe-local-data.json`。如需保留集錄祈願，請選 JSON 備份 |
| Pity Counts | 本站匯出的 Excel 或 UIGF 檔案 |

匯出時可用 **UIGF v4** 保存單一或全部帳號，也可以將目前帳號匯出為 Excel。原神另支援舊版 UIGF v3.0，星穹鐵道另支援 SRGF v1.0。

### 製作社群分享圖

在「總覽」按 **生成分享圖**，選擇配色、角色立繪或自己的圖片。用「背景位置」的 **↑ ↓ ← →** 調整構圖，文字、統計和浮水印會留在原位。位置調整只對當前背景有效，切換角色、更換圖片或重新開啟分享視窗時會恢復預設位置。

你可以挑選最多 6 個高光時刻、切換要顯示的統計，並將 UID 遮罩或隱藏。完成後按「分享 / 下載」，從彈出的選單選擇「分享圖片」、「下載 PNG」或「複製圖片」。圖片尺寸為 **1080 × 1920**。

## 紀錄保存與隱私

- **本機紀錄**保存在目前瀏覽器的 IndexedDB。清除網站資料會刪除本機紀錄，換裝置或清除資料前請先備份。
- **連結匯入**由 Cloudflare Worker 轉送到指定的 HoYoverse 官方 API。Worker 不記錄或快取連結和回傳的抽卡明細。
- **Google 雲端備份**由瀏覽器直接讀寫你雲端硬碟中的應用程式專屬資料夾。備份不包含 AuthKey 連結。
- **全站匿名統計**預設關閉。自願參與後，網站會提交用於去重的 UID 雜湊值、各卡池抽數、出金分佈和小保底勝負次數。
- **[Dreamsworld 農場](https://www.pitycounts.app.dreamsworld.top/farm)** 是獨立功能。站方啟用後，玩家可透過 Discord 或 Google 登入查詢自己的農場紀錄。為限制查詢頻率，農場紀錄在 Cloudflare 邊緣最多快取 24 小時。

詳見[隱私權政策](https://www.pitycounts.app.dreamsworld.top/privacy)與[服務條款](https://www.pitycounts.app.dreamsworld.top/terms)。

## 本機開發

專案使用 **Node.js 22**、npm、Preact、TypeScript 和 Vite。請在專案根目錄執行以下指令。

```bash
npm ci
npm run build
npm run preview
```

開啟 `http://127.0.0.1:8788` 即可測試建置後的網站和本機 Cloudflare Worker。開發前端時，保留 Worker，再開一個終端機執行 `npm run dev`。Vite 支援熱更新，並將 `/api/*` 轉送到 8788。

| 指令 | 用途 |
| --- | --- |
| `npm run typecheck` | 檢查 TypeScript 型別 |
| `npm test` | 執行核心邏輯、匯入匯出、翻譯與 Worker API 測試 |
| `npm run test:watch` | 修改程式時自動重跑相關測試 |
| `npm run build` | 執行型別檢查並將正式版前端輸出至 `dist/` |

### 部署與更新

在 Cloudflare Workers Builds 連結 GitHub 儲存庫，將正式分支設為 `main`，建置命令設為 `npm run build`，部署命令設為 `npx wrangler deploy`。推送後可在該次提交的檢查結果中查看 **Workers Builds** 進度。

專案已附上三款遊戲的卡池與物品資料。[每日同步工作](.github/workflows/metadata.yml)會在資料有變動時更新 `public/metadata/`。未綁定 KV 時，Worker 會使用這份靜態資料。D1 匿名統計、Google 備份和農場登入可依需求另行設定。

[架構與資料流](docs/ARCHITECTURE.md) · [Cloudflare 部署教學](docs/DEPLOY.md) · [建置變數範例](.env.example)

## 致謝與授權

卡池排程與物品資料來自 [HoYo.Gacha](https://github.com/lgou2w/HoYo.Gacha)，授權詳見 [NOTICE](public/metadata/NOTICE.md)。感謝 [UIGF-org](https://uigf.org/) 制定交換格式、[Paimon.moe](https://paimon.moe/) 提供匯入流程與試算表格式參考，以及 [Dreamsworld](https://dreamsworld.top/) 提供吉祥物。角色立繪、圖示與卡池圖片來源列於[關於本站](https://www.pitycounts.app.dreamsworld.top/about)。

Pity Counts 是由 Axiang 製作的非官方玩家工具，與 HoYoverse 無官方合作關係。三款遊戲的圖片、美術素材與角色資料版權歸 HoYoverse 所有，僅供交流與學習，請勿用於未經授權的商業用途。
