# 部署教學（Cloudflare Workers）

程式碼已經全部設定好（`wrangler.jsonc`、`worker/index.ts`），**不需要修改任何檔案，也不用安裝任何工具**。

| 網址 | 行為 |
|---|---|
| `https://www.pitycounts.app.dreamsworld.top` | 正式網站 |
| `https://pitycounts.app.dreamsworld.top` | 自動 301 跳轉到 www（保留路徑與參數） |
| `https://pity-counts.<帳號>.workers.dev` | Cloudflare 預設網址，可用來測試，不會跳轉 |

---

## 步驟一：建立 Worker 應用程式

Cloudflare → **Workers & Pages → 建立應用程式** → 連結 GitHub → 選 `Axiang1211/Pity-Counts` → 下一步，然後依下表填寫：

| 欄位 | 填入 |
|---|---|
| 專案名稱 | `pity-counts`（⚠️ 必須和 `wrangler.jsonc` 的 `name` 相同，請勿更改） |
| 組建命令 | `npm run build` |
| 部署命令 | `npx wrangler deploy` |
| 預覽指令 | 保持預設 |
| 啟用預覽建置 | 開或關都可以 |
| 進階設定 → 路徑 | `/` |
| 進階設定 → API Token | 沿用現有權杖或建立新的都可以（權限相同） |
| 進階設定 → 變數 | 留空 |

按 **部署**，約 2–3 分鐘完成。完成後先用 `*.workers.dev` 網址確認網站能開。

## 步驟二：綁定網域

前提：`dreamsworld.top` 已經在同一個 Cloudflare 帳號裡。

1. 進入 Worker `pity-counts` → **設定（Settings）→ 網域和路由（Domains & Routes）→ 新增（Add）→ 自訂網域（Custom domain）**。
2. 輸入 `www.pitycounts.app.dreamsworld.top` → 新增網域。
3. 再新增一次：`pitycounts.app.dreamsworld.top`（不帶 www 的網址也要加，跳轉才收得到請求）。
4. 等幾分鐘，讓 Cloudflare 自動建立 DNS 記錄並簽發憑證。

注意事項：

- **不要**事先在 DNS 頁面手動新增這兩個名稱的記錄；若已經有同名記錄，請先刪除。
- 這兩個網址是多層子網域。Workers 自訂網域會為每個網址各自簽發憑證，不需要另購 Advanced Certificate Manager。

完成後打開 `https://pitycounts.app.dreamsworld.top`，應該會跳到 `https://www.pitycounts.app.dreamsworld.top`。

## 步驟三：允許每日自動更新卡池資料

GitHub 存放庫 → **Settings → Actions → General → Workflow permissions** → 選 **Read and write permissions** → Save。

之後「Sync game metadata」每天檢查上游；有新卡池時會自動 commit，Cloudflare 隨即自動重新部署。

---

## 之後的維護

推送到生產分支 → Cloudflare 自動建置並部署，不需要任何手動操作。

## 選用功能（不設定也能正常使用，相關功能會自動隱藏）

### A. 全站匿名統計（D1）

自動產生的建置權杖沒有 D1 權限，因此資料庫需要手動建立一次：

1. **儲存與資料庫 → D1 → 建立**，名稱填 `pity-counts-stats`，複製它的 **Database ID**。
2. 把 ID 告訴開發者（或自己在 `wrangler.jsonc` 取消註解 `d1_databases` 那一行並填入），推送後就會啟用。

資料表與加密用的金鑰（pepper）會在第一次使用時自動建立。

### B. Google 雲端硬碟備份（已啟用）

用戶端 ID 已寫在 `src/config.ts` 與 `functions/_lib/site.ts`。要讓「每次開啟網站自動比對、不必再登入」生效，還需要兩步：

1. **Google Cloud Console → Google Auth Platform → 用戶端（Clients）→ pitycounts**：
   在「已授權的重新導向 URI」新增 `https://www.pitycounts.app.dreamsworld.top/api/google/callback` → 儲存。
2. 在同一頁複製 **用戶端密碼（Client secret）**，到 Cloudflare：Worker `pity-counts` → **設定 → 變數和密碼 → 新增**，
   類型選 **密鑰（Secret）**，名稱 `GOOGLE_CLIENT_SECRET`，值貼上用戶端密碼 → 部署。
   （密碼只存在 Cloudflare，不要放進程式碼或傳給任何人。）

完成後，使用者第一次按「備份到雲端」會前往 Google 授權頁，回到網站後自動完成備份；之後每次開啟網站都會自動比對，不必再登入。
長期授權憑證（refresh token）以 AES-256-GCM 加密後存放在使用者瀏覽器的 HttpOnly Cookie 中，只有伺服器能解密，伺服器不寫入任何資料庫。

未設定 `GOOGLE_CLIENT_SECRET` 時，網站會自動改用瀏覽器彈出視窗登入（每次造訪需點一次「立即比對」）。

### C. Dreamsworld 農場抽卡紀錄（Discord 登入）

程式已完成：`/farm` 頁面、`/api/farm/*`（Discord 登入、向 `dcplay.dreamsworld.top/api/v1/gacha_history` 查詢、快取與限流），規則數值在 `src/core/farm-rules.json`。啟用只需要兩步：

1. **Discord Developer Portal → Applications**（可沿用農場 Bot 的應用程式，或新建一個 `Pity Counts`）→ **OAuth2**：
   - **Redirects** 新增 `https://www.pitycounts.app.dreamsworld.top/api/farm/callback` → 儲存。
   - 記下 **Client ID**，按 **Reset Secret** 取得 **Client Secret**。
2. Cloudflare → Worker `pity-counts` → **設定 → 變數和密碼** → 新增三個（新增後按部署）：

   | 名稱 | 類型 | 值 |
   |---|---|---|
   | `DISCORD_CLIENT_ID` | 文字（Text） | Discord Client ID |
   | `DISCORD_CLIENT_SECRET` | 密鑰（Secret） | Discord Client Secret |
   | `DREAMSWORLD_API_KEY` | 密鑰（Secret） | 農場核發給 PityCounts 的 `dwf_…` 唯讀金鑰 |

   （金鑰只存在 Cloudflare，不要放進程式碼或傳給任何人。）

三個都設定好之前，`/farm` 只會顯示「即將開放」。

**Google 登入（用 Gmail 註冊農場網頁帳號的玩家）**：沿用 B 節的 Google OAuth 用戶端與 `GOOGLE_CLIENT_SECRET`，只要在 Google Cloud Console → 用戶端 → 已授權的重新導向 URI 再新增一筆
`https://www.pitycounts.app.dreamsworld.top/api/farm/google/callback` 並儲存即可。只申請 `openid email profile`，只接受 Google 驗證過的電子郵件，並以 `email=` 向農場 API 查詢該玩家自己的紀錄。只設定 Google、不設定 Discord 也能啟用農場頁。

運作方式：
- 只用 Discord OAuth2 `identify` 取得玩家自己的 Discord ID，封裝在加密的 HttpOnly Cookie（`pc_farm`，180 天）；網站上沒有任何輸入他人 ID 的地方。Discord 權杖讀取一次後立即撤銷。
- 同一位玩家：自動同步 5 分鐘內、「重新整理」30 秒內不重複向農場 API 查詢（Cloudflare 邊緣快取，最長 24 小時）；增量同步從第 1 頁抓到已知的最大 `id` 為止。
- 全站共用限流 `FARM_API_LIMITER`（每分鐘 100 次，低於農場的 120 次上限，`wrangler.jsonc` 已設定，不需後台操作）；收到 429 會等 5–10 秒重試一次。
- 401 → 寫入 Workers Logs（`[farm] Dreamsworld API rejected the key`）並暫停 10 分鐘；404 → 「還沒有遊戲資料」；503 → 「遊戲維護中」。農場掛掉時仍顯示瀏覽器已保存的紀錄。
- 「刪除我的資料」會清除瀏覽器紀錄、伺服器快取與登入 Cookie。

### D. 其他建置變數（設定 → 建置 → 變數和密碼，改完需重新部署）

| 變數 | 用途 |
|---|---|
| `VITE_PROMO_ENABLED=true`、`VITE_PROMO_URL=https://…` | 開啟 Dream's World 周邊推薦版位 |
| `VITE_SITE_URL` | 分享圖上的網址（預設 `www.pitycounts.app.dreamsworld.top`） |
| `VITE_STATS_ENABLED=false` | 強制隱藏匿名統計 |

執行階段變數 `ALLOWED_ORIGINS`（允許其他網域呼叫 `/api/*`）設定在 **設定 → 變數和密碼**；`wrangler.jsonc` 已設定 `keep_vars`，部署時不會被清除。

---

### 備註：也可以部署成 Cloudflare Pages

`functions/` 目錄同時相容 Pages Functions。若改用 Pages：建置命令填 `npm run build`，輸出目錄填 `dist`，其餘步驟相同（自訂網域在 Pages 專案的「自訂網域」頁新增）。
