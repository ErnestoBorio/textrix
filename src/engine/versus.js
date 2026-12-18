import {
  QUEST_DURATION_PIECES,
  QUEST_FIRST_AFTER_PIECES,
  QUEST_COOLDOWN_PIECES,
} from '../config.js';
import { createRandomQuest } from './quests.js';

/**
 * Coordinates 2-Player Simultaneous Versus attacks driven by word achievements:
 * - 4-letter words send Rare-Letter Curses (spawning X/Q/W/Z/J/K into opponent tiles)
 * - 5+ letter words and cascade chains send BOTH rising cursed-letter rows and rare-letter curses
 * - Incoming attack rows can be countered/cancelled by matching words first!
 * - Shared 5-piece race quests: first player to match wins the x3/x4 bonus + sends a curse row!
 */
export class VersusManager {
  constructor() {
    this.wins = [0, 0];
    this.winner = null; // null | 0 | 1
    this.lastAttackBanner = '';
    this.bannerTimer = 0;
    this.sharedQuest = null;
    this.questTurnsLeft = 0;
    this.questCooldown = QUEST_FIRST_AFTER_PIECES * 2;
    this.lastQuestId = null;
  }

  resetMatch() {
    this.winner = null;
    this.lastAttackBanner = '';
    this.bannerTimer = 0;
    this.sharedQuest = null;
    this.questTurnsLeft = 0;
    this.questCooldown = QUEST_FIRST_AFTER_PIECES * 2;
    this.lastQuestId = null;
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
    if (this.sharedQuest) {
      this.sharedQuest.age += dt;
    }
  }

  handleTurnEnd(boards, langPack, dictSet, onSfx = null) {
    if (this.winner !== null) return;
    if (this.sharedQuest) {
      this.questTurnsLeft--;
      this.sharedQuest.piecesLeft = Math.max(0, Math.ceil(this.questTurnsLeft / 2));
      if (this.questTurnsLeft <= 0) {
        this.sharedQuest = null;
        this.questCooldown = QUEST_COOLDOWN_PIECES * 2;
      }
    } else {
      this.questCooldown--;
      if (this.questCooldown <= 0) {
        const refGrid = boards[0] ? boards[0].grid : null;
        this.sharedQuest = createRandomQuest(langPack, dictSet, refGrid, this.lastQuestId);
        this.lastQuestId = this.sharedQuest.id;
        this.questTurnsLeft = QUEST_DURATION_PIECES * 2; // ~5 pieces per player
        this.sharedQuest.piecesLeft = QUEST_DURATION_PIECES;
        if (onSfx) onSfx('questStart');
      }
    }
  }

  handleQuestComplete(winnerIndex, boards) {
    if (!this.sharedQuest || boards.length < 2) return;
    const defenderIndex = winnerIndex === 0 ? 1 : 0;
    const defender = boards[defenderIndex];
    if (defender && defender.state !== 'gameover') {
      defender.receiveGarbage(1);
    }
    const pTag = winnerIndex === 0 ? '1UP' : '2UP';
    this.lastAttackBanner = `${pTag} QUEST!`;
    this.bannerTimer = 2.2;
    this.sharedQuest = null;
    this.questTurnsLeft = 0;
    this.questCooldown = QUEST_COOLDOWN_PIECES * 2;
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
