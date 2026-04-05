/* ============================================
   PROJECT RETRO — tetris-ai.js

   This is the AI AGENT brain.
   It decides WHERE to place each piece using
   a heuristic evaluation function.

   HOW IT WORKS (read this carefully!):
   
   1. A new piece spawns on the board
   2. The AI generates EVERY possible move:
         → every rotation (0, 1, 2, 3)
         → every column position for that rotation
   3. For each possible move, it SIMULATES the drop:
         → creates a copy of the board
         → places the piece there
         → checks if any lines clear
   4. It SCORES each resulting board state using
      4 heuristics (explained below)
   5. The move with the HIGHEST score wins
   6. The AI executes that move visually
      (slides the piece across, then drops)

   THE 4 HEURISTICS:
   
   A) Aggregate Height (MINIMIZE)
      Sum of heights of all 10 columns.
      Lower stack = more room to work = better.
   
   B) Complete Lines (MAXIMIZE)
      How many rows are completely filled.
      Clearing lines is the whole point!
   
   C) Holes (MINIMIZE)
      Empty cells with a filled cell above them.
      Holes are deadly — you can't clear those rows
      easily and they block future line clears.
   
   D) Bumpiness (MINIMIZE)
      Sum of height differences between
      adjacent columns. A flat board is
      easier to work with than jagged peaks.

   THE WEIGHTS (El-Tetris algorithm, peer-reviewed):
     score = (lines  ×  760)
           - (holes  ×  356)  ← heaviest penalty
           - (height ×   51)
           - (bumps  ×  184)
   ============================================ */


class TetrisAI {

  /* ─────────────────────────────────────────
     constructor(engine)
     
     @param engine - TetrisEngine instance
                     The AI needs access to the
                     engine to read board state
                     and execute moves.
     ─────────────────────────────────────────── */
  constructor(engine) {
    this.engine  = engine;

    // Is the AI currently active?
    this.isActive = false;

    // Delay between AI moves in milliseconds.
    // Higher = slower / more "human-looking"
    // Lower  = faster / more robotic
    this.moveDelay = 1200;   // wait before starting to move each piece

    // Visual animation delay per column shift (ms)
    // Makes it look like the piece is sliding across
    this.slideDelay = 120;   // per column step left/right

    // Delay per row when visually dropping (ms)
    // This replaces hardDrop — piece falls row by row visibly
    this.dropDelay = 80;     // per row downward

    // Timer handle for the move execution
    this._moveTimer = null;

    // Callback fired after AI picks a move
    // tetris-ui.js uses this for Claude commentary
    this.onMoveDecision = null;
  }


  /* ═══════════════════════════════════════════
     HEURISTIC FUNCTIONS
     These analyse a simulated board state.
     All take a board (2D array) as input.
     ═══════════════════════════════════════════ */

  /* ─────────────────────────────────────────
     _getColumnHeights(board)
     
     Returns an array of 10 heights, one per column.
     Height = distance from top of the board to
              the highest filled cell in that column.
     
     Example for a column:
       row 0: 0  ← empty
       row 1: 0  ← empty
       row 2: 1  ← FIRST filled cell  → height = 20 (22 - 2)
       row 3: 1
       ...
     ─────────────────────────────────────────── */
  _getColumnHeights(board) {
    const heights = Array(BOARD_COLS).fill(0);

    for (let col = 0; col < BOARD_COLS; col++) {
      for (let row = 0; row < BOARD_ROWS_TOTAL; row++) {
        if (board[row][col] !== 0) {
          // Height = rows from this cell to the bottom
          heights[col] = BOARD_ROWS_TOTAL - row;
          break; // Found the top of this column, stop
        }
      }
    }

    return heights;
  }


  /* ─────────────────────────────────────────
     _getAggregateHeight(heights)
     
     Simply sums all column heights.
     Lower sum = flatter, lower board = better.
     ─────────────────────────────────────────── */
  _getAggregateHeight(heights) {
    return heights.reduce((sum, h) => sum + h, 0);
  }


  /* ─────────────────────────────────────────
     _countHoles(board, heights)
     
     A "hole" is an empty cell (value = 0)
     that has at least one filled cell (value ≠ 0)
     ABOVE it in the same column.
     
     We count holes by:
     For each column, find where the top filled
     cell is (from heights[]), then count every
     empty cell below it.
     ─────────────────────────────────────────── */
  _countHoles(board, heights) {
    let holes = 0;

    for (let col = 0; col < BOARD_COLS; col++) {
      // Start from the row just below the column top
      const topRow = BOARD_ROWS_TOTAL - heights[col];

      for (let row = topRow + 1; row < BOARD_ROWS_TOTAL; row++) {
        if (board[row][col] === 0) {
          holes++;
        }
      }
    }

    return holes;
  }


  /* ─────────────────────────────────────────
     _getBumpiness(heights)
     
     Bumpiness = sum of absolute differences
     between adjacent column heights.
     
     Example: heights = [3, 5, 2, 4]
       |3-5| + |5-2| + |2-4| = 2 + 3 + 2 = 7
     
     A perfectly flat board has bumpiness = 0.
     ─────────────────────────────────────────── */
  _getBumpiness(heights) {
    let bumpiness = 0;
    for (let col = 0; col < BOARD_COLS - 1; col++) {
      bumpiness += Math.abs(heights[col] - heights[col + 1]);
    }
    return bumpiness;
  }


  /* ─────────────────────────────────────────
     _countCompleteLines(board)
     
     Counts how many rows are completely filled.
     These are the rows that would be cleared.
     ─────────────────────────────────────────── */
  _countCompleteLines(board) {
    let count = 0;
    for (let row = 0; row < BOARD_ROWS_TOTAL; row++) {
      if (board[row].every(cell => cell !== 0)) {
        count++;
      }
    }
    return count;
  }


  /* ─────────────────────────────────────────
     _evaluateBoard(board)
     
     THE SCORING FUNCTION — the heart of the AI!
     
     Takes a board state and returns a single
     number representing how "good" that board is.
     Higher score = better board state.
     
     Uses the El-Tetris weights (proven optimal
     through extensive research and testing).
     ─────────────────────────────────────────── */
  _evaluateBoard(board) {
    const heights      = this._getColumnHeights(board);
    const aggHeight    = this._getAggregateHeight(heights);
    const holes        = this._countHoles(board, heights);
    const bumpiness    = this._getBumpiness(heights);
    const linesCleared = this._countCompleteLines(board);

    // El-Tetris weights
    const score =
      (linesCleared * 760)   // REWARD: clearing lines
      - (holes      * 356)   // PENALTY: holes (heaviest — holes are worst)
      - (aggHeight  *  51)   // PENALTY: high stack
      - (bumpiness  * 184);  // PENALTY: jagged surface

    return score;
  }


  /* ─────────────────────────────────────────
     _simulatePlacement(board, piece, col, rotation)
     
     Simulates dropping a piece at a given
     column and rotation WITHOUT modifying the
     real board. Returns the resulting board.
     
     Steps:
     1. Get the piece's shape at given rotation
     2. Find the lowest valid Y (hard drop simulation)
     3. Copy the piece cells onto a board copy
     4. Return the new board
     
     @returns board copy after placement,
              or null if placement is invalid
     ─────────────────────────────────────────── */
  _simulatePlacement(board, pieceKey, col, rotation) {
    const tetro = TETROMINOES[pieceKey];
    const shape = tetro.shapes[rotation];

    // Find the lowest valid Y by simulating a hard drop
    let y = 0;

    // Drop until we hit the floor or another piece
    while (true) {
      let canMoveDown = true;

      for (let row = 0; row < shape.length; row++) {
        for (let c = 0; c < shape[row].length; c++) {
          if (!shape[row][c]) continue;

          const boardX = col + c;
          const boardY = y + row + 1; // one row lower

          // Hit the floor
          if (boardY >= BOARD_ROWS_TOTAL) {
            canMoveDown = false;
            break;
          }

          // Hit another piece
          if (boardY >= 0 && board[boardY][boardX] !== 0) {
            canMoveDown = false;
            break;
          }
        }
        if (!canMoveDown) break;
      }

      if (!canMoveDown) break;
      y++;
    }

    // Now place the piece at (col, y) on a copy of the board
    const newBoard = board.map(row => [...row]);

    for (let row = 0; row < shape.length; row++) {
      for (let c = 0; c < shape[row].length; c++) {
        if (!shape[row][c]) continue;

        const boardX = col + c;
        const boardY = y + row;

        // Out of bounds check
        if (boardX < 0 || boardX >= BOARD_COLS) return null;
        if (boardY < 0 || boardY >= BOARD_ROWS_TOTAL) return null;

        // Overlap check (piece on piece)
        if (newBoard[boardY][boardX] !== 0) return null;

        newBoard[boardY][boardX] = tetro.id;
      }
    }

    return newBoard;
  }


  /* ─────────────────────────────────────────
     _isValidColumn(pieceKey, col, rotation)
     
     Quick check: can this piece even be placed
     at this column with this rotation?
     (Column out of bounds check)
     ─────────────────────────────────────────── */
  _isValidColumn(pieceKey, col, rotation) {
    const shape = TETROMINOES[pieceKey].shapes[rotation];
    const pieceWidth = shape[0].length;
    return col >= 0 && col + pieceWidth <= BOARD_COLS;
  }


  /* ─────────────────────────────────────────
     findBestMove(pieceKey, board)
     
     THE MAIN AI FUNCTION.
     
     Tries EVERY possible rotation and column
     for the current piece, simulates each placement,
     scores the resulting board, and returns
     the best (rotation, column) combination.
     
     @param pieceKey - 'I' | 'J' | 'L' | 'O' | 'S' | 'T' | 'Z'
     @param board    - current board state (2D array)
     
     @returns { rotation, col, score } of the best move
     ─────────────────────────────────────────── */
  findBestMove(pieceKey, board) {
    let bestScore    = -Infinity; // Start with worst possible score
    let bestMove     = { rotation: 0, col: 0, score: 0 };

    // Try all 4 rotations
    for (let rotation = 0; rotation < 4; rotation++) {
      const shape      = TETROMINOES[pieceKey].shapes[rotation];
      const pieceWidth = shape[0].length;

      // Try every valid column for this rotation
      for (let col = 0; col <= BOARD_COLS - pieceWidth; col++) {

        // Simulate the placement
        const resultBoard = this._simulatePlacement(board, pieceKey, col, rotation);

        // Skip invalid placements
        if (!resultBoard) continue;

        // Score the resulting board
        const score = this._evaluateBoard(resultBoard);

        // Is this the best we've seen so far?
        if (score > bestScore) {
          bestScore = score;
          bestMove  = { rotation, col, score };
        }
      }
    }

    return bestMove;
  }


  /* ─────────────────────────────────────────
     _animateMoveToPosition(targetX, targetRotation, callback)
     
     Visually animates the piece moving to the
     target position step by step:
     1. Apply rotations first
     2. Slide left or right column by column
     3. Call callback when in position (to hard drop)
     
     This makes the AI look like it's "thinking"
     and moving naturally rather than teleporting.
     ─────────────────────────────────────────── */
  _animateMoveToPosition(targetX, targetRotation, callback) {
    const engine = this.engine;

    // Step 1: Rotate to target rotation
    const currentRotation = engine.currentPiece.rotation;
    const rotationSteps   = (targetRotation - currentRotation + 4) % 4;

    let rotsDone = 0;
    const doRotations = () => {
      if (rotsDone < rotationSteps) {
        engine.rotate(1);
        rotsDone++;
        setTimeout(doRotations, this.slideDelay);
      } else {
        doSlide();
      }
    };

    // Step 2: Slide horizontally to target column
    const doSlide = () => {
      const currentX = engine.currentPiece.x;

      if (currentX < targetX) {
        engine.moveRight();
        setTimeout(doSlide, this.slideDelay);
      } else if (currentX > targetX) {
        engine.moveLeft();
        setTimeout(doSlide, this.slideDelay);
      } else {
        callback(); // Reached position
      }
    };

    doRotations();
  }


  /* ─────────────────────────────────────────
     _visualDrop()
     
     Drops the piece row by row visually
     instead of instantly hard-dropping.
     This is what makes the AI look like it's
     actually playing rather than teleporting.
     
     Each row takes `dropDelay` ms so the
     player can watch the piece fall.
     ─────────────────────────────────────────── */
  _visualDrop() {
    if (!this.isActive || !this.engine.isRunning) return;

    // Try to move down one row
    const moved = this.engine.softDrop();

    if (moved) {
      // Still falling — schedule next row drop
      setTimeout(() => this._visualDrop(), this.dropDelay);
    }
    // If softDrop returned false, the piece has landed
    // and the engine already locked + spawned the next piece
  }


  /* ─────────────────────────────────────────
     makeMove()
     
     The complete AI turn:
     1. Get current board + piece from engine
     2. Find the best move (findBestMove)
     3. Fire onMoveDecision callback (for commentary)
     4. Animate the piece to the target position
     5. Hard drop it
     ─────────────────────────────────────────── */
  makeMove() {
    if (!this.isActive || !this.engine.isRunning) return;

    // _locked = true while the UI is showing a tutorial step
    // and waiting for Enter. Blocks back-to-back firing.
    if (this._locked) return;

    const state    = this.engine.getState();
    if (!state.currentPiece) return;

    const pieceKey = state.currentPiece.key;
    const board    = this.engine.getBoardCopy();

    const bestMove = this.findBestMove(pieceKey, board);

    if (this.onMoveDecision) {
      this.onMoveDecision({
        piece    : pieceKey,
        col      : bestMove.col,
        rotation : bestMove.rotation,
        score    : bestMove.score,
        board    : board,
      });
    }
  }


  /* ─────────────────────────────────────────
     start() / stop()
     
     Activates/deactivates the AI agent.
     When active, the AI listens for piece
     spawns via the engine's onPieceSpawn
     callback and automatically makes moves.
     ─────────────────────────────────────────── */
  start() {
    this.isActive = true;
    this._locked  = false;  // reset lock on start

    // Every time a new piece spawns → try to make a move
    // The _locked flag prevents this from firing while the
    // UI is waiting for Enter
    this.engine.onPieceSpawn = () => {
      setTimeout(() => this.makeMove(), this.moveDelay);
    };

    // Trigger first move
    setTimeout(() => this.makeMove(), this.moveDelay);
  }

  stop() {
    this.isActive = false;
    this.engine.onPieceSpawn = null;

    if (this._moveTimer) {
      clearTimeout(this._moveTimer);
      this._moveTimer = null;
    }
  }


  /* ─────────────────────────────────────────
     setSpeed(level)
     
     Adjusts how fast the AI plays.
     'slow'   = 900ms (tutorial mode — easy to watch)
     'normal' = 600ms (default demo speed)
     'fast'   = 200ms (showing off)
     ─────────────────────────────────────────── */
  setSpeed(level) {
    const config = {
      slow   : { moveDelay: 1200, slideDelay: 120, dropDelay: 80  },  // tutorial — easy to follow
      normal : { moveDelay: 800,  slideDelay: 80,  dropDelay: 40  },  // default demo
      fast   : { moveDelay: 300,  slideDelay: 30,  dropDelay: 10  },  // showing off
    };
    const c          = config[level] || config.normal;
    this.moveDelay   = c.moveDelay;
    this.slideDelay  = c.slideDelay;
    this.dropDelay   = c.dropDelay;
  }
}