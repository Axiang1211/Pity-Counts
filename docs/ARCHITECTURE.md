# 架構說明

```
pitycounts.app.dreamsworld.top ──301──▶ www.pitycounts.app.dreamsworld.top（functions/_middleware.ts）

部署：Cloudflare Workers + 靜態資產（wrangler.jsonc）。`worker/index.ts` 把 /api/* 分派給 functions/ 中的
處理函式（Pages Functions 寫法，因此同一份程式也能部署為 Cloudflare Pages）。雜湊檔名的 JS/CSS、
/metadata/、/scripts/ 由資產層直接回應，不會觸發 Worker。

瀏覽器（Preact SPA，~40 KB gzip）
 ├─ IndexedDB ……………… 抽卡紀錄（唯一的正本，只在使用者裝置）
 ├─ localStorage ………… 偏好設定、元數據快取（依 hash 版本化）
 ├─ Google Drive API …… 一鍵備份（drive.appdata，瀏覽器直連，不經本站）
 └─ fetch /api/* ─────▶ Cloudflare Worker（worker/index.ts → functions/）
                          ├─ POST /api/gacha-log     → HoYoverse getGachaLog（固定白名單，不記錄）
                          ├─ GET  /api/metadata/:file → KV「METADATA」→ 靜態 /metadata/ 備援
                          └─ GET/POST /api/stats      → D1「STATS_DB」（匿名彙總，邊緣快取 10 分鐘）
```

## 前端模組（`src/core/`，皆為純邏輯、可單元測試）

| 檔案 | 職責 |
|---|---|
| `types.ts` | `GachaRecord`、`Account`、`PoolRule` 等資料型別。稀有度統一為 3/4/5（絕區零 B/A/S = 2/3/4 會轉換）。 |
| `games.ts` | 三款遊戲的預設卡池規則：哪些 gacha_type 共用保底（原神 301+400）、硬／軟保底、基礎機率、UP 機率、API 參數名稱。 |
| `metadata.ts` | 載入元數據（物品 ID/名稱/稀有度、歷史卡池排程），判斷一抽是否為 UP（含國際服時區 12 小時容差）。元數據可覆寫 `pools` 規則，因此機率參數也能熱更新。 |
| `pity.ts` | 每個卡池的墊抽、四星墊抽、五星清單、UP／歪／保底、不歪率、每 UP 花費、連歪次數。 |
| `probability.ts` | 軟保底機率模型 → 出金分佈、期望值；百分位（≤12 個五星用精確卷積，否則常態近似）；以 Stouffer 法合併為歐非評級。 |
| `authkey.ts` | 從任意貼上的文字中擷取最新的紀錄網址、辨識遊戲與伺服器、保留必要參數。 |
| `fetcher.ts` | 經 `/api/gacha-log` 逐頁抓取（`end_id` 分頁、遇到已存在 id 即停止＝增量更新、`-110` 自動退避重試）。 |
| `uigf.ts` | UIGF v4 / v3 / SRGF 匯入、合併去重、匯出（自動以元數據補 `item_id`）。 |
| `staleness.ts` | 距上次更新天數、6 個月遺失倒數、AuthKey 24 小時有效期。 |
| `highlights.ts` | 雙黃、10 抽內出金等高光時刻（未來 Discord 推播用）。 |
| `drive.ts` / `crypto.ts` | Google Identity Services token 模式 + Drive REST 一鍵備份／還原；`crypto.ts` 只用來還原早期版本的密碼加密備份。 |
| `stats.ts` | 產生匿名貢獻資料、讀取全站統計、計算站內百分位。 |
| `share.ts` | Canvas 繪製 1080×1920 分享圖、Web Share API／下載。 |
| `providers.ts` | 遊戲切換列的資料來源清單（含預留的 Dreamsworld 農場，內部代號 `dcplay`）。 |

## 元數據熱更新流程

1. `npm run metadata:build` 從上游（HoYo.Gacha 的 `GachaMetadata.json`，MIT）轉換成 `public/metadata/{hk4e,hkrpg,nap}.json` 與含 hash 的 `manifest.json`。
2. 更新後的檔案 commit 回 repo 時 Cloudflare 會自動重新部署；若有綁定 KV，`npm run metadata:publish` 會直接寫入 KV（先寫遊戲檔、最後寫 manifest），**完全不需重新部署**。
3. 前端每次載入讀 `manifest.json`（5 分鐘快取），hash 不變就使用 localStorage 的快取；變了才下載新檔（`?v=hash`，永久快取）。
4. `.github/workflows/metadata.yml` 每日自動執行以上步驟（KV 部分需設定 GitHub Secrets，未設定則略過）。

若想把元數據放在其他 CDN / R2，設定 `VITE_METADATA_BASE` 即可。

上游還沒收錄的新版本（新角色、新武器、新卡池），寫進 `scripts/metadata-extra.json`：建置時只補上游缺少的物品 ID 和「同類型、同一天開始」的卡池，上游一收錄就以上游為準，該條目之後可以刪掉。名稱、圖示和卡池圖仍由建置從 Fandom wiki 補上。

## 網站更新後自動刷新

每次 `vite build` 產生一個建置編號，同時寫進程式（`__APP_VERSION__`）和 `dist/version.json`。Worker 對頁面回 `Cache-Control: no-cache`、對 `version.json` 回 `no-store`。前端（`src/core/version-check.ts`）在開啟頁面時、分頁隱藏 10 分鐘以上再回來時、以及從上一頁快取還原時讀取 `version.json`，編號不同就重新整理一次；同一分頁對同一版本只重新整理一次，避免快取卡住時無限重整。舊版延遲載入的程式檔已被新部署刪掉時（`vite:preloadError`）也會重新整理一次。

## 判定 UP／歪 的方式

依 `gacha_type` 找出該時間點的卡池（元數據時間為 UTC+8；紀錄時間依帳號時區換算）。國際服下半卡池以伺服器當地時間 18:00 開放，因此在卡池交界 12 小時內也比對相鄰卡池。找不到排程（元數據尚未更新）時顯示「未知」，保底狀態也會標為未知，而不是猜測。

## 已知取捨

- 機率模型參數為社群估計值（原神角色池期望 ≈62.3 抽／五星），寫在 `games.ts`，可經元數據覆寫。
- 原神 5.0 後的「捕獲明光」機制未納入機率計算，只顯示連歪次數。
- 全站統計目前在讀取時彙總（有邊緣快取）；規模變大時改為寫入時維護彙總表。
