(() => {
  const COLS = 10;
  const ROWS = 20;
  const SIZE = 30;

  const COLORS = {
    I: "#3fd4e8", O: "#f5d142", T: "#b05cf0",
    S: "#5cdb6a", Z: "#f0565c", J: "#4a7cf5", L: "#f59a3a",
  };

  const SHAPES = {
    I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
    O: [[1,1],[1,1]],
    T: [[0,1,0],[1,1,1],[0,0,0]],
    S: [[0,1,1],[1,1,0],[0,0,0]],
    Z: [[1,1,0],[0,1,1],[0,0,0]],
    J: [[1,0,0],[1,1,1],[0,0,0]],
    L: [[0,0,1],[1,1,1],[0,0,0]],
  };

  const LINE_SCORES = [0, 100, 300, 500, 800];

  const boardCanvas = document.getElementById("board");
  const ctx = boardCanvas.getContext("2d");
  const nextCtx = document.getElementById("next").getContext("2d");
  const holdCtx = document.getElementById("hold").getContext("2d");
  const overlay = document.getElementById("overlay");
  const overlayMsg = document.getElementById("overlay-msg");
  const startBtn = document.getElementById("start-btn");
  const scoreEl = document.getElementById("score");
  const linesEl = document.getElementById("lines");
  const levelEl = document.getElementById("level");
  const bestEl = document.getElementById("best");

  let best = 0;
  try { best = Number(localStorage.getItem("blockPuzzleBest")) || 0; } catch {}
  bestEl.textContent = best;

  let board, piece, queue, holdType, canHold;
  let score, lines, level;
  let dropTimer, lastTime, state = "idle"; // idle | playing | paused | over
  let lockTimer = 0, lockMoves = 0;
  let clearingRows = [], clearAnim = 0;

  // ---------- helpers ----------
  const emptyBoard = () => Array.from({ length: ROWS }, () => Array(COLS).fill(null));

  function bag() {
    const types = Object.keys(SHAPES);
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [types[i], types[j]] = [types[j], types[i]];
    }
    return types;
  }

  function refillQueue() {
    while (queue.length < 7) queue.push(...bag());
  }

  function makePiece(type) {
    const shape = SHAPES[type].map(r => [...r]);
    return {
      type,
      shape,
      x: Math.floor((COLS - shape[0].length) / 2),
      y: type === "I" ? -1 : 0,
    };
  }

  function collides(shape, x, y) {
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const nx = x + c, ny = y + r;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && board[ny][nx]) return true;
      }
    }
    return false;
  }

  function rotate(shape, dir) {
    const n = shape.length;
    const res = Array.from({ length: n }, () => Array(n).fill(0));
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        if (dir > 0) res[c][n - 1 - r] = shape[r][c];
        else res[n - 1 - c][r] = shape[r][c];
    return res;
  }

  function dropInterval() {
    return Math.max(50, 1000 * Math.pow(0.85, level - 1));
  }

  // ---------- game flow ----------
  function start() {
    board = emptyBoard();
    queue = [];
    refillQueue();
    holdType = null;
    canHold = true;
    score = 0; lines = 0; level = 1;
    clearingRows = [];
    updateStats();
    spawn();
    state = "playing";
    overlay.classList.add("hidden");
    dropTimer = 0;
    lastTime = performance.now();
  }

  function spawn(type) {
    piece = makePiece(type || queue.shift());
    refillQueue();
    lockTimer = 0; lockMoves = 0;
    if (collides(piece.shape, piece.x, piece.y)) gameOver();
  }

  function gameOver() {
    state = "over";
    if (score > best) {
      best = score;
      try { localStorage.setItem("blockPuzzleBest", best); } catch {}
      bestEl.textContent = best;
    }
    showOverlay("게임 오버", `점수: ${score}\n다시 하려면 Enter`, "다시 시작");
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      showOverlay("일시정지", "P 또는 Esc로 계속", "계속");
    } else if (state === "paused") {
      state = "playing";
      overlay.classList.add("hidden");
      lastTime = performance.now();
    }
  }

  function showOverlay(title, msg, btn) {
    overlay.querySelector("h1").textContent = title;
    overlayMsg.textContent = msg;
    startBtn.textContent = btn;
    overlay.classList.remove("hidden");
  }

  function move(dx) {
    if (!collides(piece.shape, piece.x + dx, piece.y)) {
      piece.x += dx;
      resetLock();
      return true;
    }
    return false;
  }

  function tryRotate(dir) {
    if (piece.type === "O") return;
    const rotated = rotate(piece.shape, dir);
    const kicks = [[0,0],[-1,0],[1,0],[0,-1],[-2,0],[2,0],[-1,-1],[1,-1]];
    for (const [kx, ky] of kicks) {
      if (!collides(rotated, piece.x + kx, piece.y + ky)) {
        piece.shape = rotated;
        piece.x += kx;
        piece.y += ky;
        resetLock();
        return;
      }
    }
  }

  function resetLock() {
    if (onGround() && lockMoves < 15) {
      lockTimer = 0;
      lockMoves++;
    }
  }

  const onGround = () => collides(piece.shape, piece.x, piece.y + 1);

  function softDrop() {
    if (!onGround()) {
      piece.y++;
      score += 1;
      dropTimer = 0;
      updateStats();
    }
  }

  function hardDrop() {
    let d = 0;
    while (!collides(piece.shape, piece.x, piece.y + 1)) { piece.y++; d++; }
    score += d * 2;
    lock();
  }

  function hold() {
    if (!canHold) return;
    const current = piece.type;
    if (holdType) spawn(holdType);
    else spawn();
    holdType = current;
    canHold = false;
  }

  function lock() {
    let above = false;
    piece.shape.forEach((row, r) => row.forEach((v, c) => {
      if (!v) return;
      const y = piece.y + r;
      if (y < 0) above = true;
      else board[y][piece.x + c] = piece.type;
    }));
    if (above) { gameOver(); return; }

    const full = [];
    for (let r = 0; r < ROWS; r++) if (board[r].every(Boolean)) full.push(r);

    canHold = true;
    if (full.length) {
      clearingRows = full;
      clearAnim = 0;
      piece = null;
    } else {
      spawn();
    }
    updateStats();
  }

  function finishClear() {
    const n = clearingRows.length;
    board = board.filter((_, r) => !clearingRows.includes(r));
    while (board.length < ROWS) board.unshift(Array(COLS).fill(null));
    clearingRows = [];
    lines += n;
    score += LINE_SCORES[n] * level;
    level = Math.floor(lines / 10) + 1;
    updateStats();
    spawn();
  }

  function updateStats() {
    scoreEl.textContent = score;
    linesEl.textContent = lines;
    levelEl.textContent = level;
  }

  // ---------- rendering ----------
  function drawCell(c, x, y, size, color, alpha = 1) {
    c.globalAlpha = alpha;
    c.fillStyle = color;
    c.fillRect(x + 1, y + 1, size - 2, size - 2);
    c.fillStyle = "rgba(255,255,255,0.25)";
    c.fillRect(x + 1, y + 1, size - 2, 4);
    c.fillStyle = "rgba(0,0,0,0.25)";
    c.fillRect(x + 1, y + size - 5, size - 2, 4);
    c.globalAlpha = 1;
  }

  function drawGrid() {
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 1;
    for (let x = 1; x < COLS; x++) {
      ctx.beginPath(); ctx.moveTo(x * SIZE + 0.5, 0); ctx.lineTo(x * SIZE + 0.5, ROWS * SIZE); ctx.stroke();
    }
    for (let y = 1; y < ROWS; y++) {
      ctx.beginPath(); ctx.moveTo(0, y * SIZE + 0.5); ctx.lineTo(COLS * SIZE, y * SIZE + 0.5); ctx.stroke();
    }
  }

  function ghostY() {
    let y = piece.y;
    while (!collides(piece.shape, piece.x, y + 1)) y++;
    return y;
  }

  function draw() {
    ctx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
    drawGrid();
    if (!board) return;

    board.forEach((row, r) => row.forEach((t, c) => {
      if (!t) return;
      if (clearingRows.includes(r)) {
        const flash = Math.floor(clearAnim / 60) % 2 === 0;
        drawCell(ctx, c * SIZE, r * SIZE, SIZE, flash ? "#ffffff" : COLORS[t]);
      } else {
        drawCell(ctx, c * SIZE, r * SIZE, SIZE, COLORS[t]);
      }
    }));

    if (piece) {
      const gy = ghostY();
      piece.shape.forEach((row, r) => row.forEach((v, c) => {
        if (!v) return;
        if (gy + r >= 0) drawCell(ctx, (piece.x + c) * SIZE, (gy + r) * SIZE, SIZE, COLORS[piece.type], 0.2);
        if (piece.y + r >= 0) drawCell(ctx, (piece.x + c) * SIZE, (piece.y + r) * SIZE, SIZE, COLORS[piece.type]);
      }));
    }

    drawPreview(holdCtx, holdType ? [holdType] : [], canHold ? 1 : 0.35);
    drawPreview(nextCtx, queue ? queue.slice(0, 3) : [], 1);
  }

  function drawPreview(c, types, alpha) {
    const w = c.canvas.width, h = c.canvas.height;
    c.clearRect(0, 0, w, h);
    const s = 20;
    const slotH = types.length > 1 ? h / 3 : h;
    types.forEach((t, i) => {
      const shape = SHAPES[t];
      const cells = [];
      shape.forEach((row, r) => row.forEach((v, col) => v && cells.push([col, r])));
      const minX = Math.min(...cells.map(p => p[0])), maxX = Math.max(...cells.map(p => p[0]));
      const minY = Math.min(...cells.map(p => p[1])), maxY = Math.max(...cells.map(p => p[1]));
      const ox = (w - (maxX - minX + 1) * s) / 2;
      const oy = i * slotH + (slotH - (maxY - minY + 1) * s) / 2;
      cells.forEach(([x, y]) => drawCell(c, ox + (x - minX) * s, oy + (y - minY) * s, s, COLORS[t], alpha));
    });
  }

  // ---------- loop ----------
  function loop(now) {
    const dt = now - (lastTime || now);
    lastTime = now;

    if (state === "playing") {
      if (clearingRows.length) {
        clearAnim += dt;
        if (clearAnim > 300) finishClear();
      } else if (piece) {
        if (onGround()) {
          lockTimer += dt;
          if (lockTimer >= 500) lock();
        } else {
          dropTimer += dt;
          if (dropTimer >= dropInterval()) {
            piece.y++;
            dropTimer = 0;
          }
        }
      }
    }
    draw();
    requestAnimationFrame(loop);
  }

  // ---------- input ----------
  function act(a) {
    if (state !== "playing" || !piece) return;
    switch (a) {
      case "left": move(-1); break;
      case "right": move(1); break;
      case "down": softDrop(); break;
      case "rotate": tryRotate(1); break;
      case "rotateCCW": tryRotate(-1); break;
      case "drop": hardDrop(); break;
      case "hold": hold(); break;
    }
  }

  const KEYMAP = {
    ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down",
    ArrowUp: "rotate", KeyX: "rotate", KeyZ: "rotateCCW",
    Space: "drop", KeyC: "hold", ShiftLeft: "hold", ShiftRight: "hold",
  };

  // DAS (auto-repeat) for left/right/down
  const REPEATABLE = new Set(["left", "right", "down"]);
  const held = {};

  document.addEventListener("keydown", e => {
    if (e.code === "Enter" && (state === "idle" || state === "over")) { start(); return; }
    if (e.code === "KeyP" || e.code === "Escape") { togglePause(); return; }
    const a = KEYMAP[e.code];
    if (!a) return;
    e.preventDefault();
    if (e.repeat) return;
    act(a);
    if (REPEATABLE.has(a)) {
      clearTimeout(held[a]?.t); clearInterval(held[a]?.i);
      held[a] = {};
      held[a].t = setTimeout(() => {
        held[a].i = setInterval(() => act(a), a === "down" ? 40 : 50);
      }, a === "down" ? 0 : 170);
    }
  });

  document.addEventListener("keyup", e => {
    const a = KEYMAP[e.code];
    if (a && held[a]) {
      clearTimeout(held[a].t); clearInterval(held[a].i);
      delete held[a];
    }
  });

  window.addEventListener("blur", () => {
    Object.values(held).forEach(h => { clearTimeout(h.t); clearInterval(h.i); });
    for (const k in held) delete held[k];
    if (state === "playing") togglePause();
  });

  startBtn.addEventListener("click", () => {
    if (state === "paused") togglePause();
    else start();
    startBtn.blur();
  });

  document.querySelectorAll(".touch button").forEach(b => {
    b.addEventListener("pointerdown", e => { e.preventDefault(); act(b.dataset.act); });
  });

  draw();
  requestAnimationFrame(loop);
})();
