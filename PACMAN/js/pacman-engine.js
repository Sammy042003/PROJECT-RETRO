/* ============================================
   PROJECT RETRO — pacman-engine.js
   Pure game logic. No rendering, no DOM.

   MAZE: 21×21 tile grid
   TILES: 0=empty 1=wall 2=dot 3=power 4=ghost-house 5=tunnel
   GHOSTS: Blinky(red) Pinky(pink) Inky(cyan) Clyde(orange)
   ============================================ */

/* ─────────────────────────────────────────────
   MAZE LAYOUT  (21 cols × 21 rows)
   ───────────────────────────────────────────── */
const MAZE_TEMPLATE = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  [1,2,2,2,2,2,2,2,2,2,1,2,2,2,2,2,2,2,2,2,1],
  [1,3,1,1,2,1,1,1,2,1,1,1,2,1,1,1,2,1,1,3,1],
  [1,2,1,1,2,1,1,1,2,1,1,1,2,1,1,1,2,1,1,2,1],
  [1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1],
  [1,2,1,1,2,1,2,1,1,1,1,1,1,1,2,1,2,1,1,2,1],
  [1,2,2,2,2,1,2,2,2,2,1,2,2,2,2,1,2,2,2,2,1],
  [1,1,1,1,2,1,1,1,0,1,1,1,0,1,1,1,2,1,1,1,1],
  [1,1,1,1,2,1,0,0,0,0,0,0,0,0,0,1,2,1,1,1,1],
  [1,1,1,1,2,1,0,1,1,4,4,4,1,1,0,1,2,1,1,1,1],
  [5,0,0,0,2,0,0,1,4,4,4,4,4,1,0,0,2,0,0,0,5],
  [1,1,1,1,2,1,0,1,1,1,1,1,1,1,0,1,2,1,1,1,1],
  [1,1,1,1,2,1,0,0,0,0,0,0,0,0,0,1,2,1,1,1,1],
  [1,1,1,1,2,1,0,1,1,1,1,1,1,1,0,1,2,1,1,1,1],
  [1,2,2,2,2,2,2,2,2,2,1,2,2,2,2,2,2,2,2,2,1],
  [1,2,1,1,2,1,1,1,2,1,1,1,2,1,1,1,2,1,1,2,1],
  [1,3,2,1,2,2,2,2,2,2,0,2,2,2,2,2,2,1,2,3,1],
  [1,1,2,1,2,1,2,1,1,1,1,1,1,1,2,1,2,1,2,1,1],
  [1,2,2,2,2,1,2,2,2,2,1,2,2,2,2,1,2,2,2,2,1],
  [1,2,1,1,1,1,1,1,2,1,1,1,2,1,1,1,1,1,1,2,1],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
];

const ROWS       = MAZE_TEMPLATE.length;
const COLS       = MAZE_TEMPLATE[0].length;
const TILE_EMPTY = 0;
const TILE_WALL  = 1;
const TILE_DOT   = 2;
const TILE_POWER = 3;
const TILE_HOUSE = 4;
const TILE_TUNN  = 5;

/* Ghost modes */
const MODE_CHASE     = 'chase';
const MODE_SCATTER   = 'scatter';
const MODE_FRIGHTENED= 'frightened';
const MODE_EATEN     = 'eaten';
const MODE_HOUSE     = 'house';

/* Directions */
const DIR = {
  UP   : { x:0, y:-1 },
  DOWN : { x:0, y: 1 },
  LEFT : { x:-1, y:0 },
  RIGHT: { x:1,  y:0 },
};
const DIRS = Object.values(DIR);

/* Ghost scatter targets (corners) */
const SCATTER_TARGETS = {
  blinky: { x:18, y:0  },
  pinky : { x:2,  y:0  },
  inky  : { x:18, y:20 },
  clyde : { x:0,  y:20 },
};

/* Ghost start positions */
const GHOST_STARTS = {
  blinky: { x:10, y:8,  dir: DIR.LEFT,  exitDelay: 0    },
  pinky : { x:10, y:10, dir: DIR.DOWN,  exitDelay: 3000 },
  inky  : { x:9,  y:10, dir: DIR.UP,    exitDelay: 6000 },
  clyde : { x:11, y:10, dir: DIR.UP,    exitDelay: 9000 },
};

const PAC_START  = { x:10, y:16, dir: DIR.LEFT };
const TOTAL_DOTS = (() => {
  let n = 0;
  MAZE_TEMPLATE.forEach(r => r.forEach(c => { if (c===2||c===3) n++; }));
  return n;
})();

const FRIGHTENED_DURATION = 8000; // ms
const BASE_SPEED_MS       = 200;  // ms per tile move
const GHOST_SPEED_MS      = 220;


class PacManEngine {
  constructor() {
    this.maze         = null;
    this.pac          = null;
    this.ghosts       = null;
    this.score        = 0;
    this.lives        = 3;
    this.level        = 1;
    this.dotsEaten    = 0;
    this.isRunning    = false;
    this.isPaused     = false;
    this.isGameOver   = false;

    this._pacTimer    = null;
    this._ghostTimers = {};
    this._frighTimer  = null;

    // Callbacks
    this.onStateChange   = null;
    this.onDotEaten      = null;
    this.onPowerEaten    = null;
    this.onGhostEaten    = null;
    this.onDeath         = null;
    this.onLevelComplete = null;
    this.onGameOver      = null;
    this.onScoreUpdate   = null;
  }


  /* ─────────────────────────────────────────
     start() — reset and begin
     ─────────────────────────────────────────── */
  start() {
    this._stopAll();
    this._initMaze();
    this._initPac();
    this._initGhosts();

    this.score      = 0;
    this.lives      = 3;
    this.level      = 1;
    this.dotsEaten  = 0;
    this.isRunning  = true;
    this.isPaused   = false;
    this.isGameOver = false;

    this._startTimers();
    this._notify();
  }


  pause() {
    if (!this.isRunning || this.isPaused) return;
    this.isPaused = true;
    this._stopAll();
    this._notify();
  }

  resume() {
    if (!this.isRunning || !this.isPaused) return;
    this.isPaused = false;
    this._startTimers();
    this._notify();
  }


  /* ─────────────────────────────────────────
     setDirection(dir) — from player or AI
     ─────────────────────────────────────────── */
  setDirection(dir) {
    if (!this.isRunning || this.isPaused) return;
    this.pac.nextDir = dir;
  }


  /* ─────────────────────────────────────────
     getState()
     ─────────────────────────────────────────── */
  getState() {
    return {
      maze       : this.maze.map(r => [...r]),
      pac        : { ...this.pac },
      ghosts     : this.ghosts.map(g => ({ ...g })),
      score      : this.score,
      lives      : this.lives,
      level      : this.level,
      dotsEaten  : this.dotsEaten,
      totalDots  : TOTAL_DOTS,
      isRunning  : this.isRunning,
      isPaused   : this.isPaused,
      isGameOver : this.isGameOver,
    };
  }


  /* ─────────────────────────────────────────
     _initMaze()
     ─────────────────────────────────────────── */
  _initMaze() {
    this.maze = MAZE_TEMPLATE.map(r => [...r]);
  }


  /* ─────────────────────────────────────────
     _initPac()
     ─────────────────────────────────────────── */
  _initPac() {
    this.pac = {
      x       : PAC_START.x,
      y       : PAC_START.y,
      dir     : PAC_START.dir,
      nextDir : PAC_START.dir,
      moving  : true,
      mouth   : 0,           // animation angle
      powered : false,
    };
  }


  /* ─────────────────────────────────────────
     _initGhosts()
     ─────────────────────────────────────────── */
  _initGhosts() {
    this.ghosts = Object.keys(GHOST_STARTS).map((name) => ({
      name,
      x          : GHOST_STARTS[name].x,
      y          : GHOST_STARTS[name].y,
      dir        : GHOST_STARTS[name].dir,
      // Blinky starts outside already in CHASE mode
      mode       : name === 'blinky' ? MODE_CHASE : MODE_HOUSE,
      exitDelay  : GHOST_STARTS[name].exitDelay,
      frightened : false,
      eaten      : false,
    }));
  }


  /* ─────────────────────────────────────────
     _startTimers()
     ─────────────────────────────────────────── */
  _startTimers() {
    // Pac-Man moves on his own timer
    this._pacTimer = setInterval(() => this._movePac(), BASE_SPEED_MS);

    // Each ghost starts immediately — house ghosts manage their own delay
    this.ghosts.forEach((g) => {
      this._ghostTimers[g.name] = setInterval(
        () => this._moveGhost(g),
        GHOST_SPEED_MS
      );
    });
  }


  /* ─────────────────────────────────────────
     _stopAll()
     ─────────────────────────────────────────── */
  _stopAll() {
    clearInterval(this._pacTimer);
    Object.values(this._ghostTimers).forEach(clearInterval);
    clearTimeout(this._frighTimer);
    this._ghostTimers = {};
    this._pacTimer    = null;
  }


  /* ─────────────────────────────────────────
     _movePac()
     ─────────────────────────────────────────── */
  _movePac() {
    const p = this.pac;
    p.mouth += 0.3;

    // Try to turn in requested direction
    const nd = p.nextDir;
    const nx = p.x + nd.x;
    const ny = p.y + nd.y;
    if (this._pacCanMove(nx, ny)) {
      p.dir = nd;
    }

    // Move in current direction
    const mx = p.x + p.dir.x;
    const my = p.y + p.dir.y;

    // Tunnel wrapping
    if (this._isTunnel(p.x, p.y)) {
      if (mx < 0)    { p.x = COLS - 1; }
      else if (mx >= COLS) { p.x = 0; }
      else if (this._pacCanMove(mx, my)) { p.x = mx; p.y = my; }
    } else if (this._pacCanMove(mx, my)) {
      p.x = mx; p.y = my;
    }

    // Eat tile
    const tile = this.maze[p.y]?.[p.x];
    if (tile === TILE_DOT) {
      this.maze[p.y][p.x] = TILE_EMPTY;
      this.dotsEaten++;
      this.score += 10;
      if (this.onDotEaten) this.onDotEaten(this.score);
      if (this.onScoreUpdate) this.onScoreUpdate({ score: this.score });
      this._checkLevelComplete();
    } else if (tile === TILE_POWER) {
      this.maze[p.y][p.x] = TILE_EMPTY;
      this.dotsEaten++;
      this.score += 50;
      this._activateFrightened();
      if (this.onPowerEaten) this.onPowerEaten(this.score);
      if (this.onScoreUpdate) this.onScoreUpdate({ score: this.score });
    }

    // Check ghost collision
    this._checkPacGhostCollision();
    this._notify();
  }


  /* ─────────────────────────────────────────
     _moveGhost(ghost)
     ─────────────────────────────────────────── */
  _moveGhost(g) {

    // ── HOUSE MODE — bounce and wait to exit ──
    if (g.mode === MODE_HOUSE) {
      g.exitDelay -= GHOST_SPEED_MS;

      // Bounce vertically inside house
      const ny = g.y + g.dir.y;
      if (ny < 9 || ny > 10) g.dir = { x: 0, y: -g.dir.y };
      g.y += g.dir.y;

      // Exit when delay expires
      if (g.exitDelay <= 0) {
        g.mode = MODE_CHASE;
        g.x    = 10;
        g.y    = 8;
        g.dir  = DIR.LEFT;
      }
      return;
    }

    // ── EATEN MODE — rush back to ghost house at double speed ──
    if (g.mode === MODE_EATEN) {
      // Move twice per tick when eaten — simulates faster return speed
      for (let step = 0; step < 2; step++) {
        const target = { x: 10, y: 10 };
        const dir    = this._ghostBestDirEaten(g, target);
        if (dir) {
          g.x += dir.x;
          g.y += dir.y;
          g.dir = dir;
        }
        // Check if reached the house
        if (g.x === 10 && g.y >= 9 && g.y <= 10) {
          g.x          = 10;
          g.y          = 10;
          g.mode       = MODE_HOUSE;
          g.frightened = false;
          g.eaten      = false;
          g.exitDelay  = 3000;
          g.dir        = { x: 0, y: 1 };
          break;
        }
      }
      return;
    }

    // ── FRIGHTENED MODE — random valid direction ──
    if (g.frightened) {
      const dirs = DIRS.filter(d => this._isValidGhostMove(g.x + d.x, g.y + d.y));
      if (dirs.length > 0) {
        // Prefer not reversing, but allow it if stuck
        const nonReverse = dirs.filter(d => !(d.x === -g.dir.x && d.y === -g.dir.y));
        const chosen = (nonReverse.length > 0 ? nonReverse : dirs)[Math.floor(Math.random() * (nonReverse.length > 0 ? nonReverse.length : dirs.length))];
        g.x += chosen.x; g.y += chosen.y; g.dir = chosen;
      }
      // Handle tunnel wrap
      if (g.x < 0) g.x = COLS - 1;
      if (g.x >= COLS) g.x = 0;
      return;
    }

    // ── CHASE / SCATTER MODE ──
    const target = g.mode === MODE_SCATTER
      ? SCATTER_TARGETS[g.name]
      : this._getChaseTarget(g);

    const dir = this._ghostBestDir(g, target, true);
    if (dir) {
      g.x += dir.x;
      g.y += dir.y;
      g.dir = dir;
    }

    // Tunnel wrap
    if (g.x < 0)     g.x = COLS - 1;
    if (g.x >= COLS) g.x = 0;
  }


  /* ─────────────────────────────────────────
     _ghostBestDirEaten(g, target)
     Special movement for eaten ghosts —
     can pass through house tiles to get home.
     ─────────────────────────────────────────── */
  _ghostBestDirEaten(g, target) {
    const tx = target.x;
    const ty = target.y;

    const allDirs = DIRS.filter(d => {
      const nx = g.x + d.x;
      const ny = g.y + d.y;
      if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) return false;
      const t = this.maze[ny][nx];
      // Allow walls if heading directly into house entrance (y=8,9,10, x=9-11)
      if (t === TILE_WALL) return false;
      return true; // house tiles, empty, dots — all ok when eaten
    });

    if (allDirs.length === 0) return null;

    // Don't reverse unless only option
    const nonReverse = allDirs.filter(d => !(d.x === -g.dir.x && d.y === -g.dir.y));
    const candidates = nonReverse.length > 0 ? nonReverse : allDirs;

    return candidates.reduce((best, d) => {
      const dist     = Math.abs((g.x + d.x) - tx) + Math.abs((g.y + d.y) - ty);
      const bestDist = Math.abs((g.x + best.x) - tx) + Math.abs((g.y + best.y) - ty);
      return dist < bestDist ? d : best;
    });
  }


  /* ─────────────────────────────────────────
     _ghostBestDir(g, target, avoidReverse)
     Picks best direction toward target.
     Falls back to any valid direction if stuck.
     ─────────────────────────────────────────── */
  _ghostBestDir(g, target, avoidReverse) {
    const tx = Math.max(0, Math.min(COLS - 1, target.x));
    const ty = Math.max(0, Math.min(ROWS - 1, target.y));

    // Get all valid directions
    const allDirs = DIRS.filter(d => this._isValidGhostMove(g.x + d.x, g.y + d.y));
    if (allDirs.length === 0) return null;

    // Try without reversing first
    let candidates = avoidReverse
      ? allDirs.filter(d => !(d.x === -g.dir.x && d.y === -g.dir.y))
      : allDirs;

    // If no non-reverse options, allow reversing
    if (candidates.length === 0) candidates = allDirs;

    // Pick closest to target
    return candidates.reduce((best, d) => {
      const dist = Math.abs((g.x + d.x) - tx) + Math.abs((g.y + d.y) - ty);
      const bestDist = Math.abs((g.x + best.x) - tx) + Math.abs((g.y + best.y) - ty);
      return dist < bestDist ? d : best;
    });
  }


  /* ─────────────────────────────────────────
     _isValidGhostMove(x, y)
     Ghosts can walk through anything except
     walls. They can use tunnel tiles.
     ─────────────────────────────────────────── */
  _isValidGhostMove(x, y) {
    // Allow tunnel wrapping
    if (x < 0 || x >= COLS) return true;
    if (y < 0 || y >= ROWS) return false;
    const t = this.maze[y][x];
    return t !== TILE_WALL;
  }


  /* ─────────────────────────────────────────
     _getChaseTarget(ghost)
     Classic Pac-Man ghost personalities
     ─────────────────────────────────────────── */
  _getChaseTarget(g) {
    const p = this.pac;
    switch (g.name) {
      case 'blinky':
        // Directly targets Pac-Man
        return { x: p.x, y: p.y };

      case 'pinky':
        // Targets 4 tiles ahead of Pac-Man
        return {
          x: p.x + p.dir.x * 4,
          y: p.y + p.dir.y * 4,
        };

      case 'inky': {
        // Complex: uses Blinky's position
        const blinky = this.ghosts.find(g => g.name === 'blinky');
        const pivot  = {
          x: p.x + p.dir.x * 2,
          y: p.y + p.dir.y * 2,
        };
        return {
          x: pivot.x + (pivot.x - blinky.x),
          y: pivot.y + (pivot.y - blinky.y),
        };
      }

      case 'clyde':
        // Chases when far, scatters to corner when close
        const dist = Math.abs(g.x - p.x) + Math.abs(g.y - p.y);
        return dist > 8
          ? { x: p.x, y: p.y }
          : SCATTER_TARGETS.clyde;

      default:
        return { x: p.x, y: p.y };
    }
  }


  /* ─────────────────────────────────────────
     _activateFrightened()
     ─────────────────────────────────────────── */
  _activateFrightened() {
    this.pac.powered = true;
    this.ghosts.forEach(g => {
      if (g.mode !== MODE_EATEN && g.mode !== MODE_HOUSE) {
        g.frightened = true;
        g.mode       = MODE_FRIGHTENED;
      }
    });

    clearTimeout(this._frighTimer);
    this._frighTimer = setTimeout(() => {
      this.pac.powered = false;
      this.ghosts.forEach(g => {
        if (g.frightened) {
          g.frightened = false;
          g.mode       = MODE_CHASE;
        }
      });
      this._notify();
    }, FRIGHTENED_DURATION);
  }


  /* ─────────────────────────────────────────
     _checkPacGhostCollision()
     ─────────────────────────────────────────── */
  _checkPacGhostCollision() {
    this.ghosts.forEach(g => {
      if (g.x !== this.pac.x || g.y !== this.pac.y) return;
      // Skip ghosts in house or already eaten
      if (g.mode === MODE_HOUSE || g.mode === MODE_EATEN) return;

      if (g.frightened) {
        // Pac-Man eats ghost
        g.mode       = MODE_EATEN;
        g.frightened = false;
        g.eaten      = true;
        this.score  += 200;
        if (this.onGhostEaten) this.onGhostEaten(this.score);
        if (this.onScoreUpdate) this.onScoreUpdate({ score: this.score });
      } else {
        // Ghost kills Pac-Man
        this._pacDie();
      }
    });
  }


  /* ─────────────────────────────────────────
     _pacDie()
     ─────────────────────────────────────────── */
  _pacDie() {
    this._stopAll();
    this.lives--;

    if (this.onDeath) this.onDeath({ lives: this.lives, score: this.score });

    if (this.lives <= 0) {
      this.isGameOver = true;
      this.isRunning  = false;
      if (this.onGameOver) this.onGameOver({ score: this.score, level: this.level });
    } else {
      // Reset positions after short delay
      setTimeout(() => {
        if (!this.isRunning && !this.isGameOver) return;
        this._initPac();
        this._initGhosts();
        this.isRunning = true;
        this._startTimers();
        this._notify();
      }, 1500);
    }
    this._notify();
  }


  /* ─────────────────────────────────────────
     _checkLevelComplete()
     ─────────────────────────────────────────── */
  _checkLevelComplete() {
    if (this.dotsEaten >= TOTAL_DOTS) {
      this._stopAll();
      this.level++;
      if (this.onLevelComplete) this.onLevelComplete({ level: this.level, score: this.score });

      setTimeout(() => {
        this._initMaze();
        this._initPac();
        this._initGhosts();
        this.dotsEaten = 0;
        this._startTimers();
        this._notify();
      }, 2000);
    }
  }


  /* ─────────────────────────────────────────
     _bfsDir(ghost, target, avoidReverse)
     Returns the best direction toward target
     ─────────────────────────────────────────── */
  _bfsDir(g, target, avoidReverse) {
    // Clamp target to valid bounds
    const tx = Math.max(0, Math.min(COLS-1, target.x));
    const ty = Math.max(0, Math.min(ROWS-1, target.y));

    let bestDir  = null;
    let bestDist = Infinity;

    DIRS.forEach(d => {
      if (avoidReverse && d.x === -g.dir.x && d.y === -g.dir.y) return;
      const nx = g.x + d.x;
      const ny = g.y + d.y;
      if (!this._ghostCanMove(nx, ny)) return;
      const dist = Math.abs(nx - tx) + Math.abs(ny - ty);
      if (dist < bestDist) { bestDist = dist; bestDir = d; }
    });

    return bestDir;
  }


  /* ─────────────────────────────────────────
     Movement helpers
     ─────────────────────────────────────────── */
  _pacCanMove(x, y) {
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return false;
    const t = this.maze[y][x];
    return t !== TILE_WALL && t !== TILE_HOUSE;
  }

  _isTunnel(x, y) {
    return x <= 0 || x >= COLS - 1;
  }

  _notify() {
    if (this.onStateChange) this.onStateChange(this.getState());
  }
}