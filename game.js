const LEVELS = [
  { gaps: [3,5,7,11,12,13,14,15], gold: [0,2], black: [6,8] },
  { gaps: [0,1,3,5,7,8,11,15], gold: [2,9], black: [10,12] },
  { gaps: [1,2,3,7,10,14,15], gold: [0,5], black: [9,12] },
  { gaps: [1,2,3,11,14,15], gold: [0,8], black: [7,9] }
];

let levelIndex = 0;
let board = [];
let goal = [];
let history = [];
let selected = null;
let hint = null;
let audioContext = null;

const boardElement = document.getElementById("board");
const targetElement = document.getElementById("target");

function makeBoard(level, isGoal = false) {
  const cells = Array.from({ length: 16 }, (_, i) => level.gaps.includes(i) ? "#" : ".");
  level.gold.forEach(i => { cells[i] = isGoal ? "B" : "G"; });
  level.black.forEach(i => { cells[i] = isGoal ? "G" : "B"; });
  return cells;
}

function knightStep(start, end) {
  if (start < 0 || start >= 16 || end < 0 || end >= 16) return false;
  const [r1, c1] = [Math.floor(start / 4), start % 4];
  const [r2, c2] = [Math.floor(end / 4), end % 4];
  return [Math.abs(r1-r2), Math.abs(c1-c2)].sort((a,b) => a-b).join(",") === "1,2";
}

function destinations(cells, start) {
  if (start === null) return [];
  return cells.map((_, end) => end).filter(end =>
    knightStep(start, end) && ["G","B"].includes(cells[start]) && cells[end] === "."
  );
}

function shortestHint(cells, target) {
  if (cells.join("") === target.join("")) return null;
  const queue = [{ cells: cells.slice(), first: null }];
  const seen = new Set([cells.join("")]);
  while (queue.length) {
    const { cells: current, first } = queue.shift();
    for (let start = 0; start < 16; start++) {
      if (!["G","B"].includes(current[start])) continue;
      for (const end of destinations(current, start)) {
        const next = current.slice();
        next[end] = next[start];
        next[start] = ".";
        const key = next.join("");
        if (seen.has(key)) continue;
        const step = first || [start, end];
        if (key === target.join("")) return step;
        seen.add(key);
        queue.push({ cells: next, first: step });
      }
    }
  }
  return null;
}

function resetLevel(index = levelIndex) {
  levelIndex = index;
  board = makeBoard(LEVELS[index]);
  goal = makeBoard(LEVELS[index], true);
  history = [];
  selected = null;
  hint = null;
  render();
}

function tileName(index, piece) {
  const light = (Math.floor(index / 4) + index % 4) % 2 === 0 ? 2 : 1;
  if (piece === ".") return `assets/Square_${light}.png`;
  if (piece === "#") return "";
  return `assets/Knight_${piece === "G" ? 1 : 2}_${light}.png`;
}

function squareName(index) {
  return "ABCD"[index % 4] + (Math.floor(index / 4) + 1);
}

async function getAudioContext() {
  const Constructor = window.AudioContext || window.webkitAudioContext;
  if (!Constructor) {
    console.warn("Web Audio API is not supported by this browser.");
    return null;
  }
  if (!audioContext) audioContext = new Constructor();
  if (audioContext.state === "suspended") await audioContext.resume();
  return audioContext;
}

async function playMoveSound() {
  const context = await getAudioContext();
  if (!context) return;
  const now = context.currentTime;
  const boom = context.createOscillator();
  const gain = context.createGain();
  boom.type = "triangle";
  boom.frequency.setValueAtTime(145, now);
  boom.frequency.exponentialRampToValueAtTime(48, now + .2);
  gain.gain.setValueAtTime(.0001, now);
  gain.gain.exponentialRampToValueAtTime(.08, now + .01);
  gain.gain.exponentialRampToValueAtTime(.0001, now + .22);
  boom.connect(gain); gain.connect(context.destination);
  boom.start(now); boom.stop(now + .23);
}

async function playCompletionSound() {
  const context = await getAudioContext();
  if (!context) return;
  [523.25,659.25,783.99,1046.5].forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + .18 + index * .13;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(.045, start + .02);
    gain.gain.exponentialRampToValueAtTime(.0001, start + .3);
    oscillator.connect(gain); gain.connect(context.destination);
    oscillator.start(start); oscillator.stop(start + .31);
  });
}

function isFinished() {
  return board.every((piece, i) => piece === goal[i]);
}

function renderCell(index, piece, isMini = false) {
  const el = document.createElement(isMini ? "div" : "button");
  el.className = "cell" + (piece === "#" ? " gap" : "");
  el.setAttribute("role", isMini ? "img" : "gridcell");
  if (!isMini) {
    el.type = "button";
    el.disabled = piece === "#" || isFinished();
    el.setAttribute("aria-label", `${squareName(index)} ${{"#":"gap",".":"empty",G:"gold knight",B:"black knight"}[piece]}`);
  }
  if (piece !== "#") {
    const img = document.createElement("img");
    img.src = tileName(index, piece);
    img.alt = "";
    el.append(img);
  }
  if (!isMini && piece !== "#") {
    const coord = document.createElement("span");
    coord.className = "coord";
    coord.textContent = squareName(index);
    el.append(coord);
  }
  if (!isMini) {
    if (selected === index) el.classList.add("selected");
    if (selected !== null && destinations(board, selected).includes(index)) el.classList.add("legal");
    if (hint && hint.includes(index)) el.classList.add("hint");
    el.addEventListener("click", () => handleCell(index));
  }
  return el;
}

function handleCell(index) {
  if (isFinished()) return;
  hint = null;
  if (["G","B"].includes(board[index])) {
    selected = selected === index ? null : index;
  } else if (selected !== null && destinations(board, selected).includes(index)) {
    history.push(board.slice());
    const next = board.slice();
    next[index] = next[selected];
    next[selected] = ".";
    board = next;
    selected = null;
    playMoveSound().catch(error => console.error("Could not play move sound:", error));
    if (isFinished()) {
      playCompletionSound().catch(error => console.error("Could not play completion sound:", error));
    }
  }
  render();
}

function render() {
  boardElement.replaceChildren();
  board.forEach((piece, index) => boardElement.append(renderCell(index, piece)));
  targetElement.replaceChildren();
  goal.forEach((piece, index) => targetElement.append(renderCell(index, piece, true)));

  const finished = isFinished();
  document.getElementById("level-stat").textContent = `${levelIndex + 1} / ${LEVELS.length}`;
  document.getElementById("moves-stat").textContent = history.length;
  document.getElementById("status-stat").textContent = finished ? "Complete" : "Playing";
  document.getElementById("undo").disabled = history.length === 0;
  document.getElementById("next").disabled = !finished;
  document.getElementById("hint").disabled = finished;
  document.getElementById("next").textContent = levelIndex < LEVELS.length - 1 ? "Next level" : "Play again";

  const message = document.getElementById("message");
  message.className = "message";
  if (finished) {
    message.textContent = levelIndex === LEVELS.length - 1
      ? "All four levels complete! You solved Knight Shift."
      : `Level ${levelIndex + 1} complete!`;
    message.classList.add("success");
  } else if (hint) {
    message.textContent = `Hint: move the knight from ${squareName(hint[0])} to ${squareName(hint[1])}.`;
    message.classList.add("hint-message");
  } else if (selected !== null) {
    message.textContent = `${squareName(selected)} selected · Choose a marked destination.`;
  } else {
    message.textContent = "Select a knight to see its legal moves.";
  }
}

document.getElementById("undo").addEventListener("click", () => {
  if (!history.length) return;
  board = history.pop();
  selected = null;
  hint = null;
  render();
});
document.getElementById("restart").addEventListener("click", () => resetLevel());
document.getElementById("hint").addEventListener("click", () => {
  hint = shortestHint(board, goal);
  selected = null;
  render();
});
document.getElementById("next").addEventListener("click", () => {
  if (!isFinished()) return;
  resetLevel((levelIndex + 1) % LEVELS.length);
});

const colorInput = document.getElementById("panel-color");
colorInput.addEventListener("input", () => {
  const color = colorInput.value;
  document.querySelectorAll(".panel").forEach(panel => {
    panel.style.backgroundColor = color;
  });
  const hex = color.slice(1).match(/.{2}/g).map(v => parseInt(v, 16) / 255);
  const luminance = hex.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [.2126,.7152,.0722][i], 0);
  document.querySelectorAll(".panel").forEach(panel => panel.classList.toggle("light-panel", luminance > .45));
});

resetLevel(0);
