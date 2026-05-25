/* ============================================
   PROJECT RETRO — loader.js

   CRT boot sequence for loading.html.

   HOW IT WORKS:
   1. loading.html is the entry point of the site.
   2. This script runs the full boot sequence:
        → types out status messages one by one
        → fills the progress bar from 0 → 100%
   3. At 100%, the screen does a CRT power-off
      shrink animation, then redirects to index.html

   FLOW:
     User opens site
          ↓
     loading.html shown
          ↓
     Boot sequence plays (this file)
          ↓
     Redirect → index.html
   ============================================ */

(function () {

  /* ─────────────────────────────────────────
     BOOT MESSAGE SEQUENCE
     
     Each step has:
       msg      — status text to type out
       duration — ms to fill the bar during this step
       pctEnd   — where the bar reaches by end of step
     ─────────────────────────────────────────── */
  const BOOT_SEQUENCE = [
    { msg: 'INITIALIZING SYSTEM...',         duration: 400,  pctEnd: 8   },
    { msg: 'LOADING ARCADE CORE...',         duration: 500,  pctEnd: 18  },
    { msg: 'CALIBRATING CRT DISPLAY...',     duration: 450,  pctEnd: 28  },
    { msg: 'BOOTING AI AGENT...',            duration: 600,  pctEnd: 42  },
    { msg: 'LOADING TETRIS MODULE...',       duration: 350,  pctEnd: 54  },
    { msg: 'LOADING SNAKE MODULE...',        duration: 300,  pctEnd: 63  },
    { msg: 'LOADING PAC-MAN MODULE...',      duration: 350,  pctEnd: 72  },
    { msg: 'LOADING SPACE INVADERS...',      duration: 300,  pctEnd: 81  },
    { msg: 'CONNECTING VOICE ENGINE...',     duration: 450,  pctEnd: 90  },
    { msg: 'SYSTEM CHECK COMPLETE.',         duration: 300,  pctEnd: 96  },
    { msg: 'WELCOME TO PROJECT RETRO.',      duration: 500,  pctEnd: 100 },
  ];

  /* ─────────────────────────────────────────
     WHERE TO GO after loading completes.
     Change this if your homepage is elsewhere.
     ─────────────────────────────────────────── */
  const REDIRECT_URL = '../index.html';

  /* ─────────────────────────────────────────
     DOM REFERENCES
     ─────────────────────────────────────────── */
  const bootScreen = document.getElementById('boot-screen');
  const barFill    = document.getElementById('boot-bar-fill');
  const pctLabel   = document.getElementById('boot-pct-label');
  const statusLine = document.getElementById('boot-status-text');

  if (!bootScreen || !barFill || !pctLabel || !statusLine) return;


  /* ─────────────────────────────────────────
     animateBar(from, to, duration)
     
     Smoothly animates the progress bar from
     one percentage to another over `duration` ms.
     Uses requestAnimationFrame for buttery smooth
     animation (synced to monitor refresh rate).
     
     Uses an ease-out cubic curve:
       eased = 1 - (1 - t)³
     This means:
       - Fast at the start (feels responsive)
       - Slows down near the end (feels natural)
     
     @returns Promise — resolves when done
     ─────────────────────────────────────────── */
  function animateBar(from, to, duration) {
    return new Promise((resolve) => {
      const startTime = performance.now();

      function tick(now) {
        // How far through the animation are we? (0 to 1)
        const progress = Math.min((now - startTime) / duration, 1);

        // Apply ease-out cubic
        const eased  = 1 - Math.pow(1 - progress, 3);

        // Calculate current percentage
        const current = from + (to - from) * eased;

        // Update the bar width and label
        barFill.style.width    = current.toFixed(1) + '%';
        pctLabel.textContent   = Math.floor(current) + '%';

        if (progress < 1) {
          requestAnimationFrame(tick); // Keep going
        } else {
          // Snap to exact end value
          barFill.style.width  = to + '%';
          pctLabel.textContent = to + '%';
          resolve();
        }
      }

      requestAnimationFrame(tick);
    });
  }


  /* ─────────────────────────────────────────
     typeText(el, text, speedMs)
     
     Types `text` into element `el` one character
     at a time — like a terminal output.
     
     @param el      — DOM element to type into
     @param text    — string to type
     @param speedMs — milliseconds per character (default 28ms)
     @returns Promise — resolves when fully typed
     ─────────────────────────────────────────── */
  function typeText(el, text, speedMs = 28) {
    return new Promise((resolve) => {
      el.textContent = ''; // Clear previous text
      let i = 0;

      function nextChar() {
        if (i < text.length) {
          el.textContent += text[i++];
          setTimeout(nextChar, speedMs);
        } else {
          resolve(); // All characters typed
        }
      }

      nextChar();
    });
  }


  /* ─────────────────────────────────────────
     sleep(ms)
     
     Simple async pause — waits `ms` milliseconds.
     Used between steps so the user can read.
     ─────────────────────────────────────────── */
  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }


  /* ─────────────────────────────────────────
     exitToHomepage()
     
     Plays the CRT power-off animation, then
     redirects the browser to index.html.
     
     The CSS transition on #boot-screen handles
     the visual: scaleY(0.04) + opacity: 0
     which looks exactly like a CRT turning off.
     ─────────────────────────────────────────── */
  function exitToHomepage() {
    // Trigger the CSS CRT power-off animation
    bootScreen.classList.add('hide');

    // Wait for animation to finish, then navigate
    // transitionend fires when CSS transition completes
    bootScreen.addEventListener('transitionend', () => {
      window.location.href = REDIRECT_URL;
    }, { once: true }); // { once: true } auto-removes the listener

    // Safety fallback: redirect after 1s even if event misfires
    setTimeout(() => {
      window.location.href = REDIRECT_URL;
    }, 1000);
  }


  /* ─────────────────────────────────────────
     runBootSequence()
     
     The main async function.
     Loops through every step in BOOT_SEQUENCE:
       1. Type the status message
       2. Animate the bar to target percentage
       3. Short pause
     Then triggers the exit animation + redirect.
     ─────────────────────────────────────────── */
  async function runBootSequence() {
    let currentPct = 0;

    for (let i = 0; i < BOOT_SEQUENCE.length; i++) {
      const step = BOOT_SEQUENCE[i];

      // Type the status message character by character
      await typeText(statusLine, step.msg);

      // Fill the bar to the target percentage
      await animateBar(currentPct, step.pctEnd, step.duration);
      currentPct = step.pctEnd;

      // Small pause so user can read the message
      await sleep(80);
    }

    // Hold at 100% for a moment before leaving
    await sleep(700);

    // CRT off → redirect to homepage
    exitToHomepage();
  }


  /* ─────────────────────────────────────────
     START
     Wait for DOM to be ready, then run.
     ─────────────────────────────────────────── */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runBootSequence);
  } else {
    runBootSequence();
  }

})();