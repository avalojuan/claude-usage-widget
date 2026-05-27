# Claude Usage Widget

A lightweight GNOME Shell extension that displays your Claude API usage directly in the top panel. Shows your 5-hour rate-limit window and 7-day weekly usage in real time — no API key required.

![Claude Usage Widget in the GNOME top panel](https://public.avalojuan.com/claude-usage-widget/screenshot-01.webp)

## How It Works

The widget makes a minimal inference call (1 token) to the Anthropic API and reads the rate-limit headers from the response. It uses the OAuth token that Claude Code already stores locally — you don't need a separate API key.

```
~/.claude/.credentials.json  →  fetch_usage.sh  →  cache.json  →  GNOME panel label
```

The panel shows the Claude Code icon alongside a usage label that updates every 45 seconds (configurable). The label color and content reflect the **5-hour window only**:

| 5h usage | Label | Color |
|----------|-------|-------|
| < 70% | `42%` | Green `#6bcb77` |
| 70–90% | `81%` | Yellow `#ffd93d` |
| ≥ 90% | `1h 23m` | Red `#ff6b6b` |
| Offline / error | `!` | Gray |
| Disabled (toggle off) | `—` | Gray + icon faded |

When 5h usage reaches 90%, the percentage is replaced by a plain-text countdown to the next 5h reset.

Click the icon to expand a dropdown with:
- 5-hour window usage + time until 5h reset
- 7-day weekly usage + time until 7d reset
- Last updated timestamp
- Refresh now / Enable toggle (toggling off fades the icon and shows `—`; toggling back on triggers an immediate fetch)

Both reset timers are always visible, not just when above the threshold. The 7d timer shows days (e.g. `3d 5h`); the 5h timer shows hours and minutes.

## Requirements

- GNOME Shell 46 (Ubuntu 24.04 LTS or equivalent)
- [Claude Code](https://claude.ai/code) installed and logged in (provides the OAuth token)
- `jq` and `curl` available in PATH

## Compatibility

### Check your GNOME Shell version

```bash
gnome-shell --version
```

The widget is currently declared for **GNOME Shell 46** (Ubuntu 24.04 LTS). If you are on a different version, GNOME's extension manager will refuse to load it. Check the table below to find your distro:

| GNOME Shell | Typical distro |
|-------------|----------------|
| 43 | Ubuntu 22.10 |
| 44 | Ubuntu 23.04 |
| 45 | Ubuntu 23.10 |
| **46** | **Ubuntu 24.04 LTS** ← shipped default |
| 47 | Ubuntu 24.10 |
| 48 | Ubuntu 25.04 / Fedora 42 |

### Adding support for your version

Open `extension/metadata.json` and add your GNOME Shell version to the `shell-version` array:

```json
{
  "shell-version": ["46", "47", "48"]
}
```

No code changes are needed alongside this — the extension only uses stable APIs (`PanelMenu`, `PopupMenu`, `St`, `GLib`) that have not changed across these versions. After editing the file, re-run `setup.sh` to reinstall.

### Non-GNOME desktops

This widget is **GNOME Shell only** and will not run on KDE, XFCE, macOS, Windows, or other environments. Porting it would require replacing the GJS extension layer with a platform-native equivalent (e.g. a KDE Plasma widget, a macOS menu-bar app). The `fetch_usage.sh` script and the `~/.config/claude-usage-widget/cache.json` data format are reusable as-is on any Linux system — only the UI layer would need to change.

## Installation

```bash
git clone <this-repo>
cd claude-usage-widget
bash setup.sh
```

Then log out and back in (or reload GNOME Shell on X11: `Alt+F2` → type `r` → Enter).

The extension is enabled automatically by the setup script and will **auto-start on every login** — no further configuration needed.

### Manual enable (if needed)

```bash
gnome-extensions enable claude-usage@widget
```

## Configuration

Edit `~/.config/claude-usage-widget/config.json`:

```json
{
  "refresh_interval": 45,
  "countdown_threshold": 90
}
```

| Key | Default | Description |
|-----|---------|-------------|
| `refresh_interval` | `45` | Seconds between updates |
| `countdown_threshold` | `90` | Usage % at which countdown replaces percentage |

Changes take effect on the next refresh cycle — no restart required.

## File Layout

```
claude-usage-widget/
├── setup.sh                    # One-command installer
├── fetch_usage.sh              # Fetches headers, writes cache.json
└── extension/
    ├── metadata.json           # GNOME extension manifest
    ├── extension.js            # Panel UI + timer logic
    ├── stylesheet.css          # Icon sizing/padding
    └── icons/
        └── claudecode-color.svg  # Claude Code icon (always displayed)

~/.config/claude-usage-widget/
├── config.json                 # User configuration
├── cache.json                  # Latest fetched data (written by fetch_usage.sh)
└── debug.log                   # Timestamped fetch log
```

## Troubleshooting

**Widget shows `!`**
- Run `cat ~/.config/claude-usage-widget/cache.json` to see the error message.
- Run `~/.config/claude-usage-widget/fetch_usage.sh` manually and check output.

**OAuth token expired**
- Open a terminal and run `claude` once; this refreshes the token automatically.

**Extension not visible after install**
- Confirm it is enabled: `gnome-extensions list --enabled | grep claude`
- If missing: `gnome-extensions enable claude-usage@widget`
- On Wayland you must log out/in to reload the shell; `Alt+F2 → r` only works on X11.

**Rate-limit headers missing**
- These headers are present on standard Claude API responses. If you are behind a corporate proxy that strips custom headers, the widget cannot read usage data.

## Privacy & Cost

- Only your own machine reads the cached token — nothing is sent to third parties.
- Each fetch call uses 1 input token + 1 output token on `claude-haiku-4-5`. At 45-second intervals this is negligible and typically free under the usage quota the widget is monitoring.
