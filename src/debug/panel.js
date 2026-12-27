/**
 * Left-sidebar Debug HUD panel compiled ONLY into debug builds (`npm run build:debug`).
 * Stripped completely from release builds via `#if DEBUG` conditional compilation.
 */
export class DebugPanel {
  constructor() {
    this.root = document.getElementById('debug-panel');
    this.metricsEl = document.getElementById('debug-metrics');
    this.nextSongBtn = document.getElementById('debug-next-song');
    this._lastKey = '';
    this._boundApp = null;
    if (this.nextSongBtn) {
      this.nextSongBtn.addEventListener('click', () => {
        if (this._boundApp && this._boundApp.audio) {
          this._boundApp.audio.unlock();
          if (!this._boundApp.audio.musicPlaying && this._boundApp.audio.musicEnabled) {
            this._boundApp.audio.startMusic();
          }
          this._boundApp.audio.nextSong();
          this.update(this._boundApp);
        }
        this.nextSongBtn.blur();
      });
    }
  }

  getReservedWidth() {
    if (!this.root) return 0;
    const w = this.root.offsetWidth; // 0 while hidden on phones
    return w ? w + 20 : 0;
  }

  update(app) {
    this._boundApp = app;
    if (!this.metricsEl) return;

    const songTitle = app.audio && app.audio.getCurrentSong ? app.audio.getCurrentSong().title : '-';
    let rows;
    if (app.screen !== 'playing' || !app.boards || app.boards.length === 0) {
      rows = [
        ['LETTERS FELL', '0'],
        ['SONG', songTitle],
      ];
    } else if (app.boards.length === 1) {
      rows = [
        ['LETTERS FELL', String(app.boards[0].lettersFallen)],
        ['SONG', songTitle],
      ];
    } else {
      rows = [
        ['1UP FELL', String(app.boards[0].lettersFallen)],
        ['2UP FELL', String(app.boards[1].lettersFallen)],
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
