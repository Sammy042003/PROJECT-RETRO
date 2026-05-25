/* ============================================
   PROJECT RETRO — snake-ui.js

   UI CONTROLLER for Snake.

   TUTORIAL MODE:
     AI plays continuously while Sammy narrates.
     Each step triggers after N food items eaten.
     Player can press any key to take over.

   PLAYER MODE:
     Arrow keys / WASD to control direction.
     P to pause.
   ============================================ */


/* ─────────────────────────────────────────────
   CANVAS CONSTANTS
   ───────────────────────────────────────────── */
const CELL      = 28;                        // px per grid cell
const C_WIDTH   = GRID_COLS * CELL;          // 560px canvas width
const C_HEIGHT  = GRID_ROWS * CELL;          // 560px canvas height


/* ─────────────────────────────────────────────
   COLORS
   ───────────────────────────────────────────── */
const SNAKE_HEAD  = '#00ff41';
const SNAKE_BODY  = '#00a82b';
const SNAKE_DARK  = '#005c18';
const FOOD_COLOR  = '#ff3c3c';
const GRID_COLOR  = '#003d1018';
const BG_COLOR    = '#010801';


/* ─────────────────────────────────────────────
   TUTORIAL STEPS
   ───────────────────────────────────────────── */
const SNAKE_STEPS = [
  {
    title : 'STEP 1 — HOW SNAKE WORKS',
    text  : 'Eat the glowing food to grow longer. The longer you get, the higher your score. Simple — but things get tricky fast!',
    food  : 1, // triggers after this many food eaten
  },
  {
    title : 'STEP 2 — WATCH ME NAVIGATE',
    text  : 'I use BFS pathfinding — I calculate the shortest route to food before every move. No guessing, just math!',
    food  : 2,
  },
  {
    title : 'STEP 3 — AVOID YOUR OWN TAIL',
    text  : 'Your biggest enemy is yourself. As you grow, your tail fills the board. One wrong turn and it\'s over!',
    food  : 3,
  },
  {
    title : 'STEP 4 — WALLS ARE DEADLY',
    text  : 'Hit any wall and it\'s instant death. Always give yourself room to turn. Never paint yourself into a corner!',
    food  : 4,
  },
  {
    title : 'STEP 5 — PLAN AHEAD',
    text  : 'Don\'t just chase food in a straight line. Think two moves ahead — will you be able to turn after you get there?',
    food  : 5,
  },
  {
    title : 'STEP 6 — SPEED INCREASES',
    text  : 'Every piece of food you eat makes the snake faster. What feels easy now will be a blur later. Stay calm!',
    food  : 6,
  },
  {
    title : 'STEP 7 — THE TAIL TRICK',
    text  : 'When food is blocked, I chase my own tail in a loop. It keeps me alive until a safe path opens up again!',
    food  : 7,
  },
  {
    title : 'STEP 8 — YOU\'RE READY!',
    text  : 'That\'s everything! Watch how I handle tight spots, then take over when you feel ready. Sammy believes in you!',
    food  : 8,
  },
];


/* ─────────────────────────────────────────────
   SnakeUI CLASS
   ───────────────────────────────────────────── */
class SnakeUI {

  constructor(canvasId) {
    this.canvas        = document.getElementById(canvasId);
    this.ctx           = this.canvas.getContext('2d');
    this.canvas.width  = C_WIDTH;
    this.canvas.height = C_HEIGHT;

    this.engine = new SnakeEngine();
    this.ai     = new SnakeAI(this.engine);

    // Mode: 'tutorial' | 'player' | 'transition'
    this.mode = 'tutorial';

    // Tutorial state
    this._stepIndex      = 0;
    this._stepShown      = -1;   // index of last step shown
    this._awaitingFirst  = false;
    this._waitingForKey  = false; // waiting for keypress to advance step
    this._deathCause     = null;
    this._readyToStart   = false; // waiting for keypress before game begins

    // Typewriter state
    this._fullText       = '';
    this._typedText      = '';
    this._typewriterIdx  = 0;
    this._typewriterTimer = null;

    // AI strategy display
    this._lastStrategy   = 'food';

    // Overlay
    this._overlay        = null;
    this._overlayData    = {};
    this._overlayTimer   = null;

    // Voice
    this.voiceEnabled    = true;
    this._lastSpoken     = '';

    // Food pulse animation
    this._pulse          = 0;
    this._animFrame      = null;

    this._bindCallbacks();
  }


  /* ─────────────────────────────────────────
     _bindCallbacks()
     ─────────────────────────────────────────── */
  _bindCallbacks() {
    this.engine.onStateChange = (state) => {
      this._render(state);
      // Update live stats in controls panel
      if (this.mode === 'player') {
        const scoreEl  = document.getElementById('live-score');
        const lengthEl = document.getElementById('live-length');
        if (scoreEl)  scoreEl.textContent  = String(state.score).padStart(5, '0');
        if (lengthEl) lengthEl.textContent = String(state.length).padStart(3, '0');
      }
    };

    this.engine.onFoodEaten = (score, foodEaten) => {
      if (this.mode === 'tutorial') {
        this._checkTutorialStep(foodEaten);
      }
      this._playEatSound(foodEaten);
    };

    this.engine.onDeath = (data) => {
      this._playDeathSound();
      this._onDeath(data);
    };

    this.ai.onDecision = (data) => {
      this._lastStrategy = data.strategy;
    };
  }


  /* ═══════════════════════════════════════════
     SOUND EFFECTS  (Web Audio API — no files)
     ═══════════════════════════════════════════ */

  _getAudioCtx() {
    if (!this._audioCtx) {
      this._audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    return this._audioCtx;
  }

  /* Ascending blip — pitch rises as snake grows */
  _playEatSound(foodEaten = 1) {
    try {
      const ctx  = this._getAudioCtx();
      const now  = ctx.currentTime;
      const freq = 440 + Math.min(foodEaten * 18, 320);

      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 1.3, now + 0.06);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc.start(now);
      osc.stop(now + 0.15);
    } catch (e) {}
  }

  /* Two falling notes — classic arcade death */
  _playDeathSound() {
    try {
      const ctx = this._getAudioCtx();
      const now = ctx.currentTime;

      [0, 0.18].forEach((offset, i) => {
        const osc  = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.type = 'square';
        const startFreq = 320 - i * 80;
        osc.frequency.setValueAtTime(startFreq, now + offset);
        osc.frequency.linearRampToValueAtTime(startFreq * 0.4, now + offset + 0.16);

        gain.gain.setValueAtTime(0.12, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);

        osc.start(now + offset);
        osc.stop(now + offset + 0.2);
      });
    } catch (e) {}
  }


  /* ═══════════════════════════════════════════
     RENDERING
     ═══════════════════════════════════════════ */

  _render(state) {
    const ctx = this.ctx;
    this._pulse += 0.08;

    // Background
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, C_WIDTH, C_HEIGHT);

    // Grid
    ctx.strokeStyle = GRID_COLOR;
    ctx.lineWidth   = 0.5;
    for (let x = 0; x <= GRID_COLS; x++) {
      ctx.beginPath(); ctx.moveTo(x*CELL, 0); ctx.lineTo(x*CELL, C_HEIGHT); ctx.stroke();
    }
    for (let y = 0; y <= GRID_ROWS; y++) {
      ctx.beginPath(); ctx.moveTo(0, y*CELL); ctx.lineTo(C_WIDTH, y*CELL); ctx.stroke();
    }

    // Border
    ctx.strokeStyle = '#00a82b';
    ctx.lineWidth   = 2;
    ctx.strokeRect(1, 1, C_WIDTH - 2, C_HEIGHT - 2);

    // Food
    if (state.food) this._drawFood(state.food);

    // Snake
    if (state.snake.length > 0) this._drawSnake(state.snake);

    // Ready to start overlay — shown before first keypress
    if (this._readyToStart) this._drawReadyOverlay();

    // Overlays
    if (this._overlay === 'paused')   this._drawPauseOverlay();
    if (this._overlay === 'gameover') this._drawGameOverOverlay();

    // Mode label
    this._drawModeLabel();

    // Scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let y = 0; y < C_HEIGHT; y += 4) ctx.fillRect(0, y, C_WIDTH, 2);
  }


  /* ─────────────────────────────────────────
     _drawReadyOverlay()
     Shown on canvas when player mode is set up
     but waiting for first keypress to begin.
     ─────────────────────────────────────────── */
  _drawReadyOverlay() {
    const ctx = this.ctx;
    const cx  = C_WIDTH / 2;
    const cy  = C_HEIGHT / 2;
    const now = Date.now();

    // Semi-dark backdrop
    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.fillRect(0, 0, C_WIDTH, C_HEIGHT);

    // Card
    const cw = C_WIDTH - 80, ch = 200;
    const cx2 = 40, cy2 = cy - ch / 2;

    ctx.fillStyle = 'rgba(1, 12, 1, 0.96)';
    ctx.fillRect(cx2, cy2, cw, ch);

    // Pulsing green border
    const pulse = 0.5 + 0.5 * Math.abs(Math.sin(now * 0.004));
    ctx.strokeStyle = `rgba(0, 255, 65, ${pulse})`;
    ctx.lineWidth   = 2;
    ctx.strokeRect(cx2, cy2, cw, ch);

    // Amber top bar
    ctx.fillStyle = '#ffb800';
    ctx.fillRect(cx2, cy2, cw, 3);

    // SNAKE title
    ctx.fillStyle   = '#00ff41';
    ctx.font        = '22px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.shadowBlur  = 12;
    ctx.shadowColor = '#00ff41';
    ctx.fillText('SNAKE', cx, cy2 + 52);
    ctx.shadowBlur  = 0;

    // Divider
    ctx.strokeStyle = '#00a82b44';
    ctx.lineWidth   = 1;
    ctx.beginPath();
    ctx.moveTo(cx2 + 20, cy2 + 68);
    ctx.lineTo(cx2 + cw - 20, cy2 + 68);
    ctx.stroke();

    // Controls hint
    ctx.fillStyle = '#00a82b';
    ctx.font      = '7px "Press Start 2P"';
    ctx.fillText('ARROW KEYS / WASD TO MOVE', cx, cy2 + 96);
    ctx.fillText('P TO PAUSE  ·  R TO RESTART', cx, cy2 + 116);

    // Blinking press any key
    const blink = Math.floor(now / 500) % 2 === 0;
    ctx.fillStyle = blink ? '#00ff41' : '#00a82b';
    ctx.font      = '8px "Press Start 2P"';
    ctx.fillText('PRESS ANY KEY TO START', cx, cy2 + ch - 22);

    ctx.textAlign = 'left';
  }


  _drawSnake(snake) {
    const ctx = this.ctx;

    snake.forEach((seg, i) => {
      const x = seg.x * CELL + 1;
      const y = seg.y * CELL + 1;
      const s = CELL - 2;

      if (i === 0) {
        // Head — bright green with glow
        ctx.shadowBlur  = 8;
        ctx.shadowColor = SNAKE_HEAD;
        ctx.fillStyle   = SNAKE_HEAD;
        ctx.fillRect(x, y, s, s);
        ctx.shadowBlur  = 0;

        // Eyes — direction-aware
        ctx.fillStyle = '#020a02';
        const eyeSize = 4;
        const d = this.engine.dir;
        let ex1, ey1, ex2, ey2;

        if (d.x === 1) { // right
          ex1 = x+s-7; ey1 = y+5;   ex2 = x+s-7; ey2 = y+s-9;
        } else if (d.x === -1) { // left
          ex1 = x+3;   ey1 = y+5;   ex2 = x+3;   ey2 = y+s-9;
        } else if (d.y === -1) { // up
          ex1 = x+5;   ey1 = y+3;   ex2 = x+s-9; ey2 = y+3;
        } else { // down
          ex1 = x+5;   ey1 = y+s-7; ex2 = x+s-9; ey2 = y+s-7;
        }
        ctx.fillRect(ex1, ey1, eyeSize, eyeSize);
        ctx.fillRect(ex2, ey2, eyeSize, eyeSize);

      } else {
        // Body — fades from bright to dark toward tail
        const t = i / snake.length;
        const g = Math.floor(168 * (1 - t * 0.6));
        ctx.fillStyle = `rgb(0, ${g}, ${Math.floor(g * 0.12)})`;
        ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
      }
    });
  }


  _drawFood(food) {
    const ctx   = this.ctx;
    const pulse = 0.7 + 0.3 * Math.abs(Math.sin(this._pulse));
    const cx    = food.x * CELL + CELL / 2;
    const cy    = food.y * CELL + CELL / 2;
    const r     = (CELL / 2 - 4) * pulse;

    ctx.shadowBlur  = 14 * pulse;
    ctx.shadowColor = FOOD_COLOR;
    ctx.fillStyle   = FOOD_COLOR;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Inner highlight
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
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

  _drawPauseOverlay() {
    const ctx = this.ctx;
    const cx  = C_WIDTH / 2;
    const cy  = C_HEIGHT / 2;
    const now = Date.now();

    ctx.fillStyle = 'rgba(0,0,0,0.82)';
    ctx.fillRect(0, 0, C_WIDTH, C_HEIGHT);

    const cardW = C_WIDTH - 60;
    const cardH = 180;
    const cardX = 30;
    const cardY = cy - cardH / 2;

    ctx.fillStyle   = 'rgba(1,12,1,0.97)';
    ctx.fillRect(cardX, cardY, cardW, cardH);

    const pulse = 0.6 + 0.4 * Math.abs(Math.sin(now * 0.004));
    ctx.strokeStyle = `rgba(255,184,0,${pulse})`;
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
    ctx.fillText('PAUSED', cx, cardY + 50);
    ctx.shadowBlur  = 0;

    const state = this.engine.getState();
    ctx.fillStyle = '#00a82b';
    ctx.font      = '7px "Press Start 2P"';
    ctx.fillText(`SCORE: ${state.score}   LENGTH: ${state.length}`, cx, cardY + 80);

    // Controls
    const controls = [
      { key:'↑↓←→', action:'MOVE' },
      { key:'P',    action:'RESUME' },
    ];
    ctx.font = '7px "Press Start 2P"';
    controls.forEach((c, i) => {
      const ry = cardY + 110 + i * 24;
      ctx.fillStyle = '#003d10';
      ctx.fillRect(cx - 80, ry - 12, 46, 16);
      ctx.strokeStyle = '#00a82b';
      ctx.lineWidth   = 1;
      ctx.strokeRect(cx - 80, ry - 12, 46, 16);
      ctx.fillStyle   = '#00ff41';
      ctx.textAlign   = 'left';
      ctx.fillText(c.key, cx - 74, ry);
      ctx.fillStyle   = '#00a82b';
      ctx.fillText(c.action, cx - 24, ry);
    });

    const blink = Math.floor(now / 500) % 2 === 0;
    ctx.fillStyle = blink ? '#00ff41' : '#00a82b';
    ctx.font      = '7px "Press Start 2P"';
    ctx.textAlign = 'center';
    ctx.fillText('PRESS P TO RESUME', cx, cardY + cardH - 14);
    ctx.textAlign = 'left';
  }


  _drawGameOverOverlay() {
    const ctx  = this.ctx;
    const cx   = C_WIDTH / 2;
    const data = this._overlayData;
    const now  = Date.now();

    ctx.fillStyle = 'rgba(0,0,0,0.92)';
    ctx.fillRect(0, 0, C_WIDTH, C_HEIGHT);

    // Red bar at top
    ctx.fillStyle = '#ff3c3c';
    ctx.fillRect(0, 0, C_WIDTH, 3);

    ctx.fillStyle   = '#ff3c3c';
    ctx.font        = '22px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.shadowBlur  = 12;
    ctx.shadowColor = '#ff3c3c';
    ctx.fillText('GAME OVER', cx, 52);
    ctx.shadowBlur  = 0;

    // Death cause
    ctx.fillStyle = '#ffb800';
    ctx.font      = '9px "Press Start 2P"';
    ctx.fillText(
      data.cause === 'wall' ? '— HIT THE WALL —' : '— HIT YOUR TAIL —',
      cx, 80
    );

    // Stats
    ctx.strokeStyle = '#ff3c3c33';
    ctx.lineWidth   = 1;
    ctx.beginPath(); ctx.moveTo(20, 96);  ctx.lineTo(C_WIDTH-20, 96);  ctx.stroke();
    ctx.beginPath(); ctx.moveTo(20, 152); ctx.lineTo(C_WIDTH-20, 152); ctx.stroke();

    ctx.fillStyle = '#00a82b';
    ctx.font      = '8px "Press Start 2P"';
    ctx.fillText('SCORE', cx - 90, 116);
    ctx.fillText('LENGTH', cx,      116);
    ctx.fillText('FOOD',   cx + 80, 116);

    ctx.fillStyle = '#00ff41';
    ctx.font      = '13px "Press Start 2P"';
    ctx.fillText(String(data.score).padStart(5,'0'), cx - 110, 140);

    ctx.fillStyle = '#ffb800';
    ctx.fillText(String(data.length).padStart(3,'0'), cx - 14, 140);

    ctx.fillStyle = '#cc44ff';
    ctx.fillText(String(data.foodEaten).padStart(3,'0'), cx + 68, 140);

    // New high score
    let tipY = 170;
    if (data.isHighScore) {
      ctx.fillStyle   = '#ffb800';
      ctx.font        = '9px "Press Start 2P"';
      ctx.shadowBlur  = 8;
      ctx.shadowColor = '#ffb800';
      ctx.fillText('★ NEW HIGH SCORE! ★', cx, 170);
      ctx.shadowBlur  = 0;
      tipY            = 190;
    }

    // Tip card
    const cardH = C_HEIGHT - tipY - 46;
    const cardX = 16;
    const cardW = C_WIDTH - 32;

    ctx.fillStyle   = 'rgba(0,30,8,0.95)';
    ctx.fillRect(cardX, tipY, cardW, cardH);
    ctx.strokeStyle = '#ffb800';
    ctx.lineWidth   = 1.5;
    ctx.strokeRect(cardX, tipY, cardW, cardH);
    ctx.fillStyle   = '#ffb800';
    ctx.fillRect(cardX, tipY, cardW, 2);

    ctx.fillStyle = '#ffb800';
    ctx.font      = '8px "Press Start 2P"';
    ctx.textAlign = 'left';
    ctx.fillText('★ TIP FOR YOU', cardX + 10, tipY + 20);

    ctx.strokeStyle = '#00a82b44';
    ctx.lineWidth   = 1;
    ctx.beginPath();
    ctx.moveTo(cardX + 8, tipY + 30);
    ctx.lineTo(cardX + cardW - 8, tipY + 30);
    ctx.stroke();

    const tip = data.tip || { title: 'KEEP GOING', body: 'Every game makes you better!' };

    ctx.fillStyle   = '#00ff41';
    ctx.font        = '11px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.shadowBlur  = 5;
    ctx.shadowColor = '#00ff4166';
    ctx.fillText(tip.title, cx, tipY + 54);
    ctx.shadowBlur  = 0;

    ctx.fillStyle = '#00d435';
    ctx.font      = '26px "VT323"';
    const words = tip.body.split(' ');
    const lines = [];
    let curr    = '';
    for (const word of words) {
      const test = curr ? curr + ' ' + word : word;
      if (ctx.measureText(test).width > cardW - 24) {
        if (curr) lines.push(curr);
        curr = word;
      } else {
        curr = test;
      }
    }
    if (curr) lines.push(curr);
    lines.forEach((line, i) => ctx.fillText(line, cx, tipY + 78 + i * 28));

    const blink = Math.floor(now / 550) % 2 === 0;
    ctx.fillStyle = blink ? '#00ff41' : '#00a82b';
    ctx.font      = '8px "Press Start 2P"';
    ctx.fillText('PRESS R TO RESTART', cx, C_HEIGHT - 14);
    ctx.textAlign = 'left';
  }


  _showOverlay(type, data = {}, duration = 0) {
    this._overlay     = type;
    this._overlayData = data;

    if (this._overlayTimer) clearTimeout(this._overlayTimer);

    const animLoop = () => {
      if (this._overlay === type) {
        this._render(this.engine.getState());
        requestAnimationFrame(animLoop);
      }
    };
    requestAnimationFrame(animLoop);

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


  /* ═══════════════════════════════════════════
     TUTORIAL
     ═══════════════════════════════════════════ */

  _checkTutorialStep(foodEaten) {
    // Only trigger the next step in sequence
    const nextStepIdx = this._stepShown + 1;
    if (nextStepIdx >= SNAKE_STEPS.length) return;

    const step = SNAKE_STEPS[nextStepIdx];
    if (!step || foodEaten < step.food) return;

    // Pause engine while showing step
    this.engine.pause();

    this._stepShown = nextStepIdx;
    this._waitingForKey = true;
    this._showStep(step, nextStepIdx);
  }

  _showStep(step, idx) {
    const stepEl   = document.getElementById('instr-step');
    const titleEl  = document.getElementById('instr-title');
    const bodyEl   = document.getElementById('instr-body');
    const promptEl = document.getElementById('instr-prompt');

    if (stepEl)   stepEl.textContent  = `STEP ${idx + 1} / ${SNAKE_STEPS.length}`;
    if (titleEl)  titleEl.textContent = step.title;
    if (bodyEl)   bodyEl.textContent  = '';
    if (promptEl) promptEl.classList.remove('visible', 'blink');

    // Cancel any running typewriter before starting new one
    if (this._typewriterTimer) {
      clearTimeout(this._typewriterTimer);
      this._typewriterTimer = null;
    }

    this._fullText      = step.text;
    this._typedText     = '';
    this._typewriterIdx = 0;

    // Start typewriter
    this._tickTypewriter(bodyEl, () => {
      if (promptEl) {
        promptEl.textContent = idx === SNAKE_STEPS.length - 1
          ? '▶ PRESS ANY KEY TO FINISH ◀'
          : '▶ PRESS ANY KEY TO CONTINUE ◀';
        promptEl.classList.add('visible', 'blink');
      }
    });

    // Voice
    if (this.voiceEnabled) this._speak(step.text);
  }

  _tickTypewriter(el, onDone) {
    if (this._typewriterIdx >= this._fullText.length) {
      if (onDone) onDone();
      return;
    }
    this._typedText += this._fullText[this._typewriterIdx++];
    if (el) el.textContent = this._typedText;
    this._typewriterTimer = setTimeout(() => this._tickTypewriter(el, onDone), 28);
  }

  _onStepKeyPressed() {
    if (!this._waitingForKey) return;
    this._waitingForKey = false;

    // Snap typewriter to full text instantly
    if (this._typewriterTimer) {
      clearTimeout(this._typewriterTimer);
      this._typewriterTimer = null;
    }
    const bodyEl = document.getElementById('instr-body');
    if (bodyEl) bodyEl.textContent = this._fullText;

    // Hide prompt
    const promptEl = document.getElementById('instr-prompt');
    if (promptEl) promptEl.classList.remove('visible', 'blink');

    // Last step — show end panel instead of resuming
    if (this._stepShown === SNAKE_STEPS.length - 1) {
      this._showTutorialEnd();
      return;
    }

    // Resume engine so AI keeps playing
    this.engine.resume();
  }

  _showWaitPrompt() {
    const stepEl   = document.getElementById('instr-step');
    const titleEl  = document.getElementById('instr-title');
    const bodyEl   = document.getElementById('instr-body');
    const promptEl = document.getElementById('instr-prompt');

    if (stepEl)   stepEl.textContent  = 'READY';
    if (titleEl)  titleEl.textContent = "LET'S GO!";
    if (bodyEl)   bodyEl.textContent  = "Sammy is ready! Watch the AI play and learn from it. Press any key when you want to take over.";
    if (promptEl) {
      promptEl.textContent = '▶ PRESS ANY KEY TO BEGIN ◀';
      promptEl.classList.add('visible', 'blink');
    }
  }

  _showTutorialEnd() {
    const promptEl = document.getElementById('instr-prompt');
    if (promptEl)  promptEl.classList.remove('visible', 'blink');

    const endEl = document.getElementById('tutorial-end');
    const msgEl = document.getElementById('tutorial-end-msg');
    if (msgEl)  msgEl.textContent = "You've seen everything! Ready to try? Click PLAY NOW or RESTART to watch again.";
    if (endEl)  endEl.classList.add('visible');

    if (this.voiceEnabled) {
      this._speak("And that's the full tour! You're ready to play Snake. Click Play Now or restart to watch Sammy again. Good luck!");
    }
  }

  restartTutorial() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();

    if (this._typewriterTimer) {
      clearTimeout(this._typewriterTimer);
      this._typewriterTimer = null;
    }

    const endEl = document.getElementById('tutorial-end');
    if (endEl) endEl.classList.remove('visible');

    this.ai.stop();
    this._stepShown     = -1;
    this._waitingForKey = false;
    this._awaitingFirst = false;

    setTimeout(() => this.startDemoMode(), 300);
  }


  /* ═══════════════════════════════════════════
     DEATH HANDLING
     ═══════════════════════════════════════════ */

  _onDeath(data) {
    if (this.mode === 'tutorial') {
      // In tutorial — restart AI after short delay
      setTimeout(() => {
        this._stepShown     = -1;
        this._waitingForKey = false;
        this.engine.start();
        this.engine.pause();
        this._awaitingFirst = true;
        this._showWaitPrompt();
      }, 1800);
      return;
    }

    // Player mode — save score and show game over
    const prevHigh    = parseInt(localStorage.getItem('snake-highscore') || '0');
    const isHighScore = data.score > prevHigh;
    if (isHighScore) localStorage.setItem('snake-highscore', data.score);

    if (data.score > 0) {
      this._saveScore(data.score, data.length, data.foodEaten);
      this._renderScoresPanel(data.score);
    }

    const tip = this._pickTip(data);

    this._showOverlay('gameover', { ...data, isHighScore, tip }, 0);

    if (this.voiceEnabled) {
      this._speak(`Oh no! ${data.cause === 'wall' ? 'You hit the wall!' : 'You hit your own tail!'} Score: ${data.score}. Press R to try again — Sammy believes in you!`);
    }
  }


  _pickTip(data) {
    const TIPS = {
      wall: {
        title : 'RESPECT THE WALLS',
        body  : 'You hit a wall. Always leave yourself room to turn. Hug the walls gently — never crash into them head-on.',
      },
      self: {
        title : 'WATCH YOUR TAIL',
        body  : 'You ran into your own tail! As you grow longer, think two moves ahead. Never double back without a plan.',
      },
      lowScore: {
        title : 'TRY A SPIRAL PATTERN',
        body  : 'Start by tracing the edges of the board in a spiral. It keeps your tail out of the way and buys you time.',
      },
      midScore: {
        title : 'CHASE YOUR TAIL',
        body  : 'When food is blocked, follow your own tail in a loop. It keeps you alive until a clear path opens up.',
      },
      highScore: {
        title : 'WATCH THE CORNERS',
        body  : 'Corners are dangerous at high lengths. Give yourself extra room to turn when approaching them.',
      },
    };

    if (data.cause === 'wall')        return TIPS.wall;
    if (data.cause === 'self') {
      if (data.score < 50)            return TIPS.self;
      if (data.score < 150)           return TIPS.lowScore;
      if (data.score < 300)           return TIPS.midScore;
      return TIPS.highScore;
    }
    return TIPS.lowScore;
  }


  /* ═══════════════════════════════════════════
     SCORES
     ═══════════════════════════════════════════ */

  _loadScores() {
    try { return JSON.parse(localStorage.getItem('snake-scores') || '[]'); }
    catch { return []; }
  }

  _saveScore(score, length, foodEaten) {
    const scores = this._loadScores();
    scores.push({
      score, length, foodEaten,
      date: new Date().toLocaleDateString('en-GB', { day:'2-digit', month:'short' }),
    });
    scores.sort((a, b) => b.score - a.score);
    scores.splice(10);
    localStorage.setItem('snake-scores', JSON.stringify(scores));
  }

  _renderScoresPanel(newScore = null) {
    const list = document.getElementById('scores-list');
    if (!list) return;

    const scores = this._loadScores();
    list.innerHTML = '';

    for (let i = 0; i < 10; i++) {
      const entry = scores[i];
      if (!entry) {
        const empty = document.createElement('div');
        empty.className     = 'score-empty';
        empty.textContent   = `${String(i+1).padStart(2,'0')}  ---`;
        list.appendChild(empty);
        continue;
      }

      const row = document.createElement('div');
      row.className = 'score-row';
      if (newScore !== null && entry.score === newScore && i === scores.findIndex(s => s.score === newScore)) {
        row.classList.add('new-score');
      }
      row.innerHTML = `
        <span class="score-rank">${String(i+1).padStart(2,'0')}</span>
        <span class="score-value">${String(entry.score).padStart(5,'0')}</span>
        <span class="score-level">L${entry.length}</span>
      `;
      list.appendChild(row);
    }
  }

  exportScoresCSV() {
    const scores = this._loadScores();
    if (scores.length === 0) { alert('No scores yet!'); return; }
    const csv  = ['RANK,SCORE,LENGTH,FOOD,DATE',
      ...scores.map((s,i) => `${i+1},${s.score},${s.length},${s.foodEaten},${s.date||'N/A'}`)
    ].join('\n');
    const a    = document.createElement('a');
    a.href     = URL.createObjectURL(new Blob([csv], { type:'text/csv' }));
    a.download = 'snake-scores.csv';
    a.click();
  }

  clearScores() {
    if (this._loadScores().length === 0) {
      const list = document.getElementById('scores-list');
      if (list) { list.style.opacity='0.3'; setTimeout(()=>list.style.opacity='1',400); }
      return;
    }
    const modal = document.getElementById('confirm-modal');
    if (modal) modal.classList.add('visible');
  }

  confirmClear() {
    localStorage.removeItem('snake-scores');
    localStorage.removeItem('snake-highscore');
    this._renderScoresPanel();
    const modal = document.getElementById('confirm-modal');
    if (modal) modal.classList.remove('visible');
  }

  cancelClear() {
    const modal = document.getElementById('confirm-modal');
    if (modal) modal.classList.remove('visible');
  }


  /* ═══════════════════════════════════════════
     VOICE
     ═══════════════════════════════════════════ */

  _speak(text, onEnd = null) {
    if (!window.speechSynthesis || !this.voiceEnabled) {
      if (onEnd) onEnd();
      return;
    }
    this._lastSpoken = text;
    const synth = window.speechSynthesis;
    synth.cancel();
    if (synth.paused) synth.resume();

    setTimeout(() => {
      const u  = new SpeechSynthesisUtterance(text);
      u.rate   = 0.88;
      u.pitch  = 1.15;
      u.volume = 1.0;

      const voices = synth.getVoices();
      const best = voices.find(v => v.name === 'Google UK English Female')
                || voices.find(v => v.name === 'Google US English Female')
                || voices.find(v => v.name.includes('Google') && v.lang.startsWith('en'))
                || voices.find(v => v.name.includes('Aria'))
                || voices.find(v => v.lang.startsWith('en-GB'))
                || voices.find(v => v.lang.startsWith('en') && !v.name.includes('Zira') && !v.name.includes('David'))
                || voices.find(v => v.lang.startsWith('en'));

      if (best) u.voice = best;
      if (onEnd) u.onend = onEnd;
      u.onerror = (e) => { if (e.error !== 'interrupted') console.warn(e.error); if (onEnd) onEnd(); };
      synth.speak(u);
    }, 80);
  }

  toggleMute() {
    this.voiceEnabled = !this.voiceEnabled;
    const btn  = document.getElementById('mute-btn');
    const icon = document.getElementById('mute-icon');
    if (this.voiceEnabled) {
      if (icon) icon.textContent = '🔊';
      if (btn)  btn.classList.remove('muted');
      this._speak("Voice is back on!");
    } else {
      if (icon) icon.textContent = '🔇';
      if (btn)  btn.classList.add('muted');
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    }
  }


  /* ═══════════════════════════════════════════
     KEYBOARD
     ═══════════════════════════════════════════ */

  _setupKeyboard() {
    document.addEventListener('keydown', (e) => {
      const mod = ['Shift','Control','Alt','Meta','CapsLock','Tab'].includes(e.key);
      if (mod) return;

      // Any key starts the game from ready screen
      if (this._readyToStart) {
        e.preventDefault();
        this._readyToStart = false;

        // Hide instruction panel, show controls + scores
        const panel = document.getElementById('instruction-panel');
        if (panel) panel.style.display = 'none';

        const ctrlPanel = document.getElementById('controls-panel');
        if (ctrlPanel) ctrlPanel.style.display = 'block';

        const scoresPanel = document.getElementById('scores-panel');
        if (scoresPanel) scoresPanel.style.display = 'block';

        const best = parseInt(localStorage.getItem('snake-highscore') || '0');
        const bestEl = document.getElementById('live-best');
        if (bestEl) bestEl.textContent = String(best).padStart(5, '0');

        this.engine.resume();
        return;
      }

      // First key to begin tutorial
      if (this._awaitingFirst) {
        e.preventDefault();
        this._awaitingFirst = false;
        const promptEl = document.getElementById('instr-prompt');
        if (promptEl) promptEl.classList.remove('visible','blink');
        this.engine.resume();
        this.ai.start();
        return;
      }

      // Key to advance tutorial step
      if (this._waitingForKey) {
        e.preventDefault();
        this._onStepKeyPressed();
        return;
      }

      // Player mode controls
      if (this.mode !== 'player') return;

      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) {
        e.preventDefault();
      }

      switch (e.key) {
        case 'ArrowUp':    case 'w': case 'W':
          this.engine.setDirection(DIRS.UP);    break;
        case 'ArrowDown':  case 's': case 'S':
          this.engine.setDirection(DIRS.DOWN);  break;
        case 'ArrowLeft':  case 'a': case 'A':
          this.engine.setDirection(DIRS.LEFT);  break;
        case 'ArrowRight': case 'd': case 'D':
          this.engine.setDirection(DIRS.RIGHT); break;

        case 'p': case 'P':
          if (this.engine.isPaused) {
            this.engine.resume();
            this._hideOverlay();
          } else {
            this.engine.pause();
            this._showOverlay('paused', {}, 0);
          }
          break;

        case 'r': case 'R':
          if (this._overlay === 'gameover') {
            this._hideOverlay();
            this.ai.isActive        = false;
            this.engine._aiActive   = false;
            this.engine.onMove      = null;
            this.engine.start();
            this.engine.pause();
            this._readyToStart = true;
            this._startReadyLoop();
          }
          break;
      }
    });
  }


  /* ═══════════════════════════════════════════
     MODE MANAGEMENT
     ═══════════════════════════════════════════ */

  startDemoMode() {
    this.mode           = 'tutorial';
    this._stepShown     = -1;
    this._waitingForKey = false;
    this._awaitingFirst = false;

    // Start engine then immediately pause — waits for first keypress
    this.engine.start();
    this.engine.pause();

    if (this.voiceEnabled) {
      setTimeout(() => {
        this._speak(
          "Welcome to Snake! My name is Sammy, and today I'll show you how to master this game. Watch me play and press any key to advance each step!",
          () => {
            this._awaitingFirst = true;
            this._showWaitPrompt();
          }
        );
      }, 400);
    } else {
      this._awaitingFirst = true;
      this._showWaitPrompt();
    }
  }


  switchToPlayerMode() {
    // ── Kill AI immediately — no delay ──
    this.ai.isActive      = false;
    this.engine._aiActive = false;
    this.engine.onMove    = null;
    this.engine._stop();   // stop the timer right now

    // Reset tutorial state so nothing fires afterward
    this._waitingForKey  = false;
    this._awaitingFirst  = false;
    this._pendingStep    = null;
    if (this._typewriterTimer) {
      clearTimeout(this._typewriterTimer);
      this._typewriterTimer = null;
    }

    this.mode = 'player';

    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (this.voiceEnabled) {
      this._speak("Alright, it's your turn! Arrow keys or WASD to move. Don't hit the walls or your tail. Good luck!");
    }

    // Hide tutorial UI
    const panel = document.getElementById('instruction-panel');
    if (panel) panel.style.display = 'none';

    const endEl = document.getElementById('tutorial-end');
    if (endEl) endEl.classList.remove('visible');

    // Show controls + scores
    const ctrlPanel = document.getElementById('controls-panel');
    if (ctrlPanel) ctrlPanel.style.display = 'block';

    const scoresPanel = document.getElementById('scores-panel');
    if (scoresPanel) scoresPanel.style.display = 'block';

    const playBtn = document.getElementById('play-btn');
    if (playBtn) playBtn.classList.add('hidden');

    const modeLabel = document.getElementById('mode-label');
    if (modeLabel) modeLabel.textContent = 'PLAYER MODE';

    const best = parseInt(localStorage.getItem('snake-highscore') || '0');
    const bestEl = document.getElementById('live-best');
    if (bestEl) bestEl.textContent = String(best).padStart(5, '0');

    // Start fresh game paused — wait for PRESS ANY KEY
    this.engine.start();
    this.engine.pause();
    this._readyToStart = true;
    this._startReadyLoop();
  }


  chooseTutorial() {
    this._dismissStartScreen();
    setTimeout(() => {
      const scoresPanel = document.getElementById('scores-panel');
      if (scoresPanel) scoresPanel.style.display = 'none';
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

      // Show instruction panel with PRESS ANY KEY prompt
      const panel    = document.getElementById('instruction-panel');
      const stepEl   = document.getElementById('instr-step');
      const titleEl  = document.getElementById('instr-title');
      const bodyEl   = document.getElementById('instr-body');
      const promptEl = document.getElementById('instr-prompt');
      const muteBtn  = document.getElementById('mute-btn');

      if (panel)   panel.style.display   = 'block';
      if (muteBtn) muteBtn.style.display = 'none';
      if (stepEl)  stepEl.textContent    = 'PLAYER MODE';
      if (titleEl) titleEl.textContent   = 'READY TO PLAY?';
      if (bodyEl)  bodyEl.textContent    = 'Arrow keys or WASD to move. Eat the red food. Avoid walls and your tail. Good luck!';
      if (promptEl) {
        promptEl.textContent = '▶ PRESS ANY KEY TO BEGIN ◀';
        promptEl.classList.add('visible', 'blink');
      }

      if (this.voiceEnabled) {
        this._speak("Hey! Sammy here. Arrow keys or WASD to move. Eat the red food, avoid walls and your tail. Press any key when you're ready!");
      }

      this.mode = 'player';
      this.ai.isActive      = false;
      this.engine._aiActive = false;
      this.engine.onMove    = null;

      this.engine.start();
      this.engine.pause();
      this._readyToStart = true;
      this._startReadyLoop();
    }, 600);
  }

  /* ─────────────────────────────────────────
     _startReadyLoop()
     Keeps re-rendering the canvas so the
     blinking "PRESS ANY KEY" overlay animates
     while the engine is paused.
     ─────────────────────────────────────────── */
  _startReadyLoop() {
    const loop = () => {
      if (this._readyToStart) {
        this._render(this.engine.getState());
        requestAnimationFrame(loop);
      }
    };
    requestAnimationFrame(loop);
  }


  _dismissStartScreen() {
    const screen = document.getElementById('start-screen');
    const area   = document.getElementById('game-area');
    if (screen) {
      screen.classList.add('exit');
      setTimeout(() => {
        screen.remove();
        if (area) area.style.display = 'flex';
      }, 500);
    } else {
      if (area) area.style.display = 'flex';
    }
  }


  /* ─────────────────────────────────────────
     init()
     ─────────────────────────────────────────── */
  init() {
    if (window.speechSynthesis) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
    }

    this._setupKeyboard();
    this._renderScoresPanel();

    window.addEventListener('beforeunload', () => {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    });
  }
}