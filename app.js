/* --- DOM Element References --- */
const goldBgLayer = document.getElementById('goldBgLayer');
const winGoldLayer = document.getElementById('winGoldLayer');
const userLeftArea = document.getElementById('userLeftArea');
const userSlotArea = document.getElementById('userSlotArea');
const lobbyContainer = document.getElementById('lobbyContainer');
const lobbyBottomText = document.getElementById('lobbyBottomText');
const roomListEl = document.getElementById('roomList');
const gameContainer = document.getElementById('gameContainer');
const gamePlayScrollArea = document.getElementById('gamePlayScrollArea');
const backLobbyBtn = document.getElementById('backLobbyBtn');
const roomTitleEl = document.getElementById('roomTitle');
const board3x4El = document.getElementById('board3x4');

const loaderOverlay = document.getElementById('loaderOverlay');
const loaderRoomTitle = document.getElementById('loaderRoomTitle');
const progressFill = document.getElementById('progressFill');
const progressPercent = document.getElementById('progressPercent');

const winOverlay = document.getElementById('winOverlay');
const winAmountText = document.getElementById('winAmountText');
const winOkBtn = document.getElementById('winOkBtn');

const openRuleBtn = document.getElementById('openRuleBtn');
const ruleOverlay = document.getElementById('ruleOverlay');
const ruleContent = document.getElementById('ruleContent');
const ruleOkBtn = document.getElementById('ruleOkBtn');

const loginOverlay = document.getElementById('loginOverlay');
const closeLoginBtn = document.getElementById('closeLoginBtn');
const alertOverlay = document.getElementById('alertOverlay');
const alertMessage = document.getElementById('alertMessage');
const alertOkBtn = document.getElementById('alertOkBtn');

const autoSpinOverlay = document.getElementById('autoSpinOverlay');
const autoCancelBtn = document.getElementById('autoCancelBtn');

const loginBtn = document.getElementById('loginBtn');
const btnText = document.getElementById('btnText');
const btnSpinner = document.getElementById('btnSpinner');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const loginError = document.getElementById('loginError');
const scoreEl = document.getElementById('score');

const betInput = document.getElementById('betInput');
const messageEl = document.getElementById('message');
const spinBtn = document.getElementById('spinBtn');
const minusBtn = document.getElementById('minusBtn');
const plusBtn = document.getElementById('plusBtn');

/* --- Runtime & Session State Variables --- */
let socket = null;
let countdownTimer = null;
let secondsLeft = 10;
let currentUsername = "";
let currentPassword = "";
let isLoggedIn = false;
let currentRoom = null;
let pendingRoom = null;
let isLoadingRoom = false;
let currentAudio = null;
let soundStopTimer = null;
let multSpinInterval = null;
let winGoldFadeTimer = null;
let winGoldRemoveTimer = null;
let cacheBustToken = String(Date.now());

/* Asset & Audio Cache Maps */
const audioInstanceCache = new Map();
const resolvedRoomAssets = new Map();
const cachedBlobUrls = new Map();
const bgCheckCache = new Map();
const loadedRoomsCache = new Set();

/* Spin & Bet State Variables */
let score = 0;
let previousScore = 0;
let isSpinning = false;
let spinInterval = null;
let spinTimeout = null;
let activeBetAmount = 100;

/* Auto Spin & Long-Press State Variables */
let autoSpinRemaining = 0;
let autoSpinNextTimer = null;
let longPressTimer = null;
let longPressTriggered = false;

/* Symbol Cells နှင့် Multiplier Cells ကို သိမ်းမည့် Arrays */
const cells = [];
const multCells = [];

/* Ensure '5' -> '5.png' mapping exists even if external config omits it */
if (typeof SLOT_SYMBOL_FILES !== 'undefined' && SLOT_SYMBOL_FILES && !SLOT_SYMBOL_FILES['5']) {
    SLOT_SYMBOL_FILES['5'] = '5.png';
}

/* --- Saved Credentials Helpers (Remember Username/Password) --- */
function getSavedCredentials() {
    try {
        const u = localStorage.getItem(SAVED_USER_KEY) || "";
        const p = localStorage.getItem(SAVED_PASS_KEY) || "";
        return { username: u, password: p };
    } catch (_) {
        return { username: "", password: "" };
    }
}

function saveCredentials(username, password) {
    try {
        if (username) localStorage.setItem(SAVED_USER_KEY, username);
        if (password) localStorage.setItem(SAVED_PASS_KEY, password);
    } catch (_) {}
}

function fillSavedCredentialsIntoInputs() {
    const saved = getSavedCredentials();
    if (saved.username) {
        usernameInput.value = saved.username;
    }
    if (saved.password) {
        passwordInput.value = saved.password;
    }
}

function openLoginModalWithRemember(errorText = '') {
    fillSavedCredentialsIntoInputs();
    loginError.textContent = errorText;
    loginOverlay.style.display = 'flex';
}

/* --- Room Cache Purge Before Entering a Room --- */
function revokeCachedBlobUrls() {
    cachedBlobUrls.forEach((blobUrl) => {
        try {
            URL.revokeObjectURL(blobUrl);
        } catch (_) {}
    });
    cachedBlobUrls.clear();
}

function clearAudioCacheInstances() {
    audioInstanceCache.forEach((audio) => {
        try {
            audio.pause();
            audio.src = '';
        } catch (_) {}
    });
    audioInstanceCache.clear();
}

async function clearRoomCacheStorageEntries(roomFolder) {
    if (typeof caches === 'undefined' || !caches || typeof caches.open !== 'function') {
        return;
    }
    try {
        const cache = await caches.open(ROOM_CACHE_NAME);
        if (!roomFolder) {
            await caches.delete(ROOM_CACHE_NAME);
            return;
        }
        const prefix = `rooms/${roomFolder}/`;
        const keys = await cache.keys();
        await Promise.all(
            keys.map((req) => {
                const reqUrl = typeof req === 'string' ? req : (req && req.url ? req.url : '');
                if (reqUrl.includes(prefix) || reqUrl.includes(`${DEFAULT_FOLDER}/`)) {
                    return cache.delete(req);
                }
                return Promise.resolve(false);
            })
        );
    } catch (_) {}
}

async function purgeRoomCacheBeforeEnter(roomFolder) {
    stopRoomSound();
    clearAudioCacheInstances();
    revokeCachedBlobUrls();

    if (roomFolder) {
        loadedRoomsCache.delete(roomFolder);
        for (const key of Array.from(resolvedRoomAssets.keys())) {
            if (key.startsWith(`${roomFolder}:`) || key.startsWith(`${DEFAULT_FOLDER}:`)) {
                resolvedRoomAssets.delete(key);
            }
        }
        for (const url of Array.from(bgCheckCache.keys())) {
            if (url.includes(`rooms/${roomFolder}/`) || url.startsWith(`${DEFAULT_FOLDER}/`)) {
                bgCheckCache.delete(url);
            }
        }
    } else {
        loadedRoomsCache.clear();
        resolvedRoomAssets.clear();
        bgCheckCache.clear();
    }

    await clearRoomCacheStorageEntries(roomFolder);
    cacheBustToken = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/* --- 3x4 Board DOM Builder --- */
function build3x4BoardDom() {
    board3x4El.innerHTML = '';
    cells.length = 0;
    multCells.length = 0;

    GRID_3X4_LAYOUT.forEach((slot) => {
        const tile = document.createElement('div');
        tile.className = 'slot-tile';
        tile.dataset.slotType = slot.type;
        tile.dataset.slotIndex = String(slot.index);

        const img = document.createElement('img');
        img.src = '';
        img.alt = slot.type === 'mult' ? '500x' : '5';
        tile.appendChild(img);

        board3x4El.appendChild(tile);

        if (slot.type === 'mult') {
            multCells[slot.index] = tile;
        } else {
            cells[slot.index] = tile;
        }
    });
}

build3x4BoardDom();

/* --- Rule Modal Content Renderer --- */
function renderRuleModalRows() {
    if (!ruleContent) return;
    ruleContent.innerHTML = '';

    RULE_PAYOUT_TIERS.forEach((tier) => {
        const row = document.createElement('div');
        row.className = 'rule-row';

        const iconsWrap = document.createElement('div');
        iconsWrap.className = 'rule-icons';

        const src = getResolvedAsset(currentRoom, tier.file) || `${DEFAULT_FOLDER}/${tier.file}`;
        for (let i = 0; i < 3; i++) {
            const img = document.createElement('img');
            img.className = 'rule-mini-icon';
            img.alt = tier.file;
            img.onerror = function () {
                this.onerror = null;
                this.src = `${DEFAULT_FOLDER}/${tier.file}`;
            };
            img.src = src;
            iconsWrap.appendChild(img);
        }

        const pctSpan = document.createElement('span');
        pctSpan.className = 'rule-pct';
        pctSpan.textContent = `( ${tier.pct} )`;

        row.appendChild(iconsWrap);
        row.appendChild(pctSpan);
        ruleContent.appendChild(row);
    });
}

/* --- Win Gold Rain Animation Helpers --- */
function clearWinGoldTimers() {
    if (winGoldFadeTimer) {
        clearTimeout(winGoldFadeTimer);
        winGoldFadeTimer = null;
    }
    if (winGoldRemoveTimer) {
        clearTimeout(winGoldRemoveTimer);
        winGoldRemoveTimer = null;
    }
}

function fadeOutAndHideWinGold() {
    clearWinGoldTimers();
    if (!winGoldLayer || winGoldLayer.style.display === 'none') return;
    winGoldLayer.classList.add('fading-out');
    winGoldRemoveTimer = setTimeout(() => {
        winGoldLayer.style.display = 'none';
        winGoldLayer.classList.remove('fading-out');
        winGoldLayer.innerHTML = '';
    }, 650);
}

function triggerWinGoldRain() {
    if (!winGoldLayer) return;
    clearWinGoldTimers();
    winGoldLayer.innerHTML = '';
    winGoldLayer.classList.remove('fading-out');
    winGoldLayer.style.opacity = '0.8';
    winGoldLayer.style.display = 'block';

    const count = 24;
    for (let i = 0; i < count; i++) {
        const img = document.createElement('img');
        img.src = `${DEFAULT_FOLDER}/gold.png`;
        img.alt = '';
        img.className = 'win-falling-gold';

        const size = 22 + (i % 5) * 8;
        const leftPercent = ((i * 37) % 94) + 2;
        const duration = 2.2 + (i % 6) * 0.45;
        const delay = -((i * 0.25) % duration);

        img.style.width = `${size}px`;
        img.style.height = `${size}px`;
        img.style.left = `${leftPercent}%`;
        img.style.opacity = '0.8';
        img.style.animationDuration = `${duration}s`;
        img.style.animationDelay = `${delay}s`;

        winGoldLayer.appendChild(img);
    }

    /* 15 စက္ကန့်အကြာတွင် အလိုအလျောက် Fade Out လုပ်ခြင်း */
    winGoldFadeTimer = setTimeout(() => {
        fadeOutAndHideWinGold();
    }, 15000);
}

/* Win Gold Layer ကို နှိပ်လိုက်လျှင်လည်း ချက်ချင်း မှိန်ပြီး ပျောက်သွားစေရန် */
if (winGoldLayer) {
    winGoldLayer.addEventListener('pointerdown', () => {
        fadeOutAndHideWinGold();
    });
    winGoldLayer.addEventListener('click', () => {
        fadeOutAndHideWinGold();
    });
}

/* --- Audio Playback & Cache Helpers --- */
function createAudioElement(src) {
    const audio = new Audio(src);
    audio.preload = 'auto';
    return audio;
}

function getOrCreateAudioBySrc(src) {
    let audio = audioInstanceCache.get(src);
    if (!audio) {
        audio = createAudioElement(src);
        audio.addEventListener('error', () => {
            audioInstanceCache.delete(src);
        });
        audioInstanceCache.set(src, audio);
    }
    return audio;
}

function stopRoomSound() {
    if (soundStopTimer) {
        clearTimeout(soundStopTimer);
        soundStopTimer = null;
    }
    if (currentAudio) {
        try {
            currentAudio.pause();
            currentAudio.currentTime = 0;
            currentAudio.loop = false;
        } catch (_) {}
        currentAudio = null;
    }
}

function getResolvedAsset(roomFolder, fileName) {
    if (!fileName) return null;
    const folderKey = roomFolder || DEFAULT_FOLDER;
    const cacheKey = `${folderKey}:${fileName}`;
    if (resolvedRoomAssets.has(cacheKey)) {
        return resolvedRoomAssets.get(cacheKey);
    }
    return roomFolder ? `rooms/${roomFolder}/${fileName}` : `${DEFAULT_FOLDER}/${fileName}`;
}

function playRoomSound(roomFolder, fileName, { loop = false, durationMs = 0 } = {}) {
    stopRoomSound();
    if (!fileName) return;

    const resolvedSrc = getResolvedAsset(roomFolder, fileName);
    if (!resolvedSrc) return;

    try {
        const audio = getOrCreateAudioBySrc(resolvedSrc);
        audio.loop = Boolean(loop);
        try {
            audio.currentTime = 0;
        } catch (_) {}
        currentAudio = audio;

        const scheduleStop = () => {
            if (durationMs > 0) {
                if (soundStopTimer) clearTimeout(soundStopTimer);
                soundStopTimer = setTimeout(() => {
                    if (currentAudio === audio) {
                        stopRoomSound();
                    }
                }, durationMs);
            }
        };

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
            playPromise.then(() => {
                scheduleStop();
            }).catch(() => {});
        } else {
            scheduleStop();
        }
    } catch (_) {}
}

/* --- Background Falling Gold Initializer --- */
function initFallingGoldBackground() {
    if (!goldBgLayer) return;
    goldBgLayer.innerHTML = '';

    const count = 24;
    for (let i = 0; i < count; i++) {
        const img = document.createElement('img');
        img.src = `${DEFAULT_FOLDER}/gold.png`;
        img.alt = '';
        img.className = 'falling-gold';

        const size = 22 + (i % 5) * 8;
        const leftPercent = ((i * 37) % 94) + 2;
        const duration = 7 + (i % 7) * 1.8;
        const delay = -((i * 1.45) % duration);
        const blurPx = 0.6 + (i % 4) * 0.53;
        const opacity = (0.16 + (i % 4) * 0.05).toFixed(2);

        img.style.width = `${size}px`;
        img.style.height = `${size}px`;
        img.style.left = `${leftPercent}%`;
        img.style.filter = `blur(${blurPx.toFixed(1)}px)`;
        img.style.opacity = opacity;
        img.style.animationDuration = `${duration}s`;
        img.style.animationDelay = `${delay}s`;

        goldBgLayer.appendChild(img);
    }
}

/* --- Layout & Asset Fetch / Cache Helpers --- */
function syncLayoutMode() {
    const isGameVisible = gameContainer.style.display !== 'none' && lobbyContainer.style.display === 'none';
    document.body.classList.toggle('game-active', isGameVisible);
    lobbyBottomText.style.display = isGameVisible ? 'none' : 'block';
}

function readJsonFile(url) {
    return new Promise((resolve) => {
        try {
            const xhr = new XMLHttpRequest();
            if (typeof xhr.overrideMimeType === 'function') {
                xhr.overrideMimeType('application/json');
            }
            xhr.open('GET', url, true);
            xhr.onload = () => {
                if ((xhr.status === 200 || xhr.status === 0) && xhr.responseText) {
                    try {
                        resolve(JSON.parse(xhr.responseText.trim()));
                        return;
                    } catch (_) {}
                }
                resolve(null);
            };
            xhr.onerror = () => resolve(null);
            xhr.send();
        } catch (_) {
            resolve(null);
        }
    });
}

function downloadBlobViaXhr(url) {
    return new Promise((resolve) => {
        try {
            const xhr = new XMLHttpRequest();
            xhr.open('GET', url, true);
            xhr.responseType = 'blob';
            xhr.onload = () => {
                if ((xhr.status === 200 || xhr.status === 0) && xhr.response && xhr.response.size > 0) {
                    resolve(xhr.response);
                    return;
                }
                resolve(null);
            };
            xhr.onerror = () => resolve(null);
            xhr.send();
        } catch (_) {
            resolve(null);
        }
    });
}

async function putIntoCacheStorage(url, responseObj) {
    try {
        if (typeof caches === 'undefined' || !caches || typeof caches.open !== 'function') {
            return;
        }
        const cache = await caches.open(ROOM_CACHE_NAME);
        await cache.put(url, responseObj);
    } catch (_) {}
}

function buildAssetRequestUrl(url, bustCache = false) {
    if (!bustCache || !cacheBustToken) return url;
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}v=${encodeURIComponent(cacheBustToken)}`;
}

/* Asset ကို Cache Storage / Fetch / XHR မှ ရယူပြီး Object URL ဖန်တီးခြင်း */
async function downloadAndCacheAsset(url, { forceFresh = false } = {}) {
    if (!forceFresh && cachedBlobUrls.has(url)) {
        return cachedBlobUrls.get(url);
    }

    if (!forceFresh) {
        try {
            if (typeof caches !== 'undefined' && caches && typeof caches.open === 'function') {
                const cache = await caches.open(ROOM_CACHE_NAME);
                const existing = await cache.match(url);
                if (existing && existing.ok) {
                    const blob = await existing.blob();
                    if (blob && blob.size > 0) {
                        const objectUrl = URL.createObjectURL(blob);
                        cachedBlobUrls.set(url, objectUrl);
                        return objectUrl;
                    }
                }
            }
        } catch (_) {}
    }

    const requestUrl = buildAssetRequestUrl(url, forceFresh);

    try {
        if (typeof fetch === 'function') {
            const resp = await fetch(requestUrl, {
                cache: forceFresh ? 'no-store' : 'reload'
            });
            if (resp && resp.ok) {
                const cloned = resp.clone();
                const blob = await resp.blob();
                if (blob && blob.size > 0) {
                    await putIntoCacheStorage(url, cloned);
                    const objectUrl = URL.createObjectURL(blob);
                    cachedBlobUrls.set(url, objectUrl);
                    return objectUrl;
                }
            }
        }
    } catch (_) {}

    const xhrBlob = await downloadBlobViaXhr(requestUrl);
    if (xhrBlob && xhrBlob.size > 0) {
        try {
            await putIntoCacheStorage(url, new Response(xhrBlob));
        } catch (_) {}
        const objectUrl = URL.createObjectURL(xhrBlob);
        cachedBlobUrls.set(url, objectUrl);
        return objectUrl;
    }

    return null;
}

/* --- Room Naming & Lobby Rendering --- */
function formatRoomLabel(folderName) {
    const match = /^room_(\d+)$/i.exec(folderName);
    if (match) {
        return `ROOM ${match[1]}`;
    }
    return folderName.replace(/_/g, ' ').toUpperCase();
}

function formatRoomName(folderName) {
    const match = /^room_(\d+)$/i.exec(folderName);
    if (match) {
        return `Room ${match[1]}`;
    }
    return folderName
        .replace(/_/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase());
}

async function discoverAndRenderRooms() {
    roomListEl.innerHTML = '';

    let manifestData = await readJsonFile('rooms/rooms.json');
    if (!manifestData) {
        manifestData = EMBEDDED_ROOMS_JSON;
    }

    const list = Array.isArray(manifestData)
        ? manifestData
        : (manifestData && Array.isArray(manifestData.rooms) ? manifestData.rooms : []);

    const foundRooms = [];
    for (const item of list) {
        const folder = typeof item === 'string'
            ? item.trim()
            : (item && item.folder ? String(item.folder).trim() : '');
        if (!folder) continue;

        const label = (typeof item === 'object' && item && item.label)
            ? String(item.label)
            : formatRoomLabel(folder);
        const name = (typeof item === 'object' && item && item.name)
            ? String(item.name)
            : formatRoomName(folder);

        foundRooms.push({
            folder,
            label,
            name,
            thumbSrc: `rooms/${folder}/i.png`
        });
    }

    if (foundRooms.length === 0) {
        roomListEl.innerHTML = `<li style="text-align:center; color:#888; font-size:0.85rem; padding:12px;">rooms/rooms.json ထဲတွင် Room မတွေ့ရှိပါ။</li>`;
        return;
    }

    foundRooms.forEach(room => {
        const li = document.createElement('li');
        li.className = 'room-item';
        li.dataset.room = room.folder;
        li.dataset.label = room.label;

        const img = document.createElement('img');
        img.className = 'room-thumb';
        img.alt = room.name;
        img.onerror = function () {
            this.onerror = null;
            this.src = `${DEFAULT_FOLDER}/${JOKER_SYMBOL_KEY}.png`;
        };
        img.src = room.thumbSrc;

        const span = document.createElement('span');
        span.className = 'room-name';
        span.textContent = room.name;

        li.appendChild(img);
        li.appendChild(span);

        li.addEventListener('click', () => {
            if (isSpinning || isLoadingRoom || autoSpinRemaining > 0) return;
            const roomFolder = li.dataset.room;
            const roomTitle = li.dataset.label;

            if (!isLoggedIn) {
                pendingRoom = { folder: roomFolder, label: roomTitle };
                openLoginModalWithRemember('⚠️ ဂိမ်းကစားရန် အရင် အကောင့်ဝင်ပေးပါ။');
                return;
            }

            enterRoom(roomFolder, roomTitle);
        });

        roomListEl.appendChild(li);
    });
}

/* --- Winning Highlights & Showcase Visual Helpers --- */
function clearWinningHighlights() {
    cells.forEach(cell => {
        if (!cell) return;
        cell.classList.remove('winning', 'win-glow', 'spinning');
        cell.style.animationDelay = '';
    });
    multCells.forEach(m => {
        if (!m) return;
        m.classList.remove('winning', 'win-glow', 'spinning');
        m.style.animationDelay = '';
    });
}

function applyShowcaseStyleWinAnim(winningIndices, winningMultIndices) {
    let step = 0;
    winningIndices.forEach(idx => {
        const cell = cells[idx];
        if (!cell) return;
        cell.classList.remove('winning');
        void cell.offsetWidth;
        cell.style.animationDelay = `${(step * 0.14).toFixed(2)}s`;
        cell.classList.add('win-glow', 'winning');
        step++;
    });
    winningMultIndices.forEach(mIdx => {
        const m = multCells[mIdx];
        if (!m) return;
        m.classList.remove('winning');
        void m.offsetWidth;
        m.style.animationDelay = `${(step * 0.14).toFixed(2)}s`;
        m.classList.add('win-glow', 'winning');
        step++;
    });
}

async function resolveSharedBgUrl() {
    const folderKey = currentRoom || DEFAULT_FOLDER;
    const cacheKey = `${folderKey}:${SHARED_BG_FILE}`;

    if (resolvedRoomAssets.has(cacheKey)) {
        return resolvedRoomAssets.get(cacheKey);
    }

    const candidates = currentRoom
        ? [`rooms/${currentRoom}/${SHARED_BG_FILE}`, `${DEFAULT_FOLDER}/${SHARED_BG_FILE}`]
        : [`${DEFAULT_FOLDER}/${SHARED_BG_FILE}`];

    for (const url of candidates) {
        if (cachedBlobUrls.has(url)) {
            return cachedBlobUrls.get(url);
        }
        const cachedUrl = await downloadAndCacheAsset(url, { forceFresh: true });
        bgCheckCache.set(url, Boolean(cachedUrl));
        if (cachedUrl) {
            return cachedUrl;
        }
    }

    return null;
}

async function applySharedBg(el) {
    if (!el) return;
    const bgUrl = await resolveSharedBgUrl();
    el.style.backgroundImage = bgUrl ? `url("${bgUrl}")` : 'none';
}

function updateTopShowcaseImages() {
    const symPath = getResolvedAsset(currentRoom, `${JOKER_SYMBOL_KEY}.png`) || `${DEFAULT_FOLDER}/${JOKER_SYMBOL_KEY}.png`;
    const multPath = getResolvedAsset(currentRoom, '500x.png') || `${DEFAULT_FOLDER}/500x.png`;

    document.querySelectorAll('.showcase-joker').forEach(img => {
        img.onerror = function() {
            this.onerror = null;
            this.src = `${DEFAULT_FOLDER}/${JOKER_SYMBOL_KEY}.png`;
        };
        img.src = symPath;
        img.alt = JOKER_SYMBOL_KEY;
        if (img.parentElement && img.parentElement.classList.contains('showcase-cell')) {
            applySharedBg(img.parentElement);
        }
    });
    document.querySelectorAll('.showcase-mult').forEach(img => {
        img.onerror = function() {
            this.onerror = null;
            this.src = `${DEFAULT_FOLDER}/500x.png`;
        };
        img.src = multPath;
        img.alt = '500x';
        if (img.parentElement && img.parentElement.classList.contains('showcase-mult-box')) {
            applySharedBg(img.parentElement);
        }
    });
}

/* --- Room Asset Loader with Progress Bar --- */
function setProgressUI(percent) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    progressFill.style.width = `${clamped}%`;
    progressPercent.textContent = `${clamped}%`;
}

async function downloadRoomAssetsWithProgress(roomFolder, roomTitle) {
    isLoadingRoom = true;
    loaderRoomTitle.textContent = roomTitle;
    setProgressUI(0);
    loaderOverlay.style.display = 'flex';

    const assetList = ROOM_ASSET_MANIFEST.includes('5.png')
        ? ROOM_ASSET_MANIFEST
        : [...ROOM_ASSET_MANIFEST, '5.png'];
    const total = assetList.length;
    let completed = 0;

    for (const fileName of assetList) {
        const roomUrl = `rooms/${roomFolder}/${fileName}`;
        const defaultUrl = `${DEFAULT_FOLDER}/${fileName}`;
        const cacheKey = `${roomFolder}:${fileName}`;

        let chosenUrl = null;
        const roomCachedUrl = await downloadAndCacheAsset(roomUrl, { forceFresh: true });

        if (roomCachedUrl) {
            chosenUrl = roomCachedUrl;
        } else if (FALLBACK_ELIGIBLE_FILES.has(fileName) || fileName === '5.png') {
            const defaultCachedUrl = await downloadAndCacheAsset(defaultUrl, { forceFresh: true });
            chosenUrl = defaultCachedUrl || defaultUrl;
        }

        if ((FALLBACK_ELIGIBLE_FILES.has(fileName) || fileName === '5.png') && chosenUrl) {
            resolvedRoomAssets.set(cacheKey, chosenUrl);
        }

        if (fileName.endsWith('.mp3') && chosenUrl) {
            try {
                const audio = getOrCreateAudioBySrc(chosenUrl);
                audio.load();
            } catch (_) {}
        }

        completed++;
        setProgressUI((completed / total) * 100);
    }

    loadedRoomsCache.add(roomFolder);
    setProgressUI(100);
    await new Promise(resolve => setTimeout(resolve, 180));

    loaderOverlay.style.display = 'none';
    isLoadingRoom = false;
    return true;
}

/* --- Logout & User Banner Rendering --- */
function performLogoutCleanup() {
    stopAutoSpin();
    stopRoomSound();
    fadeOutAndHideWinGold();
    if (socket && socket.readyState === WebSocket.OPEN) {
        socket.close();
    }
    isLoggedIn = false;
    currentUsername = "";
    currentPassword = "";
    currentRoom = null;
    score = 0;
    scoreEl.textContent = score;
    clearWinningHighlights();
    updateTopShowcaseImages();
    fillSavedCredentialsIntoInputs();
    gameContainer.style.display = 'none';
    lobbyContainer.style.display = 'flex';
    syncLayoutMode();
    renderUserSlot();
}

function renderUserSlot() {
    if (!isLoggedIn) {
        userLeftArea.innerHTML = `<span>User:</span>`;
        userSlotArea.innerHTML = `<button type="button" class="inline-login-btn" id="openLoginBtn">အကောင့်ဝင်ရန်</button>`;
        document.getElementById('openLoginBtn').addEventListener('click', () => {
            openLoginModalWithRemember('');
        });
    } else {
        userLeftArea.innerHTML = `
            <span>User:</span>
            <span class="user-name-text" id="displayUsername">${currentUsername}</span>
        `;
        userSlotArea.innerHTML = `<button type="button" class="logout-mini-btn" id="logoutMiniBtn">အကောင့်ထွက်ရန်</button>`;
        document.getElementById('logoutMiniBtn').addEventListener('click', () => {
            if (isSpinning || isLoadingRoom) return;
            performLogoutCleanup();
        });
    }
}

/* --- Initial Page Boot --- */
window.addEventListener('DOMContentLoaded', () => {
    try { sessionStorage.clear(); } catch (_) {}
    initFallingGoldBackground();
    fillSavedCredentialsIntoInputs();
    score = 0;
    scoreEl.textContent = score;
    loginOverlay.style.display = 'none';
    winOverlay.style.display = 'none';
    ruleOverlay.style.display = 'none';
    loaderOverlay.style.display = 'none';
    autoSpinOverlay.style.display = 'none';
    lobbyContainer.style.display = 'flex';
    gameContainer.style.display = 'none';
    syncLayoutMode();
    updateTopShowcaseImages();
    renderRuleModalRows();
    renderUserSlot();
    discoverAndRenderRooms();
});

/* --- Modal Close / Action Event Listeners --- */
closeLoginBtn.addEventListener('click', () => {
    pendingRoom = null;
    updateTopShowcaseImages();
    loginOverlay.style.display = 'none';
});

winOkBtn.addEventListener('click', () => {
    fadeOutAndHideWinGold();
    winOverlay.style.display = 'none';
});

openRuleBtn.addEventListener('click', () => {
    renderRuleModalRows();
    ruleOverlay.style.display = 'flex';
});

ruleOkBtn.addEventListener('click', () => {
    ruleOverlay.style.display = 'none';
});

/* --- Room Enter & Back Navigation --- */
async function enterRoom(roomFolder, roomTitle) {
    if (isLoadingRoom) return;
    stopAutoSpin();
    clearWinningHighlights();

    /* အခန်းထဲ ဝင်လိုက်တာနဲ့ အဟောင်း cache ကို ရှင်းပြီး asset အသစ်တွေ ပြန်ဒေါင်းခြင်း */
    await purgeRoomCacheBeforeEnter(roomFolder);
    await downloadRoomAssetsWithProgress(roomFolder, roomTitle);

    currentRoom = roomFolder;
    updateTopShowcaseImages();
    renderRuleModalRows();
    roomTitleEl.textContent = roomTitle;
    clearWinningHighlights();
    if (gamePlayScrollArea) gamePlayScrollArea.scrollTop = 0;
    lobbyContainer.style.display = 'none';
    gameContainer.style.display = 'flex';
    syncLayoutMode();
    updateSpinButtonUI();
    messageEl.className = 'message';
    messageEl.innerHTML = '<span>💡</span> ကံစမ်းရန် SPIN ကိုနှိပ်ပါ!';
    loadInitialRoomAssets();
}

backLobbyBtn.addEventListener('click', () => {
    if (isSpinning || isLoadingRoom) return;
    stopAutoSpin();
    stopRoomSound();
    fadeOutAndHideWinGold();
    clearWinningHighlights();
    currentRoom = null;
    updateTopShowcaseImages();
    renderRuleModalRows();
    gameContainer.style.display = 'none';
    lobbyContainer.style.display = 'flex';
    syncLayoutMode();
});

function getFiveFallbackSrc() {
    const resolvedFive = getResolvedAsset(currentRoom, '5.png');
    if (resolvedFive) return resolvedFive;
    return currentRoom ? `rooms/${currentRoom}/5.png` : `${DEFAULT_FOLDER}/5.png`;
}

function loadInitialRoomAssets() {
    const primaryFiveSrc = getFiveFallbackSrc();
    const defaultFiveSrc = `${DEFAULT_FOLDER}/5.png`;
    const fallbackSymbolFile = SLOT_SYMBOL_FILES['4'] || `${JOKER_SYMBOL_KEY}.png`;
    const lastResortSrc = getResolvedAsset(currentRoom, fallbackSymbolFile) || `${DEFAULT_FOLDER}/${fallbackSymbolFile}`;

    cells.forEach(cell => {
        if (!cell) return;
        cell.innerHTML = `<img src="${primaryFiveSrc}" alt="5">`;
        const img = cell.querySelector('img');
        if (img) {
            img.onerror = function () {
                if (this.dataset.fbStep !== '1' && this.src !== defaultFiveSrc) {
                    this.dataset.fbStep = '1';
                    this.src = defaultFiveSrc;
                } else if (this.dataset.fbStep !== '2') {
                    this.dataset.fbStep = '2';
                    this.src = lastResortSrc;
                } else {
                    this.onerror = null;
                }
            };
        }
        applySharedBg(cell);
    });

    multCells.forEach(m => {
        if (m) renderMultiplier(m, 500);
    });
}

/* --- Disconnect Alert Handler & Game State Reset --- */
alertOkBtn.addEventListener('click', () => {
    stopAutoSpin();
    alertOverlay.style.display = 'none';
    isLoggedIn = false;
    currentUsername = "";
    score = 0;
    scoreEl.textContent = score;
    renderUserSlot();
    gameContainer.style.display = 'none';
    lobbyContainer.style.display = 'flex';
    syncLayoutMode();
    openLoginModalWithRemember('⚠️ ဆက်သွယ်မှု ပြတ်တောက်သွားပါသည်။');

    resetGameState();
});

function resetGameState() {
    stopAutoSpin();
    stopRoomSound();
    fadeOutAndHideWinGold();
    isSpinning = false;
    spinBtn.disabled = false;
    minusBtn.disabled = false;
    plusBtn.disabled = false;
    betInput.disabled = false;
    if (spinInterval) {
        clearInterval(spinInterval);
        spinInterval = null;
    }
    if (multSpinInterval) {
        clearInterval(multSpinInterval);
        multSpinInterval = null;
    }
    if (spinTimeout) {
        clearTimeout(spinTimeout);
        spinTimeout = null;
    }
    clearWinningHighlights();
    updateSpinButtonUI();
}

/* --- WebSocket Login & Message Handling --- */
function setLoginLoading(isLoading) {
    if (isLoading) {
        btnText.textContent = "Connecting...";
        btnSpinner.style.display = "block";
        loginBtn.disabled = true;
        usernameInput.disabled = true;
        passwordInput.disabled = true;
    } else {
        btnText.textContent = "အကောင့်ဝင်ရန်";
        btnSpinner.style.display = "none";
        loginBtn.disabled = false;
        usernameInput.disabled = false;
        passwordInput.disabled = false;
    }
}

function startBgCountdown() {
    secondsLeft = 10;
    if (countdownTimer) clearInterval(countdownTimer);

    countdownTimer = setInterval(() => {
        secondsLeft--;
        if (secondsLeft <= 0) {
            clearInterval(countdownTimer);
            if (socket && socket.readyState === WebSocket.OPEN) {
                socket.close();
            }
        }
    }, 1000);
}

loginBtn.addEventListener('click', () => {
    const username = usernameInput.value.trim();
    const password = passwordInput.value.trim();

    if (!username || !password) {
        loginError.textContent = '⚠️ Username နှင့် Password ဖြည့်စွက်ပေးပါ!';
        return;
    }

    saveCredentials(username, password);
    loginError.textContent = '';
    setLoginLoading(true);
    startBgCountdown();

    try {
        socket = new WebSocket('wss://yoyo-appease-quickstep.ngrok-free.dev');

        socket.onopen = () => {
            currentUsername = username;
            currentPassword = password;
            const payload = `login_${username}@${password}_0`;
            socket.send(payload);
        };

        socket.onmessage = (event) => {
            if (countdownTimer) clearInterval(countdownTimer);
            const response = event.data.trim();

            if (response === 'login_wrong') {
                loginError.textContent = '⚠️ Username သို့မဟုတ် Password မှားယွင်းနေပါသည်။';
                setLoginLoading(false);
                socket.close();
            } 
            else if (response.startsWith('login_')) {
                const parts = response.split('_');
                let finalUser = currentUsername;
                if (parts.length >= 3) {
                    finalUser = parts[1] || currentUsername;
                    const goldAmount = parseInt(parts[2], 10);
                    
                    if (!isNaN(goldAmount)) {
                        score = goldAmount;
                        scoreEl.textContent = score;
                    }
                }

                currentUsername = finalUser;
                saveCredentials(finalUser, currentPassword);
                isLoggedIn = true;
                setLoginLoading(false);
                loginOverlay.style.display = 'none';
                renderUserSlot();

                if (pendingRoom) {
                    const target = pendingRoom;
                    pendingRoom = null;
                    enterRoom(target.folder, target.label);
                }
            }
            else if (response.startsWith('spin_')) {
                handleServerSpinResponse(response);
            }
        };

        socket.onerror = () => {
            if (countdownTimer) clearInterval(countdownTimer);
            if (isLoggedIn) {
                alertMessage.textContent = '⚠️ Server နှင့် ချိတ်ဆက်မှု ပြတ်တောက်သွားပါသည်!';
                alertOverlay.style.display = 'flex';
            } else {
                loginError.textContent = '⚠️ Server သို့ ချိတ်ဆက်၍ မရပါ!';
                setLoginLoading(false);
            }
        };

        socket.onclose = () => {
            if (countdownTimer) clearInterval(countdownTimer);
            if (isLoggedIn) {
                alertMessage.textContent = '⚠️ Server Disconnect ဖြစ်သွားပါသည်!';
                alertOverlay.style.display = 'flex';
            }
        };

    } catch (err) {
        if (countdownTimer) clearInterval(countdownTimer);
        loginError.textContent = '⚠️ Connection Error ဖြစ်ပေါ်နေပါသည်။';
        setLoginLoading(false);
    }
});

/* --- Symbol, Multiplier & Bet Controls --- */
function renderSymbol(cell, key) {
    if (!cell) return '2';
    const normalizedKey = SLOT_SYMBOL_FILES[key] ? key : '2';
    const fileName = SLOT_SYMBOL_FILES[normalizedKey];
    const imgSrc = getResolvedAsset(currentRoom, fileName) || `${DEFAULT_FOLDER}/${fileName}`;
    cell.innerHTML = `<img src="${imgSrc}" alt="${normalizedKey}">`;
    applySharedBg(cell);
    return normalizedKey;
}

function renderMultiplier(multCell, multNum) {
    if (!multCell) return;
    const normalizedMult = MULTIPLIER_IMAGE_FILES[multNum] ? multNum : 1;
    const fileName = MULTIPLIER_IMAGE_FILES[normalizedMult];
    const labelText = `${normalizedMult}x`;
    const resolvedSrc = getResolvedAsset(currentRoom, fileName);

    applySharedBg(multCell);

    if (!resolvedSrc) {
        multCell.innerHTML = `<span>${labelText}</span>`;
        return;
    }

    multCell.innerHTML = `<img src="${resolvedSrc}" alt="${labelText}">`;
}

function checkDecimal(val) {
    return val.includes('.') || val.includes(',');
}

/* လောင်းကြေး (- / +) Stepper ခလုပ်များ */
minusBtn.addEventListener('click', () => {
    if (isSpinning || autoSpinRemaining > 0) return;
    let currentVal = parseInt(betInput.value, 10) || 100;
    let idx = BET_STEPS.length - 1;
    while (idx >= 0 && BET_STEPS[idx] >= currentVal) idx--;
    if (idx < 0) idx = 0;
    betInput.value = BET_STEPS[idx];
});

plusBtn.addEventListener('click', () => {
    if (isSpinning || autoSpinRemaining > 0) return;
    let currentVal = parseInt(betInput.value, 10) || 100;
    let idx = 0;
    while (idx < BET_STEPS.length && BET_STEPS[idx] <= currentVal) idx++;
    if (idx >= BET_STEPS.length) idx = BET_STEPS.length - 1;
    betInput.value = BET_STEPS[idx];
});

/* --- Winning Line & Joker ('w') Evaluation Logic --- */
function isLineMatchedWithJoker(lineKeys) {
    const [a, b, c] = lineKeys;
    if (!a || !b || !c) return false;

    const nonJokerKeys = [a, b, c].filter(k => k !== JOKER_SYMBOL_KEY);
    if (nonJokerKeys.length === 0) {
        return true;
    }

    const targetKey = nonJokerKeys[0];
    return [a, b, c].every(k => k === targetKey || k === JOKER_SYMBOL_KEY);
}

function checkWin(gridState) {
    let winningLines = 0;
    let hasPureWLine = false;
    const winningIndices = new Set();
    const winningMultIndices = new Set();

    /* တန်း ၃ တန်းနှင့် ထောင့်ဖြတ် ၂ လိုင်းကို စစ်ဆေးခြင်း */
    const lines = [
        { cells: [0, 1, 2], mult: 0 },
        { cells: [3, 4, 5], mult: 1 },
        { cells: [6, 7, 8], mult: 2 },
        { cells: [0, 4, 8], mult: 2 },
        { cells: [2, 4, 6], mult: 0 }
    ];

    for (let line of lines) {
        const [a, b, c] = line.cells;
        const lineKeys = [gridState[a], gridState[b], gridState[c]];
        if (isLineMatchedWithJoker(lineKeys)) {
            winningLines++;
            if (lineKeys.every(k => k === JOKER_SYMBOL_KEY)) {
                hasPureWLine = true;
            }
            winningIndices.add(a);
            winningIndices.add(b);
            winningIndices.add(c);
            winningMultIndices.add(line.mult);
        }
    }

    return {
        winningLines,
        hasPureWLine,
        winningIndices: Array.from(winningIndices),
        winningMultIndices: Array.from(winningMultIndices)
    };
}

/* --- Spin & Auto Spin Controls --- */
function updateSpinButtonUI() {
    if (autoSpinRemaining > 0) {
        spinBtn.textContent = `STOP (${autoSpinRemaining})`;
        spinBtn.classList.add('auto-active');
        spinBtn.disabled = false;
    } else {
        spinBtn.textContent = 'SPIN';
        spinBtn.classList.remove('auto-active');
        spinBtn.disabled = isSpinning;
    }
}

function stopAutoSpin() {
    autoSpinRemaining = 0;
    if (autoSpinNextTimer) {
        clearTimeout(autoSpinNextTimer);
        autoSpinNextTimer = null;
    }
    updateSpinButtonUI();
}

function clearLongPressTimer() {
    if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
    }
}

function validateBetBeforeSpin() {
    const rawVal = betInput.value.trim();
    if (!rawVal || checkDecimal(rawVal)) {
        messageEl.className = 'message error';
        messageEl.innerHTML = '⚠️ ဒသမဂဏန်း ထည့်၍မရပါ!';
        return null;
    }

    const betAmt = parseInt(rawVal, 10);
    if (isNaN(betAmt) || betAmt < 100 || betAmt > score) {
        messageEl.className = 'message error';
        messageEl.innerHTML = '⚠️ လောင်းကြေး ပမာဏမမှန်ကန်ပါ!';
        return null;
    }

    if (!socket || socket.readyState !== WebSocket.OPEN) {
        alertMessage.textContent = '⚠️ Server သို့ ချိတ်ဆက်မထားပါ!';
        alertOverlay.style.display = 'flex';
        return null;
    }

    return betAmt;
}

function executeSingleSpin() {
    if (isSpinning) return;

    const validBet = validateBetBeforeSpin();
    if (!validBet) {
        stopAutoSpin();
        return;
    }

    activeBetAmount = validBet;
    previousScore = score;

    isSpinning = true;
    minusBtn.disabled = true;
    plusBtn.disabled = true;
    betInput.disabled = true;
    updateSpinButtonUI();

    clearWinningHighlights();
    fadeOutAndHideWinGold();
    if (multSpinInterval) {
        clearInterval(multSpinInterval);
        multSpinInterval = null;
    }
    
    messageEl.className = 'message';
    messageEl.textContent = autoSpinRemaining > 0
        ? `Auto Spin လှည့်နေသည် (ကျန် ${autoSpinRemaining})...`
        : 'လှည့်နေသည်...';

    const spinPayload = `spin_${currentUsername}@${currentPassword}_${activeBetAmount}`;
    socket.send(spinPayload);

    const symbolKeys = Object.keys(SLOT_SYMBOL_FILES);
    const multKeys = Object.keys(MULTIPLIER_MAP);
    cells.forEach(cell => cell && cell.classList.add('spinning'));
    multCells.forEach(m => m && m.classList.add('spinning'));
    playRoomSound(currentRoom, 'spin.mp3', { loop: false });

    /* Server အဖြေမလာမီ 100ms တစ်ခါ Symbol/Multiplier များကို ယာယီလှည့်ပြခြင်း */
    spinInterval = setInterval(() => {
        cells.forEach(cell => {
            if (!cell) return;
            const randomKey = symbolKeys[Math.floor(Math.random() * symbolKeys.length)];
            renderSymbol(cell, randomKey);
        });
        multCells.forEach(m => {
            if (!m) return;
            const randomMultKey = multKeys[Math.floor(Math.random() * multKeys.length)];
            renderMultiplier(m, MULTIPLIER_MAP[randomMultKey]);
        });
    }, 100);

    /* 10 စက္ကန့်အတွင်း Server တုံ့ပြန်မှုမရပါက Timeout သတ်မှတ်ခြင်း */
    if (spinTimeout) clearTimeout(spinTimeout);
    spinTimeout = setTimeout(() => {
        if (isSpinning) {
            stopAutoSpin();
            if (spinInterval) {
                clearInterval(spinInterval);
                spinInterval = null;
            }
            if (multSpinInterval) {
                clearInterval(multSpinInterval);
                multSpinInterval = null;
            }
            stopRoomSound();
            clearWinningHighlights();

            alertMessage.textContent = '⚠️ Connection Timeout!';
            alertOverlay.style.display = 'flex';
            if (socket && socket.readyState === WebSocket.OPEN) {
                socket.close();
            }
        }
    }, 10000);
}

function scheduleNextAutoSpinIfNeeded() {
    if (autoSpinRemaining <= 0) {
        updateSpinButtonUI();
        minusBtn.disabled = false;
        plusBtn.disabled = false;
        betInput.disabled = false;
        return;
    }

    if (score < 100 || (parseInt(betInput.value, 10) || 100) > score) {
        stopAutoSpin();
        minusBtn.disabled = false;
        plusBtn.disabled = false;
        betInput.disabled = false;
        messageEl.className = 'message error';
        messageEl.innerHTML = '⚠️ Gold မလုံလောက်သဖြင့် Auto Spin ရပ်သွားပါသည်။';
        return;
    }

    updateSpinButtonUI();
    autoSpinNextTimer = setTimeout(() => {
        autoSpinNextTimer = null;
        if (autoSpinRemaining > 0 && !isSpinning) {
            autoSpinRemaining--;
            updateSpinButtonUI();
            executeSingleSpin();
        }
    }, 650);
}

/* SPIN ခလုပ်ကို ဖိထားလျှင် (Long Press) Auto Spin Picker ဖွင့်ရန် */
spinBtn.addEventListener('pointerdown', () => {
    if (isSpinning || autoSpinRemaining > 0) return;
    longPressTriggered = false;
    clearLongPressTimer();
    longPressTimer = setTimeout(() => {
        longPressTriggered = true;
        if (!isSpinning && autoSpinRemaining === 0) {
            autoSpinOverlay.style.display = 'flex';
        }
    }, 450);
});

spinBtn.addEventListener('pointerup', clearLongPressTimer);
spinBtn.addEventListener('pointerleave', clearLongPressTimer);
spinBtn.addEventListener('pointercancel', clearLongPressTimer);

spinBtn.addEventListener('click', () => {
    clearLongPressTimer();
    if (longPressTriggered) {
        longPressTriggered = false;
        return;
    }

    if (autoSpinRemaining > 0) {
        stopAutoSpin();
        if (!isSpinning) {
            minusBtn.disabled = false;
            plusBtn.disabled = false;
            betInput.disabled = false;
        }
        return;
    }

    executeSingleSpin();
});

document.querySelectorAll('.auto-count-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const count = parseInt(btn.getAttribute('data-auto-count'), 10);
        autoSpinOverlay.style.display = 'none';
        if (!count || isSpinning) return;

        const validBet = validateBetBeforeSpin();
        if (!validBet) return;

        autoSpinRemaining = count - 1;
        updateSpinButtonUI();
        executeSingleSpin();
    });
});

autoCancelBtn.addEventListener('click', () => {
    autoSpinOverlay.style.display = 'none';
});

/* --- Server Spin Result Handler --- */
function handleServerSpinResponse(response) {
    const parts = response.split('_');
    if (parts.length >= 3) {
        if (spinTimeout) {
            clearTimeout(spinTimeout);
            spinTimeout = null;
        }

        setTimeout(() => {
            if (spinInterval) {
                clearInterval(spinInterval);
                spinInterval = null;
            }
            cells.forEach(cell => cell && cell.classList.remove('spinning'));

            const gridString = parts[1];
            const newGold = parseInt(parts[2], 10);

            /* ပထမ 9 လုံးကို 3x3 Symbol Grid အဖြစ် ပုံဖော်ခြင်း */
            const finalGridState = [];
            for (let i = 0; i < cells.length; i++) {
                if (i < gridString.length) {
                    const charCode = gridString.charAt(i);
                    const symbolKey = renderSymbol(cells[i], charCode);
                    finalGridState.push(symbolKey);
                }
            }

            const { winningLines, hasPureWLine, winningIndices, winningMultIndices } = checkWin(finalGridState);

            if (winningLines > 0) {
                winningIndices.forEach(idx => {
                    if (cells[idx]) cells[idx].classList.add('win-glow');
                });

                /* နောက်ဆုံး 3 လုံးကို Multiplier တန်ဖိုးများအဖြစ် ဖတ်ယူခြင်း */
                const rowMults = [];
                for (let j = 0; j < multCells.length; j++) {
                    const multChar = gridString.charAt(9 + j);
                    const multNum = MULTIPLIER_MAP[multChar] || 1;
                    rowMults.push(multNum);
                }

                /* 20x အထက် သို့မဟုတ် Pure 'w' line ပါလျှင် Multiplier ရပ်ချိန် ပိုကြာအောင် နှောင့်နှေးခြင်း */
                const has20xOrAbove = winningMultIndices.some(mIdx => (rowMults[mIdx] || 0) >= 20);
                const baseMultStopDelay = has20xOrAbove ? 1800 : 900;
                const multStopDelay = hasPureWLine ? baseMultStopDelay * 2 : baseMultStopDelay;

                const multKeys = Object.keys(MULTIPLIER_MAP);
                multCells.forEach(m => m && m.classList.add('spinning'));
                multSpinInterval = setInterval(() => {
                    multCells.forEach(m => {
                        if (!m) return;
                        const randomMultKey = multKeys[Math.floor(Math.random() * multKeys.length)];
                        renderMultiplier(m, MULTIPLIER_MAP[randomMultKey]);
                    });
                }, 100);

                setTimeout(() => {
                    if (multSpinInterval) {
                        clearInterval(multSpinInterval);
                        multSpinInterval = null;
                    }
                    stopRoomSound();
                    multCells.forEach(m => m && m.classList.remove('spinning'));

                    for (let j = 0; j < multCells.length; j++) {
                        if (multCells[j]) {
                            renderMultiplier(multCells[j], rowMults[j]);
                        }
                    }

                    applyShowcaseStyleWinAnim(winningIndices, winningMultIndices);

                    let winAmount = 0;
                    if (!isNaN(newGold)) {
                        winAmount = newGold - (previousScore - activeBetAmount);
                        score = newGold;
                        scoreEl.textContent = score;
                    }
                    messageEl.className = 'message win';
                    messageEl.innerHTML = `🎉 ${winningLines} လိုင်းတူပြီး ${winAmount} ပေါက်ပါသည်!`;

                    isSpinning = false;
                    updateSpinButtonUI();

                    /* လောင်းကြေး၏ 10 ဆ နှင့်အထက် ပေါက်ပါက Big Win Popup + Gold Rain ပြသခြင်း */
                    const isBigWin10xOrAbove = winAmount >= activeBetAmount * 10;

                    if (isBigWin10xOrAbove) {
                        stopAutoSpin();
                        minusBtn.disabled = false;
                        plusBtn.disabled = false;
                        betInput.disabled = false;
                        setTimeout(() => {
                            winAmountText.innerHTML = `🎉 ${winAmount} ပေါက်ပါသည်!`;
                            winOverlay.style.display = 'flex';
                            triggerWinGoldRain();
                            playRoomSound(currentRoom, 'win.mp3', { loop: false });
                        }, 800);
                    } else {
                        scheduleNextAutoSpinIfNeeded();
                    }
                }, multStopDelay);
            } else {
                /* မပေါက်သည့်အခါ Multiplier များကို ရပ်ပြီး Score အပ်ဒိတ်လုပ်ခြင်း */
                stopRoomSound();
                multCells.forEach(m => m && m.classList.remove('spinning'));
                for (let j = 0; j < multCells.length; j++) {
                    const multChar = gridString.charAt(9 + j);
                    const multNum = MULTIPLIER_MAP[multChar] || 1;
                    if (multCells[j]) {
                        renderMultiplier(multCells[j], multNum);
                    }
                }

                if (!isNaN(newGold)) {
                    score = newGold;
                    scoreEl.textContent = score;
                }
                messageEl.className = 'message';
                messageEl.innerHTML = '<span>😢</span> မထိပါဘူး၊ ထပ်ကြိုးစားပါ!';

                isSpinning = false;
                updateSpinButtonUI();
                scheduleNextAutoSpinIfNeeded();
            }
        }, 1000);
    }
}
