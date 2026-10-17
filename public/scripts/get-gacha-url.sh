#!/bin/sh
# Pity Counts — Android (ADB / Shizuku / Termux) & Unix Gacha URL Extractor
# Supports: Genshin Impact / Honkai: Star Rail / Zenless Zone Zero (Global & CN)
#
# Usage (Android via Shizuku / Termux / ADB shell):
#   curl -sL https://www.pitycounts.app.dreamsworld.top/scripts/get-gacha-url.sh | sh
#
# What it does (read-only, no HTTPS certificate needed):
#   1. Checks Android logcat buffer for the newest HoYoverse gacha history URL (with authkey=).
#   2. Checks game / WebView cache files (data_2) if accessible.
#   3. Copies the link to clipboard (if supported) and prints a 1-tap Pity Counts auto-import link.

set -e

SITE="https://www.pitycounts.app.dreamsworld.top"
REGEX='https://[-A-Za-z0-9+&@#/%?=~_|!:,.;]*authkey=[-A-Za-z0-9+&@#/%?=~_|!:,.;]*'

printf "\n\033[36mPity Counts — Searching for Gacha History AuthKey URL...\033[0m\n"

FOUND=""

# 1. Try Android logcat (works via ADB shell / Shizuku rish / LADB without root)
if command -v logcat >/dev/null 2>&1; then
  FOUND=$(logcat -d -t 8000 2>/dev/null | grep -oE "$REGEX" | grep -E "gacha|getGachaLog|getLdGachaLog|webview_gacha" | tail -n 1 || true)
fi

# 2. Try Android /sdcard/Android/data or /data/data WebView cache if still empty
if [ -z "$FOUND" ]; then
  for pkg in \
    com.miHoYo.GenshinImpact com.miHoYo.Yuanshen \
    com.HoYoverse.hkrpgoversea com.miHoYo.hkrpg \
    com.HoYoverse.Nap com.miHoYo.nap; do
    for base in "/sdcard/Android/data/$pkg" "/storage/emulated/0/Android/data/$pkg" "/data/data/$pkg"; do
      if [ -d "$base" ]; then
        HIT=$(find "$base" -type f \( -name "data_2" -o -name "*.log" -o -name "*.txt" \) 2>/dev/null \
          | xargs grep -a -oE "$REGEX" 2>/dev/null \
          | grep -E "gacha|getGachaLog|getLdGachaLog|webview_gacha" \
          | tail -n 1 || true)
        if [ -n "$HIT" ]; then
          FOUND="$HIT"
        fi
      fi
    done
  done
fi

if [ -z "$FOUND" ]; then
  printf "\033[31mNo Gacha URL found.\033[0m\n"
  printf "1. Open the game and go to Wish / Warp / Signal Search -> History.\n"
  printf "2. Wait for the history list to load.\n"
  printf "3. Run this command again.\n"
  exit 1
fi

# Copy to clipboard if a clipboard utility is available
if command -v termux-clipboard-set >/dev/null 2>&1; then
  printf "%s" "$FOUND" | termux-clipboard-set 2>/dev/null || true
elif command -v pbcopy >/dev/null 2>&1; then
  printf "%s" "$FOUND" | pbcopy 2>/dev/null || true
elif command -v wl-copy >/dev/null 2>&1; then
  printf "%s" "$FOUND" | wl-copy 2>/dev/null || true
elif command -v xclip >/dev/null 2>&1; then
  printf "%s" "$FOUND" | xclip -selection clipboard 2>/dev/null || true
fi

printf "\n\033[32m✓ Found Gacha URL:\033[0m\n%s\n" "$FOUND"
printf "\n\033[33m👉 Tap or open this link to auto-import into Pity Counts:\033[0m\n"
printf "%s/import#url=%s\n\n" "$SITE" "$FOUND"
