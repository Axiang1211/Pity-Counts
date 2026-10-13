# 後續規劃

## Dreamsworld 農場（dcplay.dreamsworld.top）接入

遊戲切換列已有「Dreamsworld 農場・即將推出」（程式內部代號 `dcplay`）。後端 API 完成後：

1. 在 `src/core/types.ts` 的 `GameId` 加入 `dcplay`，並在 `games.ts` 定義卡池規則（保底、機率、UP 機制）。
2. 新增 `src/core/providers/dcplay.ts`，實作「以使用者授權取得紀錄 → 轉為 `GachaRecord[]`」；若 API 支援 CORS 可直接由瀏覽器呼叫，否則比照 `functions/api/gacha-log.ts` 加一個固定網址的轉發端點。
3. 將 `PROVIDERS` 中的 `enabled` 改為 `true`，補上 i18n 字串與主題色（`[data-game="dcplay"]`）。
4. UIGF 沒有對應的 key，匯出可先用自訂 JSON（或向 UIGF 提案）。

## 周邊導流（Dream's World）

`PromoSlot` 已放在總覽頁，預設不渲染。設定 `VITE_PROMO_ENABLED=true` 與 `VITE_PROMO_URL` 即顯示，並自動附上 `utm_source=pity-counts&utm_medium=<版位>&utm_campaign=<遊戲>`，方便在賣場後台追蹤轉換。建議：
- 依目前遊戲／剛抽到的角色推薦對應周邊（可在元數據中加入 item → 商品對照）。
- 版位標示「推薦」，維持與工具內容明確區隔（`rel="sponsored"` 已加上）。

## Discord 機器人

`src/core/highlights.ts` 已能偵測「雙黃」（同一次十連兩個五星）與「10 抽內出金」。建議架構：

1. 使用者在設定頁以 Discord OAuth 綁定帳號並選擇伺服器／頻道（明確同意後才推播）。
2. 每次更新紀錄時，前端把新出現的高光（只含遊戲、角色 ID、抽數，不含 UID）POST 到新的 `/api/highlights`。
3. Worker 以 Discord Bot Token 呼叫 `POST /channels/{id}/messages`，或用 Cloudflare Queues 緩衝避免觸發速率限制。
4. 機器人 Slash 指令（`/pity`、`/luck`）讀取使用者自願公開的摘要（可存 D1，同樣只存彙總）。
