/* ============================================
   PROJECT RETRO — tetris-engine.js
   
   This is the CORE GAME ENGINE.
   It handles everything about the game state:
     - The board (a 2D grid of cells)
     - The tetrominoes (pieces) and their shapes
     - Gravity (pieces falling down)
     - Collision detection (can a piece move here?)
     - Line clearing (when a row is full)
     - Scoring system
   
   IMPORTANT: This file knows NOTHING about:
     - How to draw anything (that's tetris-ui.js)
     - How the AI thinks (that's tetris-ai.js)
     - Claude API or voice (that's tetris-ui.js)
   
   This separation is called "separation of concerns"
   and makes your code clean, testable, and reusable.
   ============================================ */


/* ─────────────────────────────────────────────
   BOARD CONSTANTS
   
   A standard Tetris board is 10 columns × 20 rows.
   We add 2 hidden rows at the TOP (rows 0 and 1)
   so pieces can spawn above the visible area.
   Total internal rows = 22.
   ───────────────────────────────────────────── */
const BOARD_COLS        = 10;   // Width of the board
const BOARD_ROWS        = 20;   // Visible rows
const BOARD_ROWS_HIDDEN = 2;    // Hidden spawn rows above
const BOARD_ROWS_TOTAL  = BOARD_ROWS + BOARD_ROWS_HIDDEN; // 22 total


/* ─────────────────────────────────────────────
   TETROMINOES (THE 7 PIECES)
   
   Each piece is defined by:
     - id     : unique number (used for coloring)
     - name   : letter name (classic Tetris naming)
     - color  : phosphor CRT color
     - shapes : array of rotation states
                each rotation is a 2D array
                1 = filled cell, 0 = empty
   
   Rotations go: 0° → 90° → 180° → 270° → back to 0°
   ───────────────────────────────────────────── */
const TETROMINOES = {

  // ████ — I piece (the line — most powerful, enables Tetris)
  I: {
    id: 1,
    name: 'I',
    color: '#00ff41',   // phosphor green
    shapes: [
      [[0,0,0,0],
       [1,1,1,1],
       [0,0,0,0],
       [0,0,0,0]],

      [[0,0,1,0],
       [0,0,1,0],
       [0,0,1,0],
       [0,0,1,0]],

      [[0,0,0,0],
       [0,0,0,0],
       [1,1,1,1],
       [0,0,0,0]],

      [[0,1,0,0],
       [0,1,0,0],
       [0,1,0,0],
       [0,1,0,0]],
    ],
  },

  // █
  // ███ — J piece (left L shape)
  J: {
    id: 2,
    name: 'J',
    color: '#ffb800',   // amber
    shapes: [
      [[1,0,0],
       [1,1,1],
       [0,0,0]],

      [[0,1,1],
       [0,1,0],
       [0,1,0]],

      [[0,0,0],
       [1,1,1],
       [0,0,1]],

      [[0,1,0],
       [0,1,0],
       [1,1,0]],
    ],
  },

  //     █
  // ███ — L piece (right L shape)
  L: {
    id: 3,
    name: 'L',
    color: '#ff8c00',   // orange
    shapes: [
      [[0,0,1],
       [1,1,1],
       [0,0,0]],

      [[0,1,0],
       [0,1,0],
       [0,1,1]],

      [[0,0,0],
       [1,1,1],
       [1,0,0]],

      [[1,1,0],
       [0,1,0],
       [0,1,0]],
    ],
  },

  // ██
  // ██ — O piece (square — only 1 rotation, it's symmetric)
  O: {
    id: 4,
    name: 'O',
    color: '#ffff00',   // yellow
    shapes: [
      [[1,1],
       [1,1]],

      [[1,1],
       [1,1]],

      [[1,1],
       [1,1]],

      [[1,1],
       [1,1]],
    ],
  },

  //  ██
  // ██  — S piece (skew right)
  S: {
    id: 5,
    name: 'S',
    color: '#00ff88',   // cyan-green
    shapes: [
      [[0,1,1],
       [1,1,0],
       [0,0,0]],

      [[0,1,0],
       [0,1,1],
       [0,0,1]],

      [[0,0,0],
       [0,1,1],
       [1,1,0]],

      [[1,0,0],
       [1,1,0],
       [0,1,0]],
    ],
  },

  //  █
  // ███ — T piece (T-shape, most versatile)
  T: {
    id: 6,
    name: 'T',
    color: '#cc44ff',   // purple
    shapes: [
      [[0,1,0],
       [1,1,1],
       [0,0,0]],

      [[0,1,0],
       [0,1,1],
       [0,1,0]],

      [[0,0,0],
       [1,1,1],
       [0,1,0]],

      [[0,1,0],
       [1,1,0],
       [0,1,0]],
    ],
  },

  // ██
  //  ██ — Z piece (skew left)
  Z: {
    id: 7,
    name: 'Z',
    color: '#ff3c3c',   // red
    shapes: [
      [[1,1,0],
       [0,1,1],
       [0,0,0]],

      [[0,0,1],
       [0,1,1],
       [0,1,0]],

      [[0,0,0],
       [1,1,0],
       [0,1,1]],

      [[0,1,0],
       [1,1,0],
       [1,0,0]],
    ],
  },
};

// Array of piece names for random selection
const TETROMINO_KEYS = Object.keys(TETROMINOES); // ['I','J','L','O','S','T','Z']


/* ─────────────────────────────────────────────
   SCORING SYSTEM
   
   Classic Tetris scoring (Nintendo scoring system):
   Points are multiplied by the current level.
   
   Soft drop = pressing down (1 pt per row)
   Hard drop = space bar (2 pts per row dropped)
   ───────────────────────────────────────────── */
const SCORE_TABLE = {
  1: 100,    // cleared 1 line
  2: 300,    // cleared 2 lines
  3: 500,    // cleared 3 lines
  4: 800,    // cleared 4 lines = "TETRIS!" (big reward)
};

// How many lines to clear to advance to next level
const LINES_PER_LEVEL = 10;

// Gravity speed table: milliseconds per row drop per level
// Level 1 = slow, Level 15+ = extremely fast
const GRAVITY_MS = [
  800,  // level 1
  720,  // level 2
  630,  // level 3
  550,  // level 4
  470,  // level 5
  380,  // level 6
  300,  // level 7
  220,  // level 8
  130,  // level 9
  100,  // level 10
  80,   // level 11
  80,   // level 12
  80,   // level 13
  67,   // level 14
  67,   // level 15  (max visible speed)
];


/* ─────────────────────────────────────────────
   TetrisEngine CLASS
   
   This is the main class that manages the 
   entire game state. One instance = one game.
   
   Usage:
     const engine = new TetrisEngine();
     engine.start();
     engine.moveLeft();
     engine.rotate();
     const state = engine.getState();
   ───────────────────────────────────────────── */
class TetrisEngine {

  constructor() {
    // Create a blank board (2D array of zeros)
    // board[row][col] = 0 means empty
    // board[row][col] = pieceId means filled with that piece's color
    this.board = this._createEmptyBoard();

    // Current falling piece
    this.currentPiece = null;

    // Next piece (shown in preview box)
    this.nextPiece = null;

    // Game stats
    this.score  = 0;
    this.lines  = 0;   // total lines cleared
    this.level  = 1;
    this.combo  = 0;   // consecutive line clears

    // Game state flags
    this.isRunning   = false;
    this.isPaused    = false;
    this.isGameOver  = false;

    // Gravity timer (setInterval handle)
    this._gravityTimer = null;

    /* ── EVENT CALLBACKS ──
       These are functions you set from outside
       to react to game events.
       
       Example:
         engine.onLineClear = (count) => {
           playSound('clear');
           showAnimation();
         };
    */
    this.onLineClear  = null;  // called when lines are cleared
    this.onPieceLock  = null;  // called when a piece locks in place
    this.onPieceSpawn = null;  // called when new piece spawns
    this.onGameOver   = null;  // called when game ends
    this.onScoreUpdate = null; // called when score changes
    this.onStateChange = null; // called every frame (for rendering)
  }


  /* ─────────────────────────────────────────
     _createEmptyBoard()
     
     Creates a fresh 22×10 grid of zeros.
     Using Array.from with a map function is 
     the cleanest way to create a 2D array in JS.
     
     IMPORTANT: We use Array.from so each row
     is a SEPARATE array. If you do:
       Array(22).fill(Array(10).fill(0))
     All rows share the SAME array reference —
     a classic JavaScript bug!
     ─────────────────────────────────────────── */
  _createEmptyBoard() {
    return Array.from(
      { length: BOARD_ROWS_TOTAL },
      () => Array(BOARD_COLS).fill(0)
    );
  }


  /* ─────────────────────────────────────────
     _randomPiece()
     
     Returns a new random piece object with:
       - key      : which tetromino ('I','J', etc)
       - rotation : current rotation index (0-3)
       - x        : column position on board
       - y        : row position on board
     
     Spawn position: centered horizontally,
     at the top hidden rows (y = 0).
     ─────────────────────────────────────────── */
  _randomPiece() {
    const key      = TETROMINO_KEYS[Math.floor(Math.random() * TETROMINO_KEYS.length)];
    const tetro    = TETROMINOES[key];
    const shape    = tetro.shapes[0]; // start at rotation 0

    // Center the piece horizontally
    // Math.floor((10 - pieceWidth) / 2)
    const spawnX   = Math.floor((BOARD_COLS - shape[0].length) / 2);

    return {
      key,                  // 'I' | 'J' | 'L' | 'O' | 'S' | 'T' | 'Z'
      rotation : 0,         // index into tetro.shapes[]
      x        : spawnX,    // column on the board
      y        : 0,         // row on the board (0 = top hidden row)
    };
  }


  /* ─────────────────────────────────────────
     _getShape(piece)
     
     Returns the 2D shape array for a piece
     at its current rotation.
     
     Example:
       piece = { key: 'T', rotation: 1, x: 3, y: 5 }
       returns TETROMINOES['T'].shapes[1]
     ─────────────────────────────────────────── */
  _getShape(piece) {
    return TETROMINOES[piece.key].shapes[piece.rotation];
  }


  /* ─────────────────────────────────────────
     _isValidPosition(piece, offsetX, offsetY, rotation)
     
     The most important function in the engine!
     Checks if a piece CAN be at a given position.
     
     We check every filled cell of the piece's shape
     and make sure:
       1. It's not outside the board boundaries
       2. It's not overlapping an already-placed cell
     
     @param piece     - the piece object
     @param offsetX   - how many columns to shift (+right, -left)
     @param offsetY   - how many rows to shift (+down)
     @param rotation  - rotation index to test (default: current)
     @returns boolean - true if position is valid
     ─────────────────────────────────────────── */
  _isValidPosition(piece, offsetX = 0, offsetY = 0, rotation = null) {
    // Use provided rotation or piece's current rotation
    const rot   = rotation !== null ? rotation : piece.rotation;
    const shape = TETROMINOES[piece.key].shapes[rot];

    // Loop through every cell in the piece's bounding box
    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {

        // Only check filled cells (value = 1)
        if (!shape[row][col]) continue;

        // Calculate absolute board position
        const boardX = piece.x + col + offsetX;
        const boardY = piece.y + row + offsetY;

        // Check: left/right wall collision
        if (boardX < 0 || boardX >= BOARD_COLS) return false;

        // Check: floor collision
        if (boardY >= BOARD_ROWS_TOTAL) return false;

        // Check: collision with placed pieces on the board
        // (boardY < 0 means above the board, which is fine)
        if (boardY >= 0 && this.board[boardY][boardX] !== 0) return false;
      }
    }

    return true; // All cells checked — position is valid!
  }


  /* ─────────────────────────────────────────
     _lockPiece()
     
     "Locks" the current piece into the board.
     This happens when a piece can no longer
     move down (hit the floor or another piece).
     
     We copy each filled cell of the piece's
     shape onto the board array, storing the
     piece's ID (used for coloring when drawing).
     ─────────────────────────────────────────── */
  _lockPiece() {
    const shape  = this._getShape(this.currentPiece);
    const pieceId = TETROMINOES[this.currentPiece.key].id;

    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {
        if (!shape[row][col]) continue;

        const boardX = this.currentPiece.x + col;
        const boardY = this.currentPiece.y + row;

        // Safety: ignore cells above the visible board
        if (boardY < 0) continue;

        // Write piece ID into the board
        this.board[boardY][boardX] = pieceId;
      }
    }

    // Fire the onPieceLock callback (AI uses this to trigger next decision)
    if (this.onPieceLock) {
      this.onPieceLock({
        key      : this.currentPiece.key,
        x        : this.currentPiece.x,
        y        : this.currentPiece.y,
        rotation : this.currentPiece.rotation,
      });
    }
  }


  /* ─────────────────────────────────────────
     _clearLines()
     
     After locking a piece, we check every row.
     A row is "complete" if ALL 10 cells are filled.
     Complete rows are removed and a new empty
     row is added at the top.
     
     @returns {number} — how many lines were cleared
     ─────────────────────────────────────────── */
  _clearLines() {
    let linesCleared = 0;

    // Loop from bottom to top (row index BOARD_ROWS_TOTAL-1 down to 0)
    // We go bottom-to-top so when we splice a row, indices above
    // still need to be checked (they shift down by 1)
    for (let row = BOARD_ROWS_TOTAL - 1; row >= 0; row--) {

      // Check if every cell in this row is filled (non-zero)
      const isComplete = this.board[row].every(cell => cell !== 0);

      if (isComplete) {
        // Remove this row from the board
        this.board.splice(row, 1);

        // Add a new empty row at the very top
        this.board.unshift(Array(BOARD_COLS).fill(0));

        linesCleared++;

        // Since we removed a row and are going bottom-to-top,
        // we need to re-check the same index (which is now a different row)
        row++;
      }
    }

    return linesCleared;
  }


  /* ─────────────────────────────────────────
     _updateScore(linesCleared)
     
     Updates score, lines count, and level
     after clearing lines.
     ─────────────────────────────────────────── */
  _updateScore(linesCleared) {
    if (linesCleared === 0) return;

    const prevLevel = this.level;

    // Base points from score table × current level
    const points = (SCORE_TABLE[linesCleared] || 0) * this.level;
    this.score  += points;
    this.lines  += linesCleared;

    // Level up every LINES_PER_LEVEL lines
    this.level = Math.floor(this.lines / LINES_PER_LEVEL) + 1;

    // If level increased → restart gravity at new faster speed
    if (this.level > prevLevel) {
      this._startGravity(); // ← this is the key fix
      if (this.onLevelUp) {
        this.onLevelUp({ level: this.level });
      }
    }

    // Fire score update callback
    if (this.onScoreUpdate) {
      this.onScoreUpdate({ score: this.score, lines: this.lines, level: this.level });
    }

    // Fire line clear callback
    if (this.onLineClear) {
      this.onLineClear(linesCleared);
    }
  }


  /* ─────────────────────────────────────────
     _spawnNextPiece()
     
     Moves the "next" piece to be the "current"
     piece, and generates a new "next" piece.
     
     Also checks for game over: if the new piece
     immediately collides with the board, it means
     the stack has reached the top — game over!
     ─────────────────────────────────────────── */
  _spawnNextPiece() {
    this.currentPiece = this.nextPiece;
    this.nextPiece    = this._randomPiece();

    // Game over check: if spawn position is already blocked
    if (!this._isValidPosition(this.currentPiece)) {
      this.isGameOver = true;
      this.isRunning  = false;
      this._stopGravity();
      if (this.onGameOver) this.onGameOver({ score: this.score, lines: this.lines });
      return;
    }

    // Fire spawn callback (AI uses this to start calculating its next move)
    if (this.onPieceSpawn) {
      this.onPieceSpawn({
        current : this.currentPiece.key,
        next    : this.nextPiece.key,
      });
    }

    this._notifyStateChange();
  }


  /* ─────────────────────────────────────────
     _applyGravity()
     
     Called automatically by the gravity timer.
     Tries to move the piece down by 1 row.
     If it can't move down → lock it in place
     and spawn the next piece.
     ─────────────────────────────────────────── */
  _applyGravity() {
    if (!this.isRunning || this.isPaused) return;

    // Try moving down
    if (this._isValidPosition(this.currentPiece, 0, 1)) {
      this.currentPiece.y++;
      this._notifyStateChange();
    } else {
      // Can't move down → lock the piece
      this._lockPiece();

      // Check for completed lines
      const cleared = this._clearLines();
      this._updateScore(cleared);

      // Spawn next piece
      this._spawnNextPiece();
    }
  }


  /* ─────────────────────────────────────────
     _startGravity() / _stopGravity()
     
     Starts/stops the automatic downward movement.
     Speed is determined by current level.
     ─────────────────────────────────────────── */
  _startGravity() {
    this._stopGravity(); // Clear any existing timer first

    const speedIndex = Math.min(this.level - 1, GRAVITY_MS.length - 1);
    const ms         = GRAVITY_MS[speedIndex];

    this._gravityTimer = setInterval(() => this._applyGravity(), ms);
  }

  _stopGravity() {
    if (this._gravityTimer) {
      clearInterval(this._gravityTimer);
      this._gravityTimer = null;
    }
  }


  /* ─────────────────────────────────────────
     _notifyStateChange()
     
     Fires the onStateChange callback with
     the full current game state.
     The renderer (tetris-ui.js) uses this to
     know when to redraw the canvas.
     ─────────────────────────────────────────── */
  _notifyStateChange() {
    if (this.onStateChange) {
      this.onStateChange(this.getState());
    }
  }


  /* ═══════════════════════════════════════════
     PUBLIC API — these are called from outside
     (by the UI for player input, or by the AI)
     ═══════════════════════════════════════════ */

  /* ─────────────────────────────────────────
     start()
     
     Initialises a fresh game and begins gravity.
     Call this once to kick everything off.
     ─────────────────────────────────────────── */
  start() {
    this.board       = this._createEmptyBoard();
    this.score       = 0;
    this.lines       = 0;
    this.level       = 1;
    this.isGameOver  = false;
    this.isRunning   = true;
    this.isPaused    = false;

    // Spawn first two pieces
    this.nextPiece    = this._randomPiece();
    this._spawnNextPiece();

    this._startGravity();
  }


  /* ─────────────────────────────────────────
     pause() / resume()
     ─────────────────────────────────────────── */
  pause() {
    if (!this.isRunning) return;
    this.isPaused = true;
    this._stopGravity();
  }

  resume() {
    if (!this.isRunning) return;
    this.isPaused = false;
    this._startGravity();
  }


  /* ─────────────────────────────────────────
     moveLeft() / moveRight()
     
     Shifts the current piece one column left or right.
     Only moves if the new position is valid.
     ─────────────────────────────────────────── */
  moveLeft() {
    if (!this.isRunning || this.isPaused) return false;
    if (this._isValidPosition(this.currentPiece, -1, 0)) {
      this.currentPiece.x--;
      this._notifyStateChange();
      return true;
    }
    return false;
  }

  moveRight() {
    if (!this.isRunning || this.isPaused) return false;
    if (this._isValidPosition(this.currentPiece, 1, 0)) {
      this.currentPiece.x++;
      this._notifyStateChange();
      return true;
    }
    return false;
  }


  /* ─────────────────────────────────────────
     softDrop()
     
     Moves piece down 1 row (player pressed ↓).
     Awards 1 point per soft drop row.
     ─────────────────────────────────────────── */
  softDrop() {
    if (!this.isRunning || this.isPaused) return false;
    if (this._isValidPosition(this.currentPiece, 0, 1)) {
      this.currentPiece.y++;
      this.score++;   // 1 point per row soft dropped
      this._notifyStateChange();
      return true;
    }
    return false;
  }


  /* ─────────────────────────────────────────
     hardDrop()
     
     Instantly drops the piece as far as it
     can go, then locks it.
     Awards 2 points per row dropped.
     This is the "Space" key in most Tetris games.
     ─────────────────────────────────────────── */
  hardDrop() {
    if (!this.isRunning || this.isPaused) return;

    let rowsDropped = 0;
    while (this._isValidPosition(this.currentPiece, 0, 1)) {
      this.currentPiece.y++;
      rowsDropped++;
    }

    this.score += rowsDropped * 2;
    this._lockPiece();

    const cleared = this._clearLines();
    this._updateScore(cleared);
    this._spawnNextPiece();
  }


  /* ─────────────────────────────────────────
     rotate(direction)
     
     Rotates the current piece clockwise (1)
     or counter-clockwise (-1).
     
     Uses "wall kick" — if the rotation would
     place the piece outside the board or into
     another piece, we try shifting it left or
     right by 1 or 2 columns to make it fit.
     This is standard in modern Tetris games.
     
     @param direction  1 = clockwise (default)
                      -1 = counter-clockwise
     ─────────────────────────────────────────── */
  rotate(direction = 1) {
    if (!this.isRunning || this.isPaused) return false;

    const newRotation = (this.currentPiece.rotation + direction + 4) % 4;

    // Wall kick offsets to try (standard SRS kicks)
    // We try: no shift, shift right 1, shift left 1, shift right 2, shift left 2
    const kicks = [0, 1, -1, 2, -2];

    for (const kick of kicks) {
      if (this._isValidPosition(this.currentPiece, kick, 0, newRotation)) {
        this.currentPiece.rotation = newRotation;
        this.currentPiece.x      += kick;
        this._notifyStateChange();
        return true;
      }
    }

    return false; // Rotation not possible (rare)
  }


  /* ─────────────────────────────────────────
     getGhostY()
     
     Calculates where the piece would land
     if hard-dropped RIGHT NOW.
     Used to draw the "ghost piece" (transparent
     preview of where piece will land).
     ─────────────────────────────────────────── */
  getGhostY() {
    if (!this.currentPiece) return 0;

    let ghostY = this.currentPiece.y;

    while (this._isValidPosition(
      { ...this.currentPiece, y: ghostY + 1 },
      0, 0
    )) {
      ghostY++;
    }

    return ghostY;
  }


  /* ─────────────────────────────────────────
     placePiece(x, rotation)   ← USED BY AI
     
     This is the function the AI calls!
     It teleports the current piece to a specific
     column and rotation, then hard-drops it.
     
     The AI calculates the best (x, rotation)
     combination using heuristics, then calls
     this function to execute the move.
     
     @param targetX        - target column
     @param targetRotation - target rotation (0-3)
     ─────────────────────────────────────────── */
  placePiece(targetX, targetRotation) {
    if (!this.isRunning || this.isPaused) return false;

    // Set rotation
    this.currentPiece.rotation = targetRotation;

    // Set X position (clamped to valid range)
    this.currentPiece.x = targetX;

    // Verify the position is valid
    if (!this._isValidPosition(this.currentPiece)) {
      return false;
    }

    // Hard drop from this position
    this.hardDrop();
    return true;
  }


  /* ─────────────────────────────────────────
     getBoardCopy()   ← USED BY AI
     
     Returns a deep copy of the board.
     The AI uses this to SIMULATE moves without
     changing the real board state.
     
     Deep copy means every row array is also
     copied (not just referenced).
     ─────────────────────────────────────────── */
  getBoardCopy() {
    return this.board.map(row => [...row]);
  }


  /* ─────────────────────────────────────────
     getState()
     
     Returns the complete current game state
     as a plain object. Used by:
       - The renderer (to draw the canvas)
       - The AI (to evaluate the board)
       - Claude API (to generate commentary)
     ─────────────────────────────────────────── */
  getState() {
    return {
      board        : this.board,
      currentPiece : this.currentPiece ? { ...this.currentPiece } : null,
      nextPiece    : this.nextPiece    ? { ...this.nextPiece }    : null,
      ghostY       : this.getGhostY(),
      score        : this.score,
      lines        : this.lines,
      level        : this.level,
      isRunning    : this.isRunning,
      isPaused     : this.isPaused,
      isGameOver   : this.isGameOver,
    };
  }
}


/* ─────────────────────────────────────────────
   EXPORTS
   Make constants and class available to other files.
   In browser (no module bundler), these are just
   global variables — tetris-ai.js and tetris-ui.js
   can access them because they're loaded after this file.
   ───────────────────────────────────────────── */
// No explicit export needed for browser globals.
// Just load this file first with <script> in HTML.