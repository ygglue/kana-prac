import { KANA, WORD_LIST } from './data/kana.js';
import { WORD_LIST_OPEN } from './data/words.js';

const state = {
  deck: [],
  currentIndex: 0,
  score: 0,
  results: [],
  baseTime: 5,
  adaptiveFactor: 1.0,
  sessionHistory: [],
  isAnswering: false,
  timerRafId: null,
  timerStart: 0,
  timerDuration: 0,
  timerActive: false,
};

const wordState = {
  words: [],
  currentIndex: 0,
  score: 0,
  results: [],
  isAnswering: false,
};

const selectedChars = new Set();
const kanaIndex = new Map();
let currentMode = 'flashcard';
let activeWordList = [];
const CHOICE_KEYS = ['a', 's', 'd', 'f'];

function charMatchSet(c) {
  if (c === 'ー') return true; // katakana prolongation — not selectable
  return selectedChars.has(c);
}

/* --- Word list loading --- */

function loadWordList() {
  if (WORD_LIST_OPEN && Array.isArray(WORD_LIST_OPEN) && WORD_LIST_OPEN.length > 0) {
    activeWordList = WORD_LIST_OPEN;
    console.log(`Loaded ${activeWordList.length} words from OpenJLPT`);
  } else if (WORD_LIST && Array.isArray(WORD_LIST)) {
    activeWordList = WORD_LIST;
    console.log('Using fallback word list');
  } else {
    activeWordList = [];
    console.warn('No word list available');
  }
}

/* --- Dark Mode --- */

let isDark = localStorage.getItem('kana-dark') === 'true';

function applyTheme() {
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  document.getElementById('themeToggle').textContent = isDark ? '☀️' : '🌙';
}

function toggleTheme() {
  isDark = !isDark;
  localStorage.setItem('kana-dark', isDark);
  applyTheme();
}

/* --- Utility --- */

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const ROW_INDICES = [
  { n: 'あ', s: 0, e: 4 }, { n: 'か', s: 5, e: 9 }, { n: 'さ', s: 10, e: 14 },
  { n: 'た', s: 15, e: 19 }, { n: 'な', s: 20, e: 24 }, { n: 'は', s: 25, e: 29 },
  { n: 'ま', s: 30, e: 34 }, { n: 'や', s: 35, e: 37 }, { n: 'ら', s: 38, e: 42 },
  { n: 'わ', s: 43, e: 45 }, { n: 'が', s: 46, e: 50 }, { n: 'ざ', s: 51, e: 55 },
  { n: 'だ', s: 56, e: 60 }, { n: 'ば', s: 61, e: 65 }, { n: 'ぱ', s: 66, e: 70 },
];

/* --- Character Grid --- */

function getVisibleKana() {
  const type = document.querySelector('input[name="kanaType"]:checked').value;
  if (type === 'hiragana') return KANA.hiragana;
  if (type === 'katakana') return KANA.katakana;
  return [...KANA.hiragana, ...KANA.katakana];
}

function updateCharCount() {
  document.getElementById('charCount').textContent = selectedChars.size + ' selected';
}

function renderCharGrid() {
  const grid = document.getElementById('charGrid');
  grid.innerHTML = '';
  const chars = getVisibleKana();

  chars.forEach(k => {
    const isSelected = selectedChars.has(k.c);
    const label = document.createElement('label');
    label.className = 'char-item' + (isSelected ? ' selected' : '');
    label.innerHTML = `
      <span class="char-char">${k.c}</span>
      <span class="char-reading">${k.r}</span>
      <input type="checkbox" class="char-checkbox" ${isSelected ? 'checked' : ''}>
    `;
    const cb = label.querySelector('.char-checkbox');
    cb.addEventListener('change', () => {
      if (cb.checked) {
        selectedChars.add(k.c);
        label.classList.add('selected');
      } else {
        selectedChars.delete(k.c);
        label.classList.remove('selected');
      }
      updateCharCount();
      renderRowSelector();
      clearNoWordsMsg();
    });
    grid.appendChild(label);
  });

  updateCharCount();
  renderRowSelector();
}

function selectAllVisible() {
  getVisibleKana().forEach(k => selectedChars.add(k.c));
  renderCharGrid();
}

function deselectAllVisible() {
  getVisibleKana().forEach(k => selectedChars.delete(k.c));
  renderCharGrid();
}

function getRowChars(row, type) {
  return KANA[type].slice(row.s, row.e + 1).map(k => k.c);
}

function toggleRow(chars, allSelected) {
  if (allSelected) chars.forEach(c => selectedChars.delete(c));
  else chars.forEach(c => selectedChars.add(c));
  renderCharGrid();
}

function renderRowSelector() {
  const type = document.querySelector('input[name="kanaType"]:checked').value;
  const el = document.getElementById('rowSelector');
  el.innerHTML = '';
  const types = type === 'both' ? ['hiragana', 'katakana'] : [type];

  types.forEach((t, ti) => {
    if (ti > 0) {
      const sep = document.createElement('div');
      sep.className = 'row-sep';
      el.appendChild(sep);
    }
    const kana = KANA[t];
    ROW_INDICES.forEach(row => {
      const chars = getRowChars(row, t);
      const selected = chars.filter(c => selectedChars.has(c)).length;
      const total = chars.length;
      const btn = document.createElement('button');
      btn.className = 'row-label';
      if (selected === total) btn.classList.add('all-selected');
      else if (selected > 0) btn.classList.add('some-selected');
      else btn.classList.add('none-selected');
      btn.textContent = kana[row.s].c;
      btn.addEventListener('click', () => toggleRow(chars, selected === total));
      el.appendChild(btn);
    });
  });
}

/* --- Screens --- */

function getScreen(name) {
  return document.getElementById('screen-' + name);
}

function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  getScreen(name).classList.remove('hidden');
}

function showSetupScreen() {
  showScreen('setup');
}

/* --- Game Mode Switching --- */

function updateSetupForMode() {
  const mode = document.querySelector('input[name="gameMode"]:checked').value;
  document.getElementById('flashcardSettings').classList.toggle('hidden', mode !== 'flashcard');
  document.getElementById('wordSettings').classList.toggle('hidden', mode !== 'word');
  clearNoWordsMsg();
}

/* --- No-words UX --- */

function clearNoWordsMsg() {
  document.getElementById('noWordsMsg').classList.add('hidden');
}

function showNoWordsMsg() {
  const msgEl = document.getElementById('noWordsMsg');

  function matchesWith(chars) {
    return activeWordList.filter(w => w.k.every(c => {
      if (c === 'ー') return true;
      return chars.has(c);
    }));
  }

  const currentCount = matchesWith(selectedChars).length;

  // Find which rows would unlock the most words
  const rowBenefits = [];
  ROW_INDICES.forEach(row => {
    const hiraChars = KANA.hiragana.slice(row.s, row.e + 1).map(k => k.c);
    const newChars = hiraChars.filter(c => !selectedChars.has(c));
    if (newChars.length === 0) return;

    const expanded = new Set([...selectedChars, ...hiraChars]);
    const countWith = matchesWith(expanded).length;
    const gained = countWith - currentCount;
    if (gained > 0) rowBenefits.push({ name: row.n + '行', gained });
  });

  rowBenefits.sort((a, b) => b.gained - a.gained);
  const topRows = rowBenefits.slice(0, 4);

  let html = `<h3>No words found</h3>
    <p>None of the ${activeWordList.length.toLocaleString()} words can be formed with your selection.</p>
    <p style="margin-top:8px;">Try adding these rows:</p>`;

  if (topRows.length > 0) {
    html += '<div class="suggested-rows">';
    topRows.forEach(r => {
      html += `<button class="suggested-row" data-row="${r.name}">${r.name} (+${r.gained})</button>`;
    });
    html += '</div>';
  }

  msgEl.innerHTML = html;
  msgEl.classList.remove('hidden');

  // Wire up suggested row buttons
  msgEl.querySelectorAll('.suggested-row').forEach(btn => {
    btn.addEventListener('click', () => {
      const rowName = btn.dataset.row.replace('行', '');
      const row = ROW_INDICES.find(r => r.n === rowName);
      if (row) {
        const chars = KANA.hiragana.slice(row.s, row.e + 1).map(k => k.c);
        chars.forEach(c => selectedChars.add(c));
        renderCharGrid();
        clearNoWordsMsg();
      }
    });
  });
}

/* --- Shared Start --- */

function handleStart() {
  currentMode = document.querySelector('input[name="gameMode"]:checked').value;
  if (currentMode === 'flashcard') startGame();
  else startWordGame();
}

/* --- Flashcard Game --- */

function buildDeck() {
  state.baseTime = parseFloat(document.getElementById('timerDuration').value) || 5;
  state.adaptiveFactor = 1.0;

  const pool = [];
  selectedChars.forEach(charStr => {
    const k = kanaIndex.get(charStr);
    if (k) pool.push(k);
  });

  return shuffle(pool);
}

function startGame() {
  if (selectedChars.size < 2) {
    alert('Please select at least 2 characters for a meaningful practice.');
    return;
  }
  state.deck = buildDeck();
  state.currentIndex = 0;
  state.score = 0;
  state.results = [];
  state.sessionHistory = [];
  document.getElementById('scoreDisplay').textContent = '0';
  document.getElementById('totalQuestions').textContent = state.deck.length;
  document.getElementById('flashcardSection').classList.remove('hidden');
  document.getElementById('wordSection').classList.add('hidden');
  showScreen('practice');
  showQuestion();
}

function showQuestion() {
  const kana = state.deck[state.currentIndex];
  document.getElementById('kanaDisplay').textContent = kana.c;
  document.getElementById('kanaTypeLabel').textContent = kana.type;
  document.getElementById('progressText').textContent =
    `${state.currentIndex + 1} / ${state.deck.length}`;

  const choicesEl = document.getElementById('choices');
  choicesEl.innerHTML = '';
  state.isAnswering = true;

  const allKana = [...KANA.hiragana, ...KANA.katakana];
  const deckDistractors = state.deck.filter(k => k.c !== kana.c && k.r !== kana.r);
  const extraDistractors = allKana.filter(k =>
    k.c !== kana.c && k.r !== kana.r &&
    !deckDistractors.some(d => d.c === k.c)
  );
  const allDistractorReadings = [...new Set(
    [...deckDistractors, ...extraDistractors].map(k => k.r)
  )];
  const picked = shuffle(allDistractorReadings).slice(0, 3);
  const allChoices = shuffle([...picked, kana.r]);

  allChoices.forEach((r, i) => {
    const btn = document.createElement('button');
    btn.className = 'choice-btn';
    btn.innerHTML = `<span class="key-hint">${CHOICE_KEYS[i].toUpperCase()}</span>${r}`;
    btn.dataset.reading = r;
    btn.addEventListener('click', () => handleAnswer(r, btn));
    choicesEl.appendChild(btn);
  });

  const duration = Math.max(1.5, Math.min(15, state.baseTime * state.adaptiveFactor));
  startTimer(duration);
}

function handleAnswer(reading, btn) {
  if (!state.isAnswering) return;
  state.isAnswering = false;
  stopTimer();

  const kana = state.deck[state.currentIndex];
  const isCorrect = reading === kana.r;
  const allBtns = document.querySelectorAll('.choice-btn');

  allBtns.forEach(b => b.disabled = true);

  if (isCorrect) {
    btn.classList.add('correct', 'animate-bounce');
    state.score++;
    document.getElementById('scoreDisplay').textContent = state.score;
    state.adaptiveFactor = Math.max(0.5, state.adaptiveFactor * 0.95);
  } else {
    btn.classList.add('wrong', 'animate-shake');
    allBtns.forEach(b => {
      if (b.dataset.reading === kana.r) b.classList.add('reveal');
    });
    state.adaptiveFactor = Math.min(2.0, state.adaptiveFactor * 1.2);
  }

  state.results.push({
    mode: 'flashcard',
    char: kana.c,
    reading: kana.r,
    correct: isCorrect,
    userAnswer: reading,
    type: kana.type,
  });

  state.sessionHistory.push({ char: kana.c, correct: isCorrect });

  setTimeout(() => {
    state.currentIndex++;
    if (state.currentIndex >= state.deck.length) {
      endGame();
    } else {
      showQuestion();
    }
  }, 800);
}

/* --- Timer --- */

function startTimer(duration) {
  const fill = document.getElementById('timerFill');
  state.timerStart = performance.now();
  state.timerDuration = duration * 1000;
  state.timerActive = true;
  fill.style.width = '100%';
  fill.className = 'progress-fill';
  state.timerRafId = requestAnimationFrame(tickTimer);
}

function tickTimer(now) {
  if (!state.timerActive) return;
  const elapsed = now - state.timerStart;
  const remaining = Math.max(0, state.timerDuration - elapsed);
  const pct = (remaining / state.timerDuration) * 100;

  const fill = document.getElementById('timerFill');
  fill.style.width = pct + '%';
  fill.className = 'progress-fill';
  if (pct < 25) fill.classList.add('danger');
  else if (pct < 50) fill.classList.add('warning');

  document.getElementById('timerText').textContent = (remaining / 1000).toFixed(1) + 's';

  if (remaining <= 0) {
    handleTimeout();
    return;
  }
  state.timerRafId = requestAnimationFrame(tickTimer);
}

function stopTimer() {
  state.timerActive = false;
  if (state.timerRafId) {
    cancelAnimationFrame(state.timerRafId);
    state.timerRafId = null;
  }
}

function handleTimeout() {
  if (!state.isAnswering) return;
  state.isAnswering = false;
  stopTimer();

  const kana = state.deck[state.currentIndex];
  const allBtns = document.querySelectorAll('.choice-btn');
  allBtns.forEach(b => {
    b.disabled = true;
    if (b.dataset.reading === kana.r) b.classList.add('reveal');
  });

  state.adaptiveFactor = Math.min(2.0, state.adaptiveFactor * 1.2);

  state.results.push({
    mode: 'flashcard',
    char: kana.c,
    reading: kana.r,
    correct: false,
    userAnswer: null,
    type: kana.type,
  });

  state.sessionHistory.push({ char: kana.c, correct: false });

  setTimeout(() => {
    state.currentIndex++;
    if (state.currentIndex >= state.deck.length) {
      endGame();
    } else {
      showQuestion();
    }
  }, 800);
}

/* --- Word Game --- */

function startWordGame() {
  if (selectedChars.size < 1) {
    alert('Please select at least 1 character.');
    return;
  }

  const wordCount = parseInt(document.getElementById('wordCount').value) || 10;

  const eligible = activeWordList.filter(w => w.k.every(c => charMatchSet(c)));

  if (eligible.length === 0) {
    showNoWordsMsg();
    return;
  }

  clearNoWordsMsg();

  if (eligible.length < wordCount) {
    console.log(`Only ${eligible.length} words available (requested ${wordCount}). Using all.`);
  }

  const numWords = Math.min(wordCount, eligible.length);
  wordState.words = shuffle(eligible).slice(0, numWords);
  wordState.currentIndex = 0;
  wordState.score = 0;
  wordState.results = [];
  wordState.isAnswering = false;

  document.getElementById('wordScoreDisplay').textContent = '0';
  document.getElementById('totalWords').textContent = wordState.words.length;
  document.getElementById('flashcardSection').classList.add('hidden');
  document.getElementById('wordSection').classList.remove('hidden');
  showScreen('practice');
  showWordQuestion();
}

function updateWordProgress() {
  const pct = ((wordState.currentIndex) / wordState.words.length) * 100;
  const fill = document.getElementById('wordProgressFill');
  fill.style.width = pct + '%';
  fill.className = 'progress-fill';
}

function showWordQuestion() {
  const w = wordState.words[wordState.currentIndex];
  const kana = w.k.join('');
  const kanaEl = document.getElementById('wordKana');
  kanaEl.textContent = kana;
  kanaEl.classList.remove('animate-slide-up');
  kanaEl.classList.add('hidden');
  document.getElementById('wordRomaji').textContent = w.r;
  document.getElementById('wordEnglish').textContent = w.e;
  document.getElementById('wordProgressText').textContent =
    `Word ${wordState.currentIndex + 1} / ${wordState.words.length}`;

  updateWordProgress();

  wordState.isAnswering = true;
  document.getElementById('wordCorrectBtn').disabled = false;
  document.getElementById('wordWrongBtn').disabled = false;

  document.getElementById('wordFeedback').classList.add('hidden');
  document.getElementById('wordFeedback').className = 'word-feedback hidden';
}

function handleWordAssessment(correct) {
  if (!wordState.isAnswering) return;
  wordState.isAnswering = false;

  const w = wordState.words[wordState.currentIndex];

  document.getElementById('wordCorrectBtn').disabled = true;
  document.getElementById('wordWrongBtn').disabled = true;

  // Reveal the kana answer so the user can verify their recall
  const kanaEl = document.getElementById('wordKana');
  kanaEl.classList.remove('hidden');
  kanaEl.classList.add('animate-slide-up');

  const fb = document.getElementById('wordFeedback');
  fb.classList.remove('hidden');

  if (correct) {
    wordState.score++;
    document.getElementById('wordScoreDisplay').textContent = wordState.score;
    fb.className = 'word-feedback correct animate-slide-up';
    fb.innerHTML = '&#x2713; Correct!';
  } else {
    fb.className = 'word-feedback wrong animate-slide-up';
    fb.innerHTML = '&#x2717; Not quite';
  }

  wordState.results.push({
    mode: 'word',
    word: w,
    correct: correct,
  });

  setTimeout(() => {
    wordState.currentIndex++;
    if (wordState.currentIndex >= wordState.words.length) {
      endGame();
    } else {
      showWordQuestion();
    }
  }, 600);
}

/* --- Results --- */

function endGame() {
  showScreen('results');
  const isWord = currentMode === 'word';
  const results = isWord ? wordState.results : state.results;
  const total = results.length;
  const correct = results.filter(r => r.correct).length;
  const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;

  // Score ring animation
  const ring = document.getElementById('scoreRing');
  const circumference = 2 * Math.PI * 60; // r=60
  const offset = circumference - (accuracy / 100) * circumference;
  ring.style.strokeDasharray = circumference;
  ring.style.strokeDashoffset = circumference;
  ring.className = 'ring-fill';
  if (accuracy >= 80) ring.classList.add('good');
  else if (accuracy >= 50) ring.classList.add('ok');
  else ring.classList.add('bad');

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      ring.style.strokeDashoffset = offset;
    });
  });

  document.getElementById('scorePercent').textContent = accuracy + '%';
  document.getElementById('scoreDetail').textContent = `${correct} / ${total} correct`;

  // Celebration
  const celEl = document.getElementById('celebration');
  if (accuracy === 100) celEl.textContent = 'Perfect! 🎉';
  else if (accuracy >= 80) celEl.textContent = 'Great job! 🔥';
  else if (accuracy >= 50) celEl.textContent = 'Good effort! 💪';
  else celEl.textContent = 'Keep practicing! 📚';

  // Results list
  const list = document.getElementById('resultsList');
  list.innerHTML = '';
  document.getElementById('resultsHeading').textContent = isWord ? 'Word Review' : 'Review';

  const wrong = results.filter(r => !r.correct);
  if (wrong.length === 0) {
    list.innerHTML = '<p style="text-align:center;color:var(--green);font-weight:700;font-size:16px;padding:20px;">All correct — amazing!</p>';
  } else if (isWord) {
    wrong.forEach(r => {
      const div = document.createElement('div');
      div.className = 'breakdown-item wrong-item animate-slide-up';
      div.innerHTML = `
        <span class="status-icon">&#x2717;</span>
        <span class="kana-char">${r.word.k.join('')}</span>
        <span class="word-info">
          <div class="word-romaji-label">${r.word.r}</div>
          <div class="word-english-label">${r.word.e}</div>
        </span>
      `;
      list.appendChild(div);
    });
  } else {
    wrong.forEach(r => {
      const div = document.createElement('div');
      div.className = 'breakdown-item wrong-item animate-slide-up';
      div.innerHTML = `
        <span class="status-icon">&#x2717;</span>
        <span class="kana-char">${r.char}</span>
        <span class="word-info">
          <div class="word-romaji-label">${r.reading}</div>
          <div class="word-english-label">${r.userAnswer ? 'you: ' + r.userAnswer : 'timeout'}</div>
        </span>
      `;
      list.appendChild(div);
    });
  }
}

function retryGame() {
  if (currentMode === 'word') {
    startWordGame();
  } else {
    const wrongChars = state.sessionHistory.filter(r => !r.correct).map(r => r.char);
    const wrong = state.deck.filter(k => wrongChars.includes(k.c));
    const correct = state.deck.filter(k => !wrongChars.includes(k.c));
    state.deck = [...shuffle(wrong), ...shuffle(correct)];
    state.currentIndex = 0;
    state.score = 0;
    state.results = [];
    state.sessionHistory = [];
    document.getElementById('scoreDisplay').textContent = '0';
    document.getElementById('totalQuestions').textContent = state.deck.length;
    document.getElementById('flashcardSection').classList.remove('hidden');
    document.getElementById('wordSection').classList.add('hidden');
    showScreen('practice');
    showQuestion();
  }
}

/* --- Init --- */

document.addEventListener('DOMContentLoaded', () => {
  KANA.hiragana.forEach(k => {
    kanaIndex.set(k.c, { c: k.c, r: k.r, type: 'hiragana' });
    selectedChars.add(k.c);
  });
  KANA.katakana.forEach(k => {
    kanaIndex.set(k.c, { c: k.c, r: k.r, type: 'katakana' });
    selectedChars.add(k.c);
  });

  loadWordList();
  applyTheme();

  document.getElementById('themeToggle').addEventListener('click', toggleTheme);

  document.querySelectorAll('input[name="gameMode"]').forEach(radio => {
    radio.addEventListener('change', updateSetupForMode);
  });
  document.querySelectorAll('input[name="kanaType"]').forEach(radio => {
    radio.addEventListener('change', renderCharGrid);
  });

  document.getElementById('selectAllBtn').addEventListener('click', selectAllVisible);
  document.getElementById('deselectAllBtn').addEventListener('click', deselectAllVisible);
  document.getElementById('btnStart').addEventListener('click', handleStart);
  document.getElementById('btnRetry').addEventListener('click', retryGame);
  document.getElementById('btnBack').addEventListener('click', showSetupScreen);

  document.getElementById('wordCorrectBtn').addEventListener('click', () => handleWordAssessment(true));
  document.getElementById('wordWrongBtn').addEventListener('click', () => handleWordAssessment(false));

  // Close/quit buttons
  document.getElementById('closeFlashcardBtn').addEventListener('click', showSetupScreen);
  document.getElementById('closeWordBtn').addEventListener('click', showSetupScreen);

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    const key = e.key.toLowerCase();
    const fcSection = document.getElementById('flashcardSection');
    const wordSection = document.getElementById('wordSection');

    if (!fcSection.classList.contains('hidden') && state.isAnswering) {
      const idx = CHOICE_KEYS.indexOf(key);
      if (idx !== -1) {
        const btn = document.querySelectorAll('.choice-btn')[idx];
        if (btn && !btn.disabled) handleAnswer(btn.dataset.reading, btn);
      }
    } else if (!wordSection.classList.contains('hidden') && wordState.isAnswering) {
      if (key === 'd') handleWordAssessment(true);
      else if (key === 'f') handleWordAssessment(false);
    }
  });

  // Shortcut legend
  const legend = document.getElementById('shortcutLegend');
  const legendReopen = document.getElementById('legendReopen');
  if (localStorage.getItem('kana-legend-closed') === 'true') {
    legend.classList.add('hidden');
    legendReopen.classList.remove('hidden');
  }
  document.getElementById('legendClose').addEventListener('click', () => {
    localStorage.setItem('kana-legend-closed', 'true');
    legend.classList.add('hidden');
    legendReopen.classList.remove('hidden');
  });
  legendReopen.addEventListener('click', () => {
    localStorage.removeItem('kana-legend-closed');
    legendReopen.classList.add('hidden');
    legend.classList.remove('hidden');
  });

  updateSetupForMode();
  renderCharGrid();
  showSetupScreen();
});
