/**
 * Coordinates 2-Player Simultaneous Versus attacks driven by word achievements:
 * - 4-letter words send Rare-Letter Curses (spawning X/Q/W/Z/J/K into opponent tiles)
 * - 5+ letter words and cascade chains send BOTH rising cursed-letter rows and rare-letter curses
 * - Incoming attack rows can be countered/cancelled by matching words first!
 */
export class VersusManager {
  constructor() {
    this.wins = [0, 0];
    this.winner = null; // null | 0 | 1
    this.lastAttackBanner = '';
    this.bannerTimer = 0;
  }

  resetMatch() {
    this.winner = null;
    this.lastAttackBanner = '';
    this.bannerTimer = 0;
  }

  resetSeries() {
    this.wins = [0, 0];
    this.resetMatch();
  }

  update(dt) {
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) this.lastAttackBanner = '';
    }
  }

  handleMatch(attackerIndex, boards, summary) {
    if (boards.length < 2) return;
    const defenderIndex = attackerIndex === 0 ? 1 : 0;
    const attacker = boards[attackerIndex];
    const defender = boards[defenderIndex];
    if (defender.state === 'gameover') return;

    let rowsToSend = 0;
    let cursesToSend = 0;

    for (const w of summary.words) {
      if (w.length === 4) {
        cursesToSend += 1;
      } else if (w.length === 5) {
        rowsToSend += 1;
        cursesToSend += 1;
      } else if (w.length >= 6) {
        rowsToSend += 2;
        cursesToSend += 2;
      }
    }

    // Cascade chain bonus attack
    if (summary.cascadeChain >= 2) {
      rowsToSend += summary.cascadeChain - 1;
    }

    // Counter-cancel attacker's own pending attack rows first
    if (rowsToSend > 0 && attacker.pendingGarbage > 0) {
      const cancelled = Math.min(rowsToSend, attacker.pendingGarbage);
      attacker.pendingGarbage -= cancelled;
      rowsToSend -= cancelled;
    }

    if (rowsToSend > 0) {
      defender.receiveGarbage(rowsToSend);
    }
    if (cursesToSend > 0) {
      defender.receiveCurse(cursesToSend);
    }

    if (rowsToSend > 0 || cursesToSend > 0) {
      const pTag = attackerIndex === 0 ? '1UP' : '2UP';
      const parts = [];
      if (rowsToSend > 0) parts.push(`+${rowsToSend}ROW`);
      if (cursesToSend > 0) parts.push(`CURSE`);
      this.lastAttackBanner = `${pTag}>${parts.join('+')}`;
      this.bannerTimer = 2.2;
    }
  }

  handleGameOver(loserIndex) {
    if (this.winner !== null) return;
    this.winner = loserIndex === 0 ? 1 : 0;
    this.wins[this.winner]++;
  }
}
