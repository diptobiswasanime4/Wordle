// ---- Config ----
const API_BASE = "http://3.84.101.107:3000";
const WORD_LENGTH = 5; // guesses/feedback are 5 letters
const NUM_ROWS = 6;
const NUM_COLS = 6; // grid spec: 5 rows x 6 cols (6th column unused, reserved/blank)

// ---- State ----
let currentRow = 0;
let currentGuess = "";
let gameOver = false;

const grid = document.getElementById("grid");
const statusEl = document.getElementById("status");
const keyboardEl = document.getElementById("keyboard");
const newGameBtn = document.getElementById("newGameBtn");

let validWords = new Set();

async function loadWords() {
  try {
    const res = await fetch("words.csv");
    const csv = await res.text();

    const lines = csv.trim().split(/\r?\n/);

    // Find the "word" column
    const headers = lines[0].split(",");
    const wordIndex = headers.findIndex(
      (h) => h.trim().toLowerCase() === "word",
    );

    if (wordIndex === -1) {
      throw new Error("No 'word' column found.");
    }

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",");
      const word = cols[wordIndex]?.trim().toLowerCase();

      if (word && word.length === WORD_LENGTH) {
        validWords.add(word);
      }
    }

    console.log(`Loaded ${validWords.size} valid words.`);
  } catch (err) {
    console.error("Failed to load words.csv", err);
    setStatus("Could not load dictionary.");
  }
}

// ---- Build grid ----
function buildGrid() {
  grid.innerHTML = "";
  for (let r = 0; r < NUM_ROWS; r++) {
    const row = document.createElement("div");
    row.className = "row";
    row.id = "row-" + r;
    for (let c = 0; c < NUM_COLS; c++) {
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.id = `cell-${r}-${c}`;
      if (c >= WORD_LENGTH) cell.classList.add("disabled"); // 6th col not used by 5-letter words
      row.appendChild(cell);
    }
    grid.appendChild(row);
  }
}

// ---- Build keyboard ----
const KB_ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ENTERZXCVBNM⌫"];
function buildKeyboard() {
  keyboardEl.innerHTML = "";
  const layout = [
    "QWERTYUIOP".split(""),
    "ASDFGHJKL".split(""),
    ["ENTER", ..."ZXCVBNM".split(""), "⌫"],
  ];
  layout.forEach((rowKeys) => {
    const rowEl = document.createElement("div");
    rowEl.className = "kb-row";
    rowKeys.forEach((k) => {
      const btn = document.createElement("button");
      btn.className = "key" + (k === "ENTER" || k === "⌫" ? " wide" : "");
      btn.textContent = k;
      btn.id = "key-" + k;
      btn.addEventListener("click", () =>
        handleKey(k === "⌫" ? "BACKSPACE" : k),
      );
      rowEl.appendChild(btn);
    });
    keyboardEl.appendChild(rowEl);
  });
}

// ---- Input handling ----
function handleKey(key) {
  if (gameOver) return;

  if (key === "ENTER") {
    submitGuess();
    return;
  }
  if (key === "BACKSPACE") {
    if (currentGuess.length > 0) {
      currentGuess = currentGuess.slice(0, -1);
      renderCurrentRow();
    }
    return;
  }
  if (/^[A-Z]$/.test(key) && currentGuess.length < WORD_LENGTH) {
    currentGuess += key;
    renderCurrentRow();
  }
}

function renderCurrentRow() {
  for (let c = 0; c < WORD_LENGTH; c++) {
    const cell = document.getElementById(`cell-${currentRow}-${c}`);
    cell.textContent = currentGuess[c] || "";
    cell.classList.toggle("filled", !!currentGuess[c]);
  }
}

function setStatus(msg) {
  statusEl.textContent = msg;
}

// ---- API call ----
// Expected backend contract (see server.js):
// POST /api/guess { guess: "crane" } -> { result: "RRGYR", solved: false, attempts: 2 }
async function submitGuess() {
  if (currentGuess.length !== WORD_LENGTH) {
    setStatus(`Word must be ${WORD_LENGTH} letters`);
    return;
  }

  setStatus("Checking...");

  if (!validWords.has(currentGuess.toLowerCase())) {
    setStatus("Not a valid word");
    return;
  }
  try {
    const res = await fetch(`${API_BASE}/api/guess`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guess: currentGuess.toLowerCase() }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setStatus(err.error || "Server error. Is the API running on :3000?");
      return;
    }

    const data = await res.json();
    paintRow(currentRow, data.result);
    updateKeyboardColors(currentGuess, data.result);

    if (data.result === "GGGGG") {
      setStatus("You got it! 🎉");
      gameOver = true;
      return;
    }

    currentRow++;
    currentGuess = "";

    if (currentRow >= NUM_ROWS) {
      setStatus(
        data.answer
          ? `Out of guesses. Word was: ${data.answer.toUpperCase()}`
          : "Out of guesses.",
      );
      gameOver = true;
    } else {
      setStatus("Type a 5 letter word and press Enter");
    }
  } catch (e) {
    setStatus("Could not reach API at " + API_BASE);
  }
}

function paintRow(row, result) {
  for (let c = 0; c < WORD_LENGTH; c++) {
    const cell = document.getElementById(`cell-${row}-${c}`);
    const mark = result[c]; // 'R' | 'G' | 'Y'
    cell.classList.remove("R", "G", "Y");
    cell.classList.add(mark);
  }
}

function updateKeyboardColors(guess, result) {
  // priority: G > Y > R  (don't downgrade a key that's already green)
  const priority = { R: 1, Y: 2, G: 3 };
  for (let i = 0; i < guess.length; i++) {
    const letter = guess[i].toUpperCase();
    const mark = result[i];
    const btn = document.getElementById("key-" + letter);
    if (!btn) continue;
    const current = ["R", "G", "Y"].find((m) => btn.classList.contains(m));
    if (!current || priority[mark] > priority[current]) {
      btn.classList.remove("R", "G", "Y");
      btn.classList.add(mark);
    }
  }
}

// ---- New game ----
async function newGame() {
  gameOver = false;
  currentRow = 0;
  currentGuess = "";
  buildGrid();
  setStatus("Type a 5 letter word and press Enter");
  try {
    await fetch(`${API_BASE}/api/new-game`, { method: "POST" });
  } catch (e) {
    setStatus(
      "Could not reach API at " +
        API_BASE +
        " (new game not started on server)",
    );
  }
}

newGameBtn.addEventListener("click", newGame);

// ---- Physical keyboard support ----
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleKey("ENTER");
  else if (e.key === "Backspace") handleKey("BACKSPACE");
  else if (/^[a-zA-Z]$/.test(e.key)) handleKey(e.key.toUpperCase());
});

// ---- Init ----
buildGrid();
buildKeyboard();
newGame();
loadWords();
