/* ============================================
   PROJECT RETRO — main.js
   Homepage UI logic:
     - Hi-score counter animation
     - Game select modal
     - START GAME transition
     - Initialisation on load
   ============================================ */

/* ─────────────────────────────────────────
   START GAME — Smooth scroll up to games
   ─────────────────────────────────────────── */
function startGameTransition(e) {
  e.preventDefault();

  const target = document.getElementById('select-game-label');
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/* ─────────────────────────────────────────
   HI-SCORE COUNTER ANIMATION
   Rapidly counts up to the target score
   to make the lobby feel "alive"
   ───────────────────────────────────────── */
function animateScore() {
  const el = document.getElementById('hiscore');
  if (!el) return;

  let val = 0;
  const target = 99840;

  const interval = setInterval(() => {
    val += Math.floor(Math.random() * 1500) + 500;

    if (val >= target) {
      val = target;
      clearInterval(interval);
    }

    // Pad to 5 digits with leading zeros, e.g. 00420
    el.textContent = String(val).padStart(5, '0');
  }, 80);
}

/* ─────────────────────────────────────────
   GAME SELECT MODAL
   Shows a CRT-styled loading overlay when
   a user clicks a game card.

   @param {string} id  - Game identifier:
                         'tetris' | 'snake' | 'pacman' | 'space'
   ───────────────────────────────────────── */
function selectGame(id) {
  const names = {
    tetris : 'TETRIS',
    snake  : 'SNAKE',
    pacman : 'PAC-MAN',
    space  : 'SPACE INVADERS',
  };

  // Map game ID → its page file
  const pages = {
    tetris : 'TETRIS/tetris.html',
    snake  : 'SNAKE/snake.html',
    pacman : 'PACMAN/pacman.html',
    space  : 'pages/space.html',
  };

  // Build overlay element
  const overlay = document.createElement('div');
  overlay.id = 'game-loading-overlay';
  overlay.style.cssText = `
    position        : fixed;
    top             : 0;
    left            : 0;
    width           : 100%;
    height          : 100%;
    background      : #020a02;
    display         : flex;
    flex-direction  : column;
    align-items     : center;
    justify-content : center;
    z-index         : 999999;
    font-family     : 'Press Start 2P', monospace;
    text-align      : center;
  `;

  overlay.innerHTML = `
    <div style="color:#ffb800; font-size:12px; letter-spacing:4px; margin-bottom:24px;">
      NOW LOADING
    </div>
    <div style="
      color       : #00ff41;
      font-size   : clamp(16px, 4vw, 28px);
      text-shadow : 0 0 10px #00ff41, 0 0 30px #00ff4144;
      margin-bottom: 32px;
      letter-spacing: 4px;
    ">
      ${names[id]}
    </div>
    <div style="color:#00a82b; font-size:9px; letter-spacing:3px; margin-bottom:40px;">
      AI DEMO MODE STARTING...
    </div>
    <div id="load-bar-track" style="
      width        : 240px;
      height       : 8px;
      border       : 1px solid #00a82b;
      position     : relative;
      overflow     : hidden;
    ">
      <div id="load-bar-fill" style="
        height     : 100%;
        width      : 0%;
        background : #00ff41;
        box-shadow : 0 0 8px #00ff41;
        transition : width 0.05s linear;
      "></div>
    </div>
    <div id="load-pct" style="
      color        : #00a82b;
      font-size    : 9px;
      margin-top   : 12px;
      letter-spacing: 2px;
    ">0%</div>
  `;

  document.body.appendChild(overlay);

  // Animate the loading bar
  let progress = 0;
  const fill   = document.getElementById('load-bar-fill');
  const pct    = document.getElementById('load-pct');

  const loader = setInterval(() => {
    progress += Math.random() * 12 + 3;

    if (progress >= 100) {
      progress = 100;
      clearInterval(loader);

      if (fill) fill.style.width = '100%';
      if (pct)  pct.textContent  = '100%';

      // Navigate to the game page
      setTimeout(() => {
        window.location.href = pages[id];
      }, 600);

      return;
    }

    if (fill) fill.style.width = progress + '%';
    if (pct)  pct.textContent  = Math.floor(progress) + '%';
  }, 60);
}

/* ─────────────────────────────────────────
   INITIALISATION
   Runs once the page has fully loaded.
   Starts all canvas previews + animations.
   ───────────────────────────────────────── */
window.addEventListener('load', () => {
  // Small delay so canvas elements have correct offsetWidth/offsetHeight
  setTimeout(() => {
    initTetrisPreview();
    initSnakePreview();
    initPacmanPreview();
    initSpacePreview();
    animateScore();
  }, 500);
});