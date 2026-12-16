/* --- Folder, Cache & Storage Configuration --- */
const DEFAULT_FOLDER = 'default';
const JOKER_SYMBOL_KEY = 'w';
const SHARED_BG_FILE = 'bg.png';
const ROOM_CACHE_NAME = 'mini-slot-room-assets-v1';

const SAVED_USER_KEY = 'mini_slot_remember_user_v1';
const SAVED_PASS_KEY = 'mini_slot_remember_pass_v1';

/* ------------------------------------------------------------------
 * စိတ်ကြိုက် စီနိုင်သော 3x4 (12 slots) အစီအစဉ်:
 * - type: 'symbol', index: 0..8  (3x3 symbol cell နေရာ)
 * - type: 'mult',   index: 0..2  (multiplier slot နေရာ)
 * ------------------------------------------------------------------ */
const GRID_3X4_LAYOUT = [
    { type: 'symbol', index: 0 }, { type: 'symbol', index: 1 }, { type: 'symbol', index: 2 }, { type: 'mult', index: 0 },
    { type: 'symbol', index: 3 }, { type: 'symbol', index: 4 }, { type: 'symbol', index: 5 }, { type: 'mult', index: 1 },
    { type: 'symbol', index: 6 }, { type: 'symbol', index: 7 }, { type: 'symbol', index: 8 }, { type: 'mult', index: 2 }
];

/* ဂိမ်းစည်းမျဉ်း Modal ထဲတွင် ပြသမည့် Payout အချိုးများ */
const RULE_PAYOUT_TIERS = [
    { file: '1.png', pct: '10%' },
    { file: '2.png', pct: '20%' },
    { file: '3.png', pct: '30%' },
    { file: '4.png', pct: '50%' },
    { file: '5.png', pct: '100%' },
    { file: 'w.png', pct: '200%' }
];

/* rooms/rooms.json ဖတ်မရလျှင် အသုံးပြုမည့် Backup Room List */
const EMBEDDED_ROOMS_JSON = [
    { "folder": "hiddengold", "label": "HIDDEN GOLD", "name": "Hidden Gold" }
];

/* Room တစ်ခုစီအတွက် Download / Cache လုပ်မည့် Asset ဖိုင်စာရင်း */
const ROOM_ASSET_MANIFEST = [
    'i.png',
    SHARED_BG_FILE,
    '1.png', '2.png', '3.png', '4.png', '5.png', 'w.png',
    '1x.png', '2x.png', '5x.png', '10x.png',
    '20x.png', '50x.png', '100x.png', '500x.png',
    'spin.mp3', 'win.mp3'
];

/* Room ဖိုင်မရှိပါက default/ မှ Fallback ယူခွင့်ပြုထားသော ဖိုင်များ */
const FALLBACK_ELIGIBLE_FILES = new Set([
    SHARED_BG_FILE,
    '1.png', '2.png', '3.png', '4.png', '5.png', 'w.png',
    '1x.png', '2x.png', '5x.png', '10x.png',
    '20x.png', '50x.png', '100x.png', '500x.png',
    'spin.mp3', 'win.mp3'
]);

/* Symbol Key နှင့် ပုံဖိုင် တွဲဆက်ချက် */
const SLOT_SYMBOL_FILES = {
    '1': '1.png',
    '2': '2.png',
    '3': '3.png',
    '4': '4.png',
    '5': '5.png',
    'w': 'w.png'
};

/* Server Grid String ထဲမှ Multiplier Code နှင့် ဆတန်ဖိုး တွဲဆက်ချက် */
const MULTIPLIER_MAP = {
    '1': 1, '2': 2, '3': 5, '4': 10, '5': 20, '6': 50, '7': 100, '8': 500
};

/* Multiplier ဆတန်ဖိုးနှင့် ပုံဖိုင် တွဲဆက်ချက် */
const MULTIPLIER_IMAGE_FILES = {
    1: '1x.png', 2: '2x.png', 5: '5x.png', 10: '10x.png', 20: '20x.png', 50: '50x.png', 100: '100x.png', 500: '500x.png'
};

/* လောင်းကြေး (- / +) ပြောင်းလဲနိုင်သော အဆင့်များ */
const BET_STEPS = [100, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
