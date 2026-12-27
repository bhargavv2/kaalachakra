import { ArcadeController } from '../game/arcadeController.ts';
import {
  GAME_CATALOG,
  GAME_IDS,
  type ArcadeSnapshot,
  type GameId,
} from '../game/types.ts';
import { festivalObject3D, icon } from './icons.ts';
import { renderShareCardDataUrl } from './shareCard.ts';

interface HUDOptions {
  onQualityChange?: (lowQuality: boolean) => void;
  onSpotlightChange?: (game: GameId) => void;
}

const button = (action: string, label: string, extra = ''): string =>
  `<button type="button" data-action="${action}" ${extra}>${label}</button>`;

export class ArcadeHUD {
  readonly element = document.createElement('div');
  private snapshot: ArcadeSnapshot;
  private spotlight: GameId = 'holi';
  private draftName = '';
  private loginError = '';
  private shareOpen = false;
  private copyNotice = '';
  private lowQuality = false;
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
    this.draftName = this.snapshot.save.playerName;
    this.element.className = 'game-ui';
    container.append(this.element);

    const signal = this.abort.signal;
    this.element.addEventListener('click', this.onClick, { signal });
    this.element.addEventListener('submit', this.onSubmit, { signal });
    this.element.addEventListener('input', this.onInput, { signal });
    this.element.addEventListener('pointerdown', this.onPointerDown, { signal });
    window.addEventListener('pointerup', this.releaseSteer, { signal });
    window.addEventListener('pointercancel', this.releaseSteer, { signal });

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

  private renderLogin(): string {
    return `
      <div class="login-shell">
        <form class="login-card glass" data-form="login">
          <div class="login-emblems">
            ${GAME_IDS.map((id) => `<span class="mini-emblem">${festivalObject3D(id)}</span>`).join('')}
          </div>
          <p class="eyebrow">Festival City Arcade</p>
          <h1>KAALACHAKRA</h1>
          <p class="login-sub">Four joyful 3D festival games built for friends, family &amp; elders. Enter your name to step into the arcade.</p>
          <label class="name-field">
            <span>Player Name</span>
            <input
              type="text"
              data-input="login-name"
              placeholder="Enter your name (e.g. Aarav)"
              maxlength="20"
              value="${escapeAttr(this.draftName)}"
              autocomplete="name"
              required
            />
          </label>
          ${this.loginError ? `<p class="login-error" role="alert">${this.loginError}</p>` : ''}
          <button type="submit" class="primary login-submit">Enter Four Festival Games</button>
          <p class="byline-light">Developed by Bhargav Tanguturi</p>
        </form>
      </div>
    `;
  }

  private renderLobby(): string {
    const s = this.snapshot;
    return `
      <div class="lobby-shell">
        <header class="lobby-header glass">
          <div class="lobby-brand">
            <div class="brand-crest">${icon('crest')}</div>
            <div>
              <p class="eyebrow">Festival City Arcade</p>
              <h1>KAALACHAKRA</h1>
            </div>
          </div>
          <div class="lobby-profile">
            <span class="player-welcome">Playing as <strong>${escapeHtml(s.save.playerName || 'Player')}</strong></span>
            ${button('switch-player', 'Change Name', 'class="ghost-btn"')}
            ${button('mute', s.save.muted ? 'Sound: Off' : 'Sound: On', `aria-pressed="${!s.save.muted}"`)}
            ${button('motion', 'Reduced Motion', `aria-pressed="${s.save.reducedMotion}"`)}
          </div>
        </header>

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
                      <small>${best > 0 ? `Best: ${best}` : 'Ready to Play'}</small>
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

        <footer class="lobby-footer">
          <span>Every game includes a calm 4-move warm-up before the timer begins</span>
          <span>Developed by Bhargav Tanguturi</span>
        </footer>
      </div>
    `;
  }

  private renderPlayHud(): string {
    const s = this.snapshot;
    const cat = GAME_CATALOG[s.activeGame];
    const isTrial = s.phase === 'trial';
    const player = escapeHtml(s.save.playerName || 'Player');

    const trialBanner = isTrial
      ? `
        <div class="trial-banner glass" role="status" aria-live="polite">
          <div class="trial-badge">Warm-up Practice ${s.trialStep + 1} / ${s.trialTotal}</div>
          <p>${cat.trialInstruction}</p>
          <div class="trial-progress"><span style="width:${(s.trialStep / s.trialTotal) * 100}%"></span></div>
          ${button('skip-trial', 'Skip Practice', 'class="skip-btn"')}
        </div>
      `
      : '';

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
              <span class="mode-sub">${player} · ${isTrial ? 'Guided Practice' : 'Live Match'}</span>
              <strong class="game-heading">${cat.name} · ${cat.subtitle}</strong>
            </div>
          </div>
          <p class="live-callout" role="status" aria-live="polite"></p>
          <div class="arcade-stats">
            <span class="hud-pill gold">Score <strong data-stat="score">0</strong></span>
            <span class="hud-pill" data-stat-extra-box>Combo <strong data-stat="extra">0×</strong></span>
            <span class="arcade-timer" data-stat="timer">${isTrial ? 'Practice' : `${s.duration.toFixed(1)}s`}</span>
            ${button('mute', s.save.muted ? 'Muted' : 'Sound', `aria-pressed="${!s.save.muted}"`)}
            ${isTrial ? '' : button('pause', 'Pause')}
            ${button('lobby', 'Games')}
          </div>
        </header>
        ${trialBanner}
        ${steerPad}
      </div>
    `;
  }

  private renderShareBoard(r: NonNullable<ArcadeSnapshot['lastResult']>): string {
    const cat = GAME_CATALOG[r.gameId];
    const stars = '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars);
    return `
      <div class="overlay">
        <section class="share-board" role="dialog" aria-modal="true" aria-labelledby="share-h" style="--accent:${cat.accentHex}">
          <div class="share-art" style="background-image:url('./backgrounds/${r.gameId}.jpg')">
            <span class="share-crest">KAALACHAKRA · FESTIVAL CITY ARCADE</span>
            <div class="share-emblem">${festivalObject3D(r.gameId)}</div>
          </div>
          <div class="share-content">
            <p class="share-game">${cat.name} — ${cat.subtitle}</p>
            <h2 id="share-h">${escapeHtml(r.playerName)}</h2>
            <div class="share-score-box">
              <span class="share-points">${r.score}</span>
              <small>POINTS</small>
            </div>
            <div class="big-stars">${stars}</div>
            <p class="share-detail">${escapeHtml(r.detailLabel)}</p>
            <p class="share-credit">Developed by Bhargav Tanguturi</p>
            ${this.copyNotice ? `<p class="copy-toast">${this.copyNotice}</p>` : ''}
            <div class="share-actions">
              ${button('download-card', 'Download Score Card (PNG)', 'class="primary"')}
              ${button('copy-share', 'Copy Share Text')}
              ${button('close-share', 'Back')}
            </div>
          </div>
        </section>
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
            <p>Player: <strong>${escapeHtml(s.save.playerName || 'Player')}</strong> · Score: <strong>${s.score}</strong> · Time Left: <strong>${s.timeLeft.toFixed(1)}s</strong></p>
            <div class="modal-btns">
              ${button('resume', 'Resume', 'class="primary"')}
              ${button('restart', 'Restart Game')}
              ${button('quality', `Low Quality: ${this.lowQuality ? 'On' : 'Off'}`)}
              ${button('lobby', 'All Four Games')}
            </div>
          </section>
        </div>
      `;
    }

    if (s.phase === 'round_over' && s.lastResult) {
      if (this.shareOpen) {
        return this.renderShareBoard(s.lastResult);
      }
      const r = s.lastResult;
      const cat = GAME_CATALOG[r.gameId];
      const stars = '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars);

      return `
        <div class="overlay">
          <section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-h">
            <p class="eyebrow">${cat.name} · Round Complete</p>
            <h2 id="modal-h">${escapeHtml(r.playerName)}: ${r.score} pts</h2>
            <div class="big-stars">${stars}</div>
            <p>${escapeHtml(r.detailLabel)}</p>
            <div class="modal-btns">
              ${button('open-share', 'Share Score Card', 'class="primary"')}
              ${button('restart', 'Play Again')}
              ${button('lobby', 'All Four Games')}
            </div>
          </section>
        </div>
      `;
    }

    return '';
  }

  private render(): void {
    const s = this.snapshot;
    const container = this.element.parentElement;
    if (container) {
      container.dataset.phase = s.phase;
      container.dataset.game = s.activeGame;
    }

    const key = [
      s.phase,
      s.activeGame,
      s.trialStep,
      s.save.playerName,
      s.save.muted,
      s.save.reducedMotion,
      this.loginError,
      this.shareOpen,
      this.copyNotice,
    ].join('|');

    if (key !== this.renderKey) {
      this.renderKey = key;
      this.releaseSteer();
      if (s.phase === 'login') {
        this.element.innerHTML = this.renderLogin();
        this.element.querySelector<HTMLInputElement>('[data-input="login-name"]')?.focus();
      } else if (s.phase === 'lobby') {
        this.element.innerHTML = this.renderLobby();
      } else if (s.phase === 'trial' || s.phase === 'playing') {
        this.element.innerHTML = this.renderPlayHud();
      } else {
        this.element.innerHTML = this.renderPlayHud() + this.renderModal();
      }
    }

    if (s.phase === 'trial' || s.phase === 'playing' || s.phase === 'paused' || s.phase === 'round_over') {
      const scoreEl = this.element.querySelector('[data-stat="score"]');
      if (scoreEl) scoreEl.textContent = String(s.score);
      const timerEl = this.element.querySelector('[data-stat="timer"]');
      if (timerEl) timerEl.textContent = s.phase === 'trial' ? 'Practice' : `${s.timeLeft.toFixed(1)}s`;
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

  private onSubmit = (event: SubmitEvent): void => {
    const form = (event.target as Element).closest<HTMLFormElement>('[data-form="login"]');
    if (!form) return;
    event.preventDefault();
    if (!this.controller.loginPlayer(this.draftName)) {
      this.loginError = 'Please enter your name to play!';
      this.render();
      return;
    }
    this.loginError = '';
  };

  private onInput = (event: Event): void => {
    const target = event.target as HTMLInputElement;
    if (target.dataset.input === 'login-name') {
      this.draftName = target.value;
      if (this.loginError && this.draftName.trim().length > 0) {
        this.loginError = '';
      }
    }
  };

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
      this.shareOpen = false;
      this.copyNotice = '';
      this.controller.startGame(action.slice(5) as GameId);
      return;
    }
    switch (action) {
      case 'switch-player':
        this.draftName = this.snapshot.save.playerName;
        this.controller.switchPlayer();
        break;
      case 'skip-trial':
        this.controller.skipTrial();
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
        this.shareOpen = false;
        this.copyNotice = '';
        this.controller.restartCurrentRound();
        break;
      case 'lobby':
        this.shareOpen = false;
        this.copyNotice = '';
        this.controller.returnToLobby();
        break;
      case 'open-share':
        this.shareOpen = true;
        this.copyNotice = '';
        this.render();
        break;
      case 'close-share':
        this.shareOpen = false;
        this.copyNotice = '';
        this.render();
        break;
      case 'download-card':
        this.downloadShareCard();
        break;
      case 'copy-share':
        void this.copyShareText();
        break;
      default:
        break;
    }
  };

  private downloadShareCard(): void {
    const r = this.snapshot.lastResult;
    if (!r) return;
    const url = renderShareCardDataUrl(r);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `kaalachakra-${r.gameId}-${r.score}.png`;
    a.click();
    this.copyNotice = 'Score card PNG saved!';
    this.render();
  }

  private async copyShareText(): Promise<void> {
    const r = this.snapshot.lastResult;
    if (!r) return;
    const cat = GAME_CATALOG[r.gameId];
    const msg = `${r.playerName} scored ${r.score} pts (${'★'.repeat(r.stars)}) in KAALACHAKRA — ${cat.name}: ${cat.subtitle}! Play at ${window.location.origin}${window.location.pathname}`;
    try {
      await navigator.clipboard.writeText(msg);
      this.copyNotice = 'Score message copied cleanly!';
    } catch {
      this.copyNotice = msg;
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
}

function escapeAttr(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function escapeHtml(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
