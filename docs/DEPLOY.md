# 部署到 Cloudflare Pages

## 1. 建立 Pages 專案（連結 GitHub）

Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git → 選擇此 repo。

| 設定 | 值 |
|---|---|
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node 版本 | 環境變數 `NODE_VERSION=22` |

`functions/` 會自動部署為 Pages Functions；`public/_headers` 設定 CSP 等安全標頭。

## 2. D1（匿名統計）

```bash
npx wrangler d1 create pity-counts-stats        # 把 database_id 填進 wrangler.toml
npm run db:migrate:remote
npx wrangler pages secret put STATS_PEPPER       # 任意長隨機字串，用來 HMAC 貢獻者 ID
```

Pages 專案 → Settings → Bindings 也要加上 D1 binding `STATS_DB`（或使用 wrangler.toml 管理設定）。
不需要統計功能時，設定 `VITE_STATS_ENABLED=false` 即可隱藏。

## 3. KV（元數據熱更新）

```bash
npx wrangler kv namespace create METADATA        # 把 id 填進 wrangler.toml
npm run metadata:build && npm run metadata:publish
```

KV 未綁定時會自動使用打包在網站中的 `/metadata/` 靜態檔，網站照常運作。

自動同步：在 GitHub repo 的 Secrets 設定 `CLOUDFLARE_API_TOKEN`（需 Workers KV 寫入權限）、`CLOUDFLARE_ACCOUNT_ID`、`METADATA_KV_ID`，`Sync game metadata` workflow 就會每天更新。

## 4. Google Drive 備份（選用）

1. Google Cloud Console → 建立專案 → 啟用 **Google Drive API**。
2. OAuth 同意畫面：加入範圍 `https://www.googleapis.com/auth/drive.appdata`（非敏感範圍）。
3. 憑證 → 建立 OAuth 用戶端 ID → 類型「網頁應用程式」→ 已授權的 JavaScript 來源填入正式網域（例如 `https://pity.example.com`），本機測試可加 `http://localhost:5173`。
4. 在 Pages 環境變數設定 `VITE_GOOGLE_CLIENT_ID`，重新部署。

未設定時，設定頁會顯示「尚未設定」並隱藏備份按鈕。

## 5. 其他環境變數

見 `.env.example`：`VITE_SITE_URL`（分享圖上的網址）、`VITE_PROMO_ENABLED` / `VITE_PROMO_URL`（周邊版位）、`VITE_METADATA_BASE`（外部元數據來源）。
`ALLOWED_ORIGINS`（wrangler.toml `[vars]`）可允許其他網域（例如未來的 Discord 機器人後台）呼叫 API。

## 6. 自訂網域

Pages 專案 → Custom domains。完成後把網域加入 Google OAuth 的 JavaScript 來源。
