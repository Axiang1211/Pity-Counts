# 部署教學（Cloudflare Pages）

程式碼已經全部設定好，**不需要修改任何檔案、不需要安裝任何工具**。你只要在 Cloudflare 後台做下面兩件事。

網址規劃：

| 網址 | 行為 |
|---|---|
| `https://www.pitycounts.app.dreamsworld.top` | 正式網站 |
| `https://pitycounts.app.dreamsworld.top` | 自動 301 跳轉到 www（保留路徑與參數，由 `functions/_middleware.ts` 處理） |
| `https://<專案>.pages.dev` | Cloudflare 預設網址，可用來測試，不會跳轉 |

---

## 步驟一：建立 Pages 應用程式（約 3 分鐘）

1. 登入 Cloudflare → 左側 **Workers & Pages** → **建立應用程式（Create application）**。
2. ⚠️ 切換到 **Pages** 分頁（不是 Workers），選 **匯入現有的 Git 存放庫（Import an existing Git repository / Connect to Git）**。
3. 連結 GitHub，選擇存放庫 **`Axiang1211/Pity-Counts`** → **開始設定（Begin setup）**。
4. 依下表填寫，其餘保持預設：

   | 欄位 | 填入 |
   |---|---|
   | 專案名稱 Project name | `pity-counts`（可自訂） |
   | 生產分支 Production branch | 存放庫的預設分支（目前是 `claude/nice-hopper-ie5xns`；日後改名為 `main` 時這裡也要跟著改） |
   | 架構預設 Framework preset | `None` |
   | 建置命令 Build command | `npm run build` |
   | 建置輸出目錄 Build output directory | `dist` |

   Node 版本由存放庫裡的 `.nvmrc`（22）自動決定，不必設定環境變數。

5. 按 **儲存並部署（Save and Deploy）**，等 2–3 分鐘出現 *Success*，先用它給的 `*.pages.dev` 網址確認網站能開。

## 步驟二：綁定網域（約 5 分鐘＋憑證簽發時間）

前提：`dreamsworld.top` 已經在同一個 Cloudflare 帳號裡（DNS 由 Cloudflare 管理）。

1. 進入剛建立的 Pages 專案 → **自訂網域（Custom domains）** → **設定自訂網域（Set up a custom domain）**。
2. 輸入 `www.pitycounts.app.dreamsworld.top` → 繼續 → **啟用網域（Activate domain）**。Cloudflare 會自動建立 DNS 的 CNAME 記錄。
3. 再按一次 **設定自訂網域**，輸入 `pitycounts.app.dreamsworld.top` → 啟用。
   （這個不帶 www 的網域也必須加進同一個 Pages 專案，跳轉程式才收得到請求。）
4. 等兩個網域的狀態都變成 **作用中（Active）**，通常幾分鐘，最長可能 24 小時。

注意事項：

- **不要**事先在 DNS 頁面手動新增這兩個名稱的記錄；若已經有同名記錄，請先刪除，再讓 Pages 自動建立。
- 這兩個網址是多層子網域（`www.pitycounts.app.…`），Cloudflare 免費的通用憑證只涵蓋一層。不過 Pages 的自訂網域會為每個網址**個別簽發憑證**，所以不需要購買進階憑證（Advanced Certificate Manager）。如果狀態一直卡在憑證驗證，請確認上一點的 DNS 記錄是由 Pages 建立的。

完成後，打開 `https://pitycounts.app.dreamsworld.top`，應該會自動跳到 `https://www.pitycounts.app.dreamsworld.top`。

---

## 之後的維護（自動）

- **更新程式**：推送到生產分支就會自動重新部署。
- **卡池元數據**：GitHub Action「Sync game metadata」每天檢查上游。有新卡池時會自動 commit，Pages 隨即自動重新部署。不需要任何金鑰。
  - 第一次使用請到 GitHub 存放庫 → **Settings → Actions → General → Workflow permissions**，選 **Read and write permissions**，讓它有權限 commit。

---

## 選用功能（不設定也能正常使用，網站會自動隱藏相關功能）

### A. 全站匿名統計（Cloudflare D1）

1. Cloudflare 左側 **儲存與資料庫（Storage & Databases）→ D1 SQL Database → 建立（Create）**，名稱填 `pity-counts-stats`。
2. 回到 Pages 專案 → **設定（Settings）→ 繫結（Bindings）→ 新增（Add）→ D1 資料庫**：
   變數名稱 **`STATS_DB`**，資料庫選 `pity-counts-stats` → 儲存。
3. **部署（Deployments）** → 最新一筆 → **重試部署（Retry deployment）**。

資料表與雜湊用的金鑰（pepper）會在第一次使用時自動建立，不必執行任何 SQL 或設定密鑰。
設定頁的「參與全站匿名統計」開關，以及總覽頁的「全站統計比較」，會在綁定成功後自動出現。

### B. Google 雲端硬碟加密備份

1. [Google Cloud Console](https://console.cloud.google.com/) → 建立專案 → **API 和服務 → 程式庫**，啟用 **Google Drive API**。
2. **OAuth 同意畫面**：使用者類型選「外部」，填寫應用名稱與聯絡信箱；範圍加入 `.../auth/drive.appdata`（非敏感範圍）；發布狀態改為「正式版」。
3. **憑證 → 建立憑證 → OAuth 用戶端 ID**：類型選「網頁應用程式」；**已授權的 JavaScript 來源**填 `https://www.pitycounts.app.dreamsworld.top`。
4. 複製用戶端 ID（`xxxx.apps.googleusercontent.com`）→ Pages 專案 → **設定 → 變數和密碼（Variables and Secrets）** → 新增純文字變數 **`VITE_GOOGLE_CLIENT_ID`** → 儲存，然後重試部署（這是建置時變數，必須重新部署才會生效）。

### C. 元數據即時熱更新（Cloudflare KV）

沒有 KV 時，元數據會透過「commit → 自動重新部署」更新，大約幾分鐘就會生效。若希望完全不經過部署：

1. **儲存與資料庫 → KV → 建立命名空間**，名稱 `pity-counts-metadata`，記下 ID。
2. Pages 專案 → 設定 → 繫結 → 新增 **KV 命名空間**，變數名稱 **`METADATA`**。
3. GitHub 存放庫 → Settings → Secrets and variables → Actions，新增：
   `CLOUDFLARE_API_TOKEN`（權限：Workers KV Storage 編輯）、`CLOUDFLARE_ACCOUNT_ID`、`METADATA_KV_ID`。

### D. 其他變數（Pages → 設定 → 變數和密碼）

| 變數 | 用途 |
|---|---|
| `VITE_PROMO_ENABLED=true`、`VITE_PROMO_URL=https://…` | 開啟 Dream's World 周邊推薦版位 |
| `VITE_SITE_URL` | 分享圖上印的網址（預設 `www.pitycounts.app.dreamsworld.top`） |
| `VITE_STATS_ENABLED=false` | 強制隱藏匿名統計 |
| `ALLOWED_ORIGINS` | 允許其他網域呼叫 `/api/*`（例如日後的 Discord 機器人後台），以逗號分隔 |

`VITE_` 開頭的變數都是建置時變數，修改後需要重試部署。
