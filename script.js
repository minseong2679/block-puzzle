const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const boardCanvas = document.getElementById("board");
const ctx = boardCanvas.getContext("2d");
const nextCtx = document.getElementById("next").getContext("2d");
const holdCtx = document.getElementById("hold").getContext("2d");

const scoreEl = document.getElementById("score");
const linesEl = document.getElementById("lines");
const levelEl = document.getElementById("level");
const bestEl = document.getElementById("best");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayText = document.getElementById("overlay-text");
const startBtn = document.getElementById("start-btn");

const COLORS = {
  I: "#3ad6e8",
  O: "#f5d142",
  T: "#b05cf0",
  S: "#4fdc6c",
  Z: "#f0566a",
  J: "#4f7cf0",
  L: "#f59a3a",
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

let grid, current, nextQueue, holdType, canHold;
let score, lines, level, dropInterval, dropCounter, lastTime;
let running = false, paused = false, gameOver = false;
let best = 0;
try { best = Number(localStorage.getItem("blockpuzzle-best")) || 0; } catch {}
bestEl.textContent = best;

/* ---------- 유틸 ---------- */
function emptyGrid() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

let bag = [];
function randomType() {
  if (bag.length === 0) {
    bag = Object.keys(SHAPES);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
  }
  return bag.pop();
}

function createPiece(type) {
  const matrix = SHAPES[type].map(r => [...r]);
  return {
    type,
    matrix,
    x: Math.floor((COLS - matrix[0].length) / 2),
    y: type === "I" ? -1 : 0,
  };
}

function rotateMatrix(m, dir) {
  const n = m.length;
  const res = Array.from({ length: n }, () => Array(n).fill(0));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (dir > 0) res[x][n - 1 - y] = m[y][x];
      else res[n - 1 - x][y] = m[y][x];
  return res;
}

function collides(piece, offX = 0, offY = 0, matrix = piece.matrix) {
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      if (!matrix[y][x]) continue;
      const nx = piece.x + x + offX;
      const ny = piece.y + y + offY;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && grid[ny][nx]) return true;
    }
  }
  return false;
}

/* ---------- 게임 로직 ---------- */
function reset() {
  grid = emptyGrid();
  bag = [];
  nextQueue = [randomType(), randomType(), randomType()];
  holdType = null;
  canHold = true;
  score = 0; lines = 0; level = 1;
  dropInterval = 1000;
  dropCounter = 0;
  lastTime = 0;
  gameOver = false;
  paused = false;
  spawn();
  updateStats();
}

function spawn(type) {
  current = createPiece(type || nextQueue.shift());
  if (!type) nextQueue.push(randomType());
  if (collides(current)) endGame();
}

function move(dir) {
  if (!collides(current, dir, 0)) current.x += dir;
}

function rotate(dir) {
  if (current.type === "O") return;
  const rotated = rotateMatrix(current.matrix, dir);
  // 간단한 벽 차기(wall kick)
  const kicks = [0, -1, 1, -2, 2];
  for (const k of kicks) {
    if (!collides(current, k, 0, rotated)) {
      current.matrix = rotated;
      current.x += k;
      return;
    }
  }
  if (!collides(current, 0, -1, rotated)) {
    current.matrix = rotated;
    current.y -= 1;
  }
}

function softDrop() {
  if (!collides(current, 0, 1)) {
    current.y++;
    score += 1;
    updateStats();
  } else {
    lock();
  }
  dropCounter = 0;
}

function hardDrop() {
  let d = 0;
  while (!collides(current, 0, 1)) { current.y++; d++; }
  score += d * 2;
  lock();
  dropCounter = 0;
}

function hold() {
  if (!canHold) return;
  const t = current.type;
  if (holdType) spawn(holdType);
  else spawn();
  holdType = t;
  canHold = false;
}

function lock() {
  for (let y = 0; y < current.matrix.length; y++) {
    for (let x = 0; x < current.matrix[y].length; x++) {
      if (!current.matrix[y][x]) continue;
      const gy = current.y + y;
      if (gy < 0) { endGame(); return; }
      grid[gy][current.x + x] = current.type;
    }
  }
  clearLines();
  canHold = true;
  spawn();
}

function clearLines() {
  let cleared = 0;
  for (let y = ROWS - 1; y >= 0; y--) {
    if (grid[y].every(c => c)) {
      grid.splice(y, 1);
      grid.unshift(Array(COLS).fill(null));
      cleared++;
      y++;
    }
  }
  if (cleared) {
    score += LINE_SCORES[cleared] * level;
    lines += cleared;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(80, 1000 - (level - 1) * 90);
  }
  updateStats();
}

function ghostY() {
  let d = 0;
  while (!collides(current, 0, d + 1)) d++;
  return current.y + d;
}

function updateStats() {
  scoreEl.textContent = score;
  linesEl.textContent = lines;
  levelEl.textContent = level;
  if (score > best) {
    best = score;
    bestEl.textContent = best;
    try { localStorage.setItem("blockpuzzle-best", best); } catch {}
  }
}

function endGame() {
  gameOver = true;
  running = false;
  showOverlay("게임 오버", `점수: ${score}  ·  Enter로 다시 시작`, "다시 시작");
}

/* ---------- 그리기 ---------- */
function drawCell(c, x, y, color, size = BLOCK, alpha = 1) {
  c.globalAlpha = alpha;
  c.fillStyle = color;
  c.fillRect(x * size, y * size, size, size);
  c.fillStyle = "rgba(255,255,255,0.25)";
  c.fillRect(x * size, y * size, size, size * 0.18);
  c.fillStyle = "rgba(0,0,0,0.25)";
  c.fillRect(x * size, y * size + size * 0.82, size, size * 0.18);
  c.strokeStyle = "rgba(0,0,0,0.5)";
  c.lineWidth = 1;
  c.strokeRect(x * size + 0.5, y * size + 0.5, size - 1, size - 1);
  c.globalAlpha = 1;
}

function drawGridLines() {
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  ctx.lineWidth = 1;
  for (let x = 1; x < COLS; x++) {
    ctx.beginPath();
    ctx.moveTo(x * BLOCK + 0.5, 0);
    ctx.lineTo(x * BLOCK + 0.5, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let y = 1; y < ROWS; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * BLOCK + 0.5);
    ctx.lineTo(COLS * BLOCK, y * BLOCK + 0.5);
    ctx.stroke();
  }
}

function drawPiece(c, piece, offY = 0, alpha = 1, ghost = false) {
  piece.matrix.forEach((row, y) =>
    row.forEach((v, x) => {
      if (!v) return;
      const py = piece.y + y + offY;
      if (py < 0) return;
      if (ghost) {
        c.strokeStyle = COLORS[piece.type];
        c.globalAlpha = 0.5;
        c.lineWidth = 2;
        c.strokeRect((piece.x + x) * BLOCK + 2, py * BLOCK + 2, BLOCK - 4, BLOCK - 4);
        c.globalAlpha = 1;
      } else {
        drawCell(c, piece.x + x, py, COLORS[piece.type], BLOCK, alpha);
      }
    })
  );
}

function drawMini(c, type) {
  c.clearRect(0, 0, 120, 120);
  if (!type) return;
  const m = SHAPES[type];
  const size = 24;
  // 실제 블록 영역 계산해서 가운데 정렬
  let minX = 9, maxX = -1, minY = 9, maxY = -1;
  m.forEach((r, y) => r.forEach((v, x) => {
    if (v) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  }));
  const w = (maxX - minX + 1) * size;
  const h = (maxY - minY + 1) * size;
  const ox = (120 - w) / 2;
  const oy = (120 - h) / 2;
  c.save();
  c.translate(ox, oy);
  m.forEach((r, y) => r.forEach((v, x) => {
    if (v) drawCell(c, x - minX, y - minY, COLORS[type], size, type === holdType && !canHold && c === holdCtx ? 0.4 : 1);
  }));
  c.restore();
}

function draw() {
  ctx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
  drawGridLines();
  grid.forEach((row, y) => row.forEach((t, x) => { if (t) drawCell(ctx, x, y, COLORS[t]); }));
  if (!gameOver) {
    drawPiece(ctx, current, ghostY() - current.y, 1, true);
    drawPiece(ctx, current);
  }
  drawMini(nextCtx, nextQueue[0]);
  drawMini(holdCtx, holdType);
}

/* ---------- 루프 ---------- */
function update(time = 0) {
  if (!running) return;
  const delta = time - lastTime;
  lastTime = time;
  if (!paused) {
    dropCounter += delta;
    if (dropCounter > dropInterval) {
      if (!collides(current, 0, 1)) current.y++;
      else lock();
      dropCounter = 0;
    }
  }
  draw();
  requestAnimationFrame(update);
}

function start() {
  reset();
  running = true;
  hideOverlay();
  requestAnimationFrame(t => { lastTime = t; update(t); });
}

function togglePause() {
  if (!running) return;
  paused = !paused;
  if (paused) showOverlay("일시정지", "P 키를 눌러 계속", "계속");
  else hideOverlay();
}

function showOverlay(title, text, btn) {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  startBtn.textContent = btn;
  overlay.classList.remove("hidden");
}
function hideOverlay() { overlay.classList.add("hidden"); }

/* ---------- 입력 ---------- */
function act(a) {
  if (!running || paused) return;
  switch (a) {
    case "left": move(-1); break;
    case "right": move(1); break;
    case "down": softDrop(); break;
    case "rotate": rotate(1); break;
    case "rotateCCW": rotate(-1); break;
    case "drop": hardDrop(); break;
    case "hold": hold(); break;
  }
  if (running) draw();
}

document.addEventListener("keydown", e => {
  if (e.key === "Enter" && !running) { start(); return; }
  if (e.key === "p" || e.key === "P") { togglePause(); return; }
  const map = {
    ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down",
    ArrowUp: "rotate", x: "rotate", X: "rotate",
    z: "rotateCCW", Z: "rotateCCW",
    " ": "drop", c: "hold", C: "hold", Shift: "hold",
  };
  if (map[e.key]) {
    e.preventDefault();
    act(map[e.key]);
  }
});

startBtn.addEventListener("click", () => {
  if (running && paused) togglePause();
  else start();
});

document.querySelectorAll(".touch button").forEach(b =>
  b.addEventListener("click", () => act(b.dataset.act))
);

// 초기 화면
grid = emptyGrid();
nextQueue = [];
holdType = null;
gameOver = true;
draw();
