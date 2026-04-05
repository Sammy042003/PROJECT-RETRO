/* ============================================
   PROJECT RETRO — tetris-ui.js

   UI CONTROLLER with Step-by-Step Tutorial Mode.

   TUTORIAL FLOW (every AI move):
     1. New piece spawns
     2. AI calculates best move silently
     3. Engine PAUSES (gravity stops)
     4. Commentary panel slides up with:
          - Title (what concept we're teaching)
          - Body text types out character by character
          - Blinking "PRESS ENTER TO CONTINUE"
     5. Voice reads the commentary aloud
     6. Player presses ENTER
     7. AI animates the piece sliding to position
     8. Piece hard drops
     9. Back to step 1

   After 8 tutorial steps → free-running demo
   with per-piece commentary (still Enter-gated).

   PLAYER MODE: Arrow keys + Space + P to pause.
   ============================================ */


/* ─────────────────────────────────────────────
   CANVAS CONSTANTS
   ───────────────────────────────────────────── */
const CELL_SIZE    = 38;
const BOARD_WIDTH  = BOARD_COLS * CELL_SIZE;    // 380px
const BOARD_HEIGHT = BOARD_ROWS * CELL_SIZE;    // 760px
const PANEL_WIDTH  = 190;
const CANVAS_WIDTH = BOARD_WIDTH + PANEL_WIDTH; // 570px


/* ─────────────────────────────────────────────
   PIECE COLOR PALETTE  (CRT phosphor theme)
   ───────────────────────────────────────────── */
const PIECE_COLORS = {
  0 : 'transparent',
  1 : '#00ff41',   // I — phosphor green
  2 : '#ffb800',   // J — amber
  3 : '#ff8c00',   // L — orange
  4 : '#ffff00',   // O — yellow
  5 : '#00ff88',   // S — cyan-green
  6 : '#cc44ff',   // T — purple
  7 : '#ff3c3c',   // Z — red
};

const GHOST_ALPHA = 0.18;


/* ─────────────────────────────────────────────
   TUTORIAL STEPS
   
   Shown one per AI move for the first 8 moves.
   Each teaches a core Tetris concept.
   After these run out → PIECE_REASONS used instead.
   ───────────────────────────────────────────── */
const TUTORIAL_STEPS = [
  {
    title : 'STEP 1 — HOW TETRIS WORKS',
    text  : 'Pieces fall from the top. Stack them to fill complete rows. Full rows are cleared and you score points.',
  },
  {
    title : 'STEP 2 — WATCH ME THINK',
    text  : 'Every time a piece spawns, I test every rotation and column. I pick the position that scores highest. Pretty smart, right?',
  },
  {
    title : 'STEP 3 — HOLES ARE DEADLY',
    text  : 'A hole is an empty cell with a filled cell above it. Trust me, you never want those. I avoid them at all costs!',
  },
  {
    title : 'STEP 4 — KEEP THE STACK LOW',
    text  : 'The higher the stack, the less room you have to breathe. Always try to keep things nice and low.',
  },
  {
    title : 'STEP 5 — FLAT SURFACE WINS',
    text  : 'Jagged peaks are your enemy! A flat surface makes every piece easier to place. Smooth things out whenever you can.',
  },
  {
    title : 'STEP 6 — PLAN AHEAD',
    text  : 'See that NEXT piece on the right? Always be thinking one step ahead. Place the current piece to help the next one land perfectly.',
  },
  {
    title : 'STEP 7 — THE I-PIECE IS KEY',
    text  : 'The long bar is the most powerful piece in the game! Keep one column open and drop it for a 4-line TETRIS clear. Big points!',
  },
  {
    title : 'STEP 8 — YOU\'RE READY!',
    text  : 'That\'s everything! You\'ve seen how I think. Now click PLAY NOW and show me what you\'ve got. Sammy is rooting for you!',
  },
];

/* Per-piece reasons used after tutorial steps end */
const PIECE_REASONS = {
  I : "Here comes the I-piece! Dropping it here to keep the path clear for a future Tetris. Four lines at once — that's the dream!",
  J : "J-piece! Rotating it to fill that left-side gap cleanly. No holes, nice and flat. Just the way I like it.",
  L : "L-piece here. Tucking it into the right side to keep the surface flat. Every little bit of balance helps!",
  O : "Square piece! Simple but reliable. Popping it in the middle to level out those bumps.",
  S : "Ooh, tricky S-piece. Gotta be careful with this one — placing it where it causes the least trouble.",
  Z : "Z-piece — mirror of the S. Fitting it in here just right to avoid creating a hole underneath. Sneaky!",
  T : "T-piece, my favourite! So versatile. Spinning it to fill that corner perfectly. Chef's kiss!",
};


/* ─────────────────────────────────────────────
   TetrisUI CLASS
   ───────────────────────────────────────────── */
class TetrisUI {

  /* ─────────────────────────────────────────
     constructor(canvasId)
     ─────────────────────────────────────────── */
  constructor(canvasId) {
    // Canvas
    this.canvas        = document.getElementById(canvasId);
    this.ctx           = this.canvas.getContext('2d');
    this.canvas.width  = CANVAS_WIDTH;
    this.canvas.height = BOARD_HEIGHT;

    // Engine + AI
    this.engine = new TetrisEngine();
    this.ai     = new TetrisAI(this.engine);

    // ── MODE ──
    // 'tutorial' = AI plays step by step with Enter gates
    // 'player'   = keyboard controls
    // 'transition' = switching modes
    this.mode = 'tutorial';

    // ── TUTORIAL STATE ──
    this._moveCount        = 0;
    this._waitingForEnter  = false;
    this._pendingMove      = null;
    this._awaitingFirstKey = false; // waiting for first keypress to begin tutorial

    // Typewriter state (types into HTML panel, not canvas)
    this._fullText        = '';
    this._displayedText   = '';
    this._typewriterIdx   = 0;
    this._typewriterTimer = null;

    // ── OVERLAY STATE ──
    this._overlay = null;  // 'paused' | 'gameover' | 'levelup' | 'tetris' | null
    this._overlayData = {};
    this._overlayTimer = null;

    // Voice
    this.voiceEnabled = true;

    this._bindCallbacks();
  }


  /* ─────────────────────────────────────────
     _bindCallbacks()
     Wire up engine event callbacks.
     ─────────────────────────────────────────── */
  _bindCallbacks() {
    // Redraw whenever engine state changes
    this.engine.onStateChange = (state) => this._render(state);

    // Line clears
    this.engine.onLineClear = (n) => this._onLineClear(n);

    // Level up
    this.engine.onLevelUp = (data) => this._onLevelUp(data);

    // Game over
    this.engine.onGameOver = () => this._onGameOver();

    // AI decided a move → pause + show tutorial commentary
    this.ai.onMoveDecision = (decision) => this._onAIDecision(decision);
  }


  /* ═══════════════════════════════════════════
     TUTORIAL CORE
     ═══════════════════════════════════════════ */

  /* ─────────────────────────────────────────
     _onAIDecision(decision)

     Fired the moment the AI picks its best move.
     We intercept it here, pause the game,
     show the explanation, and wait for Enter.

     The actual move execution is deferred until
     _onEnterPressed() is called.
     ─────────────────────────────────────────── */
  _onAIDecision(decision) {
    if (this.mode !== 'tutorial') return;

    this.ai._locked = true;
    this._pendingMove     = decision;
    this._waitingForEnter = true;
    this._moveCount++;

    const { title, text } = this._getCommentary(decision);
    this._showCommentaryPanel(title, text);

    // After step 8 — show end of tutorial panel
    if (this._moveCount === TUTORIAL_STEPS.length) {
      // Wait for typewriter to finish then show end panel
      const checkDone = setInterval(() => {
        if (this._typewriterIdx >= this._fullText.length) {
          clearInterval(checkDone);
          setTimeout(() => this._showTutorialEnd(), 800);
        }
      }, 100);
    }

    if (this.voiceEnabled) this._speak(text);
  }


  /* ─────────────────────────────────────────
     _getCommentary(decision)

     Returns { title, text } for the current move.
     First 8 moves → TUTORIAL_STEPS (concepts).
     After that    → PIECE_REASONS (per-piece tips).
     ─────────────────────────────────────────── */
  _getCommentary(decision) {
    const idx = this._moveCount - 1; // 0-indexed

    if (idx < TUTORIAL_STEPS.length) {
      return TUTORIAL_STEPS[idx];
    }

    return {
      title : `MOVE ${this._moveCount} — ${decision.piece}-PIECE`,
      text  : PIECE_REASONS[decision.piece]
              || `Placing the ${decision.piece}-piece at column ${decision.col + 1} for the best board state.`,
    };
  }


  /* ─────────────────────────────────────────
     _onEnterPressed()

     Called when player presses Enter.
     1. Stops the typewriter (snaps to full text)
     2. Fades out the commentary panel
     3. Resumes engine gravity
     4. Animates + executes the pending AI move
     ─────────────────────────────────────────── */
  _onEnterPressed() {
    if (!this._waitingForEnter || !this._pendingMove) return;

    this._waitingForEnter = false;

    // Snap typewriter to full text instantly
    if (this._typewriterTimer) {
      clearTimeout(this._typewriterTimer);
      this._typewriterTimer = null;
    }
    this._displayedText = this._fullText;
    this._typewriterIdx = this._fullText.length;

    this._fadeOutCommentary();

    const move        = this._pendingMove;
    this._pendingMove = null;

    // Increment generation — this cancels ANY pending onPieceSpawn
    // timers that were scheduled before this Enter press.
    // Without this, stale timers fire makeMove() mid-animation.
    this.ai._generation++;

    // Do NOT call engine.resume() here.
    // In tutorial mode, gravity is not needed — the AI moves the
    // piece manually via _animateMoveToPosition + hardDrop.
    // Resuming gravity causes the piece to drift down on its own,
    // which interferes with the slide animation.

    this.ai._animateMoveToPosition(
      move.col,
      move.rotation,
      () => {
        // Hard drop the piece
        this.engine.hardDrop();

        // Wait for engine to lock piece + spawn next piece,
        // then unlock AI and trigger exactly one new move.
        setTimeout(() => {
          this.ai._locked = false;
          this.ai._generation++;   // fresh generation for next move
          this.ai.makeMove();
        }, 500);
      }
    );
  }


  /* ═══════════════════════════════════════════
     INSTRUCTION PANEL — DOM-based
     All commentary is now written into the HTML
     elements in tetris.html, not drawn on canvas.
     ═══════════════════════════════════════════ */

  /* ─────────────────────────────────────────
     _showCommentaryPanel(title, text)
     Updates the HTML instruction panel elements.
     ─────────────────────────────────────────── */
  _showCommentaryPanel(title, text) {
    this._fullText       = text;
    this._displayedText  = '';
    this._typewriterIdx  = 0;

    // Update step counter
    const stepEl = document.getElementById('instr-step');
    if (stepEl) {
      stepEl.textContent = this._moveCount <= TUTORIAL_STEPS.length
        ? `STEP ${this._moveCount} / ${TUTORIAL_STEPS.length}`
        : `MOVE ${this._moveCount}`;
    }

    // Update title
    const titleEl = document.getElementById('instr-title');
    if (titleEl) titleEl.textContent = title;

    // Clear body + hide prompt while typing
    const bodyEl = document.getElementById('instr-body');
    if (bodyEl) bodyEl.textContent = '';

    const promptEl = document.getElementById('instr-prompt');
    if (promptEl) {
      promptEl.classList.remove('visible', 'blink');
      promptEl.textContent = this._moveCount <= 1
        ? '▶ PRESS ANY KEY TO START ◀'
        : '▶ PRESS ANY KEY TO CONTINUE ◀';
    }

    if (this._typewriterTimer) clearTimeout(this._typewriterTimer);
    this._tickTypewriter();
  }


  /* ─────────────────────────────────────────
     _tickTypewriter()
     Types text into the #instr-body div
     one character at a time.
     ─────────────────────────────────────────── */
  _tickTypewriter() {
    if (this._typewriterIdx >= this._fullText.length) {
      // Typing done — show the prompt
      const promptEl = document.getElementById('instr-prompt');
      if (promptEl) {
        promptEl.classList.add('visible', 'blink');
      }
      return;
    }

    this._displayedText += this._fullText[this._typewriterIdx++];

    const bodyEl = document.getElementById('instr-body');
    if (bodyEl) bodyEl.textContent = this._displayedText;

    this._typewriterTimer = setTimeout(() => this._tickTypewriter(), 28);
  }


  /* ─────────────────────────────────────────
     _fadeOutCommentary()
     Hides the prompt when Enter is pressed.
     ─────────────────────────────────────────── */
  _fadeOutCommentary() {
    const promptEl = document.getElementById('instr-prompt');
    if (promptEl) promptEl.classList.remove('visible', 'blink');
  }


  /* ═══════════════════════════════════════════
     RENDERING
     ═══════════════════════════════════════════ */

  /* ─────────────────────────────────────────
     _render(state)
     Full redraw every time state changes.
     ─────────────────────────────────────────── */
  _render(state) {
    const ctx = this.ctx;
    ctx.fillStyle = '#020a02';
    ctx.fillRect(0, 0, CANVAS_WIDTH, BOARD_HEIGHT);

    this._drawBoard(state);

    if (state.currentPiece) {
      this._drawGhostPiece(state);
      this._drawActivePiece(state.currentPiece);
    }

    this._drawSidePanel(state);

    // Draw overlays on top of everything
    if (this._overlay === 'paused')   this._drawPauseOverlay();
    if (this._overlay === 'gameover') this._drawGameOverOverlay();
    if (this._overlay === 'levelup')  this._drawLevelUpOverlay();
    if (this._overlay === 'tetris')   this._drawTetrisOverlay();

    this._drawScanlines();
    this._drawModeLabel();
  }


  /* ─────────────────────────────────────────
     _drawBoard(state)
     Renders the grid + all locked cells.
     Only shows the visible 20 rows (not hidden 2).
     ─────────────────────────────────────────── */
  _drawBoard(state) {
    const ctx = this.ctx;

    ctx.fillStyle = '#010801';
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    ctx.strokeStyle = '#00a82b';
    ctx.lineWidth   = 2;
    ctx.strokeRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // Faint grid lines
    ctx.strokeStyle = '#003d1022';
    ctx.lineWidth   = 0.5;
    for (let c = 0; c <= BOARD_COLS; c++) {
      ctx.beginPath(); ctx.moveTo(c * CELL_SIZE, 0); ctx.lineTo(c * CELL_SIZE, BOARD_HEIGHT); ctx.stroke();
    }
    for (let r = 0; r <= BOARD_ROWS; r++) {
      ctx.beginPath(); ctx.moveTo(0, r * CELL_SIZE); ctx.lineTo(BOARD_WIDTH, r * CELL_SIZE); ctx.stroke();
    }

    // Locked cells — skip hidden rows (0 and 1)
    for (let row = BOARD_ROWS_HIDDEN; row < BOARD_ROWS_TOTAL; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        const id = state.board[row][col];
        if (id !== 0) {
          this._drawCell(
            col * CELL_SIZE,
            (row - BOARD_ROWS_HIDDEN) * CELL_SIZE,
            PIECE_COLORS[id]
          );
        }
      }
    }
  }


  /* ─────────────────────────────────────────
     _drawCell(x, y, color, alpha)
     
     Draws one filled cell at screen position.
     Adds a top-left highlight and bottom-right
     shadow to give it a 3D block appearance.
     ─────────────────────────────────────────── */
  _drawCell(x, y, color, alpha = 1) {
    const ctx = this.ctx;
    const p   = 1;              // padding between cells
    const s   = CELL_SIZE - 2; // inner size

    ctx.globalAlpha = alpha;

    // Main fill
    ctx.fillStyle = color;
    ctx.fillRect(x + p, y + p, s, s);

    // Top-left highlight (bright edge)
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x + p, y + p, s, 3);
    ctx.fillRect(x + p, y + p, 3, s);

    // Bottom-right shadow (dark edge)
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(x + p, y + p + s - 3, s, 3);
    ctx.fillRect(x + p + s - 3, y + p, 3, s);

    ctx.globalAlpha = 1;
  }


  /* ─────────────────────────────────────────
     _drawActivePiece(piece)
     Draws the currently falling piece.
     ─────────────────────────────────────────── */
  _drawActivePiece(piece) {
    const shape = TETROMINOES[piece.key].shapes[piece.rotation];
    const color = PIECE_COLORS[TETROMINOES[piece.key].id];

    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const br = piece.y + r;
        const bc = piece.x + c;
        if (br < BOARD_ROWS_HIDDEN || br >= BOARD_ROWS_TOTAL) continue;
        this._drawCell(bc * CELL_SIZE, (br - BOARD_ROWS_HIDDEN) * CELL_SIZE, color);
      }
    }
  }


  /* ─────────────────────────────────────────
     _drawGhostPiece(state)
     
     Draws the landing preview ("ghost") at
     the position where the piece will land
     if hard-dropped right now.
     ─────────────────────────────────────────── */
  _drawGhostPiece(state) {
    const piece = state.currentPiece;
    const shape = TETROMINOES[piece.key].shapes[piece.rotation];
    const color = PIECE_COLORS[TETROMINOES[piece.key].id];

    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const br = state.ghostY + r;
        const bc = piece.x + c;
        if (br < BOARD_ROWS_HIDDEN || br >= BOARD_ROWS_TOTAL) continue;
        this._drawCell(bc * CELL_SIZE, (br - BOARD_ROWS_HIDDEN) * CELL_SIZE, color, GHOST_ALPHA);
      }
    }
  }




  /* ═══════════════════════════════════════════
     OVERLAY SCREENS
     Drawn on top of the canvas for:
       - PAUSE       → P key pressed
       - GAME OVER   → stack reaches the top
       - LEVEL UP    → every 10 lines
       - TETRIS!     → 4 lines cleared at once
     ═══════════════════════════════════════════ */

  /* ─────────────────────────────────────────
     _drawPauseOverlay()
     Popup shown when P is pressed.
     Shows over the board with:
       - Semi-transparent backdrop
       - Pulsing PAUSED heading
       - Current score/level reminder
       - Controls cheat sheet
       - Resume instruction
     ─────────────────────────────────────────── */
  _drawPauseOverlay() {
    const ctx  = this.ctx;
    const cx   = BOARD_WIDTH / 2;
    const cy   = BOARD_HEIGHT / 2;
    const now  = Date.now();

    // ── Dark backdrop ──
    ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // ── Popup card ──
    const cardW = BOARD_WIDTH - 32;
    const cardH = 320;
    const cardX = 16;
    const cardY = cy - cardH / 2;

    ctx.fillStyle = 'rgba(1, 12, 1, 0.97)';
    ctx.fillRect(cardX, cardY, cardW, cardH);

    // Pulsing amber border
    const pulse = 0.6 + 0.4 * Math.abs(Math.sin(now * 0.004));
    ctx.strokeStyle = `rgba(255, 184, 0, ${pulse})`;
    ctx.lineWidth   = 2;
    ctx.strokeRect(cardX, cardY, cardW, cardH);

    // Top amber accent bar
    ctx.fillStyle = '#ffb800';
    ctx.fillRect(cardX, cardY, cardW, 3);

    // Green corner accents
    const al = 12;
    ctx.strokeStyle = '#00ff41';
    ctx.lineWidth   = 2;
    // top-left
    ctx.beginPath(); ctx.moveTo(cardX, cardY + al); ctx.lineTo(cardX, cardY); ctx.lineTo(cardX + al, cardY); ctx.stroke();
    // top-right
    ctx.beginPath(); ctx.moveTo(cardX + cardW - al, cardY); ctx.lineTo(cardX + cardW, cardY); ctx.lineTo(cardX + cardW, cardY + al); ctx.stroke();
    // bottom-left
    ctx.beginPath(); ctx.moveTo(cardX, cardY + cardH - al); ctx.lineTo(cardX, cardY + cardH); ctx.lineTo(cardX + al, cardY + cardH); ctx.stroke();
    // bottom-right
    ctx.beginPath(); ctx.moveTo(cardX + cardW - al, cardY + cardH); ctx.lineTo(cardX + cardW, cardY + cardH); ctx.lineTo(cardX + cardW, cardY + cardH - al); ctx.stroke();

    // ── PAUSED heading ──
    const headPulse = 0.7 + 0.3 * Math.abs(Math.sin(now * 0.005));
    ctx.fillStyle   = `rgba(255, 184, 0, ${headPulse})`;
    ctx.font        = '22px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.shadowBlur  = 10 * headPulse;
    ctx.shadowColor = '#ffb800';
    ctx.fillText('PAUSED', cx, cardY + 50);
    ctx.shadowBlur  = 0;

    // ── Divider ──
    ctx.strokeStyle = '#ffb80044';
    ctx.lineWidth   = 1;
    ctx.beginPath();
    ctx.moveTo(cardX + 16, cardY + 66);
    ctx.lineTo(cardX + cardW - 16, cardY + 66);
    ctx.stroke();

    // ── Score + Level reminder ──
    const state = this.engine.getState();
    ctx.fillStyle = '#00a82b';
    ctx.font      = '8px "Press Start 2P"';
    ctx.fillText('SCORE', cx - 54, cardY + 88);
    ctx.fillText('LEVEL', cx + 28, cardY + 88);

    ctx.fillStyle = '#00ff41';
    ctx.font      = '11px "Press Start 2P"';
    ctx.fillText(String(state.score).padStart(6,'0'), cx - 66, cardY + 108);

    ctx.fillStyle = '#ffb800';
    ctx.fillText(String(state.level).padStart(2,'0'), cx + 28, cardY + 108);

    // ── Controls cheat sheet ──
    ctx.strokeStyle = '#00a82b33';
    ctx.lineWidth   = 1;
    ctx.beginPath();
    ctx.moveTo(cardX + 16, cardY + 122);
    ctx.lineTo(cardX + cardW - 16, cardY + 122);
    ctx.stroke();

    const controls = [
      { key: '← →',   action: 'MOVE'      },
      { key: '↑ / X', action: 'ROTATE'    },
      { key: '↓',     action: 'SOFT DROP' },
      { key: 'SPC',   action: 'HARD DROP' },
    ];

    ctx.font = '8px "Press Start 2P"';
    controls.forEach((c, i) => {
      const rowY = cardY + 146 + i * 28;
      // Key badge
      ctx.fillStyle = '#003d10';
      ctx.fillRect(cardX + 20, rowY - 12, 52, 17);
      ctx.strokeStyle = '#00a82b';
      ctx.lineWidth   = 1;
      ctx.strokeRect(cardX + 20, rowY - 12, 52, 17);
      ctx.fillStyle   = '#00ff41';
      ctx.textAlign   = 'left';
      ctx.fillText(c.key, cardX + 26, rowY);

      // Action label
      ctx.fillStyle = '#00a82b';
      ctx.fillText(c.action, cardX + 82, rowY);
    });

    // ── Resume prompt — blinks ──
    const blink = Math.floor(now / 500) % 2 === 0;
    ctx.fillStyle   = blink ? '#00ff41' : '#00a82b';
    ctx.font        = '8px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.fillText('PRESS  P  TO  RESUME', cx, cardY + cardH - 14);

    ctx.textAlign = 'left';
  }


  /* ─────────────────────────────────────────
     _drawGameOverOverlay()

     Game over popup with:
       - Final score, lines, level
       - NEW HIGH SCORE badge if earned
       - A SMART TIP based on how the player
         actually played — not random
       - Blinking restart prompt
     ─────────────────────────────────────────── */
  _drawGameOverOverlay() {
    const ctx  = this.ctx;
    const cx   = BOARD_WIDTH / 2;
    const data = this._overlayData;
    const tip  = data.tip || { title: 'KEEP GOING', body: 'Every game is a chance to improve. Press R to try again!' };

    // ── Full dark overlay ──
    ctx.fillStyle = 'rgba(0, 0, 0, 0.93)';
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // ── GAME OVER heading ──
    // Red accent bar at top
    ctx.fillStyle = '#ff3c3c';
    ctx.fillRect(0, 0, BOARD_WIDTH, 3);

    ctx.fillStyle   = '#ff3c3c';
    ctx.font        = '18px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.shadowBlur  = 12;
    ctx.shadowColor = '#ff3c3c';
    ctx.fillText('GAME OVER', cx, 36);
    ctx.shadowBlur  = 0;

    // ── STATS ROW — score, lines, level ──
    const statY = 68;
    // Divider lines around stats
    ctx.strokeStyle = '#ff3c3c44';
    ctx.lineWidth   = 1;
    ctx.beginPath(); ctx.moveTo(12, statY - 8);  ctx.lineTo(BOARD_WIDTH - 12, statY - 8);  ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, statY + 42); ctx.lineTo(BOARD_WIDTH - 12, statY + 42); ctx.stroke();

    // Score
    ctx.fillStyle = '#00a82b';
    ctx.font      = '6px "Press Start 2P"';
    ctx.fillText('SCORE', cx - 68, statY + 4);
    ctx.fillStyle = '#00ff41';
    ctx.font      = '10px "Press Start 2P"';
    ctx.fillText(String(data.score || 0).padStart(6, '0'), cx - 80, statY + 20);

    // Lines
    ctx.fillStyle = '#00a82b';
    ctx.font      = '6px "Press Start 2P"';
    ctx.fillText('LINES', cx + 2, statY + 4);
    ctx.fillStyle = '#ffb800';
    ctx.font      = '10px "Press Start 2P"';
    ctx.fillText(String(data.lines || 0).padStart(3, '0'), cx + 2, statY + 20);

    // Level
    ctx.fillStyle = '#00a82b';
    ctx.font      = '6px "Press Start 2P"';
    ctx.fillText('LVL', cx + 60, statY + 4);
    ctx.fillStyle = '#cc44ff';
    ctx.font      = '10px "Press Start 2P"';
    ctx.fillText(String(data.level || 1).padStart(2, '0'), cx + 60, statY + 20);

    // ── NEW HIGH SCORE badge ──
    let tipStartY = 130;
    if (data.isHighScore) {
      ctx.fillStyle   = '#ffb800';
      ctx.font        = '7px "Press Start 2P"';
      ctx.shadowBlur  = 8;
      ctx.shadowColor = '#ffb800';
      ctx.fillText('★  NEW HIGH SCORE!  ★', cx, 124);
      ctx.shadowBlur  = 0;
      tipStartY       = 144;
    }

    // ── TIP CARD ──
    const cardH = BOARD_HEIGHT - tipStartY - 46;
    const cardX = 12;
    const cardW = BOARD_WIDTH - 24;

    // Card background
    ctx.fillStyle = 'rgba(0, 30, 8, 0.95)';
    ctx.fillRect(cardX, tipStartY, cardW, cardH);

    // Card border — amber
    ctx.strokeStyle = '#ffb800';
    ctx.lineWidth   = 1.5;
    ctx.strokeRect(cardX, tipStartY, cardW, cardH);

    // Amber top accent bar on card
    ctx.fillStyle = '#ffb800';
    ctx.fillRect(cardX, tipStartY, cardW, 2);

    // Amber corner accents on card
    const accentLen = 10;
    ctx.strokeStyle = '#00ff41';
    ctx.lineWidth   = 1.5;
    // top-left
    ctx.beginPath(); ctx.moveTo(cardX, tipStartY + accentLen); ctx.lineTo(cardX, tipStartY); ctx.lineTo(cardX + accentLen, tipStartY); ctx.stroke();
    // top-right
    ctx.beginPath(); ctx.moveTo(cardX + cardW - accentLen, tipStartY); ctx.lineTo(cardX + cardW, tipStartY); ctx.lineTo(cardX + cardW, tipStartY + accentLen); ctx.stroke();
    // bottom-left
    ctx.beginPath(); ctx.moveTo(cardX, tipStartY + cardH - accentLen); ctx.lineTo(cardX, tipStartY + cardH); ctx.lineTo(cardX + accentLen, tipStartY + cardH); ctx.stroke();
    // bottom-right
    ctx.beginPath(); ctx.moveTo(cardX + cardW - accentLen, tipStartY + cardH); ctx.lineTo(cardX + cardW, tipStartY + cardH); ctx.lineTo(cardX + cardW, tipStartY + cardH - accentLen); ctx.stroke();

    // "★ TIP" label
    ctx.fillStyle = '#ffb800';
    ctx.font      = '8px "Press Start 2P"';
    ctx.textAlign = 'left';
    ctx.fillText('★ TIP FOR YOU', cardX + 10, tipStartY + 20);

    // Tip source label (why this tip was chosen)
    ctx.fillStyle   = '#00a82b88';
    ctx.font        = '6px "Press Start 2P"';
    ctx.textAlign   = 'right';
    ctx.fillText(data.tipReason || 'GENERAL', cardX + cardW - 10, tipStartY + 20);

    // Divider
    ctx.strokeStyle = '#00a82b44';
    ctx.lineWidth   = 1;
    ctx.beginPath();
    ctx.moveTo(cardX + 8, tipStartY + 30);
    ctx.lineTo(cardX + cardW - 8, tipStartY + 30);
    ctx.stroke();

    // Tip title
    ctx.fillStyle   = '#00ff41';
    ctx.font        = '13px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.shadowBlur  = 6;
    ctx.shadowColor = '#00ff4166';
    ctx.fillText(tip.title, cx, tipStartY + 52);
    ctx.shadowBlur  = 0;

    // Tip body — VT323 for readability at larger size, word-wrapped
    ctx.fillStyle = '#00d435';
    ctx.font      = '24px "VT323"';
    const words   = tip.body.split(' ');
    const maxW    = cardW - 24;
    const lines   = [];
    let   curr    = '';

    for (const word of words) {
      const test = curr ? curr + ' ' + word : word;
      if (ctx.measureText(test).width > maxW) {
        if (curr) lines.push(curr);
        curr = word;
      } else {
        curr = test;
      }
    }
    if (curr) lines.push(curr);

    lines.forEach((line, i) => {
      ctx.fillText(line, cx, tipStartY + 72 + i * 26);
    });

    // ── RESTART PROMPT ──
    const blink = Math.floor(Date.now() / 550) % 2 === 0;
    ctx.fillStyle   = blink ? '#00ff41' : '#00a82b';
    ctx.font        = '8px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.fillText('PRESS  R  TO  RESTART', cx, BOARD_HEIGHT - 14);

    ctx.textAlign = 'left';
  }


  /* ─────────────────────────────────────────
     _drawLevelUpOverlay()
     Brief flash overlay showing the new level.
     Auto-dismisses after 1.5s.
     ─────────────────────────────────────────── */
  _drawLevelUpOverlay() {
    const ctx  = this.ctx;
    const cx   = BOARD_WIDTH / 2;
    const data = this._overlayData;

    // Subtle green tint over board
    ctx.fillStyle = 'rgba(0, 255, 65, 0.08)';
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // Pulsing border
    const pulse = 0.6 + 0.4 * Math.abs(Math.sin(Date.now() * 0.008));
    ctx.strokeStyle = `rgba(0, 255, 65, ${pulse})`;
    ctx.lineWidth   = 3;
    ctx.strokeRect(4, 4, BOARD_WIDTH - 8, BOARD_HEIGHT - 8);

    // Level up box
    ctx.fillStyle = 'rgba(1, 8, 1, 0.92)';
    ctx.fillRect(cx - 110, BOARD_HEIGHT / 2 - 48, 220, 96);
    ctx.strokeStyle = '#00ff41';
    ctx.lineWidth   = 2;
    ctx.strokeRect(cx - 110, BOARD_HEIGHT / 2 - 48, 220, 96);

    // Text
    ctx.textAlign   = 'center';
    ctx.fillStyle   = '#00ff41';
    ctx.font        = '9px "Press Start 2P"';
    ctx.fillText('LEVEL UP!', cx, BOARD_HEIGHT / 2 - 14);

    ctx.fillStyle   = '#ffb800';
    ctx.font        = '22px "Press Start 2P"';
    ctx.fillText(`LEVEL ${data.level}`, cx, BOARD_HEIGHT / 2 + 22);

    ctx.fillStyle   = '#00a82b';
    ctx.font        = '6px "Press Start 2P"';
    ctx.fillText('SPEED INCREASED', cx, BOARD_HEIGHT / 2 + 44);

    ctx.textAlign   = 'left';
  }


  /* ─────────────────────────────────────────
     _drawTetrisOverlay()
     Flashy "TETRIS!" celebration when
     4 lines are cleared at once.
     Auto-dismisses after 1.2s.
     ─────────────────────────────────────────── */
  _drawTetrisOverlay() {
    const ctx   = this.ctx;
    const cx    = BOARD_WIDTH / 2;
    const now   = Date.now();

    // Rainbow flash effect
    const hue   = (now * 0.5) % 360;
    ctx.fillStyle = `hsla(${hue}, 100%, 50%, 0.12)`;
    ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);

    // Pulsing border
    const pulse = 0.5 + 0.5 * Math.abs(Math.sin(now * 0.015));
    ctx.strokeStyle = `rgba(255, 184, 0, ${pulse})`;
    ctx.lineWidth   = 4;
    ctx.strokeRect(3, 3, BOARD_WIDTH - 6, BOARD_HEIGHT - 6);

    // Dark backing box
    ctx.fillStyle = 'rgba(1, 8, 1, 0.88)';
    ctx.fillRect(cx - 120, BOARD_HEIGHT / 2 - 44, 240, 88);

    // Amber border on box
    ctx.strokeStyle = '#ffb800';
    ctx.lineWidth   = 2;
    ctx.strokeRect(cx - 120, BOARD_HEIGHT / 2 - 44, 240, 88);

    // TETRIS! text — alternates colors
    const alt = Math.floor(now / 120) % 2 === 0;
    ctx.fillStyle   = alt ? '#ffb800' : '#00ff41';
    ctx.font        = '20px "Press Start 2P"';
    ctx.textAlign   = 'center';
    ctx.fillText('TETRIS!', cx, BOARD_HEIGHT / 2 - 6);

    // Score bonus
    ctx.fillStyle   = '#00ff41';
    ctx.font        = '7px "Press Start 2P"';
    ctx.fillText(`+${this._overlayData.points || 800} PTS`, cx, BOARD_HEIGHT / 2 + 22);
    ctx.fillText('★ PERFECT CLEAR ★', cx, BOARD_HEIGHT / 2 + 40);

    ctx.textAlign   = 'left';
  }


  /* ─────────────────────────────────────────
     _showOverlay(type, data, duration)
     Shows an overlay for `duration` ms,
     then auto-dismisses. Pass duration=0
     for overlays that need manual dismiss.
     ─────────────────────────────────────────── */
  _showOverlay(type, data = {}, duration = 0) {
    this._overlay     = type;
    this._overlayData = data;

    if (this._overlayTimer) clearTimeout(this._overlayTimer);

    // Always start an animation loop so blinking/pulsing effects work
    const animLoop = () => {
      if (this._overlay === type) {
        this._render(this.engine.getState());
        requestAnimationFrame(animLoop);
      }
    };
    requestAnimationFrame(animLoop);

    // Auto-dismiss after duration (if > 0)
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


  /* ─────────────────────────────────────────
     _drawSidePanel(state)
     Right panel: NEXT piece, SCORE, LEVEL, LINES,
     and context-sensitive hints.
     ─────────────────────────────────────────── */
  _drawSidePanel(state) {
    const ctx = this.ctx;
    const px  = BOARD_WIDTH + 12;

    // ── NEXT piece label ──
    ctx.fillStyle = '#ffb800';
    ctx.font      = '9px "Press Start 2P"';
    ctx.fillText('NEXT', px, 28);

    // Next piece preview box
    ctx.strokeStyle = '#00a82b';
    ctx.lineWidth   = 1;
    ctx.strokeRect(px, 36, 110, 96);
    ctx.fillStyle   = '#010801';
    ctx.fillRect(px + 1, 37, 108, 94);

    if (state.nextPiece) {
      const key   = state.nextPiece.key;
      const shape = TETROMINOES[key].shapes[0];
      const color = PIECE_COLORS[TETROMINOES[key].id];
      const cs    = 22;
      const ox    = px + (110 - shape[0].length * cs) / 2;
      const oy    = 36  + (96  - shape.length    * cs) / 2;

      for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
          if (!shape[r][c]) continue;
          ctx.fillStyle = color;
          ctx.fillRect(ox + c * cs + 1, oy + r * cs + 1, cs - 2, cs - 2);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(ox + c * cs + 1, oy + r * cs + 1, cs - 2, 3);
        }
      }
    }

    // ── Stats ──
    const highScore = parseInt(localStorage.getItem('tetris-highscore') || '0');
    const stats = [
      { label: 'SCORE', value: String(state.score).padStart(7,'0'), color: '#00ff41', font: '11px "Press Start 2P"' },
      { label: 'BEST',  value: String(highScore).padStart(7,'0'),   color: '#ffb800', font: '11px "Press Start 2P"' },
      { label: 'LEVEL', value: String(state.level).padStart(2,'0'), color: '#ffb800', font: '16px "Press Start 2P"' },
      { label: 'LINES', value: String(state.lines).padStart(4,'0'), color: '#00ff41', font: '11px "Press Start 2P"' },
    ];

    let statY = 154;
    for (const s of stats) {
      ctx.fillStyle = '#00a82b';
      ctx.font      = '8px "Press Start 2P"';
      ctx.fillText(s.label, px, statY);
      ctx.fillStyle = s.color;
      ctx.font      = s.font;
      ctx.fillText(s.value, px, statY + 18);
      statY += 46;
    }

    // ── Mode hint ──
    if (this.mode === 'tutorial') {
      ctx.font      = '8px "Press Start 2P"';
      ctx.fillStyle = '#ffb800';
      ctx.fillText('ANY KEY', px, statY + 12);
      ctx.fillStyle = '#ffb80088';
      ctx.fillText('= CONTINUE', px, statY + 28);
    } else if (this.mode === 'player') {
      const ctrl = [
        { key: '← →',  action: 'MOVE'      },
        { key: '↑ X',  action: 'ROTATE'    },
        { key: '↓',    action: 'SOFT DROP' },
        { key: 'SPC',  action: 'HARD DROP' },
        { key: 'P',    action: 'PAUSE'     },
      ];

      const rowH   = 22;  // height of each row
      const badgeW = 42;  // width of key badge box
      const badgeH = 16;  // height of key badge box

      ctrl.forEach((c, i) => {
        const rowY = statY + 10 + i * rowH;

        // Key badge background
        ctx.fillStyle   = '#003d10';
        ctx.fillRect(px, rowY - 12, badgeW, badgeH);

        // Key badge border
        ctx.strokeStyle = '#00a82b';
        ctx.lineWidth   = 1;
        ctx.strokeRect(px, rowY - 12, badgeW, badgeH);

        // Key text
        ctx.fillStyle = '#00ff41';
        ctx.font      = '7px "Press Start 2P"';
        ctx.textAlign = 'center';
        ctx.fillText(c.key, px + badgeW / 2, rowY - 1);

        // Action label
        ctx.fillStyle = '#00a82b';
        ctx.textAlign = 'left';
        ctx.fillText(c.action, px + badgeW + 8, rowY - 1);
      });

      ctx.textAlign = 'left';
    }
  }


  _drawScanlines() {
    this.ctx.fillStyle = 'rgba(0,0,0,0.10)';
    for (let y = 0; y < BOARD_HEIGHT; y += 4) {
      this.ctx.fillRect(0, y, CANVAS_WIDTH, 2);
    }
  }

  _drawModeLabel() {
    const isPlayer = this.mode === 'player';
    this.ctx.fillStyle = isPlayer ? '#00ff41' : '#ffb800';
    this.ctx.font      = '6px "Press Start 2P"';
    this.ctx.fillText(isPlayer ? '★ PLAYER MODE' : '★ AI TUTORIAL', 8, 13);
  }


  /* ═══════════════════════════════════════════
     VOICE
     ═══════════════════════════════════════════ */

  /* ─────────────────────────────────────────
     _speak(text)

     Speaks text aloud via Web Speech API.

     Handles the common Chrome bug where audio
     stops working after earphones are unplugged:
       1. Always cancel any queued speech first
       2. Resume synthesis if Chrome paused it
          (happens automatically on device change)
       3. Small delay after resume before speaking
          so the audio route has time to switch
       4. Always create a fresh utterance object
          (reusing one causes silent failures)
     ─────────────────────────────────────────── */
  _speak(text, onEnd = null) {
    if (!window.speechSynthesis || !this.voiceEnabled) {
      if (onEnd) onEnd();
      return;
    }

    this._lastSpokenText = text;

    const synth = window.speechSynthesis;
    synth.cancel();
    if (synth.paused) synth.resume();

    setTimeout(() => {
      const u    = new SpeechSynthesisUtterance(text);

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

      // Fire callback when speech finishes
      if (onEnd) u.onend = onEnd;

      u.onerror = (e) => {
        if (e.error !== 'interrupted') console.warn('Speech error:', e.error);
        if (onEnd) onEnd(); // still fire callback so AI isn't stuck
      };

      synth.speak(u);
    }, 80);
  }


  /* ─────────────────────────────────────────
     _setupVoice()

     Sets up Web Speech API and listens for
     audio device changes (earphone plug/unplug).

     When a device change is detected:
       - Cancel current speech
       - Resume synthesis if paused
       - Re-speak the last text after a short
         delay so it comes out of the new device
     ─────────────────────────────────────────── */
  _setupVoice() {
    if (!window.speechSynthesis) return;

    // Pre-load voices (Chrome needs this)
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () => {
      window.speechSynthesis.getVoices();
    };

    // Listen for audio device changes
    // (fires when earphones are plugged or unplugged)
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        const synth = window.speechSynthesis;

        // Cancel whatever was playing — it was going to
        // the wrong device anyway
        synth.cancel();

        // Resume if Chrome auto-paused on device change
        if (synth.paused) synth.resume();

        // Re-speak the last text after the audio route
        // has had time to switch to the new device
        if (this._lastSpokenText && this.voiceEnabled) {
          setTimeout(() => {
            this._speak(this._lastSpokenText);
          }, 300);
        }
      });
    }
  }


  /* ═══════════════════════════════════════════
     EVENT HANDLERS
     ═══════════════════════════════════════════ */

  _onLineClear(count) {
    const msgs = {
      1 : "Nice one! Keep going!",
      2 : "Double clear! You're getting the hang of it!",
      3 : "Triple! Oh wow, Sammy is impressed!",
      4 : 'TETRIS! Four rows at once — absolutely beautiful!',
    };

    if (count === 4) {
      const points = 800 * this.engine.level;
      this._showOverlay('tetris', { points }, 1400);
      if (this.voiceEnabled) this._speak(msgs[4]);
      return;
    }

    if (this.voiceEnabled) this._speak(msgs[count] || 'Nice clear!');
  }

  _onLevelUp(data) {
    this._showOverlay('levelup', data, 1500);
    if (this.voiceEnabled) this._speak(`Ooh, level ${data.level}! Things are speeding up — stay focused!`);
  }

  /* ─────────────────────────────────────────
     _analyseBoardForTip(board)

     Looks at the final board state and returns
     the most relevant tip based on what actually
     caused the player to lose.

     Checks (in priority order):
       1. Too many holes        → avoid holes tip
       2. Too bumpy/uneven      → keep it flat tip
       3. Stack too high too fast → clear often tip
       4. Low lines cleared     → think ahead tip
       5. Died early (low score)→ rotate early tip
       6. Default               → I-piece tip
     ─────────────────────────────────────────── */
  /* ─────────────────────────────────────────
     exportScoresCSV()
     Generates a CSV from the top 10 scores
     and triggers a browser download.
     Called from the EXPORT CSV button.
     ─────────────────────────────────────────── */
  /* ─────────────────────────────────────────
     toggleMute()
     Toggles voice on/off.
     Updates the mute button icon + style.
     Cancels any current speech if muting.
     ─────────────────────────────────────────── */
  toggleMute() {
    this.voiceEnabled = !this.voiceEnabled;

    const btn  = document.getElementById('mute-btn');
    const icon = document.getElementById('mute-icon');

    if (this.voiceEnabled) {
      if (icon) icon.textContent = '🔊';
      if (btn)  btn.classList.remove('muted');
      // Confirm unmute with a short line
      this._speak("Voice is back on! Hi again!");
    } else {
      if (icon) icon.textContent = '🔇';
      if (btn)  btn.classList.add('muted');
      // Cancel any speech immediately
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    }
  }


  exportScoresCSV() {
    const scores = this._loadScores();

    if (scores.length === 0) {
      alert('No scores to export yet! Play a game first.');
      return;
    }

    const header = 'RANK,SCORE,LINES,LEVEL,DATE';
    const rows   = scores.map((s, i) =>
      `${i + 1},${s.score},${s.lines},${s.level},${s.date || 'N/A'}`
    );
    const csv    = [header, ...rows].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = 'tetris-scores.csv';
    a.click();
    URL.revokeObjectURL(url);
  }


  /* ─────────────────────────────────────────
     clearScores()
     Shows the custom in-game confirm modal.

     confirmClear() — called by YES button
     cancelClear()  — called by CANCEL button
     ─────────────────────────────────────────── */
  clearScores() {
    if (this._loadScores().length === 0) {
      // Nothing to clear — briefly flash the empty panel
      const list = document.getElementById('scores-list');
      if (list) {
        list.style.opacity = '0.3';
        setTimeout(() => list.style.opacity = '1', 400);
      }
      return;
    }
    // Show the custom modal
    const modal = document.getElementById('confirm-modal');
    if (modal) modal.classList.add('visible');
  }

  confirmClear() {
    // Wipe scores
    localStorage.removeItem('tetris-scores');
    localStorage.removeItem('tetris-highscore');
    this._renderScoresPanel();

    // Hide modal
    const modal = document.getElementById('confirm-modal');
    if (modal) modal.classList.remove('visible');
  }

  cancelClear() {
    const modal = document.getElementById('confirm-modal');
    if (modal) modal.classList.remove('visible');
  }


  _analyseBoardForTip(board, stats) {
    // ── Count holes ──
    // A hole = empty cell with filled cell above it
    let holes = 0;
    for (let col = 0; col < BOARD_COLS; col++) {
      let foundFilled = false;
      for (let row = 0; row < BOARD_ROWS_TOTAL; row++) {
        if (board[row][col] !== 0) foundFilled = true;
        else if (foundFilled) holes++;
      }
    }

    // ── Measure column heights ──
    const heights = Array(BOARD_COLS).fill(0);
    for (let col = 0; col < BOARD_COLS; col++) {
      for (let row = 0; row < BOARD_ROWS_TOTAL; row++) {
        if (board[row][col] !== 0) {
          heights[col] = BOARD_ROWS_TOTAL - row;
          break;
        }
      }
    }

    // ── Bumpiness (sum of height differences) ──
    let bumpiness = 0;
    for (let col = 0; col < BOARD_COLS - 1; col++) {
      bumpiness += Math.abs(heights[col] - heights[col + 1]);
    }

    // ── Max height ──
    const maxHeight = Math.max(...heights);

    // ── Pick tip based on what hurt most ──
    const TIPS = {
      holes: {
        title     : 'AVOID HOLES',
        body      : 'You had many trapped empty cells. Never leave gaps under filled rows — those rows can never clear.',
        tipReason : 'BASED ON YOUR BOARD',
      },
      bumpy: {
        title     : 'KEEP IT FLAT',
        body      : 'Your surface was very uneven. Aim for a flat top — big height differences make pieces hard to place.',
        tipReason : 'BASED ON YOUR BOARD',
      },
      highStack: {
        title     : 'CLEAR LINES OFTEN',
        body      : 'Your stack got too tall too fast. Clear 1 or 2 lines regularly instead of waiting for a perfect Tetris.',
        tipReason : 'BASED ON YOUR HEIGHT',
      },
      fewLines: {
        title     : 'THINK TWO MOVES AHEAD',
        body      : 'You cleared very few lines. Watch the NEXT piece and plan your current placement around it.',
        tipReason : 'BASED ON YOUR SCORE',
      },
      earlyDeath: {
        title     : 'ROTATE EARLY',
        body      : 'Rotate pieces before sliding them. There is more room at the top — find the right angle first.',
        tipReason : 'YOU DIED EARLY',
      },
      ipiece: {
        title     : 'SAVE FOR TETRIS',
        body      : 'Keep the rightmost column empty. When the I-piece arrives, drop it for a 4-line clear and big points.',
        tipReason : 'GENERAL TIP',
      },
    };

    // Priority: worst problem wins
    if (holes >= 8)              return TIPS.holes;
    if (bumpiness >= 20)         return TIPS.bumpy;
    if (maxHeight >= 16)         return TIPS.highStack;
    if ((stats.lines || 0) < 3) return TIPS.fewLines;
    if ((stats.score || 0) < 200) return TIPS.earlyDeath;
    return TIPS.ipiece;
  }


  /* ─────────────────────────────────────────
     SCORES MANAGEMENT
     Saves/loads top 10 scores in localStorage.
     Each entry: { score, lines, level, date }
     ─────────────────────────────────────────── */

  _loadScores() {
    try {
      return JSON.parse(localStorage.getItem('tetris-scores') || '[]');
    } catch { return []; }
  }

  _saveScore(score, lines, level) {
    const scores = this._loadScores();

    // Add new entry
    scores.push({
      score,
      lines,
      level,
      date : new Date().toLocaleDateString('en-GB', { day:'2-digit', month:'short' }),
    });

    // Sort by score descending, keep top 10
    scores.sort((a, b) => b.score - a.score);
    scores.splice(10);

    localStorage.setItem('tetris-scores', JSON.stringify(scores));
    return scores;
  }

  /* ─────────────────────────────────────────
     _renderScoresPanel(newScore)
     Builds the scores list DOM inside
     #scores-list. Highlights the new score
     if provided.
     ─────────────────────────────────────────── */
  _renderScoresPanel(newScore = null) {
    const list = document.getElementById('scores-list');
    if (!list) return;

    const scores = this._loadScores();
    list.innerHTML = '';

    for (let i = 0; i < 10; i++) {
      const entry = scores[i];

      if (!entry) {
        // Empty slot
        const empty = document.createElement('div');
        empty.className = 'score-empty';
        empty.textContent = `${String(i + 1).padStart(2, '0')}  ---`;
        list.appendChild(empty);
        continue;
      }

      const row = document.createElement('div');
      row.className = 'score-row';

      // Highlight the just-added score
      if (newScore !== null && entry.score === newScore && i === scores.findIndex(s => s.score === newScore)) {
        row.classList.add('new-score');
      }

      row.innerHTML = `
        <span class="score-rank">${String(i + 1).padStart(2, '0')}</span>
        <span class="score-value">${String(entry.score).padStart(6, '0')}</span>
        <span class="score-level">L${entry.level}</span>
      `;

      list.appendChild(row);
    }
  }


  _onGameOver() {
    const state = this.engine.getState();

    // Check + save high score (single value)
    const prevHigh    = parseInt(localStorage.getItem('tetris-highscore') || '0');
    const isHighScore = state.score > prevHigh;
    if (isHighScore) localStorage.setItem('tetris-highscore', state.score);

    if (this.mode === 'tutorial') {
      // In tutorial → auto-restart AI demo
      this._waitingForEnter  = false;
      this._awaitingFirstKey = false;
      setTimeout(() => {
        this._moveCount = 0;
        this.engine.start();
        this.engine._stopGravity();
        this.ai.start();
      }, 2500);
    } else {
      // Save to top-10 list and refresh panel
      if (state.score > 0) {
        this._saveScore(state.score, state.lines, state.level);
        this._renderScoresPanel(state.score);
      }

      // Analyse the board to pick the right tip
      const tip = this._analyseBoardForTip(state.board, {
        score : state.score,
        lines : state.lines,
        level : state.level,
      });

      // Player mode → show game over screen with smart tip
      this._showOverlay('gameover', {
        score       : state.score,
        lines       : state.lines,
        level       : state.level,
        isHighScore,
        tip,
        tipReason   : tip.tipReason,
      }, 0);

      if (this.voiceEnabled) {
        this._speak(`Ah, game over! You scored ${state.score} points. Don't worry though — Sammy believes in you. Press R to try again!`);
      }
    }
  }


  /* ═══════════════════════════════════════════
     KEYBOARD
     ═══════════════════════════════════════════ */

  _setupKeyboard() {
    document.addEventListener('keydown', (e) => {

      const isModifierOnly = ['Shift','Control','Alt','Meta','CapsLock','Tab'].includes(e.key);
      if (isModifierOnly) return;

      // ── FIRST KEY PRESS — start the tutorial ──
      // Player presses any key after Sammy's welcome speech
      if (this._awaitingFirstKey) {
        e.preventDefault();
        this._awaitingFirstKey = false;

        // Clear the wait prompt
        const promptEl = document.getElementById('instr-prompt');
        if (promptEl) promptEl.classList.remove('visible', 'blink');

        // NOW start the AI — first move will show Step 1
        this.ai.start();
        return;
      }

      // ── ANY KEY advances tutorial step ──
      if (this._waitingForEnter) {
        e.preventDefault();
        this._onEnterPressed();
        return;
      }

      // Player mode controls
      if (this.mode !== 'player') return;

      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) {
        e.preventDefault();
      }

      switch (e.key) {
        case 'ArrowLeft':       this.engine.moveLeft();       break;
        case 'ArrowRight':      this.engine.moveRight();      break;
        case 'ArrowDown':       this.engine.softDrop();       break;
        case 'ArrowUp':
        case 'x': case 'X':    this.engine.rotate(1);        break;
        case 'z': case 'Z':    this.engine.rotate(-1);       break;
        case ' ':               this.engine.hardDrop();       break;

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
          // Restart from game over screen
          if (this._overlay === 'gameover') {
            this._hideOverlay();
            this.engine.start();
          }
          break;
      }
    });

    // TAP anywhere on canvas also advances tutorial (mobile support)
    this.canvas.addEventListener('pointerdown', () => {
      if (this._waitingForEnter) this._onEnterPressed();
    });
  }


  /* ═══════════════════════════════════════════
     MODE MANAGEMENT
     ═══════════════════════════════════════════ */

  startDemoMode() {
    this.mode              = 'tutorial';
    this._moveCount        = 0;
    this._awaitingFirstKey = false;

    this.ai.setSpeed('slow');
    this.ai.slideDelay = 120;

    this.engine.start();
    this.engine._stopGravity();

    if (this.voiceEnabled) {
      setTimeout(() => {
        this._speak(
          "Welcome to Tetris! My name is Sammy, and today I'm gonna teach you how to play Tetris. Press any key after each instruction to continue.",
          () => {
            // Welcome finished — show "press any key to begin" prompt
            // and wait for player instead of auto-starting
            this._awaitingFirstKey = true;
            this._showWaitPrompt();
          }
        );
      }, 400);
    } else {
      // No voice — show prompt immediately
      this._awaitingFirstKey = true;
      this._showWaitPrompt();
    }
  }


  /* ─────────────────────────────────────────
     _showTutorialEnd()
     Called after Step 8 typewriter finishes.
     Hides the press-any-key prompt and shows
     the end panel with PLAY NOW + RESTART.
     ─────────────────────────────────────────── */
  _showTutorialEnd() {
    // Hide the regular press-any-key prompt
    const promptEl = document.getElementById('instr-prompt');
    if (promptEl) promptEl.classList.remove('visible', 'blink');

    // Show end panel
    const endEl  = document.getElementById('tutorial-end');
    const msgEl  = document.getElementById('tutorial-end-msg');

    if (msgEl) msgEl.textContent = "That's everything! You're all set. Click PLAY NOW to take over, or RESTART to watch Sammy again!";
    if (endEl) endEl.classList.add('visible');

    // Sammy's goodbye
    if (this.voiceEnabled) {
      this._speak("And that's it! You've graduated from Sammy's Tetris school. Click Play Now to show me what you've got, or restart if you want to watch again. Good luck out there!");
    }
  }


  /* ─────────────────────────────────────────
     restartTutorial()
     Resets everything and starts the tutorial
     from scratch. Called by RESTART button.
     ─────────────────────────────────────────── */
  restartTutorial() {
    // Cancel any speech
    if (window.speechSynthesis) window.speechSynthesis.cancel();

    // Hide end panel
    const endEl = document.getElementById('tutorial-end');
    if (endEl) endEl.classList.remove('visible');

    // Reset AI and engine
    this.ai.stop();
    this._waitingForEnter  = false;
    this._awaitingFirstKey = false;
    this._pendingMove      = null;

    // Small delay then restart
    setTimeout(() => {
      this.startDemoMode();
    }, 300);
  }


  /* ─────────────────────────────────────────
     _showWaitPrompt()
     Updates the instruction panel to show
     a "press any key to begin" message
     before the first tutorial step fires.
     ─────────────────────────────────────────── */
  _showWaitPrompt() {
    const stepEl  = document.getElementById('instr-step');
    const titleEl = document.getElementById('instr-title');
    const bodyEl  = document.getElementById('instr-body');
    const promptEl = document.getElementById('instr-prompt');

    if (stepEl)  stepEl.textContent  = 'READY';
    if (titleEl) titleEl.textContent = 'LET\'S BEGIN!';
    if (bodyEl)  bodyEl.textContent  = 'Sammy is ready to teach you. Press any key when you\'re ready to start the tutorial!';
    if (promptEl) {
      promptEl.textContent = '▶ PRESS ANY KEY TO BEGIN ◀';
      promptEl.classList.add('visible', 'blink');
    }
  }


  switchToPlayerMode() {
    this.mode             = 'transition';
    this._waitingForEnter = false;
    this._pendingMove     = null;

    this.ai.stop();
    this.engine.pause();

    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (this.voiceEnabled) {
      this._speak("Alright, it's your turn now! Use the arrow keys to move and rotate. Sammy will be cheering for you. Good luck!");
    }

    // Update header mode label
    const modeLabel = document.getElementById('mode-label');
    if (modeLabel) modeLabel.textContent = 'PLAYER MODE';

    // Hide instruction panel in player mode
    const panel = document.getElementById('instruction-panel');
    if (panel) panel.style.display = 'none';

    // Hide tutorial end panel too
    const endEl = document.getElementById('tutorial-end');
    if (endEl) endEl.classList.remove('visible');

    // Show scores panel now that player is playing
    const scoresPanel = document.getElementById('scores-panel');
    if (scoresPanel) scoresPanel.style.display = 'block';

    setTimeout(() => {
      this.mode = 'player';

      // Preserve the score from the AI demo — player continues from it
      // We reset the board but keep score/lines/level as a head start
      const prevScore = this.engine.score;
      const prevLines = this.engine.lines;
      const prevLevel = this.engine.level;

      this.engine.start();

      // Restore the score carried over from demo
      this.engine.score = prevScore;
      this.engine.lines = prevLines;
      this.engine.level = prevLevel;

      this.engine._notifyStateChange();
    }, 2200);
  }


  /* ─────────────────────────────────────────
     _dismissStartScreen()

     Plays the CRT power-off animation on the
     start screen, then removes it from the DOM
     and shows the game area.
     ─────────────────────────────────────────── */
  _dismissStartScreen() {
    const screen = document.getElementById('start-screen');
    const area   = document.getElementById('game-area');

    if (screen) {
      // Trigger CRT-off shrink animation
      screen.classList.add('exit');

      // Remove from DOM after animation completes (500ms)
      setTimeout(() => {
        screen.remove();
        // Show the game area
        if (area) area.style.display = 'flex';
      }, 500);
    } else {
      if (area) area.style.display = 'flex';
    }
  }


  /* ─────────────────────────────────────────
     chooseTutorial()

     Player answered YES — first time.
     Dismiss start screen → run AI tutorial.
     Called from the YES button in tetris.html.
     ─────────────────────────────────────────── */
  chooseTutorial() {
    this._dismissStartScreen();

    setTimeout(() => {
      // Hide scores panel during AI tutorial — not relevant
      const scoresPanel = document.getElementById('scores-panel');
      if (scoresPanel) scoresPanel.style.display = 'none';

      this.startDemoMode();
    }, 600);
  }


  /* ─────────────────────────────────────────
     chooseDirectPlay()

     Player answered NO — already knows Tetris.
     Dismiss start screen → skip tutorial →
     jump straight into player mode.
     Called from the NO button in tetris.html.
     ─────────────────────────────────────────── */
  chooseDirectPlay() {
    this._dismissStartScreen();

    setTimeout(() => {
      // Hide tutorial panel — not needed
      const panel = document.getElementById('instruction-panel');
      if (panel) panel.style.display = 'none';

      // Update header label
      const modeLabel = document.getElementById('mode-label');
      if (modeLabel) modeLabel.textContent = 'PLAYER MODE';

      // Hide play-now button — already in player mode
      const playBtn = document.getElementById('play-btn');
      if (playBtn) playBtn.classList.add('hidden');

      if (this.voiceEnabled) {
        this._speak("Hey there! Sammy here. Let's get straight into it — arrow keys to move, up to rotate, and space to drop. Have fun!");
      }

      this.mode = 'player';
      this.engine.start();
    }, 600);
  }


  /* ─────────────────────────────────────────
     init()
     Call this once from tetris.html to start.
     Does NOT auto-start the game — waits for
     the player to choose on the start screen.
     ─────────────────────────────────────────── */
  init() {
    this._setupVoice();
    this._setupKeyboard();
    // Load existing scores into the panel on startup
    this._renderScoresPanel();

    // Cancel speech on ANY navigation away from this page
    // Covers: back button, refresh, tab close, lobby link
    window.addEventListener('beforeunload', () => {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    });

    // Game does NOT start here — it starts when
    // chooseTutorial() or chooseDirectPlay() is called
  }
}