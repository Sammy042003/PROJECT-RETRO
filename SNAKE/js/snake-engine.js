/* ============================================
   PROJECT RETRO — snake-engine.js

   Pure game logic for Snake. No rendering,
   no DOM — just state and rules.

   GRID: 20 × 20 cells
   SNAKE: array of {x,y} segments, head first
   FOOD: single {x,y} position
   DIRECTION: {x,y} unit vector

   CALLBACKS:
     onStateChange(state)  — after every update
     onFoodEaten(score)    — when snake eats food
     onDeath(cause)        — 'wall' | 'self'
     onScoreUpdate(data)   — score/length changed
   ============================================ */


/* ─────────────────────────────────────────────
   CONSTANTS
   ───────────────────────────────────────────── */
const GRID_COLS  = 20;
const GRID_ROWS  = 20;
const BASE_SPEED = 150;   // ms between moves at start
const MIN_SPEED  = 60;    // fastest possible speed
const SPEED_STEP = 5;     // ms faster per food eaten

const DIRS = {
  UP    : { x:  0, y: -1 },
  DOWN  : { x:  0, y:  1 },
  LEFT  : { x: -1, y:  0 },
  RIGHT : { x:  1, y:  0 },
};


/* ─────────────────────────────────────────────
   SnakeEngine CLASS
   ───────────────────────────────────────────── */
class SnakeEngine {

  constructor() {
    // Game state
    this.snake      = [];
    this.food       = null;
    this.dir        = DIRS.RIGHT;
    this.nextDir    = DIRS.RIGHT;
    this.score      = 0;
    this.foodEaten  = 0;
    this.isRunning  = false;
    this.isPaused   = false;
    this.isGameOver = false;

    // Timer
    this._timer     = null;
    this._speed     = BASE_SPEED;

    // Callbacks
    this.onStateChange  = null;
    this.onFoodEaten    = null;
    this.onDeath        = null;
    this.onScoreUpdate  = null;
    this.onMove         = null;
    this._aiActive      = false; // extra guard — AI only controls when this is true
  }


  /* ─────────────────────────────────────────
     start()
     Resets and starts the game.
     ─────────────────────────────────────────── */
  start() {
    this._stop();

    // Start snake in the middle, 3 segments long, moving right
    const midX = Math.floor(GRID_COLS / 2);
    const midY = Math.floor(GRID_ROWS / 2);
    this.snake     = [
      { x: midX,     y: midY },
      { x: midX - 1, y: midY },
      { x: midX - 2, y: midY },
    ];

    this.dir       = DIRS.RIGHT;
    this.nextDir   = DIRS.RIGHT;
    this.score     = 0;
    this.foodEaten = 0;
    this.isRunning  = true;
    this.isPaused   = false;
    this.isGameOver = false;
    this._speed     = BASE_SPEED;

    // Always clear the AI move hook on start
    // so player mode never gets AI-controlled
    this.onMove    = null;
    this._aiActive = false;

    this._placeFood();
    this._notifyStateChange();
    this._startTimer();
  }


  /* ─────────────────────────────────────────
     pause() / resume()
     ─────────────────────────────────────────── */
  pause() {
    if (!this.isRunning || this.isPaused) return;
    this.isPaused = true;
    this._stop();
    this._notifyStateChange();
  }

  resume() {
    if (!this.isRunning || !this.isPaused) return;
    this.isPaused = false;
    this._startTimer();
    this._notifyStateChange();
  }


  /* ─────────────────────────────────────────
     setDirection(dir)
     Called by player input or AI.
     Prevents 180-degree reversals.
     ─────────────────────────────────────────── */
  setDirection(dir, fromAI = false) {
    // If called by AI but AI is not active — ignore completely
    if (fromAI && !this._aiActive) return;
    // Prevent reversing into self
    if (dir.x === -this.dir.x && dir.y === -this.dir.y) return;
    this.nextDir = dir;
  }


  /* ─────────────────────────────────────────
     step()
     Manually advance one tick.
     Used by AI in tutorial mode.
     ─────────────────────────────────────────── */
  step() {
    if (!this.isRunning || this.isPaused || this.isGameOver) return;
    this._tick();
  }


  /* ─────────────────────────────────────────
     getState()
     Returns a snapshot of current game state.
     ─────────────────────────────────────────── */
  getState() {
    return {
      snake      : this.snake.map(s => ({ ...s })),
      food       : this.food ? { ...this.food } : null,
      dir        : { ...this.dir },
      score      : this.score,
      foodEaten  : this.foodEaten,
      length     : this.snake.length,
      isRunning  : this.isRunning,
      isPaused   : this.isPaused,
      isGameOver : this.isGameOver,
      speed      : this._speed,
    };
  }


  /* ─────────────────────────────────────────
     getBoardCopy()
     Returns a 2D boolean grid —
     true = occupied by snake body.
     Used by AI for pathfinding.
     ─────────────────────────────────────────── */
  getBoardCopy() {
    const board = Array.from({ length: GRID_ROWS },
      () => Array(GRID_COLS).fill(false));
    this.snake.forEach(s => {
      if (s.x >= 0 && s.x < GRID_COLS && s.y >= 0 && s.y < GRID_ROWS) {
        board[s.y][s.x] = true;
      }
    });
    return board;
  }


  /* ─────────────────────────────────────────
     _tick()
     One game step — move snake, check collisions.
     ─────────────────────────────────────────── */
  _tick() {
    // Apply buffered direction
    this.dir = this.nextDir;

    const head    = this.snake[0];
    const newHead = {
      x: head.x + this.dir.x,
      y: head.y + this.dir.y,
    };

    // ── Wall collision ──
    if (newHead.x < 0 || newHead.x >= GRID_COLS ||
        newHead.y < 0 || newHead.y >= GRID_ROWS) {
      this._die('wall');
      return;
    }

    // ── Self collision — ignore tail tip (it will move) ──
    const bodyWithoutTail = this.snake.slice(0, -1);
    if (bodyWithoutTail.some(s => s.x === newHead.x && s.y === newHead.y)) {
      this._die('self');
      return;
    }

    // ── Move snake ──
    this.snake.unshift(newHead);

    // ── Check food ──
    if (this.food && newHead.x === this.food.x && newHead.y === this.food.y) {
      this._eatFood();
    } else {
      this.snake.pop(); // remove tail if no food eaten
    }

    // Fire move callback (AI uses this)
    // Extra guard: never fire if AI is not active
    if (this.onMove && this._aiActive) this.onMove(this.getState());

    this._notifyStateChange();
  }


  /* ─────────────────────────────────────────
     _eatFood()
     Snake ate food — grow, score, speed up.
     ─────────────────────────────────────────── */
  _eatFood() {
    this.foodEaten++;
    this.score += 10 + this.foodEaten; // more points as snake grows

    // Speed up every food eaten, down to minimum
    this._speed = Math.max(MIN_SPEED, BASE_SPEED - this.foodEaten * SPEED_STEP);

    // Restart timer at new speed
    this._stop();
    this._startTimer();

    // Place new food
    this._placeFood();

    if (this.onFoodEaten) this.onFoodEaten(this.score, this.foodEaten);
    if (this.onScoreUpdate) this.onScoreUpdate({ score: this.score, length: this.snake.length, foodEaten: this.foodEaten });
  }


  /* ─────────────────────────────────────────
     _placeFood()
     Randomly places food on an empty cell.
     ─────────────────────────────────────────── */
  _placeFood() {
    const empty = [];
    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        if (!this.snake.some(s => s.x === x && s.y === y)) {
          empty.push({ x, y });
        }
      }
    }
    if (empty.length === 0) return; // snake fills entire board — win!
    this.food = empty[Math.floor(Math.random() * empty.length)];
  }


  /* ─────────────────────────────────────────
     _die(cause)
     Ends the game. cause = 'wall' | 'self'
     ─────────────────────────────────────────── */
  _die(cause) {
    this.isRunning  = false;
    this.isGameOver = true;
    this._stop();

    if (this.onDeath) this.onDeath({ cause, score: this.score, length: this.snake.length, foodEaten: this.foodEaten });
    this._notifyStateChange();
  }


  /* ─────────────────────────────────────────
     _startTimer() / _stop()
     ─────────────────────────────────────────── */
  _startTimer() {
    this._timer = setInterval(() => this._tick(), this._speed);
  }

  _stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }


  /* ─────────────────────────────────────────
     _notifyStateChange()
     ─────────────────────────────────────────── */
  _notifyStateChange() {
    if (this.onStateChange) this.onStateChange(this.getState());
  }
}