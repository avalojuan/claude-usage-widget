#!/bin/bash
# Sets up Claude Usage Widget: copies files, creates config, enables extension.

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXT_ID="claude-usage@widget"
EXT_DIR="$HOME/.local/share/gnome-shell/extensions/$EXT_ID"
CONFIG_DIR="$HOME/.config/claude-usage-widget"

echo "=== Claude Usage Widget Setup ==="

# --- Config ---
mkdir -p "$CONFIG_DIR"
chmod 700 "$CONFIG_DIR"

if [[ ! -f "$CONFIG_DIR/config.json" ]]; then
    cat > "$CONFIG_DIR/config.json" << 'EOF'
{
  "refresh_interval": 45,
  "countdown_threshold": 90
}
EOF
    chmod 600 "$CONFIG_DIR/config.json"
    echo "  Created config at $CONFIG_DIR/config.json"
else
    echo "  Config already exists at $CONFIG_DIR/config.json"
fi

# --- Fetch script ---
cp "$SCRIPT_DIR/fetch_usage.sh" "$CONFIG_DIR/fetch_usage.sh"
chmod 700 "$CONFIG_DIR/fetch_usage.sh"
echo "  Installed fetch_usage.sh"

# --- GNOME extension ---
mkdir -p "$EXT_DIR"
cp "$SCRIPT_DIR/extension/metadata.json"  "$EXT_DIR/"
cp "$SCRIPT_DIR/extension/extension.js"   "$EXT_DIR/"
cp "$SCRIPT_DIR/extension/stylesheet.css" "$EXT_DIR/"
mkdir -p "$EXT_DIR/icons"
cp "$SCRIPT_DIR/extension/icons/"*.svg "$EXT_DIR/icons/"
echo "  Installed GNOME extension to $EXT_DIR"

# --- Enable extension ---
if command -v gnome-extensions &>/dev/null; then
    gnome-extensions enable "$EXT_ID" 2>/dev/null && echo "  Extension enabled" || echo "  Could not auto-enable; enable manually or log out/in"
else
    echo "  gnome-extensions not found — enable manually in Extensions app or GNOME Tweaks"
fi

echo ""
echo "Done! Next steps:"
echo "  1. Log out and back in (or reload GNOME Shell: Alt+F2 → r → Enter on X11)"
echo "     then run: gnome-extensions enable $EXT_ID"
echo "  2. The widget will appear in your top panel — no API key needed."
echo "     It reads your existing Claude Code OAuth session automatically."
