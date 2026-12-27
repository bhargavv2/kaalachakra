import { ArcadeController } from '../game/arcadeController.ts';
import { isCosmeticUnlocked } from '../game/storage.ts';
import {
  ACHIEVEMENTS,
  GAME_CATALOG,
  GAME_IDS,
  getTodaySeedCode,
  type ArcadeSnapshot,
  type CosmeticId,
  type GameId,
} from '../game/types.ts';
import { festivalObject3D, icon } from './icons.ts';

interface HUDOptions {
  onQualityChange?: (lowQuality: boolean) => void;
  onSpotlightChange?: (game: GameId) => void;
}

type LobbyTab = 'boards' | 'family' | 'trophies';

const button = (action: string, label: string, extra = ''): string =>
  `<button type="button" data-action="${action}" ${extra}>${label}</button>`;

export class ArcadeHUD {
  readonly element = document.createElement('div');
  private snapshot: ArcadeSnapshot;
  private tab: LobbyTab = 'boards';
  private spotlight: GameId = 'holi';
  private familyCount = 2;
  private familyNames = ['Player 1', 'Player 2', 'Player 3', 'Player 4'];
  private familyGame: GameId = 'holi';
  private lowQuality = false;
  private copyNotice = '';
  private renderKey = '';
  private unsubscribe: () => void;
  private abort = new AbortController();
  private heldSteerBtn: HTMLButtonElement | null = null;

  constructor(
    container: HTMLElement,
    private readonly controller: ArcadeController,
    private readonly options: HUDOptions = {},
  ) {
    this.snapshot = controller.getSnapshot();
    this.element.className = 'game-ui';
    container.append(this.element);

    const signal = this.abort.signal;
    this.element.addEventListener('click', this.onClick, { signal });
    this.element.addEventListener('pointerdown', this.onPointerDown, { signal });
    window.addEventListener('pointerup', this.releaseSteer, { signal });
    window.addEventListener('pointercancel', this.releaseSteer, { signal });
    this.element.addEventListener('change', this.onInputChange, { signal });

    this.unsubscribe = controller.subscribe((next) => {
      this.snapshot = next;
      this.render();
    });
  }

  destroy(): void {
    this.releaseSteer();
    this.unsubscribe();
    this.abort.abort();
    this.element.remove();
  }

  private renderLobby(): string {
    const s = this.snapshot;
    const totalBest = Object.values(s.save.bestScores).reduce((sum, v) => sum + (v ?? 0), 0);
    const trophyCount = s.save.achievements.length;
    const todaySeed = getTodaySeedCode();

    const header = `
      <header class="lobby-header glass">
        <div class="lobby-brand">
          <div class="brand-crest">${icon('crest')}</div>
          <div>
            <p class="eyebrow">Festival City Arcade</p>
            <h1>KAALACHAKRA</h1>
          </div>
        </div>
        <div class="lobby-profile">
          <label class="player-tag">
            <span>Player</span>
            <input type="text" data-input="player-name" maxlength="16" value="${escapeAttr(s.save.playerName)}" aria-label="Player name" />
          </label>
          <span class="stat-badge" title="Combined high scores">Total Best <strong>${totalBest}</strong></span>
          ${button('mute', s.save.muted ? 'Sound: Off' : 'Sound: On', `aria-pressed="${!s.save.muted}"`)}
          ${button('motion', 'Reduced Motion', `aria-pressed="${s.save.reducedMotion}"`)}
        </div>
      </header>
    `;

    const modeTabs = `
      <nav class="mode-strip" aria-label="Game Modes">
        ${button('tab-boards', '🎨 Quick Play', `class="mode-btn" aria-pressed="${this.tab === 'boards'}"`)}
        ${button('start-championship', '🏆 Championship (All 4)', 'class="mode-btn accent"')}
        ${button('start-daily', `📅 Daily Challenge (${todaySeed})`, 'class="mode-btn"')}
        ${button('tab-family', '👨‍👩‍👧‍👦 Family Pass & Play', `class="mode-btn" aria-pressed="${this.tab === 'family'}"`)}
        ${button('tab-trophies', `🎖️ Trophies (${trophyCount}/${ACHIEVEMENTS.length})`, `class="mode-btn" aria-pressed="${this.tab === 'trophies'}"`)}
      </nav>
    `;

    let body = '';
    if (this.tab === 'boards') {
      body = `
        <section class="boards-grid" aria-label="Select a Festival Game">
          ${GAME_IDS.map((id) => {
            const g = GAME_CATALOG[id];
            const best = s.save.bestScores[id] ?? 0;
            const stars = s.save.bestStars[id] ?? 0;
            const starHtml = stars > 0 ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '☆☆☆';
            return `
              <article class="board-3d ${this.spotlight === id ? 'is-focused' : ''}" data-game-card="${id}" style="--accent:${g.accentHex}; --sec:${g.secondaryHex}">
                <div class="board-banner" style="background-image:url('./backgrounds/${id}.jpg')">
                  <span class="board-pill">${g.controlHint}</span>
                  <div class="board-emblem">${festivalObject3D(id)}</div>
                </div>
                <div class="board-body">
                  <div class="board-title-row">
                    <div>
                      <p class="board-festival">${g.name}</p>
                      <h2>${g.subtitle}</h2>
                    </div>
                    <div class="board-score-meta">
                      <span class="stars" aria-label="${stars} stars">${starHtml}</span>
                      <small>${best > 0 ? `Best: ${best}` : 'Unplayed'}</small>
                    </div>
                  </div>
                  <p class="board-desc">${g.tagline}</p>
                  <div class="board-actions">
                    ${button(`play-${id}`, `Play ${g.name}`, 'class="primary play-cta"')}
                  </div>
                </div>
              </article>
            `;
          }).join('')}
        </section>
      `;
    } else if (this.tab === 'family') {
      body = `
        <section class="panel-card glass" aria-label="Family Pass and Play setup">
          <h2>Family Mode · Pass & Play</h2>
          <p class="panel-sub">Take turns on the same device using the exact same challenge seed and compare scores!</p>
          <div class="family-row">
            <label>Players:
              <select data-input="family-count" aria-label="Number of players">
                ${[2, 3, 4].map((n) => `<option value="${n}" ${this.familyCount === n ? 'selected' : ''}>${n} Players</option>`).join('')}
              </select>
            </label>
            <label>Festival:
              <select data-input="family-game" aria-label="Festival game">
                ${GAME_IDS.map((id) => `<option value="${id}" ${this.familyGame === id ? 'selected' : ''}>${GAME_CATALOG[id].name} — ${GAME_CATALOG[id].subtitle}</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="family-names">
            ${Array.from({ length: this.familyCount }, (_, idx) => `
              <label>Player ${idx + 1}
                <input type="text" data-input="fam-name-${idx}" maxlength="16" value="${escapeAttr(this.familyNames[idx])}" />
              </label>
            `).join('')}
          </div>
          <div class="panel-actions">
            ${button('launch-family', 'Start Family Match', 'class="primary"')}
            ${button('tab-boards', 'Back to Games')}
          </div>
        </section>
      `;
    } else {
      const cosmetics: Array<{ id: CosmeticId; name: string; req: string }> = [
        { id: 'classic', name: 'Classic Sandstone', req: 'Unlocked by default' },
        { id: 'royal_gold', name: 'Royal Gold Aura', req: 'Cut a rival kite in Sankranti' },
        { id: 'prism_aura', name: 'Prism Combo Glow', req: 'Reach 5× streak in Holi' },
      ];
      body = `
        <section class="panel-card glass" aria-label="Trophies and Cosmetics">
          <h2>Festival Achievements & Styles</h2>
          <div class="achievements-grid">
            ${ACHIEVEMENTS.map((a) => {
              const earned = s.save.achievements.includes(a.id);
              return `<div class="ach-item ${earned ? 'earned' : ''}"><strong>${earned ? '🏆' : '🔒'} ${a.title}</strong><small>${a.description}</small></div>`;
            }).join('')}
          </div>
          <h3>Unlocked Courtyard Themes</h3>
          <div class="cosmetics-row">
            ${cosmetics.map((c) => {
              const unlocked = isCosmeticUnlocked(s.save, c.id);
              return button(
                `cosmetic-${c.id}`,
                `<strong>${c.name}</strong><small>${unlocked ? (s.save.cosmetic === c.id ? 'Equipped' : 'Click to Equip') : c.req}</small>`,
                `class="cosmetic-btn" ${unlocked ? '' : 'disabled'} aria-pressed="${s.save.cosmetic === c.id}"`,
              );
            }).join('')}
          </div>
        </section>
      `;
    }

    return `
      <div class="lobby-shell">
        ${header}
        ${modeTabs}
        ${body}
        <footer class="lobby-footer">
          <span>KAALACHAKRA · Four Festivals, Four Worlds</span>
          <span>Developed by Bhargav Tanguturi</span>
        </footer>
      </div>
    `;
  }

  private renderPlayHud(): string {
    const s = this.snapshot;
    const cat = GAME_CATALOG[s.activeGame];
    const modeLabel =
      s.mode === 'championship'
        ? `Championship · ${s.championshipIndex + 1}/4`
        : s.mode === 'daily'
          ? `Daily ${s.seedCode} · ${s.championshipIndex + 1}/4`
          : s.mode === 'family'
            ? `Family: ${s.familyPlayers[s.familyTurnIndex]} (${s.familyTurnIndex + 1}/${s.familyPlayers.length})`
            : `${cat.name} — ${cat.subtitle}`;

    const showSteer = s.activeGame === 'sankranti' || s.activeGame === 'onam';
    const steerPad =
      s.activeGame === 'onam'
        ? `<footer class="arcade-dock">${button('steer-L', '← Steer Left', 'class="steer-btn glass" data-steer="L"')}<span class="dock-tip glass">${cat.controlHint}</span>${button('steer-R', 'Steer Right →', 'class="steer-btn glass" data-steer="R"')}</footer>`
        : showSteer
          ? `<footer class="arcade-dock"><div class="kite-pad glass">${button('steer-U', '↑', 'data-steer="U"')}<div class="kite-row">${button('steer-L', '←', 'data-steer="L"')}${button('steer-D', '↓', 'data-steer="D"')}${button('steer-R', '→', 'data-steer="R"')}</div></div><span class="dock-tip glass">${cat.controlHint}</span></footer>`
          : `<footer class="arcade-dock"><span class="dock-tip glass">${cat.controlHint}</span></footer>`;

    return `
      <div class="play-hud" style="--accent:${cat.accentHex}">
        <header class="arcade-top glass">
          <div class="arcade-id">
            ${icon(s.activeGame)}
            <div>
              <span class="mode-sub">${modeLabel}</span>
              <strong class="game-heading">${cat.name} · ${cat.subtitle}</strong>
            </div>
          </div>
          <p class="live-callout" role="status" aria-live="polite"></p>
          <div class="arcade-stats">
            <span class="hud-pill gold">Score <strong data-stat="score">0</strong></span>
            <span class="hud-pill" data-stat-extra-box>Combo <strong data-stat="extra">0×</strong></span>
            <span class="arcade-timer" data-stat="timer">${s.duration.toFixed(1)}s</span>
            ${button('mute', s.save.muted ? 'Muted' : 'Sound', `aria-pressed="${!s.save.muted}"`)}
            ${button('pause', 'Pause')}
            ${button('lobby', 'Games')}
          </div>
        </header>
        ${steerPad}
      </div>
    `;
  }

  private renderModal(): string {
    const s = this.snapshot;
    if (s.phase === 'paused') {
      return `
        <div class="overlay">
          <section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-h">
            <p class="eyebrow">Game Paused</p>
            <h2 id="modal-h">${GAME_CATALOG[s.activeGame].name} — ${GAME_CATALOG[s.activeGame].subtitle}</h2>
            <p>Score: <strong>${s.score}</strong> · Time Left: <strong>${s.timeLeft.toFixed(1)}s</strong></p>
            <div class="modal-btns">
              ${button('resume', 'Resume', 'class="primary"')}
              ${button('restart', 'Restart Round')}
              ${button('quality', `Low Quality: ${this.lowQuality ? 'On' : 'Off'}`)}
              ${button('lobby', 'Back to Game Selection')}
            </div>
          </section>
        </div>
      `;
    }

    if (s.phase === 'round_over' && s.lastResult) {
      const r = s.lastResult;
      const cat = GAME_CATALOG[r.gameId];
      const stars = '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars);
      const hasMoreChamp =
        (s.mode === 'championship' || s.mode === 'daily') && s.championshipIndex + 1 < s.championshipTotal;
      const hasMoreFam =
        s.mode === 'family' && s.familyTurnIndex + 1 < s.familyPlayers.length;
      const nextLabel = hasMoreChamp
        ? `Next Festival: ${GAME_CATALOG[GAME_IDS[s.championshipIndex + 1]].name}`
        : hasMoreFam
          ? `Next Turn: ${s.familyPlayers[s.familyTurnIndex + 1]}`
          : s.mode === 'championship' || s.mode === 'daily' || s.mode === 'family'
            ? 'View Final Standings'
            : 'Play Again';

      const achHtml =
        s.newlyUnlocked.length > 0
          ? `<div class="unlock-banner">🎉 Unlocked: ${s.newlyUnlocked.map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.title ?? id).join(', ')}</div>`
          : '';

      return `
        <div class="overlay">
          <section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-h">
            <p class="eyebrow">${cat.name} · Round Complete</p>
            <h2 id="modal-h">${r.playerName}: ${r.score} pts</h2>
            <div class="big-stars">${stars}</div>
            <p>${r.detailLabel}</p>
            ${achHtml}
            ${this.copyNotice ? `<p class="copy-toast">${this.copyNotice}</p>` : ''}
            <div class="modal-btns">
              ${button('next', nextLabel, 'class="primary"')}
              ${button('share-result', 'Share Score & Invite Seed')}
              ${button('lobby', 'Game Selection Lobby')}
            </div>
          </section>
        </div>
      `;
    }

    // Championship / Daily / Family Final Podium Summary
    let podiumHtml = '';
    if (s.mode === 'family') {
      const sorted = [...s.familyBoard].sort((a, b) => b.total - a.total);
      podiumHtml = `
        <ol class="podium-list">
          ${sorted.map((p, idx) => `<li><strong>#${idx + 1} ${p.name}</strong><span>${p.total} pts</span></li>`).join('')}
        </ol>
      `;
    } else {
      const total = s.championshipResults.reduce((acc, item) => acc + item.score, 0);
      podiumHtml = `
        <p class="grand-total">Grand Combined Score: <strong>${total} pts</strong></p>
        <ol class="podium-list">
          ${s.championshipResults.map((res) => `<li><strong>${GAME_CATALOG[res.gameId].name}</strong><span>${res.score} pts · ${'★'.repeat(res.stars)}</span></li>`).join('')}
        </ol>
      `;
    }

    return `
      <div class="overlay">
        <section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-h">
          <p class="eyebrow">${s.mode === 'daily' ? `Daily Challenge · ${s.seedCode}` : s.mode === 'family' ? 'Family Champions' : 'Championship Complete'}</p>
          <h2 id="modal-h">Festival Champions!</h2>
          ${podiumHtml}
          ${this.copyNotice ? `<p class="copy-toast">${this.copyNotice}</p>` : ''}
          <div class="modal-btns">
            ${button('share-result', 'Copy Results & Share Link')}
            ${button('lobby', 'Return to 3D Game Boards', 'class="primary"')}
          </div>
        </section>
      </div>
    `;
  }

  private render(): void {
    const s = this.snapshot;
    const isLobby = s.phase === 'lobby';
    const isHud = s.phase === 'playing';
    const container = this.element.parentElement;
    if (container) {
      container.dataset.phase = s.phase;
      container.dataset.game = s.activeGame;
      container.dataset.cosmetic = s.save.cosmetic;
    }

    const key = [
      s.phase,
      s.activeGame,
      s.mode,
      s.seedCode,
      isLobby ? this.tab : '',
      isLobby ? this.familyCount : '',
      isLobby ? this.familyGame : '',
      s.save.muted,
      s.save.reducedMotion,
      s.save.cosmetic,
      s.save.achievements.length,
      s.championshipIndex,
      s.familyTurnIndex,
      this.copyNotice,
    ].join('|');

    if (key !== this.renderKey) {
      this.renderKey = key;
      this.releaseSteer();
      if (isLobby) {
        this.element.innerHTML = this.renderLobby();
      } else if (isHud) {
        this.element.innerHTML = this.renderPlayHud();
      } else {
        this.element.innerHTML = this.renderPlayHud() + this.renderModal();
      }
    }

    if (s.phase === 'playing' || s.phase === 'paused' || s.phase === 'round_over') {
      const scoreEl = this.element.querySelector('[data-stat="score"]');
      if (scoreEl) scoreEl.textContent = String(s.score);
      const timerEl = this.element.querySelector('[data-stat="timer"]');
      if (timerEl) timerEl.textContent = `${s.timeLeft.toFixed(1)}s`;
      const calloutEl = this.element.querySelector('.live-callout');
      const callout =
        s.holi?.lastCallout ??
        s.diwali?.lastCallout ??
        s.sankranti?.lastCallout ??
        s.onam?.lastCallout ??
        '';
      if (calloutEl && calloutEl.textContent !== callout) calloutEl.textContent = callout;

      const extraBox = this.element.querySelector('[data-stat-extra-box]');
      if (extraBox) {
        if (s.activeGame === 'onam' && s.onam) {
          extraBox.innerHTML = `Rank <strong data-stat="extra">#${s.onam.rank}/4</strong>`;
        } else if (s.activeGame === 'sankranti') {
          extraBox.innerHTML = `Shields <strong data-stat="extra">${'❤️'.repeat(s.shields)}</strong>`;
        } else if (s.activeGame === 'diwali' && s.diwali) {
          extraBox.innerHTML = `Lit <strong data-stat="extra">${s.diwali.litCount}/12</strong>`;
        } else {
          extraBox.innerHTML = `Combo <strong data-stat="extra">${s.combo}×</strong>`;
        }
      }
    }
  }

  private onClick = (event: MouseEvent): void => {
    const el = event.target as Element;
    const card = el.closest<HTMLElement>('[data-game-card]');
    if (card) {
      const gid = card.dataset.gameCard as GameId;
      if (this.spotlight !== gid) {
        this.spotlight = gid;
        this.options.onSpotlightChange?.(gid);
      }
    }

    const btn = el.closest<HTMLButtonElement>('button[data-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action!;

    if (action.startsWith('play-')) {
      this.controller.startQuickPlay(action.slice(5) as GameId);
      return;
    }
    if (action.startsWith('cosmetic-')) {
      this.controller.setCosmetic(action.slice(9) as CosmeticId);
      return;
    }
    switch (action) {
      case 'tab-boards':
        this.tab = 'boards';
        this.render();
        break;
      case 'tab-family':
        this.tab = 'family';
        this.render();
        break;
      case 'tab-trophies':
        this.tab = 'trophies';
        this.render();
        break;
      case 'start-championship':
        this.controller.startChampionship();
        break;
      case 'start-daily':
        this.controller.startDailyChallenge(getTodaySeedCode());
        break;
      case 'launch-family':
        this.controller.startFamilyMode(this.familyNames.slice(0, this.familyCount), this.familyGame);
        break;
      case 'mute':
        this.controller.toggleMute();
        break;
      case 'motion':
        this.controller.setReducedMotion(!this.snapshot.save.reducedMotion);
        break;
      case 'quality':
        this.lowQuality = !this.lowQuality;
        this.options.onQualityChange?.(this.lowQuality);
        this.render();
        break;
      case 'pause':
        this.controller.pause();
        break;
      case 'resume':
        this.controller.resume();
        break;
      case 'restart':
        this.controller.restartCurrentRound();
        break;
      case 'next':
        this.copyNotice = '';
        this.controller.nextTurnOrRound();
        break;
      case 'lobby':
        this.copyNotice = '';
        this.controller.returnToLobby();
        break;
      case 'share-result':
        void this.shareResults();
        break;
      default:
        break;
    }
  };

  private async shareResults(): Promise<void> {
    const s = this.snapshot;
    const url = `${window.location.origin}${window.location.pathname}?daily=${encodeURIComponent(s.seedCode)}`;
    const summary =
      s.mode === 'championship' || s.mode === 'daily'
        ? `KAALACHAKRA ${s.seedCode} Score: ${s.championshipResults.reduce((a, b) => a + b.score, 0)} pts! Beat my seed: ${url}`
        : `KAALACHAKRA (${GAME_CATALOG[s.activeGame].name}): ${s.lastResult?.score ?? s.score} pts! Play here: ${url}`;
    try {
      await navigator.clipboard.writeText(summary);
      this.copyNotice = 'Result & Challenge Seed copied to clipboard!';
    } catch {
      this.copyNotice = `Share Seed: ${s.seedCode}`;
    }
    this.render();
  }

  private onPointerDown = (event: PointerEvent): void => {
    const btn = (event.target as Element).closest<HTMLButtonElement>('[data-steer]');
    if (!btn) return;
    this.heldSteerBtn = btn;
    const dir = btn.dataset.steer as 'L' | 'R' | 'U' | 'D';
    this.controller.pressButtonSteer(dir, true);
  };

  private releaseSteer = (): void => {
    if (!this.heldSteerBtn) return;
    const dir = this.heldSteerBtn.dataset.steer as 'L' | 'R' | 'U' | 'D';
    this.heldSteerBtn = null;
    this.controller.pressButtonSteer(dir, false);
  };

  private onInputChange = (event: Event): void => {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    const kind = target.dataset.input;
    if (!kind) return;
    if (kind === 'player-name') {
      this.controller.setPlayerName(target.value);
    } else if (kind === 'family-count') {
      this.familyCount = Number(target.value);
      this.render();
    } else if (kind === 'family-game') {
      this.familyGame = target.value as GameId;
    } else if (kind.startsWith('fam-name-')) {
      const idx = Number(kind.slice(9));
      this.familyNames[idx] = target.value || `Player ${idx + 1}`;
    }
  };
}

function escapeAttr(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
