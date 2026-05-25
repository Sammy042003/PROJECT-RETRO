/* ============================================
   PROJECT RETRO — matrix.js

   Matrix digital rain effect for the lobby.
   Runs on a fixed canvas behind all content.

   Characters: Katakana + digits + symbols
   Color: Phosphor green with opacity trail
   FPS: capped at 20 to stay lightweight
   ============================================ */

(function () {

  /* ── Characters ── */
  const CHARS =
    'アイウエオカキクケコサシスセソタチツテトナニヌネノ' +
    'ハヒフヘホマミムメモヤユヨラリルレロワヲン' +
    '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ' +
    '!@#$%^&*<>?/\\|[]{}~';

  const CHAR_ARR = CHARS.split('');

  /* ── Config ── */
  const FONT_SIZE  = 16;   // px — size of each character
  const FPS        = 20;   // target frames per second
  const INTERVAL   = 1000 / FPS;
  const OPACITY    = 0.13; // how transparent the rain is overall
  const FADE_ALPHA = 0.05; // how quickly trails fade (lower = longer trails)
  const SPEED_MIN  = 1;    // slowest column speed
  const SPEED_MAX  = 3;    // fastest column speed


  /* ── Setup ── */
  function init() {
    const canvas  = document.getElementById('matrix-canvas');
    if (!canvas) return;

    const ctx     = canvas.getContext('2d');

    // Size canvas to full viewport
    function resize() {
      canvas.width  = window.innerWidth;
      canvas.height = window.innerHeight;
      setupColumns();
    }

    let cols     = 0;
    let drops    = [];  // y position of each column's leading drop
    let speeds   = [];  // speed of each column

    function setupColumns() {
      cols   = Math.floor(canvas.width / FONT_SIZE);
      drops  = Array.from({ length: cols }, () => Math.random() * -100);
      speeds = Array.from({ length: cols }, () =>
        SPEED_MIN + Math.random() * (SPEED_MAX - SPEED_MIN)
      );
    }

    // ── Draw one frame ──
    function draw() {
      // Fade previous frame — creates the trail effect
      ctx.fillStyle = `rgba(1, 8, 1, ${FADE_ALPHA})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.font = `${FONT_SIZE}px monospace`;

      for (let i = 0; i < cols; i++) {
        // Pick a random character
        const char = CHAR_ARR[Math.floor(Math.random() * CHAR_ARR.length)];

        const x = i * FONT_SIZE;
        const y = drops[i] * FONT_SIZE;

        // Leading character — bright white/green
        ctx.fillStyle = `rgba(200, 255, 200, ${OPACITY * 3})`;
        ctx.fillText(char, x, y);

        // One step behind — bright green
        ctx.fillStyle = `rgba(0, 255, 65, ${OPACITY * 2})`;
        ctx.fillText(
          CHAR_ARR[Math.floor(Math.random() * CHAR_ARR.length)],
          x, y - FONT_SIZE
        );

        // Rest of trail — dim green
        ctx.fillStyle = `rgba(0, 168, 43, ${OPACITY})`;
        ctx.fillText(
          CHAR_ARR[Math.floor(Math.random() * CHAR_ARR.length)],
          x, y - FONT_SIZE * 2
        );

        // Move drop down
        drops[i] += speeds[i];

        // Reset drop to top (with random delay) once it goes off screen
        if (drops[i] * FONT_SIZE > canvas.height && Math.random() > 0.975) {
          drops[i] = Math.random() * -20;
        }
      }
    }

    // ── Animation loop — capped at target FPS ──
    let lastTime = 0;

    function loop(timestamp) {
      requestAnimationFrame(loop);
      if (timestamp - lastTime < INTERVAL) return;
      lastTime = timestamp;
      draw();
    }

    // ── Start ──
    resize();
    window.addEventListener('resize', resize);
    requestAnimationFrame(loop);
  }

  // Run after DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();