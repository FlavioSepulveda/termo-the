/* ==========================================================================
   1. ESTRUTURA DE DADOS E ESTADO DO JOGO
   ========================================================================== */
let DICTIONARY = [];          // Lista carregada do palavras.json
let VALID_WORDS = new Set();  // Todas as palavras de 5 letras normalizadas

let currentEntry = null;
let currentRow = 0;
let currentTile = 0;
let currentGuess = '';
let gameOver = false;
let hintUsed = false;
let streak = 0;

let discoveredWords = JSON.parse(localStorage.getItem('termoLexiconDiscovered') || '[]');

// Referências do DOM
const boardEl           = document.getElementById('board');
const keyboardEl        = document.getElementById('keyboard');
const messageEl         = document.getElementById('message');
const attemptsEl        = document.getElementById('attempts');
const streakEl          = document.getElementById('streak');
const newGameBtn        = document.getElementById('new-game-btn');
const hintBtn           = document.getElementById('hint-btn');
const clueBannerEl      = document.getElementById('clue-banner');

const meaningLockedEl   = document.getElementById('meaning-locked');
const meaningCardEl     = document.getElementById('meaning-card');
const dictWordEl        = document.getElementById('dict-word');
const dictPosEl         = document.getElementById('dict-pos');
const dictDefinitionEl  = document.getElementById('dict-definition');
const dictExampleEl     = document.getElementById('dict-example');
const historyListEl     = document.getElementById('history-list');
const discoveredCountEl = document.getElementById('discovered-count');


/* ==========================================================================
   2. CARREGAMENTO DO ARQUIVO JSON E NORMALIZAÇÃO
   ========================================================================== */

/** Remove acentos e cedilha (ex: "RAZÃO" -> "RAZAO") */
function normalizeText(str) {
    return str
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .trim();
}

/** Busca o arquivo palavras.json, normaliza os dados e inicia o jogo */
async function loadVocabulary() {
    try {
        newGameBtn.disabled = true;
        hintBtn.disabled = true;
        showMessage('Carregando dicionário...', 5000);

        const response = await fetch('./palavras.json');
        if (!response.ok) {
            throw new Error(`Erro HTTP ${response.status}`);
        }

        const data = await response.json();

        // Prepara os objetos garantindo 'cleanWord' (5 letras sem acento) e 'display' (com acento)
        DICTIONARY = data.dictionary
            .map(item => ({
                cleanWord: normalizeText(item.word),
                display: item.word.toUpperCase().trim(),
                pos: item.pos,
                meaning: item.meaning,
                example: item.example
            }))
            .filter(item => item.cleanWord.length === 5);

        // Une as palavras do dicionário com a lista de palpites extras
        const extraNormalized = (data.validGuesses || [])
            .map(normalizeText)
            .filter(word => word.length === 5);

        VALID_WORDS = new Set([
            ...DICTIONARY.map(item => item.cleanWord),
            ...extraNormalized
        ]);

        if (DICTIONARY.length === 0) {
            throw new Error('Nenhuma palavra válida de 5 letras encontrada no JSON.');
        }

        messageEl.classList.remove('show');
        newGameBtn.disabled = false;
        newGame();

    } catch (error) {
        console.error('Falha ao carregar palavras.json:', error);
        showMessage('⚠️ Erro ao carregar palavras.json. Rode via servidor local (Live Server).', 8000);
    }
}


/* ==========================================================================
   3. INICIALIZAÇÃO DO TABULEIRO E TECLADO
   ========================================================================== */

function initBoard() {
    boardEl.innerHTML = '';
    for (let i = 0; i < 6; i++) {
        const row = document.createElement('div');
        row.className = 'row';
        row.id = `row-${i}`;
        for (let j = 0; j < 5; j++) {
            const tile = document.createElement('div');
            tile.className = 'tile';
            tile.id = `tile-${i}-${j}`;
            row.appendChild(tile);
        }
        boardEl.appendChild(row);
    }
}

function initKeyboard() {
    const rows = [
        ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
        ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
        ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK']
    ];

    keyboardEl.innerHTML = '';
    rows.forEach(row => {
        const rowEl = document.createElement('div');
        rowEl.className = 'keyboard-row';
        row.forEach(key => {
            const btn = document.createElement('button');
            btn.className = 'key';
            btn.textContent = key === 'BACK' ? '⌫' : key;
            if (key === 'ENTER' || key === 'BACK') {
                btn.classList.add('wide');
            }
            btn.dataset.key = key;
            btn.addEventListener('click', () => handleKey(key));
            rowEl.appendChild(btn);
        });
        keyboardEl.appendChild(rowEl);
    });
}

let toastTimeout = null;
function showMessage(text, duration = 1800) {
    messageEl.textContent = text;
    messageEl.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        messageEl.classList.remove('show');
    }, duration);
}


/* ==========================================================================
   4. CONTROLE DA PARTIDA E PAINEL DE SIGNIFICADO
   ========================================================================== */

function newGame() {
    if (DICTIONARY.length === 0) return;

    const undiscovered = DICTIONARY.filter(
        item => !discoveredWords.some(saved => saved.cleanWord === item.cleanWord)
    );
    const pool = undiscovered.length > 0 ? undiscovered : DICTIONARY;

    currentEntry = pool[Math.floor(Math.random() * pool.length)];
    currentRow = 0;
    currentTile = 0;
    currentGuess = '';
    gameOver = false;
    hintUsed = false;

    initBoard();
    resetKeyboard();

    attemptsEl.textContent = 'Tentativas: 0/6';
    hintBtn.disabled = false;
    clueBannerEl.classList.add('hidden');
    clueBannerEl.textContent = '';

    meaningLockedEl.classList.remove('hidden');
    meaningCardEl.classList.add('hidden');
    renderHistory();
}

function useHint() {
    if (gameOver || hintUsed || !currentEntry) return;
    hintUsed = true;
    hintBtn.disabled = true;
    clueBannerEl.textContent = `💡 Dica: a palavra secreta é um ${currentEntry.pos.toUpperCase()}`;
    clueBannerEl.classList.remove('hidden');
}

function revealMeaning(entry, wasGuessed) {
    meaningLockedEl.classList.add('hidden');
    meaningCardEl.classList.remove('hidden');

    dictWordEl.textContent = entry.display;
    dictPosEl.textContent = entry.pos;
    dictDefinitionEl.textContent = entry.meaning;
    dictExampleEl.textContent = entry.example;

    if (wasGuessed && !discoveredWords.some(item => item.cleanWord === entry.cleanWord)) {
        discoveredWords.unshift(entry);
        localStorage.setItem('termoLexiconDiscovered', JSON.stringify(discoveredWords));
        renderHistory();
    }
}

function renderHistory() {
    discoveredCountEl.textContent = `${discoveredWords.length}/${DICTIONARY.length} descobertas`;

    if (discoveredWords.length === 0) {
        historyListEl.innerHTML = '<span class="empty-history">Nenhuma palavra descoberta ainda.</span>';
        return;
    }

    historyListEl.innerHTML = '';
    discoveredWords.forEach(entry => {
        const chip = document.createElement('button');
        chip.className = 'history-chip';
        chip.textContent = entry.display;
        chip.title = `Ver significado de ${entry.display}`;
        chip.addEventListener('click', () => revealMeaning(entry, false));
        historyListEl.appendChild(chip);
    });
}


/* ==========================================================================
   5. DIGITAÇÃO, VERIFICAÇÃO E ANIMAÇÕES DO TABULEIRO
   ========================================================================== */

function resetKeyboard() {
    document.querySelectorAll('.key').forEach(key => {
        key.classList.remove('correct', 'present', 'absent');
    });
}

function updateKeyboard(letter, status) {
    const key = document.querySelector(`.key[data-key="${letter}"]`);
    if (!key || key.classList.contains('correct')) return;

    if (status === 'correct') {
        key.classList.remove('present', 'absent');
        key.classList.add('correct');
    } else if (status === 'present') {
        key.classList.remove('absent');
        key.classList.add('present');
    } else if (status === 'absent' && !key.classList.contains('present')) {
        key.classList.add('absent');
    }
}

function addLetter(letter) {
    if (currentTile < 5 && currentRow < 6 && !gameOver) {
        const tile = document.getElementById(`tile-${currentRow}-${currentTile}`);
        tile.textContent = letter;
        tile.classList.add('filled');
        currentGuess += letter;
        currentTile++;
    }
}

function removeLetter() {
    if (currentTile > 0 && !gameOver) {
        currentTile--;
        currentGuess = currentGuess.slice(0, -1);
        const tile = document.getElementById(`tile-${currentRow}-${currentTile}`);
        tile.textContent = '';
        tile.classList.remove('filled');
    }
}

function shakeCurrentRow() {
    const rowEl = document.getElementById(`row-${currentRow}`);
    if (!rowEl) return;
    rowEl.classList.remove('shake');
    void rowEl.offsetWidth;
    rowEl.classList.add('shake');
}

function submitGuess() {
    if (gameOver || !currentEntry) return;

    if (currentGuess.length !== 5) {
        shakeCurrentRow();
        showMessage('Complete as 5 letras!');
        return;
    }

    if (!VALID_WORDS.has(currentGuess)) {
        shakeCurrentRow();
        showMessage('Palavra não encontrada na lista!');
        return;
    }

    const rowToReveal = currentRow;
    const guessToReveal = currentGuess;
    const result = checkGuess(guessToReveal);

    revealGuess(rowToReveal, guessToReveal, result);

    currentRow++;
    attemptsEl.textContent = `Tentativas: ${currentRow}/6`;

    // Vitória
    if (guessToReveal === currentEntry.cleanWord) {
        gameOver = true;
        hintBtn.disabled = true;
        streak++;
        streakEl.textContent = `🔥 ${streak}`;

        setTimeout(() => {
            bounceWinningRow(rowToReveal);
            revealMeaning(currentEntry, true);
            showMessage(`🎉 Parabéns! Você descobriu "${currentEntry.display}"!`, 3000);
        }, 1500);
        return;
    }

    currentTile = 0;
    currentGuess = '';

    // Derrota
    if (currentRow >= 6) {
        gameOver = true;
        hintBtn.disabled = true;
        streak = 0;
        streakEl.textContent = `🔥 ${streak}`;

        setTimeout(() => {
            revealMeaning(currentEntry, false);
            showMessage(`😢 Fim de jogo! A palavra era ${currentEntry.display}`, 4000);
        }, 1500);
    }
}

function checkGuess(guess) {
    const result = new Array(5).fill('absent');
    const secretArr = currentEntry.cleanWord.split('');
    const guessArr = guess.split('');
    const used = new Array(5).fill(false);

    for (let i = 0; i < 5; i++) {
        if (guessArr[i] === secretArr[i]) {
            result[i] = 'correct';
            used[i] = true;
        }
    }

    for (let i = 0; i < 5; i++) {
        if (result[i] === 'correct') continue;
        const foundIndex = secretArr.findIndex(
            (letter, idx) => !used[idx] && letter === guessArr[i]
        );
        if (foundIndex !== -1) {
            result[i] = 'present';
            used[foundIndex] = true;
        }
    }

    return result;
}

function revealGuess(row, guess, result) {
    for (let i = 0; i < 5; i++) {
        const tile = document.getElementById(`tile-${row}-${i}`);
        const letter = guess[i];

        setTimeout(() => {
            tile.classList.add('reveal', result[i]);
            updateKeyboard(letter, result[i]);
        }, i * 260);
    }
}

function bounceWinningRow(row) {
    for (let i = 0; i < 5; i++) {
        const tile = document.getElementById(`tile-${row}-${i}`);
        setTimeout(() => tile.classList.add('win-bounce'), i * 80);
    }
}


/* ==========================================================================
   6. EVENTOS E INICIALIZAÇÃO
   ========================================================================== */
function handleKey(key) {
    if (gameOver) return;

    if (key === 'ENTER') {
        submitGuess();
    } else if (key === 'BACK') {
        removeLetter();
    } else if (/^[A-Z]$/.test(key)) {
        addLetter(key);
    }
}

document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'Enter') {
        handleKey('ENTER');
    } else if (e.key === 'Backspace') {
        handleKey('BACK');
    } else {
        const normalized = normalizeText(e.key);
        if (/^[A-Z]$/.test(normalized)) {
            handleKey(normalized);
        }
    }
});

newGameBtn.addEventListener('click', newGame);
hintBtn.addEventListener('click', useHint);

// Inicializa tabuleiro/teclado vazios e carrega o JSON
initBoard();
initKeyboard();
loadVocabulary();