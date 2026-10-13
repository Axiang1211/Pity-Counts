# Pity Counts 抽卡分析

跨平台綜合抽卡記錄與數據分析網站，支援《原神》、《崩壞：星穹鐵道》、《絕區零》，以 Cloudflare Workers（靜態資產 + API）零伺服器部署。

🌐 **https://www.pitycounts.app.dreamsworld.top**（不帶 www 的網址會自動跳轉）

**部署只需兩步**：在 Cloudflare 建立 Worker 應用程式（連結此 repo，組建命令 `npm run build`、部署命令 `npx wrangler deploy`）並綁定網域，完整步驟見 [docs/DEPLOY.md](docs/DEPLOY.md)。D1、KV、Google 備份都是選用功能，沒設定時網站會自動隱藏相關功能，照常運作。

*A cross-game gacha history & pity tracker for Genshin Impact, Honkai: Star Rail and Zenless Zone Zero, deployed serverless on Cloudflare Workers. UI in 繁體中文 / 简体中文 / English.*

> 本網站僅為玩家社群提供抽卡數據查詢與分析之輔助工具。網站內使用的所有遊戲相關圖片、美術素材與角色資料，其版權均歸屬於 HoYoverse（米哈遊）所有。本專案與 HoYoverse 無任何官方合作關係，僅供交流與學習使用，嚴禁將相關素材用於未經授權的商業盈利行為。

## 功能

| 規劃項目 | 實作狀態 | 位置 |
|---|---|---|
| 原神／星鐵／絕區零 多遊戲支援 | ✅ 含星鐵聯動躍遷、絕區零重映／迴響頻段 | `src/core/games.ts` |
| Dreamsworld 農場（dcplay.dreamsworld.top）接入 | 🔜 已預留遊戲切換位與 provider 介面 | `src/core/providers.ts` |
| AuthKey 讀取（PC PowerShell／手機抓包） | ✅ 腳本 + 教學頁 + Worker 轉發 | `public/scripts/get-gacha-url.ps1`、`functions/api/gacha-log.ts` |
| UIGF / SRGF 匯入匯出 | ✅ UIGF v2.2–v4.x、SRGF v1.0 匯入；UIGF v4.0 與舊版 v3.0 / SRGF 匯出 | `src/core/uigf.ts` |
| 「距上次更新天數」警示 | ✅ 30 天黃色、150 天紅色；AuthKey 24 小時有效提示 | `src/core/staleness.ts` |
| 保底進度與大小保底 | ✅ 依歷史卡池排程判定 UP／歪，含連歪計數 | `src/core/pity.ts` |
| 出金平均抽數與成本 | ✅ 平均出金、每個 UP 花費（對照模型期望值） | `src/core/pity.ts`、`probability.ts` |
| 歐非評級與分佈圖 | ✅ 機率模型百分位（Stouffer 合併）、全站比較、出金直方圖 | `src/core/probability.ts`、`components/PityHistogram.tsx` |
| 遊戲主題配色、RWD、一鍵分享圖 | ✅ 1080×1920 限動尺寸，支援系統分享面板 | `src/styles.css`、`src/core/share.ts` |
| Google Drive 備份 | ✅ 一鍵登入 Google 即備份，`drive.appdata` 範圍（僅本站隱藏資料夾）；備份前先合併雲端紀錄，永不刪資料 | `src/core/drive.ts` |
| 本機／雲端比對 | ✅ 日期、大小、筆數並標示較新/較舊、較大/較小；「最新卻明顯較少」會警告異常 | `src/core/sync.ts`、`components/DriveSync.tsx` |
| D1 匿名統計 | ✅ 自願參與、只上傳彙總數字、UID 雜湊再 HMAC；資料表與金鑰自動建立 | `functions/api/stats.ts` |
| 非 www 自動跳轉 www | ✅ 301（POST 用 308），保留路徑與參數 | `functions/_middleware.ts`、`worker/index.ts` |
| i18n（zh-TW / zh-CN / en） | ✅ 自動偵測＋手動切換，測試確保三語 key 一致 | `src/i18n/` |
| 元數據熱更新 | ✅ KV 優先、靜態備援；每日 GitHub Action 同步 | `functions/api/metadata/`、`scripts/` |
| 周邊導流版位 | 🔜 已預留（預設關閉） | `src/components/PromoSlot.tsx` |
| Discord 機器人 | 🔜 已有「雙黃／極速出金」偵測器 | `src/core/highlights.ts`、`docs/ROADMAP.md` |

## 隱私設計

- 抽卡紀錄只存在使用者瀏覽器的 IndexedDB；伺服器不保存任何紀錄。
- 官方 API 不允許跨網域呼叫，因此 `/api/gacha-log` 以**固定白名單網址**原樣轉發單頁請求，不記錄、不快取（`no-store`），並拒絕非本站來源。
- 雲端備份由瀏覽器直接上傳到使用者自己的 Google Drive 隱藏應用資料夾（`drive.appdata`），不經過本站伺服器；為了每次造訪自動比對，伺服器取得的長期授權憑證以 AES-256-GCM 加密後只存在使用者瀏覽器的 HttpOnly Cookie，伺服器不保存任何資料庫紀錄；AuthKey 連結不會被備份。
- 匿名統計需手動開啟，只含各卡池抽數、出金抽數直方圖、小保底勝負數。

## 開發

```bash
npm install
npm run dev          # 只有前端（/metadata 走靜態檔）
npm test             # Vitest：核心邏輯、UIGF、i18n、Worker API
npm run typecheck

# 完整模擬 Cloudflare Workers 環境（含 /api/*）
npm run build && npm run preview   # http://127.0.0.1:8788
```

專案結構與資料流見 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)；部署步驟見 [docs/DEPLOY.md](docs/DEPLOY.md)；後續規劃見 [docs/ROADMAP.md](docs/ROADMAP.md)。

## 致謝

- [UIGF-org](https://uigf.org) — 統一可交換抽卡紀錄標準。
- [lgou2w/HoYo.Gacha](https://github.com/lgou2w/HoYo.Gacha)（MIT）— 卡池排程與物品 ID 元數據來源，詳見 `public/metadata/NOTICE.md`。
- Logo：Dreamsworld 吉祥物（取自 dreamsworldWEB 專案）＋抽卡元素，原始檔在 `brand-src/`，`npm run brand:build` 產生 `public/brand/` 所有尺寸。
