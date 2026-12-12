/**
 * Left-sidebar Debug HUD panel compiled ONLY into debug builds (`npm run build:debug`).
 * Stripped completely from release builds via `#if DEBUG` conditional compilation.
 */
export class DebugPanel {
  constructor() {
    this.root = document.getElementById('debug-panel');
    this.metricsEl = document.getElementById('debug-metrics');
    this._lastKey = '';
  }

  getReservedWidth() {
    if (!this.root) return 0;
    return (this.root.offsetWidth || 184) + 20;
  }

  update(app) {
    if (!this.metricsEl) return;

    let rows;
    if (app.screen !== 'playing' || !app.boards || app.boards.length === 0) {
      rows = [['LETTERS FELL', '0']];
    } else if (app.boards.length === 1) {
      rows = [['LETTERS FELL', String(app.boards[0].lettersFallen)]];
    } else {
      rows = [
        ['1UP FELL', String(app.boards[0].lettersFallen)],
        ['2UP FELL', String(app.boards[1].lettersFallen)],
      ];
    }

    const key = rows.map(([k, v]) => `${k}=${v}`).join('|');
    if (key === this._lastKey) return;
    this._lastKey = key;

    this.metricsEl.textContent = '';
    for (const [label, value] of rows) {
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      this.metricsEl.appendChild(dt);
      this.metricsEl.appendChild(dd);
    }
  }
}
