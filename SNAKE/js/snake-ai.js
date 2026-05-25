/* ============================================
   PROJECT RETRO — snake-ai.js

   BFS Pathfinding AI for Snake.

   STRATEGY:
     1. Find shortest path to food using BFS
     2. Simulate eating food — check if snake
        can still reach its own tail afterward
        (flood fill reachability test)
     3. If safe → follow path to food
     4. If not safe → chase own tail instead
        (keeps snake alive by looping)
     5. If all else fails → pick longest path

   This is the "safe path" algorithm used by
   competitive Snake AIs. It survives much
   longer than a simple greedy approach.
   ============================================ */


class SnakeAI {

  constructor(engine) {
    this.engine      = engine;
    this.isActive    = false;
    this.moveDelay   = 0;   // ms delay before AI applies its move
    this.onDecision  = null; // callback when AI picks a direction
  }


  /* ─────────────────────────────────────────
     start() / stop()
     ─────────────────────────────────────────── */
  start() {
    this.isActive          = true;
    this.engine._aiActive  = true;
    this._generation       = (this._generation || 0) + 1;
    const gen              = this._generation;

    this.engine.onMove = (state) => {
      // Stale callback — a new generation has started
      if (gen !== this._generation) return;
      if (!this.isActive) return;
      this._makeDecision(state);
    };

    this._makeDecision(this.engine.getState());
  }

  stop() {
    this.isActive          = false;
    this.engine._aiActive  = false;
    this.engine.onMove     = null;
    // Increment generation — cancels any in-flight callbacks
    this._generation       = (this._generation || 0) + 1;
  }


  /* ─────────────────────────────────────────
     _makeDecision(state)
     Core AI logic — pick the best direction.
     ─────────────────────────────────────────── */
  _makeDecision(state) {
    // Hard stop — if engine says AI is off, never touch direction
    if (!this.engine._aiActive) return;
    if (!this.isActive || !state.isRunning) return;

    const { snake, food } = state;
    if (!food || snake.length === 0) return;

    const board = this.engine.getBoardCopy();
    const head  = snake[0];
    const tail  = snake[snake.length - 1];

    // ── Step 1: Find path to food ──
    const pathToFood = this._bfs(head, food, board, snake);

    if (pathToFood && pathToFood.length > 0) {
      // ── Step 2: Safety check ──
      // Simulate eating food and check if we can still reach our tail
      // If yes → it's safe to go for food
      const simulatedSnake = this._simulateMove(snake, pathToFood[0]);
      const simulatedBoard = this._snakeToBoard(simulatedSnake);
      const simulatedTail  = simulatedSnake[simulatedSnake.length - 1];
      const canReachTail   = this._bfs(simulatedSnake[0], simulatedTail, simulatedBoard, simulatedSnake);

      if (canReachTail) {
        const dir = this._toDir(head, pathToFood[0]);
        if (this.onDecision) this.onDecision({ dir, strategy: 'food' });
        this.engine.setDirection(dir, true);
        return;
      }
    }

    const pathToTail = this._bfs(head, tail, board, snake);
    if (pathToTail && pathToTail.length > 0) {
      const dir = this._toDir(head, pathToTail[0]);
      if (this.onDecision) this.onDecision({ dir, strategy: 'tail' });
      this.engine.setDirection(dir, true);
      return;
    }

    const bestDir = this._bestSafeDir(head, board);
    if (bestDir) {
      if (this.onDecision) this.onDecision({ dir: bestDir, strategy: 'survive' });
      this.engine.setDirection(bestDir, true);
    }
  }


  /* ─────────────────────────────────────────
     _bfs(start, goal, board, snake)

     Breadth-First Search from start to goal.
     Returns the path as array of {x,y} cells,
     or null if no path exists.

     The tail tip is treated as passable because
     by the time we reach it, it will have moved.
     ─────────────────────────────────────────── */
  _bfs(start, goal, board, snake) {
    const queue   = [{ pos: start, path: [] }];
    const visited = new Set();
    visited.add(`${start.x},${start.y}`);

    // Tail tip will move — treat as open
    const tail    = snake[snake.length - 1];

    while (queue.length > 0) {
      const { pos, path } = queue.shift();

      // Found goal
      if (pos.x === goal.x && pos.y === goal.y) return path;

      // Explore neighbours
      for (const d of [DIRS.UP, DIRS.DOWN, DIRS.LEFT, DIRS.RIGHT]) {
        const nx = pos.x + d.x;
        const ny = pos.y + d.y;
        const key = `${nx},${ny}`;

        if (nx < 0 || nx >= GRID_COLS || ny < 0 || ny >= GRID_ROWS) continue;
        if (visited.has(key)) continue;

        // Treat tail tip as open (it moves away)
        const isTailTip = (nx === tail.x && ny === tail.y);
        if (board[ny][nx] && !isTailTip) continue;

        visited.add(key);
        queue.push({ pos: { x: nx, y: ny }, path: [...path, { x: nx, y: ny }] });
      }
    }

    return null; // no path found
  }


  /* ─────────────────────────────────────────
     _bestSafeDir(head, board)
     Returns the direction with the most
     reachable open cells (flood fill count).
     ─────────────────────────────────────────── */
  _bestSafeDir(head, board) {
    let bestDir   = null;
    let bestCount = -1;

    for (const d of [DIRS.UP, DIRS.DOWN, DIRS.LEFT, DIRS.RIGHT]) {
      const nx = head.x + d.x;
      const ny = head.y + d.y;

      if (nx < 0 || nx >= GRID_COLS || ny < 0 || ny >= GRID_ROWS) continue;
      if (board[ny][nx]) continue;

      const count = this._floodFill({ x: nx, y: ny }, board);
      if (count > bestCount) {
        bestCount = count;
        bestDir   = d;
      }
    }

    return bestDir;
  }


  /* ─────────────────────────────────────────
     _floodFill(start, board)
     Counts reachable empty cells from start.
     ─────────────────────────────────────────── */
  _floodFill(start, board) {
    const visited = new Set();
    const queue   = [start];
    visited.add(`${start.x},${start.y}`);

    while (queue.length > 0) {
      const { x, y } = queue.shift();

      for (const d of [DIRS.UP, DIRS.DOWN, DIRS.LEFT, DIRS.RIGHT]) {
        const nx = x + d.x;
        const ny = y + d.y;
        const key = `${nx},${ny}`;

        if (nx < 0 || nx >= GRID_COLS || ny < 0 || ny >= GRID_ROWS) continue;
        if (visited.has(key)) continue;
        if (board[ny][nx]) continue;

        visited.add(key);
        queue.push({ x: nx, y: ny });
      }
    }

    return visited.size;
  }


  /* ─────────────────────────────────────────
     _simulateMove(snake, nextPos)
     Returns what the snake array would look
     like after moving to nextPos (eating food).
     ─────────────────────────────────────────── */
  _simulateMove(snake, nextPos) {
    return [nextPos, ...snake]; // head added, tail NOT removed (simulating food eat)
  }


  /* ─────────────────────────────────────────
     _snakeToBoard(snake)
     Converts snake array to a board grid.
     ─────────────────────────────────────────── */
  _snakeToBoard(snake) {
    const board = Array.from({ length: GRID_ROWS },
      () => Array(GRID_COLS).fill(false));
    snake.forEach(s => {
      if (s.x >= 0 && s.x < GRID_COLS && s.y >= 0 && s.y < GRID_ROWS) {
        board[s.y][s.x] = true;
      }
    });
    return board;
  }


  /* ─────────────────────────────────────────
     _toDir(from, to)
     Converts two adjacent cells to a direction.
     ─────────────────────────────────────────── */
  _toDir(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    return Object.values(DIRS).find(d => d.x === dx && d.y === dy) || DIRS.RIGHT;
  }
}