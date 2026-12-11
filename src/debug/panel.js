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
    const songTitle = app.audio && app.audio.getCurrentSong ? app.audio.getCurrentSong().title : '-';
    if (app.screen !== 'playing' || !app.boards || app.boards.length === 0) {
      rows = [
        ['STATE', 'MENU'],
        ['LETTERS FELL', '0'],
        ['SONG', songTitle],
      ];
    } else if (app.boards.length === 1) {
      const b = app.boards[0];
      rows = [
        ['LETTERS FELL', String(b.lettersFallen)],
        ['DANGER ROW', String(b.dangerRow)],
        ['SPEED', `${b.getGravitySpeed().toFixed(1)} px/s`],
        ['SONG', songTitle],
      ];
    } else {
      const b1 = app.boards[0];
      const b2 = app.boards[1];
      rows = [
        ['P1 FELL', String(b1.lettersFallen)],
        ['P1 DANGER', `R${b1.dangerRow}`],
        ['P2 FELL', String(b2.lettersFallen)],
        ['P2 DANGER', `R${b2.dangerRow}`],
        ['SONG', songTitle],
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
