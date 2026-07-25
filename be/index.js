//

// server.js
// Wordle backend API - Express.js
//
// Endpoints:
//   POST /api/new-game
//     -> picks a new random 5-letter word from words.csv, resets attempt count
//     <- { message: "New game started" }
//
//   POST /api/guess   body: { guess: "crane" }
//     -> compares guess against the current answer
//     <- { result: "RRGYR", solved: false, attempts: 2 }
//        result: string, one char per letter -> 'G' right letter+place,
//                 'Y' right letter wrong place, 'R' letter not in word
//        On the final wrong attempt (attempts === MAX_ATTEMPTS) the response
//        also includes `answer` so the frontend can reveal the word.
//
// Run with: npm install express cors  &&  node server.js

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const SECRET_KEY = "my-super-secret-key"; // keep this private

const app = express();
const PORT = process.env.PORT || 3000;
const WORD_LENGTH = 5;
const MAX_ATTEMPTS = 5;

app.use(cors());
app.use(express.json());

function pickWordForToday() {
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const hash = crypto
    .createHash("sha256")
    .update(today + SECRET_KEY)
    .digest("hex");

  // Convert first 8 hex digits into an integer
  const value = parseInt(hash.substring(0, 8), 16);

  return WORDS[value % WORDS.length];
}

// ---- Load word list from words.csv (column: word) ----
function loadWords() {
  const csvPath = path.join(__dirname, "words.csv");
  const raw = fs.readFileSync(csvPath, "utf-8");
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // first line is the header ("word"), skip it
  const [header, ...rows] = lines;

  return rows
    .map((line) => line.split(",")[0].trim().toLowerCase())
    .filter((w) => w.length === WORD_LENGTH);
}

const WORDS = loadWords();
if (WORDS.length === 0) {
  throw new Error("No valid 5-letter words found in words.csv");
}

// ---- Game state (single game, in-memory) ----
let state = {
  answer: pickWordForToday(),
  attempts: 0,
};

function pickRandomWord() {
  return WORDS[Math.floor(Math.random() * WORDS.length)];
}

// ---- Core Wordle scoring logic ----
// Handles duplicate letters the standard Wordle way:
// 1st pass marks exact matches (G) and removes them from the letter pool.
// 2nd pass marks present-but-wrong-position (Y) using what's left in the pool,
// anything left over is 'R'.
function scoreGuess(guess, answer) {
  const result = new Array(WORD_LENGTH).fill("R");
  const answerLetters = answer.split("");
  const pool = {};

  // pass 1: exact matches
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (guess[i] === answerLetters[i]) {
      result[i] = "G";
      answerLetters[i] = null; // consumed
    }
  }

  // build remaining letter pool (counts) from unconsumed answer letters
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (answerLetters[i] !== null) {
      pool[answerLetters[i]] = (pool[answerLetters[i]] || 0) + 1;
    }
  }

  // pass 2: right letter, wrong place
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (result[i] === "G") continue;
    const letter = guess[i];
    if (pool[letter] > 0) {
      result[i] = "Y";
      pool[letter]--;
    }
  }

  return result.join("");
}

app.get("/", (req, res) => {
  res.send("API Base");
});

app.get("/api/health-check", (req, res) => {
  res.send("API health is ok");
});

// ---- Routes ----
app.post("/api/new-game", (req, res) => {
  state.answer = pickWordForToday();
  state.attempts = 0;
  res.json({ message: "New game started" });
});

app.post("/api/guess", (req, res) => {
  const { guess } = req.body;

  if (!guess || typeof guess !== "string" || guess.length !== WORD_LENGTH) {
    return res
      .status(400)
      .json({ error: `Guess must be a ${WORD_LENGTH}-letter word` });
  }

  const normalizedGuess = guess.toLowerCase();
  state.attempts++;

  const result = scoreGuess(normalizedGuess, state.answer);
  const solved = result === "G".repeat(WORD_LENGTH);

  const response = {
    result,
    solved,
    attempts: state.attempts,
  };

  if (solved || state.attempts >= MAX_ATTEMPTS) {
    response.answer = state.answer;
  }

  res.json(response);
});

app.listen(PORT, () => {
  console.log(`API running on Port ${PORT}`);
  console.log(`Loaded ${WORDS.length} words from words.csv`);
});
