/* ============================================
   PROJECT RETRO — pacman-ui.js
   UI controller for Pac-Man.
   ============================================ */

const TILE_SIZE  = 28;
const C_W        = COLS * TILE_SIZE;
const C_H        = ROWS * TILE_SIZE;

// Smooth movement — lerp speed (0-1, higher = snappier)
const LERP_SPEED = 0.18;

const GHOST_COLORS = {
  blinky : '#ff3c3c',
  pinky  : '#ff69b4',
  inky   : '#00b4ff',
  clyde  : '#ffb800',
};

const TUTORIAL_STEPS = [
  {
    title : 'STEP 1 — HOW PAC-MAN WORKS',
    text  : 'Eat all the dots to complete the level. Avoid the ghosts or you lose a life. You have 3 lives total!',
  },
  {
    title : 'STEP 2 — WATCH THE AI NAVIGATE',
    text  : 'I use BFS pathfinding to find the nearest dot while avoiding ghost positions. Watch how I plan each move!',
  },
  {
    title : 'STEP 3 — POWER PELLETS!',
    text  : 'The big flashing dots in the corners are power pellets. Eat one and the ghosts turn blue — then you can eat them!',
  },
  {
    title : 'STEP 4 — GHOST PERSONALITIES',
    text  : 'Each ghost behaves differently. Blinky chases directly. Pinky targets ahead of you. Inky and Clyde have their own tricks!',
  },
  {
    title : 'STEP 5 — BLINKY THE CHASER',
    text  : 'The red ghost Blinky always heads straight for you. He gets faster as the level goes on. Never let him corner you!',
  },
  {
    title : 'STEP 6 — SCATTER MODE',
    text  : 'Ghosts alternate between chasing and scatter mode. In scatter, each ghost retreats to its own corner. Use this to your advantage!',
  },
  {
    title : 'STEP 7 — CLEAR ALL DOTS',
    text  : 'Eat every single dot to complete the level. The maze resets but ghosts get faster each level. How far can you go?',
  },
  {
    title : 'STEP 8 — YOU\'RE READY!',
    text  : 'That\'s everything! Arrow keys to move, eat dots, avoid ghosts, use power pellets wisely. Sammy believes in you!',
  },
];


class PacManUI {
  constructor(canvasId) {
    this.canvas       = document.getElementById(canvasId);
    this.ctx          = this.canvas.getContext('2d');
    this.canvas.width  = C_W;
    this.canvas.height = C_H;

    this.engine = new PacManEngine();
    this.ai     = new PacManAI(this.engine);

    this.mode         = 'tutorial';

    // Tutorial
    this._stepShown     = -1;
    this._waitingForKey = false;
    this._awaitingFirst = false;
    this._fullText      = '';
    this._typedText     = '';
    this._typewriterIdx = 0;
    this._typewriterTimer = null;

    // Overlay
    this._overlay     = null;
    this._overlayData = {};
    this._overlayTimer = null;

    // Animation
    this._pulse       = 0;
    this._ghostFlash  = 0;

    // Smooth interpolated positions (pixel coords)
    this._smoothPac    = null;  // { px, py }
    this._smoothGhosts = {};    // { name: { px, py } }
    this._rafId        = null;  // requestAnimationFrame ID
    this._lastState    = null;  // last engine state for smooth loop

    // Audio
    this._audioCtx    = null;

    // Voice
    this.voiceEnabled = true;
    this._lastSpoken  = '';

    // Scores
    this._dotsForStep = [3,6,9,12,15,18,21,24]; // dot counts that trigger steps

    this._bindCallbacks();
  }


  /* ═══════════════════════════════════════════
     CALLBACKS
     ═══════════════════════════════════════════ */

  _bindCallbacks() {
    this.engine.onStateChange = (state) => {
      this._lastState = state;
      // Update ghost flash counter
      this._ghostFlash++;
    };

    this.engine.onDotEaten = (score) => {
      this._playDotSound();
      if (this.mode === 'tutorial') {
        this._checkTutorialStep(this.engine.dotsEaten);
      }
    };

    this.engine.onPowerEaten = () => {
      this._playPowerSound();
    };

    this.engine.onGhostEaten = () => {
      this._playGhostEatenSound();
    };

    this.engine.onDeath = (data) => {
      this._playDeathSound();
    };

    this.engine.onGameOver = (data) => {
      if (this.mode === 'tutorial') {
        setTimeout(() => {
          this._stepShown     = -1;
          this._waitingForKey = false;
          this.engine.start();
          this.engine.pause();
          this._awaitingFirst = true;
          this._showWaitPrompt();
        }, 2000);
        return;
      }

      const prevHigh    = parseInt(localStorage.getItem('pacman-highscore') || '0');
      const isHighScore = data.score > prevHigh;
      if (isHighScore) localStorage.setItem('pacman-highscore', data.score);
      if (data.score > 0) {
        this._saveScore(data.score, data.level);
        this._renderScoresPanel(data.score);
      }
      const tip = this._pickTip(data);
      this._showOverlay('gameover', { ...data, isHighScore, tip }, 0);
      if (this.voiceEnabled) this._speak(`Game over! You scored ${data.score} points. ${tip.title}. Press R to restart!`);
    };

    this.engine.onLevelComplete = (data) => {
      this._showOverlay('levelcomplete', data, 2000);
      if (this.voiceEnabled) this._speak(`Level ${data.level - 1} complete! Get ready for level ${data.level}!`);
    };

    this.engine.onScoreUpdate = (data) => {
      const scoreEl = document.getElementById('live-score');
      if (scoreEl && this.mode === 'player') {
        scoreEl.textContent = String(data.score).padStart(5, '0');
      }
    };

    // Start the smooth render loop
    this._startSmoothLoop();
  }


  /* ─────────────────────────────────────────
     _startSmoothLoop()
     requestAnimationFrame loop that lerps
     all entity positions for smooth motion.
     ─────────────────────────────────────────── */
  _startSmoothLoop() {
    const loop = () => {
      this._rafId = requestAnimationFrame(loop);
      if (!this._lastState) return;

      const state = this._lastState;
      this._pulse      += 0.06;

      // ── AI tick — only in tutorial mode ──
      if (this.mode === 'tutorial' && this.ai.isActive && this._lastState) {
        this.ai.tick(this._lastState);
      }

      // ── Init smooth positions if not set ──
      if (!this._smoothPac) {
        this._smoothPac = {
          px: state.pac.x * TILE_SIZE + TILE_SIZE / 2,
          py: state.pac.y * TILE_SIZE + TILE_SIZE / 2,
        };
      }
      state.ghosts.forEach(g => {
        if (!this._smoothGhosts[g.name]) {
          this._smoothGhosts[g.name] = {
            px: g.x * TILE_SIZE + TILE_SIZE / 2,
            py: g.y * TILE_SIZE + TILE_SIZE / 2,
          };
        }
      });

      // ── Lerp Pac-Man toward target tile ──
      const pacTargetX = state.pac.x * TILE_SIZE + TILE_SIZE / 2;
      const pacTargetY = state.pac.y * TILE_SIZE + TILE_SIZE / 2;
      this._smoothPac.px += (pacTargetX - this._smoothPac.px) * LERP_SPEED;
      this._smoothPac.py += (pacTargetY - this._smoothPac.py) * LERP_SPEED;

      // ── Lerp each ghost toward target tile ──
      state.ghosts.forEach(g => {
        const sg = this._smoothGhosts[g.name];
        const tx = g.x * TILE_SIZE + TILE_SIZE / 2;
        const ty = g.y * TILE_SIZE + TILE_SIZE / 2;
        sg.px += (tx - sg.px) * LERP_SPEED;
        sg.py += (ty - sg.py) * LERP_SPEED;
      });

      this._renderSmooth(state);
    };

    this._rafId = requestAnimationFrame(loop);
  }


  /* ═══════════════════════════════════════════
     RENDERING
     ═══════════════════════════════════════════ */

  _renderSmooth(state) {
    const ctx = this.ctx;
    ctx.fillStyle = '#010801';
    ctx.fillRect(0, 0, C_W, C_H);

    this._drawMaze(state.maze);
    this._drawDots(state.maze);

    // Draw ghosts using smooth pixel positions
    state.ghosts.forEach(g => {
      const sg = this._smoothGhosts[g.name];
      if (sg) this._drawGhost(g, sg.px, sg.py);
    });

    // Draw Pac-Man using smooth pixel position
    if (this._smoothPac) {
      this._drawPacAt(state.pac, this._smoothPac.px, this._smoothPac.py);
    }

    if (this._overlay === 'paused')        this._drawPauseOverlay();
    if (this._overlay === 'gameover')      this._drawGameOverOverlay();
    if (this._overlay === 'levelcomplete') this._drawLevelCompleteOverlay();

    this._drawHUD(state);
    this._drawModeLabel();

    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let y = 0; y < C_H; y += 4) ctx.fillRect(0, y, C_W, 2);
  }

  // Keep old _render as alias for overlay loops
  _render(state) {
    if (state) this._lastState = state;
    if (this._lastState) this._renderSmooth(this._lastState);
  }


  _drawHUD(state) {
    // Lives
    const ctx = this.ctx;
    ctx.fillStyle = '#ffff00';
    ctx.font      = '7px "Press Start 2P"';
    ctx.textAlign = 'right';
    ctx.fillText(`❤ ${state.lives}  LVL ${state.level}  ${String(state.score).padStart(5,'0')}`, C_W - 6, C_H - 6);
    ctx.textAlign = 'left';
  }


  _drawMaze(maze) {
    const ctx = this.ctx;
    maze.forEach((row, r) => {
      row.forEach((tile, c) => {
        if (tile === TILE_WALL) {
          ctx.fillStyle   = '#0022aa';
          ctx.fillRect(c*TILE_SIZE, r*TILE_SIZE, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = '#0044cc';
          ctx.lineWidth   = 1;
          ctx.strokeRect(c*TILE_SIZE+0.5, r*TILE_SIZE+0.5, TILE_SIZE-1, TILE_SIZE-1);
        } else if (tile === TILE_HOUSE) {
          ctx.fillStyle = '#001133';
          ctx.fillRect(c*TILE_SIZE, r*TILE_SIZE, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = '#ff69b455';
          ctx.lineWidth   = 1;
          ctx.strokeRect(c*TILE_SIZE+0.5, r*TILE_SIZE+0.5, TILE_SIZE-1, TILE_SIZE-1);
        }
      });
    });
  }


  _drawDots(maze) {
    const ctx = this.ctx;
    maze.forEach((row, r) => {
      row.forEach((tile, c) => {
        const cx = c * TILE_SIZE + TILE_SIZE / 2;
        const cy = r * TILE_SIZE + TILE_SIZE / 2;

        if (tile === TILE_DOT) {
          ctx.fillStyle = '#ffb800cc';
          ctx.beginPath();
          ctx.arc(cx, cy, 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === TILE_POWER) {
          const pulse = 0.7 + 0.3 * Math.abs(Math.sin(this._pulse));
          ctx.fillStyle   = `rgba(255, 184, 0, ${pulse})`;
          ctx.shadowBlur  = 8 * pulse;
          ctx.shadowColor = '#ffb800';
          ctx.beginPath();
          ctx.arc(cx, cy, 6 * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      });
    });
  }


  _drawGhost(g, cx, cy) {
    const ctx = this.ctx;
    const r   = TILE_SIZE / 2 - 3;

    if (g.eaten) {
      ctx.fillStyle = 'white';
      ctx.beginPath(); ctx.arc(cx-4, cy-2, 3, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx+4, cy-2, 3, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#0000cc';
      ctx.beginPath(); ctx.arc(cx-4, cy-2, 1.5, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx+4, cy-2, 1.5, 0, Math.PI*2); ctx.fill();
      return;
    }

    let color;
    if (g.frightened) {
      const flash = this._ghostFlash % 8 < 4;
      color = flash ? '#ffffff' : '#2222cc';
    } else {
      color = GHOST_COLORS[g.name] || '#ff3c3c';
    }

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy - r*0.1, r, Math.PI, 0);
    ctx.lineTo(cx + r, cy + r*0.9);
    for (let i = 0; i < 3; i++) {
      const wx = cx + r - i*(r*2/3) - r/3;
      ctx.lineTo(wx, cy + r*0.3);
      ctx.lineTo(wx - r/3, cy + r*0.9);
    }
    ctx.lineTo(cx - r, cy + r*0.9);
    ctx.closePath();
    ctx.fill();

    if (!g.frightened) {
      ctx.fillStyle = 'white';
      ctx.beginPath(); ctx.arc(cx-r*0.3, cy-r*0.15, r*0.28, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx+r*0.3, cy-r*0.15, r*0.28, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#0000cc';
      ctx.beginPath(); ctx.arc(cx-r*0.3+g.dir.x*2, cy-r*0.15+g.dir.y*2, r*0.14, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx+r*0.3+g.dir.x*2, cy-r*0.15+g.dir.y*2, r*0.14, 0, Math.PI*2); ctx.fill();
    } else {
      ctx.fillStyle = '#ffffff88';
      ctx.beginPath(); ctx.arc(cx-r*0.3, cy-r*0.1, r*0.15, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx+r*0.3, cy-r*0.1, r*0.15, 0, Math.PI*2); ctx.fill();
    }
  }

  // Keep old _drawGhosts for any legacy calls
  _drawGhosts(ghosts) {
    ghosts.forEach(g => {
      const cx = g.x * TILE_SIZE + TILE_SIZE / 2;
      const cy = g.y * TILE_SIZE + TILE_SIZE / 2;
      this._drawGhost(g, cx, cy);
    });
  }


  _drawPacAt(pac, cx, cy) {
    const ctx   = this.ctx;
    const r     = TILE_SIZE / 2 - 3;
    const mouth = 0.1 + 0.3 * Math.abs(Math.sin(pac.mouth));
    const d     = pac.dir;
    const angle = d.x === 1 ? 0 : d.x === -1 ? Math.PI : d.y === 1 ? Math.PI/2 : -Math.PI/2;

    ctx.fillStyle   = '#ffff00';
    ctx.shadowBlur  = 6;
    ctx.shadowColor = '#ffff0066';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, angle + mouth, angle + Math.PI * 2 - mouth);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Legacy alias
  _drawPac(pac) {
    const cx = pac.x * TILE_SIZE + TILE_SIZE / 2;
    const cy = pac.y * TILE_SIZE + TILE_SIZE / 2;
    this._drawPacAt(pac, cx, cy);
  }


  _drawModeLabel() {
    const isPlayer = this.mode === 'player';
    this.ctx.fillStyle = isPlayer ? '#00ff41' : '#ffb800';
    this.ctx.font      = '7px "Press Start 2P"';
    this.ctx.fillText(isPlayer ? '★ PLAYER MODE' : '★ AI TUTORIAL', 8, 16);
  }


  /* ═══════════════════════════════════════════
     OVERLAYS
     ═══════════════════════════════════════════ */

  _showOverlay(type, data = {}, duration = 0) {
    this._overlay     = type;
    this._overlayData = data;
    if (this._overlayTimer) clearTimeout(this._overlayTimer);

    const loop = () => {
      if (this._overlay === type) {
        this._render(this.engine.getState());
        requestAnimationFrame(loop);
      }
    };
    requestAnimationFrame(loop);

    if (duration > 0) {
      this._overlayTimer = setTimeout(() => {
        this._overlay = null;
        this._render(this.engine.getState());
      }, duration);
    }
  }

  _hideOverlay() {
    this._overlay = null;
    if (this._overlayTimer) clearTimeout(this._overlayTimer);
    this._render(this.engine.getState());
  }


  _drawPauseOverlay() {
    const ctx = this.ctx;
    const cx  = C_W / 2;
    const now = Date.now();

    ctx.fillStyle = 'rgba(0,0,0,0.82)';
    ctx.fillRect(0, 0, C_W, C_H);

    const cardW = C_W - 60, cardH = 200;
    const cardX = 30, cardY = C_H/2 - cardH/2;

    ctx.fillStyle = 'rgba(1,12,1,0.97)';
    ctx.fillRect(cardX, cardY, cardW, cardH);

    const p = 0.6 + 0.4 * Math.abs(Math.sin(now * 0.004));
    ctx.strokeStyle = `rgba(255,184,0,${p})`;
    ctx.lineWidth   = 2;
    ctx.strokeRect(cardX, cardY, cardW, cardH);
    ctx.fillStyle = '#ffb800';
    ctx.fillRect(cardX, cardY, cardW, 3);

    const hp = 0.7 + 0.3 * Math.abs(Math.sin(now * 0.005));
    ctx.fillStyle   = `rgba(255,184,0,${hp})`;
    ctx.font        = '20px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.shadowBlur  = 10;
    ctx.shadowColor = '#ffb800';
    ctx.fillText('PAUSED', cx, cardY + 52);
    ctx.shadowBlur  = 0;

    const state = this.engine.getState();
    ctx.fillStyle = '#00a82b';
    ctx.font      = '7px "Press Start 2P"';
    ctx.fillText(`SCORE: ${state.score}   LIVES: ${state.lives}   LEVEL: ${state.level}`, cx, cardY + 85);

    const blink = Math.floor(now / 500) % 2 === 0;
    ctx.fillStyle = blink ? '#00ff41' : '#00a82b';
    ctx.font      = '8px "Press Start 2P"';
    ctx.fillText('PRESS P TO RESUME', cx, cardY + cardH - 20);
    ctx.textAlign = 'left';
  }


  _drawGameOverOverlay() {
    const ctx  = this.ctx;
    const cx   = C_W / 2;
    const data = this._overlayData;
    const now  = Date.now();
    const tip  = data.tip || { title: 'KEEP GOING', body: 'Every game makes you better!' };

    ctx.fillStyle = 'rgba(0,0,0,0.93)';
    ctx.fillRect(0, 0, C_W, C_H);

    ctx.fillStyle = '#ff3c3c';
    ctx.fillRect(0, 0, C_W, 3);

    ctx.fillStyle   = '#ff3c3c';
    ctx.font        = '22px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.shadowBlur  = 12;
    ctx.shadowColor = '#ff3c3c';
    ctx.fillText('GAME OVER', cx, 52);
    ctx.shadowBlur  = 0;

    // Stats
    ctx.strokeStyle = '#ff3c3c33';
    ctx.lineWidth   = 1;
    ctx.beginPath(); ctx.moveTo(20, 70); ctx.lineTo(C_W-20, 70); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(20, 130); ctx.lineTo(C_W-20, 130); ctx.stroke();

    ctx.fillStyle = '#00a82b';
    ctx.font      = '7px "Press Start 2P"';
    ctx.fillText('SCORE', cx-90, 92);
    ctx.fillText('LEVEL', cx+20, 92);

    ctx.fillStyle = '#00ff41';
    ctx.font      = '14px "Press Start 2P"';
    ctx.fillText(String(data.score||0).padStart(5,'0'), cx-100, 118);

    ctx.fillStyle = '#ffb800';
    ctx.fillText(String(data.level||1), cx+18, 118);

    let tipY = 146;
    if (data.isHighScore) {
      ctx.fillStyle = '#ffb800';
      ctx.font      = '8px "Press Start 2P"';
      ctx.shadowBlur = 8; ctx.shadowColor = '#ffb800';
      ctx.fillText('★ NEW HIGH SCORE! ★', cx, 148);
      ctx.shadowBlur = 0;
      tipY = 168;
    }

    const cH = C_H - tipY - 44;
    const cX = 16, cW = C_W - 32;

    ctx.fillStyle = 'rgba(0,30,8,0.95)';
    ctx.fillRect(cX, tipY, cW, cH);
    ctx.strokeStyle = '#ffb800'; ctx.lineWidth = 1.5;
    ctx.strokeRect(cX, tipY, cW, cH);
    ctx.fillStyle = '#ffb800';
    ctx.fillRect(cX, tipY, cW, 2);

    ctx.fillStyle = '#ffb800';
    ctx.font      = '8px "Press Start 2P"';
    ctx.textAlign = 'left';
    ctx.fillText('★ TIP FOR YOU', cX+10, tipY+20);

    ctx.strokeStyle = '#00a82b44';
    ctx.beginPath(); ctx.moveTo(cX+8, tipY+30); ctx.lineTo(cX+cW-8, tipY+30); ctx.stroke();

    ctx.fillStyle   = '#00ff41';
    ctx.font        = '11px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.shadowBlur  = 5; ctx.shadowColor = '#00ff4166';
    ctx.fillText(tip.title, cx, tipY+52);
    ctx.shadowBlur  = 0;

    ctx.fillStyle = '#00d435';
    ctx.font      = '24px "VT323"';
    const words = tip.body.split(' ');
    const lines = []; let curr = '';
    for (const w of words) {
      const t = curr ? curr+' '+w : w;
      if (ctx.measureText(t).width > cW-24) { if(curr) lines.push(curr); curr=w; }
      else curr=t;
    }
    if (curr) lines.push(curr);
    lines.forEach((l,i) => ctx.fillText(l, cx, tipY+74+i*26));

    const blink = Math.floor(now/550)%2===0;
    ctx.fillStyle = blink ? '#00ff41' : '#00a82b';
    ctx.font      = '8px "Press Start 2P"';
    ctx.fillText('PRESS R TO RESTART', cx, C_H-14);
    ctx.textAlign = 'left';
  }


  _drawLevelCompleteOverlay() {
    const ctx  = this.ctx;
    const cx   = C_W / 2;
    const data = this._overlayData;
    const now  = Date.now();
    const p    = 0.6 + 0.4 * Math.abs(Math.sin(now * 0.008));

    ctx.fillStyle = 'rgba(0,255,65,0.07)';
    ctx.fillRect(0, 0, C_W, C_H);

    ctx.strokeStyle = `rgba(0,255,65,${p})`;
    ctx.lineWidth   = 3;
    ctx.strokeRect(4, 4, C_W-8, C_H-8);

    ctx.fillStyle = 'rgba(1,8,1,0.92)';
    ctx.fillRect(cx-160, C_H/2-60, 320, 120);
    ctx.strokeStyle = '#00ff41'; ctx.lineWidth = 2;
    ctx.strokeRect(cx-160, C_H/2-60, 320, 120);

    ctx.fillStyle = '#00ff41';
    ctx.font      = '11px "Press Start 2P"';
    ctx.textAlign = 'center';
    ctx.fillText('LEVEL CLEAR!', cx, C_H/2-16);

    ctx.fillStyle = '#ffb800';
    ctx.font      = '22px "Press Start 2P"';
    ctx.fillText(`LEVEL ${(data.level||2)-1}`, cx, C_H/2+22);

    ctx.fillStyle = '#00a82b';
    ctx.font      = '7px "Press Start 2P"';
    ctx.fillText('GETTING READY...', cx, C_H/2+48);
    ctx.textAlign = 'left';
  }


  /* ═══════════════════════════════════════════
     TUTORIAL
     ═══════════════════════════════════════════ */

  _checkTutorialStep(dotsEaten) {
    const thresholds = [3,6,9,12,16,20,24,28];
    const idx = thresholds.findIndex(t => dotsEaten >= t && this._stepShown < t);
    if (idx === -1) return;

    const step = TUTORIAL_STEPS[idx];
    if (!step) return;

    this._stepShown = thresholds[idx];
    this.engine.pause();
    this._waitingForKey = true;
    this._showStep(step, idx);
  }

  _showStep(step, idx) {
    const stepEl   = document.getElementById('instr-step');
    const titleEl  = document.getElementById('instr-title');
    const bodyEl   = document.getElementById('instr-body');
    const promptEl = document.getElementById('instr-prompt');

    if (stepEl)   stepEl.textContent  = `STEP ${idx+1} / ${TUTORIAL_STEPS.length}`;
    if (titleEl)  titleEl.textContent = step.title;
    if (bodyEl)   bodyEl.textContent  = '';
    if (promptEl) promptEl.classList.remove('visible','blink');

    if (this._typewriterTimer) { clearTimeout(this._typewriterTimer); this._typewriterTimer = null; }
    this._fullText = step.text; this._typedText = ''; this._typewriterIdx = 0;
    this._tickTypewriter(bodyEl, () => {
      if (promptEl) {
        promptEl.textContent = idx === TUTORIAL_STEPS.length-1
          ? '▶ PRESS ANY KEY TO FINISH ◀'
          : '▶ PRESS ANY KEY TO CONTINUE ◀';
        promptEl.classList.add('visible','blink');
      }
    });

    if (this.voiceEnabled) this._speak(step.text);
    if (idx === TUTORIAL_STEPS.length-1) {
      setTimeout(() => this._showTutorialEnd(), step.text.length*28+1200);
    }
  }

  _tickTypewriter(el, onDone) {
    if (this._typewriterIdx >= this._fullText.length) { if(onDone) onDone(); return; }
    this._typedText += this._fullText[this._typewriterIdx++];
    if (el) el.textContent = this._typedText;
    this._typewriterTimer = setTimeout(() => this._tickTypewriter(el, onDone), 28);
  }

  _onStepKeyPressed() {
    if (!this._waitingForKey) return;
    this._waitingForKey = false;
    if (this._typewriterTimer) { clearTimeout(this._typewriterTimer); this._typewriterTimer = null; }
    const bodyEl = document.getElementById('instr-body');
    if (bodyEl) bodyEl.textContent = this._fullText;
    const promptEl = document.getElementById('instr-prompt');
    if (promptEl) promptEl.classList.remove('visible','blink');
    if (this._stepShown >= 28) { this._showTutorialEnd(); return; }
    this.engine.resume();
  }

  _showWaitPrompt() {
    const els = {
      step: document.getElementById('instr-step'),
      title: document.getElementById('instr-title'),
      body: document.getElementById('instr-body'),
      prompt: document.getElementById('instr-prompt'),
    };
    if (els.step)   els.step.textContent   = 'READY';
    if (els.title)  els.title.textContent  = "LET'S GO!";
    if (els.body)   els.body.textContent   = "Watch the AI eat dots and avoid ghosts. Press any key to advance each tutorial step!";
    if (els.prompt) {
      els.prompt.textContent = '▶ PRESS ANY KEY TO BEGIN ◀';
      els.prompt.classList.add('visible','blink');
    }
  }

  _showTutorialEnd() {
    const promptEl = document.getElementById('instr-prompt');
    if (promptEl) promptEl.classList.remove('visible','blink');
    const endEl = document.getElementById('tutorial-end');
    const msgEl = document.getElementById('tutorial-end-msg');
    if (msgEl) msgEl.textContent = "You've seen everything! Click PLAY NOW to take on the ghosts yourself!";
    if (endEl) endEl.classList.add('visible');
    if (this.voiceEnabled) this._speak("And that's the full tour of Pac-Man! Click Play Now to take on the ghosts yourself. Watch out for Blinky — he's sneaky! Good luck!");
  }

  restartTutorial() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (this._typewriterTimer) { clearTimeout(this._typewriterTimer); this._typewriterTimer = null; }
    const endEl = document.getElementById('tutorial-end');
    if (endEl) endEl.classList.remove('visible');
    this.ai.stop();
    this._stepShown = -1; this._waitingForKey = false; this._awaitingFirst = false;
    setTimeout(() => this.startDemoMode(), 300);
  }


  /* ═══════════════════════════════════════════
     TIPS
     ═══════════════════════════════════════════ */

  _pickTip(data) {
    const TIPS = {
      ghost: {
        title: 'AVOID THE GHOSTS',
        body: 'You were caught by a ghost! Always keep an escape route open. Never go into a dead end unless you know a ghost is far away.',
      },
      power: {
        title: 'USE POWER PELLETS',
        body: 'Eat the big dots in the corners to turn ghosts blue. It\'s the safest time to collect dots in dangerous areas!',
      },
      lowScore: {
        title: 'EAT EVERY DOT',
        body: 'Focus on clearing dots systematically. Work from one side of the maze to the other instead of chasing random dots.',
      },
      highScore: {
        title: 'WATCH THE PATTERNS',
        body: 'Each ghost follows a predictable pattern. Learn their routes and you can move through the maze much more safely.',
      },
    };

    if ((data.score||0) < 100) return TIPS.lowScore;
    if ((data.score||0) < 300) return TIPS.power;
    if ((data.score||0) < 600) return TIPS.ghost;
    return TIPS.highScore;
  }


  /* ═══════════════════════════════════════════
     SCORES
     ═══════════════════════════════════════════ */

  _loadScores() {
    try { return JSON.parse(localStorage.getItem('pacman-scores')||'[]'); }
    catch { return []; }
  }

  _saveScore(score, level) {
    const scores = this._loadScores();
    scores.push({ score, level, date: new Date().toLocaleDateString('en-GB',{day:'2-digit',month:'short'}) });
    scores.sort((a,b)=>b.score-a.score);
    scores.splice(10);
    localStorage.setItem('pacman-scores', JSON.stringify(scores));
  }

  _renderScoresPanel(newScore=null) {
    const list = document.getElementById('scores-list');
    if (!list) return;
    const scores = this._loadScores();
    list.innerHTML = '';
    for (let i=0;i<10;i++) {
      const e = scores[i];
      if (!e) {
        const el = document.createElement('div');
        el.className = 'score-empty';
        el.textContent = `${String(i+1).padStart(2,'0')}  ---`;
        list.appendChild(el); continue;
      }
      const row = document.createElement('div');
      row.className = 'score-row';
      if (newScore!==null && e.score===newScore && i===scores.findIndex(s=>s.score===newScore)) row.classList.add('new-score');
      row.innerHTML = `<span class="score-rank">${String(i+1).padStart(2,'0')}</span><span class="score-value">${String(e.score).padStart(6,'0')}</span><span class="score-level">L${e.level}</span>`;
      list.appendChild(row);
    }
  }

  exportScoresCSV() {
    const scores = this._loadScores();
    if (!scores.length) { alert('No scores yet!'); return; }
    const csv = ['RANK,SCORE,LEVEL,DATE',...scores.map((s,i)=>`${i+1},${s.score},${s.level},${s.date||'N/A'}`)].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
    a.download='pacman-scores.csv'; a.click();
  }

  clearScores() {
    if (!this._loadScores().length) {
      const l = document.getElementById('scores-list');
      if(l){l.style.opacity='0.3';setTimeout(()=>l.style.opacity='1',400);} return;
    }
    const m = document.getElementById('confirm-modal');
    if(m) m.classList.add('visible');
  }

  confirmClear() {
    localStorage.removeItem('pacman-scores');
    localStorage.removeItem('pacman-highscore');
    this._renderScoresPanel();
    const m = document.getElementById('confirm-modal');
    if(m) m.classList.remove('visible');
  }

  cancelClear() {
    const m = document.getElementById('confirm-modal');
    if(m) m.classList.remove('visible');
  }


  /* ═══════════════════════════════════════════
     SOUND
     ═══════════════════════════════════════════ */

  _getAudioCtx() {
    if (!this._audioCtx) this._audioCtx = new (window.AudioContext||window.webkitAudioContext)();
    return this._audioCtx;
  }

  _playTone(freq, type, duration, volume=0.15) {
    try {
      const ctx = this._getAudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now+duration);
      osc.start(now); osc.stop(now+duration);
    } catch(e){}
  }

  _playDotSound()       { this._playTone(600, 'sine',   0.06, 0.08); }
  _playPowerSound()     { this._playTone(300, 'sine',   0.3,  0.2);  }
  _playGhostEatenSound(){ this._playTone(880, 'square', 0.2,  0.15); }
  _playDeathSound() {
    try {
      const ctx = this._getAudioCtx();
      const now = ctx.currentTime;
      [0,0.12,0.24,0.36].forEach((offset,i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.type = 'square';
        const f = 400 - i*70;
        osc.frequency.setValueAtTime(f, now+offset);
        osc.frequency.linearRampToValueAtTime(f*0.5, now+offset+0.1);
        gain.gain.setValueAtTime(0.12, now+offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now+offset+0.12);
        osc.start(now+offset); osc.stop(now+offset+0.14);
      });
    } catch(e){}
  }


  /* ═══════════════════════════════════════════
     VOICE
     ═══════════════════════════════════════════ */

  _speak(text, onEnd=null) {
    if (!window.speechSynthesis||!this.voiceEnabled) { if(onEnd) onEnd(); return; }
    this._lastSpoken = text;
    const synth = window.speechSynthesis;
    synth.cancel(); if(synth.paused) synth.resume();
    setTimeout(() => {
      const u = new SpeechSynthesisUtterance(text);
      u.rate=0.88; u.pitch=1.15; u.volume=1.0;
      const v = synth.getVoices();
      const best = v.find(v=>v.name==='Google UK English Female')
                ||v.find(v=>v.name==='Google US English Female')
                ||v.find(v=>v.name.includes('Google')&&v.lang.startsWith('en'))
                ||v.find(v=>v.name.includes('Aria'))
                ||v.find(v=>v.lang.startsWith('en-GB'))
                ||v.find(v=>v.lang.startsWith('en')&&!v.name.includes('Zira')&&!v.name.includes('David'))
                ||v.find(v=>v.lang.startsWith('en'));
      if(best) u.voice=best;
      if(onEnd) u.onend=onEnd;
      u.onerror=(e)=>{if(e.error!=='interrupted')console.warn(e.error);if(onEnd)onEnd();};
      synth.speak(u);
    },80);
  }

  toggleMute() {
    this.voiceEnabled = !this.voiceEnabled;
    const btn = document.getElementById('mute-btn');
    const icon = document.getElementById('mute-icon');
    if (this.voiceEnabled) {
      if(icon) icon.textContent='🔊';
      if(btn)  btn.classList.remove('muted');
      this._speak("Voice is back on!");
    } else {
      if(icon) icon.textContent='🔇';
      if(btn)  btn.classList.add('muted');
      if(window.speechSynthesis) window.speechSynthesis.cancel();
    }
  }


  /* ═══════════════════════════════════════════
     KEYBOARD
     ═══════════════════════════════════════════ */

  _setupKeyboard() {
    document.addEventListener('keydown', (e) => {
      const mod = ['Shift','Control','Alt','Meta','CapsLock','Tab'].includes(e.key);
      if (mod) return;

      if (this._awaitingFirst) {
        e.preventDefault();
        this._awaitingFirst = false;
        const promptEl = document.getElementById('instr-prompt');
        if (promptEl) promptEl.classList.remove('visible','blink');
        this.engine.resume();
        this.ai.start();
        return;
      }

      if (this._waitingForKey) {
        e.preventDefault();
        this._onStepKeyPressed();
        return;
      }

      if (this.mode !== 'player') return;

      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) e.preventDefault();

      switch (e.key) {
        case 'ArrowUp':    this.engine.setDirection(DIR.UP);    break;
        case 'ArrowDown':  this.engine.setDirection(DIR.DOWN);  break;
        case 'ArrowLeft':  this.engine.setDirection(DIR.LEFT);  break;
        case 'ArrowRight': this.engine.setDirection(DIR.RIGHT); break;
        case 'p': case 'P':
          if (this.engine.isPaused) { this.engine.resume(); this._hideOverlay(); }
          else { this.engine.pause(); this._showOverlay('paused',{},0); }
          break;
        case 'r': case 'R':
          if (this._overlay === 'gameover') { this._hideOverlay(); this.engine.start(); }
          break;
      }
    });
  }


  /* ═══════════════════════════════════════════
     MODE MANAGEMENT
     ═══════════════════════════════════════════ */

  startDemoMode() {
    this.mode = 'tutorial';
    this._stepShown = -1; this._waitingForKey = false; this._awaitingFirst = false;

    this.engine.start();
    this.engine.pause();

    if (this.voiceEnabled) {
      setTimeout(() => {
        this._speak(
          "Welcome to Pac-Man! My name is Sammy. Watch me navigate the maze, eat dots, and avoid the ghosts. Press any key after each tip to continue!",
          () => { this._awaitingFirst = true; this._showWaitPrompt(); }
        );
      }, 400);
    } else {
      this._awaitingFirst = true;
      this._showWaitPrompt();
    }
  }


  switchToPlayerMode() {
    // Stop AI completely — restores original onStateChange
    this.ai.stop();
    this.engine.pause();

    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (this._typewriterTimer) { clearTimeout(this._typewriterTimer); this._typewriterTimer = null; }
    this._waitingForKey = false;
    this._awaitingFirst = false;
    this.mode = 'player';

    if (this.voiceEnabled) this._speak("Your turn! Arrow keys to move. Eat all the dots and watch out for the ghosts. Good luck!");

    const panel = document.getElementById('instruction-panel');
    if (panel) panel.style.display = 'none';
    const endEl = document.getElementById('tutorial-end');
    if (endEl) endEl.classList.remove('visible');
    const scoresPanel = document.getElementById('scores-panel');
    if (scoresPanel) scoresPanel.style.display = 'block';
    const ctrlPanel = document.getElementById('controls-panel');
    if (ctrlPanel) ctrlPanel.style.display = 'block';
    const playBtn = document.getElementById('play-btn');
    if (playBtn) playBtn.classList.add('hidden');
    const modeLabel = document.getElementById('mode-label');
    if (modeLabel) modeLabel.textContent = 'PLAYER MODE';

    const best = parseInt(localStorage.getItem('pacman-highscore')||'0');
    const bestEl = document.getElementById('live-best');
    if (bestEl) bestEl.textContent = String(best).padStart(6,'0');

    // Reset smooth positions for fresh game
    this._smoothPac    = null;
    this._smoothGhosts = {};

    // Fresh game for player
    this.engine.start();
  }


  chooseTutorial() {
    this._dismissStartScreen();
    setTimeout(() => {
      const s = document.getElementById('scores-panel');
      if(s) s.style.display='none';
      this.startDemoMode();
    }, 600);
  }

  chooseDirectPlay() {
    this._dismissStartScreen();
    setTimeout(() => {
      const modeLabel = document.getElementById('mode-label');
      if (modeLabel) modeLabel.textContent = 'PLAYER MODE';
      const playBtn = document.getElementById('play-btn');
      if (playBtn) playBtn.classList.add('hidden');

      // Show instruction panel with PRESS ANY KEY
      const panel    = document.getElementById('instruction-panel');
      const stepEl   = document.getElementById('instr-step');
      const titleEl  = document.getElementById('instr-title');
      const bodyEl   = document.getElementById('instr-body');
      const promptEl = document.getElementById('instr-prompt');
      const muteBtn  = document.getElementById('mute-btn');

      if (panel)    panel.style.display   = 'block';
      if (muteBtn)  muteBtn.style.display = 'none';
      if (stepEl)   stepEl.textContent    = 'PLAYER MODE';
      if (titleEl)  titleEl.textContent   = 'READY?';
      if (bodyEl)   bodyEl.textContent    = 'Arrow keys to move Pac-Man. Eat all the dots. Avoid the ghosts. Eat a power pellet to turn them blue!';
      if (promptEl) {
        promptEl.textContent = '▶ PRESS ANY KEY TO BEGIN ◀';
        promptEl.classList.add('visible','blink');
      }

      if (this.voiceEnabled) this._speak("Hey! Sammy here. Arrow keys to move, eat all the dots, and avoid the ghosts. Press any key when you're ready!");

      this.mode = 'player';
      this.engine.start();
      this.engine.pause();
      this._readyToStart = true;
      this._startReadyLoop();
    }, 600);
  }

  _readyToStart = false;

  _startReadyLoop() {
    const loop = () => {
      if (!this._readyToStart) return;
      this._render(this.engine.getState());
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  _dismissStartScreen() {
    const screen = document.getElementById('start-screen');
    const area   = document.getElementById('game-area');
    if (screen) {
      screen.classList.add('exit');
      setTimeout(() => { screen.remove(); if(area) area.style.display='flex'; }, 500);
    } else {
      if(area) area.style.display='flex';
    }
  }


  init() {
    if (window.speechSynthesis) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
    }

    // Handle _readyToStart keypress
    document.addEventListener('keydown', (e) => {
      if (this._readyToStart) {
        e.preventDefault();
        this._readyToStart = false;
        const panel = document.getElementById('instruction-panel');
        if (panel) panel.style.display = 'none';
        const ctrlPanel = document.getElementById('controls-panel');
        if (ctrlPanel) ctrlPanel.style.display = 'block';
        const scoresPanel = document.getElementById('scores-panel');
        if (scoresPanel) scoresPanel.style.display = 'block';
        const best = parseInt(localStorage.getItem('pacman-highscore')||'0');
        const bestEl = document.getElementById('live-best');
        if (bestEl) bestEl.textContent = String(best).padStart(6,'0');
        this.engine.resume();
      }
    }, { capture: true });

    this._setupKeyboard();
    this._renderScoresPanel();

    window.addEventListener('beforeunload', () => {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    });
  }
}