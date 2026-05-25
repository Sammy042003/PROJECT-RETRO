/* ============================================
   PROJECT RETRO — previews.js

   Each card preview runs a REAL mini-game:

   TETRIS   — pieces fall, lines clear with flash
   SNAKE    — snake grows, eats food, dies & restarts
   PAC-MAN  — navigates maze, eats dots, ghosts chase
   SPACE    — invaders march, player shoots, waves reset
   ============================================ */


/* ═══════════════════════════════════════════════
   TETRIS MINI-GAME
   Real gravity, real line clears, real game over
   ═══════════════════════════════════════════════ */
function initTetrisPreview() {
  const canvas = document.getElementById('canvas-tetris');
  const parent = document.getElementById('preview-tetris');
  canvas.width  = parent.offsetWidth;
  canvas.height = parent.offsetHeight;
  const ctx = canvas.getContext('2d');

  const COLS = 10, ROWS = 18;
  const CW   = canvas.width  / COLS;
  const RH   = canvas.height / ROWS;

  const COLORS = {
    I:'#00ff41', J:'#ffb800', L:'#ff8c00',
    O:'#ffff00', S:'#00ff88', T:'#cc44ff', Z:'#ff3c3c'
  };

  const SHAPES = {
    I:[[[1,1,1,1]],[[1],[1],[1],[1]]],
    O:[[[1,1],[1,1]]],
    T:[[[0,1,0],[1,1,1]],[[1,0],[1,1],[1,0]],[[1,1,1],[0,1,0]],[[0,1],[1,1],[0,1]]],
    S:[[[0,1,1],[1,1,0]],[[1,0],[1,1],[0,1]]],
    Z:[[[1,1,0],[0,1,1]],[[0,1],[1,1],[1,0]]],
    J:[[[1,0,0],[1,1,1]],[[1,1],[1,0],[1,0]],[[1,1,1],[0,0,1]],[[0,1],[0,1],[1,1]]],
    L:[[[0,0,1],[1,1,1]],[[1,0],[1,0],[1,1]],[[1,1,1],[1,0,0]],[[1,1],[0,1],[0,1]]]
  };

  const KEYS   = Object.keys(SHAPES);
  let board    = Array.from({length:ROWS},()=>Array(COLS).fill(null));
  let piece    = null;
  let clearing = []; // rows currently flashing
  let gameOver = false;
  let tick     = 0;
  let dropRate = 28; // frames between auto-drops

  function randPiece() {
    const k = KEYS[Math.floor(Math.random()*KEYS.length)];
    const s = SHAPES[k][0];
    return { key:k, shape:s, rot:0, x:Math.floor((COLS-s[0].length)/2), y:0 };
  }

  function valid(p, shape, ox=0, oy=0) {
    for (let r=0;r<shape.length;r++)
      for (let c=0;c<shape[r].length;c++)
        if (shape[r][c]) {
          const nx=p.x+c+ox, ny=p.y+r+oy;
          if (nx<0||nx>=COLS||ny>=ROWS) return false;
          if (ny>=0 && board[ny][nx]) return false;
        }
    return true;
  }

  function lock() {
    piece.shape.forEach((row,r)=>row.forEach((v,c)=>{
      if (v && piece.y+r>=0) board[piece.y+r][piece.x+c]=piece.key;
    }));

    // Find complete lines
    const full = [];
    for (let r=0;r<ROWS;r++)
      if (board[r].every(c=>c!==null)) full.push(r);

    if (full.length) {
      clearing = full;
      // Flash then clear after 400ms
      setTimeout(()=>{
        clearing.forEach(r=>{ board.splice(r,1); board.unshift(Array(COLS).fill(null)); });
        clearing=[];
        spawnPiece();
      },400);
    } else {
      spawnPiece();
    }
  }

  function spawnPiece() {
    piece = randPiece();
    if (!valid(piece, piece.shape)) {
      // Game over — reset board
      gameOver = true;
      setTimeout(()=>{
        board    = Array.from({length:ROWS},()=>Array(COLS).fill(null));
        gameOver = false;
        piece    = randPiece();
      }, 1200);
    }
  }

  function drawCell(c, r, color, alpha=1) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle   = color;
    ctx.fillRect(c*CW+1, r*RH+1, CW-2, RH-2);
    ctx.fillStyle='rgba(255,255,255,0.2)';
    ctx.fillRect(c*CW+1, r*RH+1, CW-2, 2);
    ctx.fillRect(c*CW+1, r*RH+1, 2, RH-2);
    ctx.fillStyle='rgba(0,0,0,0.3)';
    ctx.fillRect(c*CW+1, r*RH+RH-3, CW-2, 2);
    ctx.globalAlpha=1;
  }

  function draw() {
    ctx.fillStyle='#010801'; ctx.fillRect(0,0,canvas.width,canvas.height);

    // Grid
    ctx.strokeStyle='#003d1018'; ctx.lineWidth=0.5;
    for(let c=0;c<=COLS;c++){ctx.beginPath();ctx.moveTo(c*CW,0);ctx.lineTo(c*CW,canvas.height);ctx.stroke();}
    for(let r=0;r<=ROWS;r++){ctx.beginPath();ctx.moveTo(0,r*RH);ctx.lineTo(canvas.width,r*RH);ctx.stroke();}

    // Board
    board.forEach((row,r)=>{
      // Flash clearing rows
      if (clearing.includes(r)) {
        const flash = Math.floor(Date.now()/80)%2===0;
        row.forEach((_,c)=>{ if(flash){ ctx.fillStyle='#ffffff'; ctx.fillRect(c*CW,r*RH,CW,RH); } });
        return;
      }
      row.forEach((v,c)=>{ if(v) drawCell(c,r,COLORS[v]); });
    });

    // Ghost
    if (piece && !gameOver) {
      let ghostY = piece.y;
      while (valid(piece, piece.shape, 0, ghostY-piece.y+1)) ghostY++;
      if (ghostY !== piece.y)
        piece.shape.forEach((row,r)=>row.forEach((v,c)=>{
          if(v) drawCell(piece.x+c, ghostY+r, COLORS[piece.key], 0.15);
        }));
      // Active piece
      piece.shape.forEach((row,r)=>row.forEach((v,c)=>{
        if(v) drawCell(piece.x+c, piece.y+r, COLORS[piece.key]);
      }));
    }

    // Game over overlay
    if (gameOver) {
      ctx.fillStyle='rgba(0,0,0,0.7)'; ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle='#ff3c3c'; ctx.font=`${CW*0.8}px "Press Start 2P"`;
      ctx.textAlign='center'; ctx.fillText('GAME',canvas.width/2,canvas.height/2-10);
      ctx.fillText('OVER',canvas.width/2,canvas.height/2+CW); ctx.textAlign='left';
    }

    // Scanlines
    ctx.fillStyle='rgba(0,0,0,0.12)';
    for(let y=0;y<canvas.height;y+=4) ctx.fillRect(0,y,canvas.width,2);
  }

  spawnPiece();

  function loop() {
    tick++;
    if (!gameOver && clearing.length===0 && piece) {
      if (tick % dropRate === 0) {
        if (valid(piece, piece.shape, 0, 1)) { piece.y++; }
        else lock();
      }
      // Randomly nudge piece left/right occasionally (AI feel)
      if (tick % 18 === 0 && Math.random()>0.5) {
        const dx = Math.random()>0.5 ? 1:-1;
        if (valid(piece, piece.shape, dx, 0)) piece.x+=dx;
      }
      // Occasionally rotate
      if (tick % 55 === 0 && Math.random()>0.6) {
        const rots = SHAPES[piece.key];
        const nRot = (piece.rot+1)%rots.length;
        if (valid(piece, rots[nRot])) { piece.rot=nRot; piece.shape=rots[nRot]; }
      }
    }
    draw();
    requestAnimationFrame(loop);
  }
  loop();
}


/* ═══════════════════════════════════════════════
   SNAKE MINI-GAME
   Real snake logic — grows on eat, dies on wall/self
   ═══════════════════════════════════════════════ */
function initSnakePreview() {
  const canvas = document.getElementById('canvas-snake');
  const parent = document.getElementById('preview-snake');
  canvas.width  = parent.offsetWidth;
  canvas.height = parent.offsetHeight;
  const ctx = canvas.getContext('2d');

  const G    = 14;
  const COLS = Math.floor(canvas.width/G);
  const ROWS = Math.floor(canvas.height/G);

  let snake, dir, food, score, dead, deathTimer, tick;

  function reset() {
    const sx = Math.floor(COLS/2);
    const sy = Math.floor(ROWS/2);
    snake     = [{x:sx,y:sy},{x:sx-1,y:sy},{x:sx-2,y:sy},{x:sx-3,y:sy}];
    dir       = {x:1,y:0};
    score     = 0;
    dead      = false;
    deathTimer= 0;
    tick      = 0;
    placeFood();
  }

  function placeFood() {
    let pos;
    do { pos={x:Math.floor(Math.random()*COLS), y:Math.floor(Math.random()*ROWS)}; }
    while (snake.some(s=>s.x===pos.x&&s.y===pos.y));
    food=pos;
  }

  // Smart AI — picks best direction toward food, avoids self
  function aiDir() {
    const head = snake[0];
    const body = new Set(snake.slice(1).map(s=>`${s.x},${s.y}`));
    const options = [{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}]
      .filter(d=>!(d.x===-dir.x&&d.y===-dir.y)) // no reversing
      .filter(d=>{
        const nx=(head.x+d.x+COLS)%COLS, ny=(head.y+d.y+ROWS)%ROWS;
        return !body.has(`${nx},${ny}`);
      });
    if (!options.length) return dir;
    return options.sort((a,b)=>{
      const da=Math.abs((head.x+a.x)-food.x)+Math.abs((head.y+a.y)-food.y);
      const db=Math.abs((head.x+b.x)-food.x)+Math.abs((head.y+b.y)-food.y);
      return da-db;
    })[0];
  }

  function step() {
    dir = aiDir();
    const head = snake[0];
    const nx = (head.x+dir.x+COLS)%COLS;
    const ny = (head.y+dir.y+ROWS)%ROWS;

    // Self collision
    if (snake.some(s=>s.x===nx&&s.y===ny)) { dead=true; return; }

    snake.unshift({x:nx,y:ny});
    if (nx===food.x&&ny===food.y) { score++; placeFood(); }
    else snake.pop();
  }

  function draw() {
    ctx.fillStyle='#010801'; ctx.fillRect(0,0,canvas.width,canvas.height);

    // Grid dots
    ctx.fillStyle='#003d1033';
    for(let r=0;r<ROWS;r++) for(let c=0;c<COLS;c++) ctx.fillRect(c*G+G/2,r*G+G/2,1,1);

    if (!dead) {
      // Food — pulsing
      const pulse = 0.6+0.4*Math.abs(Math.sin(tick*0.1));
      ctx.shadowBlur=10*pulse; ctx.shadowColor='#ff3c3c';
      ctx.fillStyle='#ff3c3c';
      ctx.fillRect(food.x*G+2,food.y*G+2,G-4,G-4);
      ctx.shadowBlur=0;

      // Snake
      snake.forEach((s,i)=>{
        const t = i/snake.length;
        const g = Math.floor(255*(1-t*0.8));
        ctx.fillStyle = i===0?'#00ff41':`rgb(0,${g},${Math.floor(g*0.15)})`;
        ctx.fillRect(s.x*G+1,s.y*G+1,G-2,G-2);
        if(i===0){
          // Eyes
          ctx.fillStyle='#020a02';
          const ex=dir.x===1?G-4:dir.x===-1?1:G/2-3;
          const ey=dir.y===1?G-4:dir.y===-1?1:G/2-3;
          ctx.fillRect(s.x*G+ex,   s.y*G+ey,2,2);
          ctx.fillRect(s.x*G+ex+4, s.y*G+ey,2,2);
        }
      });
    } else {
      // Death flash
      const flash = Math.floor(deathTimer/5)%2===0;
      snake.forEach(s=>{
        ctx.fillStyle=flash?'#ff3c3c':'#660000';
        ctx.fillRect(s.x*G+1,s.y*G+1,G-2,G-2);
      });
    }

    // Score
    ctx.fillStyle='#00a82b88'; ctx.font='7px "Press Start 2P"';
    ctx.fillText(`${score}`,4,canvas.height-4);

    // Scanlines
    ctx.fillStyle='rgba(0,0,0,0.12)';
    for(let y=0;y<canvas.height;y+=4) ctx.fillRect(0,y,canvas.width,2);
  }

  reset();

  function loop() {
    tick++;
    if (!dead) {
      if (tick%6===0) step();
    } else {
      deathTimer++;
      if (deathTimer>50) reset();
    }
    draw();
    requestAnimationFrame(loop);
  }
  loop();
}


/* ═══════════════════════════════════════════════
   PAC-MAN MINI-GAME
   Real maze navigation, dot eating, ghost chasing
   ═══════════════════════════════════════════════ */
function initPacmanPreview() {
  const canvas = document.getElementById('canvas-pacman');
  const parent = document.getElementById('preview-pacman');
  canvas.width  = parent.offsetWidth;
  canvas.height = parent.offsetHeight;
  const ctx = canvas.getContext('2d');

  // Compact 21×16 maze — 1=wall, 0=dot, 2=power pellet, 3=empty
  const MAP = [
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [1,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,1],
    [1,2,1,1,0,1,1,1,0,1,1,1,0,1,1,1,0,1,1,2,1],
    [1,0,1,1,0,1,1,1,0,1,1,1,0,1,1,1,0,1,1,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,1,1,0,1,0,1,1,1,1,1,1,1,0,1,0,1,1,0,1],
    [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],
    [1,1,1,1,0,1,1,1,3,1,1,1,3,1,1,1,0,1,1,1,1],
    [1,1,1,1,0,1,3,3,3,3,3,3,3,3,3,1,0,1,1,1,1],
    [1,1,1,1,0,1,3,1,1,3,3,3,1,1,3,1,0,1,1,1,1],
    [3,3,3,3,0,3,3,1,3,3,3,3,3,1,3,3,0,3,3,3,3],
    [1,1,1,1,0,1,3,1,1,1,1,1,1,1,3,1,0,1,1,1,1],
    [1,1,1,1,0,1,3,3,3,3,3,3,3,3,3,1,0,1,1,1,1],
    [1,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,1],
    [1,0,1,1,0,1,1,1,0,1,1,1,0,1,1,1,0,1,1,0,1],
    [1,2,0,1,0,0,0,0,0,0,3,0,0,0,0,0,0,1,0,2,1],
    [1,1,0,1,0,1,0,1,1,1,1,1,1,1,0,1,0,1,0,1,1],
    [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],
    [1,0,1,1,1,1,1,1,0,1,1,1,0,1,1,1,1,1,1,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  ];

  const MROWS = MAP.length, MCOLS = MAP[0].length;
  const CW = canvas.width/MCOLS, RH = canvas.height/MROWS;

  // Mutable dot/pellet state
  const dots = MAP.map(row=>[...row]);

  let pac = {x:10,y:13,dx:1,dy:0,mouth:0,powered:0};
  let score = 0;
  let tick  = 0;

  const GHOST_COLORS = ['#ff3c3c','#ff69b4','#00b4ff','#ffb800'];
  const ghosts = [
    {x:9,y:9,dx:1,dy:0,color:GHOST_COLORS[0],scatter:0},
    {x:10,y:9,dx:-1,dy:0,color:GHOST_COLORS[1],scatter:0},
    {x:11,y:9,dx:0,dy:1,color:GHOST_COLORS[2],scatter:0},
    {x:10,y:10,dx:0,dy:-1,color:GHOST_COLORS[3],scatter:0},
  ];

  function isWall(x,y) {
    if(x<0||x>=MCOLS||y<0||y>=MROWS) return true;
    return MAP[y][x]===1;
  }

  function movePac() {
    const nx=(pac.x+pac.dx+MCOLS)%MCOLS;
    const ny=(pac.y+pac.dy+MROWS)%MROWS;
    if (!isWall(nx,ny)) { pac.x=nx; pac.y=ny; }
    else {
      // Pick a new valid direction
      const dirs=[{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}]
        .filter(d=>!isWall((pac.x+d.x+MCOLS)%MCOLS,(pac.y+d.y+MROWS)%MROWS));
      if(dirs.length){ const d=dirs[Math.floor(Math.random()*dirs.length)]; pac.dx=d.x; pac.dy=d.y; }
    }

    // Eat dot
    const cell = dots[pac.y]?.[pac.x];
    if (cell===0){ dots[pac.y][pac.x]=3; score+=10; }
    if (cell===2){ dots[pac.y][pac.x]=3; score+=50; pac.powered=120; }

    // Reset if all dots eaten
    if (dots.every(row=>row.every(v=>v!==0&&v!==2))) {
      dots.forEach((row,r)=>row.forEach((v,c)=>{ if(MAP[r][c]===0||MAP[r][c]===2) dots[r][c]=MAP[r][c]; }));
    }
  }

  function moveGhost(g) {
    const dirs=[{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}]
      .filter(d=>!isWall((g.x+d.x+MCOLS)%MCOLS,(g.y+d.y+MROWS)%MROWS))
      .filter(d=>!(d.x===-g.dx&&d.y===-g.dy));

    if (!dirs.length) { g.dx*=-1; g.dy*=-1; return; }

    let chosen;
    if (pac.powered>0) {
      // Flee from pac
      chosen=dirs.sort((a,b)=>{
        const da=Math.abs((g.x+a.x)-pac.x)+Math.abs((g.y+a.y)-pac.y);
        const db=Math.abs((g.x+b.x)-pac.x)+Math.abs((g.y+b.y)-pac.y);
        return db-da;
      })[0];
    } else if (Math.random()<0.7) {
      // Chase pac
      chosen=dirs.sort((a,b)=>{
        const da=Math.abs((g.x+a.x)-pac.x)+Math.abs((g.y+a.y)-pac.y);
        const db=Math.abs((g.x+b.x)-pac.x)+Math.abs((g.y+b.y)-pac.y);
        return da-db;
      })[0];
    } else {
      chosen=dirs[Math.floor(Math.random()*dirs.length)];
    }

    g.dx=chosen.x; g.dy=chosen.y;
    g.x=(g.x+g.dx+MCOLS)%MCOLS;
    g.y=(g.y+g.dy+MROWS)%MROWS;
  }

  function draw() {
    ctx.fillStyle='#010801'; ctx.fillRect(0,0,canvas.width,canvas.height);

    // Maze walls + dots
    for(let r=0;r<MROWS;r++) for(let c=0;c<MCOLS;c++) {
      if(MAP[r][c]===1){
        ctx.fillStyle='#002244';
        ctx.fillRect(c*CW,r*RH,CW,RH);
        ctx.strokeStyle='#0066cc';
        ctx.lineWidth=0.8;
        ctx.strokeRect(c*CW+0.5,r*RH+0.5,CW-1,RH-1);
      }
      if(dots[r][c]===0){
        ctx.fillStyle='#ffb800cc';
        ctx.beginPath();
        ctx.arc(c*CW+CW/2,r*RH+RH/2,1.8,0,Math.PI*2);
        ctx.fill();
      }
      if(dots[r][c]===2){
        const pulse=0.7+0.3*Math.sin(tick*0.15);
        ctx.fillStyle=`rgba(255,184,0,${pulse})`;
        ctx.beginPath();
        ctx.arc(c*CW+CW/2,r*RH+RH/2,4,0,Math.PI*2);
        ctx.fill();
      }
    }

    // Ghosts
    ghosts.forEach(g=>{
      const gx=g.x*CW+CW/2, gy=g.y*RH+RH/2;
      const R=CW*0.45;
      ctx.fillStyle = pac.powered>0 ? '#2222cc' : g.color;
      ctx.beginPath();
      ctx.arc(gx,gy-R*0.2,R,Math.PI,0);
      ctx.lineTo(gx+R,gy+R*0.8);
      for(let i=0;i<3;i++){ctx.lineTo(gx+R-i*(R*0.67)-R*0.33,gy+R*0.3);ctx.lineTo(gx+R-i*(R*0.67)-R*0.67,gy+R*0.8);}
      ctx.lineTo(gx-R,gy+R*0.8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle='white';
      ctx.beginPath();ctx.arc(gx-R*0.3,gy-R*0.1,R*0.22,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.arc(gx+R*0.3,gy-R*0.1,R*0.22,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#0000cc';
      ctx.beginPath();ctx.arc(gx-R*0.3,gy-R*0.1,R*0.11,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.arc(gx+R*0.3,gy-R*0.1,R*0.11,0,Math.PI*2);ctx.fill();
    });

    // Pac-Man
    const px=pac.x*CW+CW/2, py=pac.y*RH+RH/2;
    const R=CW*0.45;
    const mouth=0.1+0.25*Math.abs(Math.sin(pac.mouth));
    const angle=pac.dx===1?0:pac.dx===-1?Math.PI:pac.dy===1?Math.PI/2:-Math.PI/2;
    ctx.fillStyle='#ffff00';
    ctx.shadowBlur=6; ctx.shadowColor='#ffff0066';
    ctx.beginPath();
    ctx.moveTo(px,py);
    ctx.arc(px,py,R,angle+mouth,angle+Math.PI*2-mouth);
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur=0;

    // Score
    ctx.fillStyle='#00a82b88'; ctx.font='6px "Press Start 2P"';
    ctx.fillText(`${score}`,4,canvas.height-4);

    // Scanlines
    ctx.fillStyle='rgba(0,0,0,0.12)';
    for(let y=0;y<canvas.height;y+=4) ctx.fillRect(0,y,canvas.width,2);
  }

  function loop() {
    tick++;
    pac.mouth+=0.2;
    if(pac.powered>0) pac.powered--;

    if(tick%8===0) movePac();
    if(tick%14===0) ghosts.forEach(moveGhost);

    // Steer pac toward dots periodically
    if(tick%24===0) {
      const dirs=[{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}]
        .filter(d=>!isWall((pac.x+d.x+MCOLS)%MCOLS,(pac.y+d.y+MROWS)%MROWS));
      if(dirs.length){ const d=dirs[Math.floor(Math.random()*dirs.length)]; pac.dx=d.x; pac.dy=d.y; }
    }

    draw();
    requestAnimationFrame(loop);
  }
  loop();
}


/* ═══════════════════════════════════════════════
   SPACE INVADERS MINI-GAME
   Real waves, real shooting, invaders fire back
   ═══════════════════════════════════════════════ */
function initSpacePreview() {
  const canvas = document.getElementById('canvas-space');
  const parent = document.getElementById('preview-space');
  canvas.width  = parent.offsetWidth;
  canvas.height = parent.offsetHeight;
  const ctx = canvas.getContext('2d');

  const ROWS_INV=4, COLS_INV=9;
  const ISX=(canvas.width-20)/COLS_INV;
  const ISY=16;

  const stars=Array.from({length:35},()=>({x:Math.random()*canvas.width,y:Math.random()*canvas.height,s:Math.random()*1.5+0.3,b:Math.random()}));

  let invaders,invDir,playerX,playerDir,bullets,invBullets,explosions,score,wave,tick;

  function init() {
    invaders=[];
    for(let r=0;r<ROWS_INV;r++) for(let c=0;c<COLS_INV;c++)
      invaders.push({x:10+c*ISX+ISX/2,y:16+r*ISY,alive:true,row:r});
    invDir=1; playerX=canvas.width/2; playerDir=1;
    bullets=[]; invBullets=[]; explosions=[]; score=0; wave=1; tick=0;
  }

  function drawInvader(x,y,row,t) {
    const a=Math.floor(t/18)%2;
    const colors=['#ff3c3c','#ffb800','#00ff41','#cc44ff'];
    ctx.fillStyle=colors[row];
    ctx.shadowBlur=3; ctx.shadowColor=ctx.fillStyle;
    if(row===0){ // small crab top row
      ctx.fillRect(x-1,y-5,2,2);ctx.fillRect(x-4,y-3,8,2);ctx.fillRect(x-5,y-1,10,5);
      if(a===0){ctx.fillRect(x-7,y+2,3,2);ctx.fillRect(x+4,y+2,3,2);}
      else{ctx.fillRect(x-8,y+1,3,2);ctx.fillRect(x+5,y+1,3,2);}
    } else if(row===1){ // octopus
      ctx.fillRect(x-3,y-5,6,2);ctx.fillRect(x-5,y-3,10,6);
      if(a===0){ctx.fillRect(x-7,y+1,3,2);ctx.fillRect(x+4,y+1,3,2);ctx.fillRect(x-2,y+3,2,3);ctx.fillRect(x,y+3,2,3);}
      else{ctx.fillRect(x-8,y+2,3,2);ctx.fillRect(x+5,y+2,3,2);ctx.fillRect(x-3,y+3,2,3);ctx.fillRect(x+1,y+3,2,3);}
    } else if(row===2){ // squid
      ctx.fillRect(x-2,y-6,4,2);ctx.fillRect(x-4,y-4,8,2);ctx.fillRect(x-5,y-2,10,6);
      if(a===0){ctx.fillRect(x-7,y+3,2,2);ctx.fillRect(x-3,y+3,2,3);ctx.fillRect(x+1,y+3,2,3);ctx.fillRect(x+5,y+3,2,2);}
      else{ctx.fillRect(x-8,y+2,2,2);ctx.fillRect(x-4,y+4,2,3);ctx.fillRect(x+2,y+4,2,3);ctx.fillRect(x+6,y+2,2,2);}
    } else { // spider bottom row
      ctx.fillRect(x-4,y-4,8,8);ctx.fillRect(x-6,y-2,2,4);ctx.fillRect(x+4,y-2,2,4);
      if(a===0){ctx.fillRect(x-8,y-3,2,2);ctx.fillRect(x+6,y-3,2,2);ctx.fillRect(x-8,y+1,2,2);ctx.fillRect(x+6,y+1,2,2);}
      else{ctx.fillRect(x-9,y-2,2,2);ctx.fillRect(x+7,y-2,2,2);ctx.fillRect(x-9,y+2,2,2);ctx.fillRect(x+7,y+2,2,2);}
    }
    ctx.shadowBlur=0;
  }

  function draw() {
    ctx.fillStyle='#010408'; ctx.fillRect(0,0,canvas.width,canvas.height);

    // Stars
    stars.forEach(s=>{
      const b=0.3+0.7*Math.abs(Math.sin(tick*0.02+s.b*10));
      ctx.fillStyle=`rgba(200,220,255,${b*0.7})`;
      ctx.fillRect(s.x,s.y,s.s,s.s);
    });

    // Ground line
    ctx.strokeStyle='#00ff4133'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(0,canvas.height-10);ctx.lineTo(canvas.width,canvas.height-10);ctx.stroke();

    // Invaders
    invaders.forEach(inv=>{ if(inv.alive) drawInvader(inv.x,inv.y,inv.row,tick); });

    // Player ship
    const py=canvas.height-14;
    ctx.fillStyle='#00ff41'; ctx.shadowBlur=8; ctx.shadowColor='#00ff41';
    ctx.fillRect(playerX-10,py,20,6);
    ctx.fillRect(playerX-7,py-3,14,3);
    ctx.fillRect(playerX-2,py-6,4,3);
    ctx.fillRect(playerX-1,py-8,2,2);
    ctx.shadowBlur=0;

    // Bullets
    bullets.forEach(b=>{
      ctx.fillStyle='#00ff41'; ctx.shadowBlur=5; ctx.shadowColor='#00ff41';
      ctx.fillRect(b.x-1,b.y,2,8);
      ctx.shadowBlur=0;
    });

    // Invader bullets
    invBullets.forEach(b=>{
      ctx.fillStyle='#ff3c3c';
      ctx.fillRect(b.x-1,b.y,2,5);
      // Zigzag effect
      ctx.fillRect(b.x+1,b.y+3,2,5);
    });

    // Explosions
    explosions.forEach(e=>{
      ctx.globalAlpha=e.life/20;
      ctx.fillStyle='#ffb800';
      ctx.font=`${e.size}px sans-serif`;
      ctx.textAlign='center';
      ctx.fillText('*',e.x,e.y);
      ctx.textAlign='left';
      ctx.globalAlpha=1;
    });

    // HUD
    ctx.fillStyle='#00a82b88'; ctx.font='6px "Press Start 2P"';
    ctx.fillText(`${score}`,4,canvas.height-13);
    ctx.fillStyle='#ffb80066';
    ctx.fillText(`W${wave}`,canvas.width-24,canvas.height-13);

    // Scanlines
    ctx.fillStyle='rgba(0,0,0,0.12)';
    for(let y=0;y<canvas.height;y+=4) ctx.fillRect(0,y,canvas.width,2);
  }

  init();

  function loop() {
    tick++;

    // March invaders
    if(tick%3===0){
      invaders.forEach(inv=>inv.x+=invDir*0.6);
      const alive=invaders.filter(i=>i.alive);
      if(alive.length){
        const maxX=Math.max(...alive.map(i=>i.x));
        const minX=Math.min(...alive.map(i=>i.x));
        if(maxX>canvas.width-12||minX<12){
          invDir*=-1;
          invaders.forEach(i=>i.y+=4);
        }
      }
    }

    // Player tracks nearest invader smoothly
    if(tick%2===0){
      const alive=invaders.filter(i=>i.alive);
      if(alive.length){
        const target=alive.reduce((a,b)=>Math.abs(a.x-playerX)<Math.abs(b.x-playerX)?a:b);
        playerX+=(target.x-playerX)*0.04;
        playerX=Math.max(14,Math.min(canvas.width-14,playerX));
      }
    }

    // Player fires
    if(tick%28===0) bullets.push({x:playerX,y:canvas.height-22});

    // Invader fires randomly
    if(tick%50===0){
      const alive=invaders.filter(i=>i.alive);
      if(alive.length){
        const s=alive[Math.floor(Math.random()*alive.length)];
        invBullets.push({x:s.x,y:s.y+8});
      }
    }

    // Move projectiles
    bullets.forEach(b=>b.y-=5);
    bullets=bullets.filter(b=>b.y>0);
    invBullets.forEach(b=>b.y+=3);
    invBullets=invBullets.filter(b=>b.y<canvas.height);

    // Bullet vs invader collision
    bullets.forEach(b=>{
      invaders.forEach(inv=>{
        if(inv.alive&&Math.abs(b.x-inv.x)<9&&Math.abs(b.y-inv.y)<9){
          inv.alive=false; b.y=-1; score+=10;
          explosions.push({x:inv.x,y:inv.y,life:20,size:14});
        }
      });
    });

    // Update explosions
    explosions.forEach(e=>e.life--);
    explosions=explosions.filter(e=>e.life>0);

    // Next wave
    if(invaders.every(i=>!i.alive)){
      wave++;
      invaders.forEach((inv,idx)=>{
        inv.alive=true;
        inv.x=10+(idx%COLS_INV)*ISX+ISX/2;
        inv.y=16+Math.floor(idx/COLS_INV)*ISY;
      });
    }

    draw();
    requestAnimationFrame(loop);
  }
  loop();
}