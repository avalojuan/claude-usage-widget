import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const HOME = GLib.get_home_dir();
const CACHE_FILE   = `${HOME}/.config/claude-usage-widget/cache.json`;
const FETCH_SCRIPT = `${HOME}/.config/claude-usage-widget/fetch_usage.sh`;
const CONFIG_FILE  = `${HOME}/.config/claude-usage-widget/config.json`;
const DEFAULT_REFRESH = 45;
const COUNTDOWN_THRESHOLD = 90;

const COLOR_GREEN  = '#6bcb77';
const COLOR_YELLOW = '#ffd93d';
const COLOR_RED    = '#ff6b6b';
const COLOR_GREY   = '#aaaaaa';

function usageColor(pct) {
    if (pct >= 90) return COLOR_RED;
    if (pct >= 70) return COLOR_YELLOW;
    return COLOR_GREEN;
}

function formatCountdown(seconds) {
    if (seconds <= 0) return 'resetting…';
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function readJSON(path) {
    try {
        const [ok, bytes] = Gio.File.new_for_path(path).load_contents(null);
        return ok ? JSON.parse(new TextDecoder().decode(bytes)) : null;
    } catch (_) { return null; }
}

function refreshInterval() {
    return readJSON(CONFIG_FILE)?.refresh_interval ?? DEFAULT_REFRESH;
}

export default class ClaudeUsageExtension extends Extension {
    enable() {
        this._enabled = true;

        this._indicator = new PanelMenu.Button(0.0, this.metadata.name, false);

        const box = new St.BoxLayout({y_align: Clutter.ActorAlign.CENTER});

        this._icon = new St.Icon({
            gicon: Gio.icon_new_for_string(
                GLib.build_filenamev([this.path, 'icons', 'claudecode-color.svg'])
            ),
            icon_size: 16,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'claude-usage-icon',
        });

        this._label = new St.Label({
            text: '—',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'claude-usage-label',
        });

        box.add_child(this._icon);
        box.add_child(this._label);
        this._indicator.add_child(box);

        this._row5h      = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._rowReset5h = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._row7d      = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._rowReset7d = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._rowUpdated = new PopupMenu.PopupMenuItem('', {reactive: false});
        for (const row of [this._row5h, this._rowReset5h, this._row7d, this._rowReset7d])
            this._indicator.menu.addMenuItem(row);
        this._indicator.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._indicator.menu.addMenuItem(this._rowUpdated);

        const refreshNow = new PopupMenu.PopupMenuItem('Refresh now');
        refreshNow.connect('activate', () => this._fetch());

        this._toggleItem = new PopupMenu.PopupSwitchMenuItem('Enabled', true);
        this._toggleItem.connect('toggled', (_item, state) => {
            this._enabled = state;
            if (this._enabled) {
                this._fetch();
            } else {
                this._icon.set_opacity(80);
                this._label.set_text('—');
                this._label.set_style(`color: ${COLOR_GREY};`);
            }
        });

        this._indicator.menu.addMenuItem(refreshNow);
        this._indicator.menu.addMenuItem(this._toggleItem);

        Main.panel.addToStatusArea(this.uuid, this._indicator);

        this._fetch();
        this._startTimer();
    }

    disable() {
        this._stopTimer();
        this._indicator?.destroy();
        this._indicator = null;
        this._icon = null;
        this._label = null;
    }

    _startTimer() {
        this._timeout = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT,
            refreshInterval(),
            () => { if (this._enabled) this._fetch(); return GLib.SOURCE_CONTINUE; }
        );
    }

    _stopTimer() {
        if (this._timeout) { GLib.source_remove(this._timeout); this._timeout = null; }
    }

    _fetch() {
        if (!this._enabled) return;
        try {
            const proc = new Gio.Subprocess({
                argv: ['/bin/bash', FETCH_SCRIPT],
                flags: Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE,
            });
            proc.init(null);
            proc.wait_async(null, () => { if (this._enabled) this._updateUI(); });
        } catch (_) { this._updateUI(); }
    }

    _updateUI() {
        this._icon.set_opacity(255);
        const data = readJSON(CACHE_FILE);

        if (!data?.api_available) {
            const err = data?.error ?? 'Unavailable';
            this._label.set_text('!');
            this._label.set_style(`color: ${COLOR_GREY};`);
            this._row5h.label.set_text(`Error: ${err}`);
            this._rowReset5h.label.set_text('');
            this._row7d.label.set_text('');
            this._rowReset7d.label.set_text('');
            this._rowUpdated.label.set_text('');
            return;
        }

        const r = data.rate_limit_5h ?? {percentage: 0, remaining_seconds: 0, status: ''};
        const w = data.weekly        ?? {percentage: 0, remaining_seconds: 0};

        const pct = Math.round(r.percentage);
        const color = usageColor(pct);

        if (pct >= COUNTDOWN_THRESHOLD) {
            this._label.set_text(formatCountdown(r.remaining_seconds));
        } else {
            this._label.set_text(`${pct}%`);
        }
        this._label.set_style(`color: ${color};`);

        this._row5h.label.set_text(`5h window:  ${Math.round(r.percentage)}%`
            + (r.status ? `  [${r.status}]` : ''));
        this._rowReset5h.label.set_text(`  resets in ${formatCountdown(r.remaining_seconds)}`);
        this._row7d.label.set_text(`7d usage:   ${Math.round(w.percentage)}%`);
        this._rowReset7d.label.set_text(`  resets in ${formatCountdown(w.remaining_seconds)}`);

        const ts = data.last_updated ? new Date(data.last_updated).toLocaleTimeString() : '—';
        this._rowUpdated.label.set_text(`Updated: ${ts}`);
    }
}
