/* ============================================
   PROJECT RETRO — pacman-ai.js

   AI controller for Pac-Man tutorial mode.
   Uses BFS to navigate toward nearest dot,
   avoiding ghosts unless powered up.
   ============================================ */

class PacManAI {
  constructor(engine) {
    this.engine    = engine;
    this.isActive  = false;
    this._timer    = null;
    this._gen      = 0;
  }


  start() {
    this.isActive = true;
    this._gen++;
  }

  stop() {
    this.isActive = false;
    this._gen++;
  }

  /* Called externally each frame when in tutorial mode */
  tick(state) {
    if (!this.isActive) return;
    this._decide(state);
  }


  /* ─────────────────────────────────────────
     _decide(state)
     Pick best direction toward nearest dot,
     avoiding ghost positions.
     ─────────────────────────────────────────── */
  _decide(state) {
    if (!state.isRunning || state.isPaused) return;

    const { pac, ghosts, maze } = state;

    // Find nearest dot using BFS
    const target = this._nearestDot(pac, maze, ghosts);
    if (!target) return;

    const dir = this._bfsDir(pac, target, maze, ghosts);
    if (dir) this.engine.setDirection(dir);
  }


  /* ─────────────────────────────────────────
     _nearestDot(pac, maze, ghosts)
     BFS to find the closest dot/power pellet.
     ─────────────────────────────────────────── */
  _nearestDot(pac, maze, ghosts) {
    const queue   = [{ x: pac.x, y: pac.y, dist: 0 }];
    const visited = new Set([`${pac.x},${pac.y}`]);

    // Ghost positions to avoid
    const danger = new Set(
      ghosts
        .filter(g => !g.frightened && g.mode !== 'eaten' && g.mode !== 'house')
        .map(g => `${g.x},${g.y}`)
    );

    while (queue.length) {
      const { x, y } = queue.shift();
      const tile = maze[y]?.[x];

      if (tile === 2 || tile === 3) return { x, y }; // dot or power pellet

      for (const d of Object.values(DIR)) {
        const nx  = x + d.x;
        const ny  = y + d.y;
        const key = `${nx},${ny}`;

        if (visited.has(key)) continue;
        if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
        if (maze[ny]?.[nx] === 1 || maze[ny]?.[nx] === 4) continue;
        if (danger.has(key)) continue;

        visited.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
    return null;
  }


  /* ─────────────────────────────────────────
     _bfsDir(pac, target, maze, ghosts)
     Returns the direction to take one step
     toward target using BFS.
     ─────────────────────────────────────────── */
  _bfsDir(pac, target, maze, ghosts) {
    const queue   = [{ x: pac.x, y: pac.y, path: [] }];
    const visited = new Set([`${pac.x},${pac.y}`]);

    const danger = new Set(
      ghosts
        .filter(g => !g.frightened && g.mode !== 'eaten' && g.mode !== 'house')
        .flatMap(g => {
          // Avoid ghost + one tile around ghost
          const cells = [{ x:g.x, y:g.y }];
          Object.values(DIR).forEach(d =>
            cells.push({ x: g.x+d.x, y: g.y+d.y })
          );
          return cells.map(c => `${c.x},${c.y}`);
        })
    );

    while (queue.length) {
      const { x, y, path } = queue.shift();

      if (x === target.x && y === target.y) {
        return path[0] || null;
      }

      for (const d of Object.values(DIR)) {
        const nx  = x + d.x;
        const ny  = y + d.y;
        const key = `${nx},${ny}`;

        if (visited.has(key)) continue;
        if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
        if (maze[ny]?.[nx] === 1 || maze[ny]?.[nx] === 4) continue;
        if (danger.has(key) && path.length < 3) continue; // avoid danger near start

        visited.add(key);
        queue.push({ x: nx, y: ny, path: [...path, d] });
      }
    }

    // Fallback: ignore ghost avoidance
    return this._bfsDirSimple(pac, target, maze);
  }


  _bfsDirSimple(pac, target, maze) {
    const queue   = [{ x: pac.x, y: pac.y, path: [] }];
    const visited = new Set([`${pac.x},${pac.y}`]);

    while (queue.length) {
      const { x, y, path } = queue.shift();
      if (x === target.x && y === target.y) return path[0] || null;

      for (const d of Object.values(DIR)) {
        const nx  = x + d.x;
        const ny  = y + d.y;
        const key = `${nx},${ny}`;
        if (visited.has(key)) continue;
        if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
        if (maze[ny]?.[nx] === 1 || maze[ny]?.[nx] === 4) continue;
        visited.add(key);
        queue.push({ x: nx, y: ny, path: [...path, d] });
      }
    }
    return null;
  }
}