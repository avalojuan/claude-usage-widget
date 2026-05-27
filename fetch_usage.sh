#!/bin/bash
# Fetches Claude rate-limit stats from response headers of a minimal inference call.
# Uses the OAuth token Claude Code already maintains in ~/.claude/.credentials.json
# No separate API key needed.

CREDS="$HOME/.claude/.credentials.json"
CACHE="$HOME/.config/claude-usage-widget/cache.json"
LOG="$HOME/.config/claude-usage-widget/debug.log"

log() { echo "[$(date -u +%H:%M:%S)] $*" >> "$LOG"; }

write_error() {
    local msg="$1"
    # Preserve last known percentages across transient failures
    local prev
    prev=$(jq -c '{pct5h: .rate_limit_5h.percentage, pct7d: .weekly.percentage} // null' "$CACHE" 2>/dev/null)
    jq -n \
        --argjson prev "${prev:-null}" \
        --arg err "$msg" \
        '{
            api_available: false,
            error: $err,
            last_updated: (now | todate),
            rate_limit_5h: {percentage: ($prev.pct5h // 0), remaining_seconds: 0},
            weekly:        {percentage: ($prev.pct7d // 0), remaining_seconds: 0}
        }' > "$CACHE"
    log "ERROR: $msg"
}

# --- Read OAuth token ---
if [[ ! -f "$CREDS" ]]; then
    write_error "Claude Code credentials not found at $CREDS"
    exit 1
fi

TOKEN=$(python3 -c "
import json, sys, time
d = json.load(open('$CREDS'))
oauth = d.get('claudeAiOauth', {})
exp = oauth.get('expiresAt', 0) / 1000
if exp < time.time():
    print('EXPIRED', end='')
else:
    print(oauth.get('accessToken', ''), end='')
" 2>/dev/null)

if [[ -z "$TOKEN" || "$TOKEN" == "EXPIRED" ]]; then
    write_error "OAuth token expired — run 'claude' once to refresh it"
    exit 1
fi

# --- Make a minimal inference call and capture headers ---
RESPONSE=$(curl -si --max-time 15 -X POST \
    -H "Authorization: Bearer $TOKEN" \
    -H "anthropic-version: 2023-06-01" \
    -H "Content-Type: application/json" \
    -d '{"model":"claude-haiku-4-5-20251001","max_tokens":1,"messages":[{"role":"user","content":"1"}]}' \
    "https://api.anthropic.com/v1/messages" 2>/dev/null)

HTTP_STATUS=$(echo "$RESPONSE" | head -1 | awk '{print $2}')

if [[ "$HTTP_STATUS" != "200" ]]; then
    write_error "API returned HTTP $HTTP_STATUS"
    exit 1
fi

# Extract rate-limit headers (case-insensitive grep, strip \r)
get_header() { echo "$RESPONSE" | grep -i "^$1:" | awk '{print $2}' | tr -d '\r\n'; }

UTIL_5H=$(get_header  "anthropic-ratelimit-unified-5h-utilization")
RESET_5H=$(get_header "anthropic-ratelimit-unified-5h-reset")
STATUS_5H=$(get_header "anthropic-ratelimit-unified-5h-status")
UTIL_7D=$(get_header  "anthropic-ratelimit-unified-7d-utilization")
RESET_7D=$(get_header "anthropic-ratelimit-unified-7d-reset")

if [[ -z "$UTIL_5H" || -z "$RESET_5H" || -z "$UTIL_7D" ]]; then
    write_error "Rate-limit headers missing from response"
    exit 1
fi

# --- Write structured cache ---
jq -n \
    --arg util5h  "$UTIL_5H" \
    --arg reset5h "$RESET_5H" \
    --arg status5h "$STATUS_5H" \
    --arg util7d  "$UTIL_7D" \
    --arg reset7d "$RESET_7D" \
    '{
        api_available: true,
        last_updated:  (now | todate),
        rate_limit_5h: {
            percentage:        (($util5h  | tonumber) * 100 | . * 10 | round / 10),
            reset_timestamp:   ($reset5h  | tonumber),
            remaining_seconds: (($reset5h | tonumber) - now | if . < 0 then 0 else . end),
            status:            $status5h
        },
        weekly: {
            percentage:        (($util7d  | tonumber) * 100 | . * 10 | round / 10),
            reset_timestamp:   ($reset7d  | tonumber),
            remaining_seconds: (($reset7d | tonumber) - now | if . < 0 then 0 else . end)
        }
    }' > "$CACHE"

log "OK — 5h:${UTIL_5H} 7d:${UTIL_7D}"
exit 0
