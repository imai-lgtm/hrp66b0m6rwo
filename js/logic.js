// おかいものパズルのルール（画面は描かない）。Node でもブラウザでも同じように動く
// 遊び方：同じ食材を3つ以上なぞってつなぐ → かごへ。今日のおかずの材料をそろえると完成。
import { COURSES } from './data.js';

export const CONFIG = {
  cols: 6,
  rows: 7,
  minChain: 3,
  duration: 40,         // 1回の時間（秒）
  readyTime: 1.6,       // 「よーい」の時間
  recipeTimeBonus: 4,   // おかずが1品できるごとに時間がのびる（秒）
  maxExtend: 16,        // のびる時間の上限（落ちコン・スキルで止まる時間を足しても、1回は長くても約80秒）
  saleTime: 6,          // タイムセール（とくてん2ばい）の長さ
  saleRate: 2,
  comboWindow: 2.2,     // この秒数の中で次をつなぐと「れんさ」
  specialAt: 7,         // 7つ以上つなぐと はとっぴーパネル
  boxStart: 6,          // 品出しのダンボールが出はじめる時間
  boxChance: 0.06,
  boxMax: 3,
  needBias: 1.7,        // 足りない材料は出やすくする（ムリゲー防止）
  chainGrow: 0.25,     // 長くつなぐほど1つあたりの点が増える割合
  recipePoints: 300,
  boxPoints: 120,
  goldPoints: 200,
  hintAfter: 5,         // 5秒さわらないとヒントが光る
  cascadeMin: 6,        // 落ちてきた食材が、同じ食材と上下左右に6つ以上くっつくと自動で消える（落ちコン）
  cascadeDelay: 0.38,   // 落ちコンの1段ごとの間（この間は時間が止まる）
  cascadeGrow: 0.3,     // 落ちコンの段が進むほど点が増える割合
  skillNeed: 90,        // 食材をこれだけ集めると はとっぴーのスキルが使える
  skillPoints: 20,      // スキルで集めた1つあたりの点
  skillTime: 1.0,       // スキルの演出の長さ（この間は時間が止まる）
  skillFillTime: 30,    // 何もしなくても、この秒数でゲージが満タンになる（小さな子も1回は使える）
};

export const DT = 1 / 60;

export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 長くつなぐほど1つあたりの点が増える（chainGrow 0.25 なら 3つ=30・5つ=75・7つ=140）
export function chainPoints(n, grow = CONFIG.chainGrow) {
  return Math.round(10 * n * (1 + Math.max(0, n - 3) * grow));
}

const DIRS8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DIRS4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];

export const isWild = (cell) => !!cell && (cell.sp === 'hatoppy' || cell.sp === 'gold');
export const isFood = (cell) => !!cell && !cell.box && !cell.sp;

// options: { config, random, course（メニューの種類）, startRecipe（はじめのメニュー）, rename（イベントでの名前）, gold, boost, hatoppy, skillFull }
export function createGame(options = {}) {
  const config = { ...CONFIG, ...(options.config || {}) };
  const random = options.random || Math.random;
  const season = COURSES[options.course] || COURSES.home;
  const rename = options.rename || {};
  let nextId = 1;

  const g = {
    config,
    season,
    phase: 'ready',
    elapsed: 0,
    readyLeft: config.readyTime,
    extended: 0,
    bonusTime: options.boost || 0,
    grid: [],
    score: 0,
    combo: 0,
    lastChainAt: -99,
    maxCombo: 0,
    saleLeft: 0,
    chains: 0,
    maxChain: 0,
    tiles: 0,
    boxesOpened: 0,
    specialsMade: 0,
    recipeIndex: 0,
    recipe: null,
    recipesDone: 0,
    dishes: [],
    dishIds: [],        // 作ったメニューの id（メニューごとの記録に使う）
    collected: {},      // 食材ごとに集めた数（お店に届ける）
    events: [],         // 画面に伝えるできごと（画面が読んだら消す）
    idle: 0,
    acc: 0,
    busy: 0,            // 落ちコン・スキルの演出中（時間が止まり、なぞれない）
    paused: 0,          // 止まっていた時間の合計
    pendingCascade: false,
    cascadeStep: 0,
    cascades: 0,
    maxCascade: 0,
    skill: 0,           // はとっぴーのスキルのたまり具合（0〜1）
    skillsUsed: 0,
    moved: new Set(),   // 直前に落ちてきたタイル（落ちコンの判定に使う）
  };
  if (options.skillFull) g.skill = 1;
  const startRecipe = options.startRecipe || 0;

  // ---------- 盤面 ----------
  function weights() {
    const missing = g.recipe ? g.recipe.kinds.filter((k) => g.recipe.got[k] < g.recipe.need[k]) : [];
    return season.kinds.map((k) => (missing.includes(k) ? config.needBias : 1));
  }
  function pickKind() {
    const w = weights();
    const sum = w.reduce((s, x) => s + x, 0);
    let r = random() * sum;
    for (let i = 0; i < w.length; i++) {
      r -= w[i];
      if (r < 0) return season.kinds[i];
    }
    return season.kinds[season.kinds.length - 1];
  }
  const newTile = (kind) => ({ id: nextId++, kind, sp: null, box: false, drop: 0 });
  const inside = (r, c) => r >= 0 && r < config.rows && c >= 0 && c < config.cols;
  const at = (r, c) => (inside(r, c) ? g.grid[r][c] : null);
  g.at = at;

  function boxCount() {
    let n = 0;
    for (const row of g.grid) for (const t of row) if (t && t.box) n++;
    return n;
  }

  function fill() {
    g.grid = [];
    for (let r = 0; r < config.rows; r++) {
      g.grid.push([]);
      for (let c = 0; c < config.cols; c++) g.grid[r].push(newTile(pickKind()));
    }
    const place = (sp) => {
      for (let tries = 0; tries < 30; tries++) {
        const r = 2 + Math.floor(random() * (config.rows - 3));
        const c = Math.floor(random() * config.cols);
        if (g.grid[r][c].sp) continue;
        g.grid[r][c] = { id: nextId++, kind: sp, sp, box: false, drop: 0 };
        return;
      }
    };
    for (let i = 0; i < (options.gold || 0); i++) place('gold');
    for (let i = 0; i < (options.hatoppy || 0); i++) place('hatoppy');
    ensureMove();
  }

  // ---------- つなげるか ----------
  function pathKind(path) {
    for (const [r, c] of path) {
      const t = at(r, c);
      if (isFood(t)) return t.kind;
    }
    return null;
  }
  const adjacent = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) === 1;

  g.canLink = (path, r, c) => {
    const t = at(r, c);
    if (!t || t.box) return false;
    if (path.some(([pr, pc]) => pr === r && pc === c)) return false;
    if (path.length === 0) return true;
    if (!adjacent(path[path.length - 1], [r, c])) return false;
    if (isWild(t)) return true;
    const k = pathKind(path);
    return k === null || k === t.kind;
  };

  g.isValidChain = (path) => {
    if (path.length === 1) return at(path[0][0], path[0][1])?.sp === 'hatoppy';
    if (path.length < config.minChain) return false;
    for (let i = 0; i < path.length; i++) {
      const sub = path.slice(0, i);
      if (!g.canLink(sub, path[i][0], path[i][1])) return false;
    }
    return true;
  };

  // ---------- 動ける組があるか（なければ混ぜ直す） ----------
  function hasMove() {
    const seen = new Set();
    for (let r = 0; r < config.rows; r++) {
      for (let c = 0; c < config.cols; c++) {
        const t = at(r, c);
        if (!t || t.box) continue;
        if (t.sp === 'hatoppy') return true;
        if (!isFood(t) || seen.has(r * 10 + c)) continue;
        // 同じ食材（＋金のパネル）でつながっている数
        const stack = [[r, c]];
        const comp = new Set([r * 10 + c]);
        while (stack.length) {
          const [cr, cc] = stack.pop();
          for (const [dr, dc] of DIRS8) {
            const nr = cr + dr;
            const nc = cc + dc;
            const n = at(nr, nc);
            if (!n || comp.has(nr * 10 + nc)) continue;
            if ((isFood(n) && n.kind === t.kind) || isWild(n)) {
              comp.add(nr * 10 + nc);
              stack.push([nr, nc]);
            }
          }
        }
        for (const k of comp) if (isFood(at(Math.floor(k / 10), k % 10))) seen.add(k);
        if (comp.size >= config.minChain) return true;
      }
    }
    return false;
  }
  function ensureMove() {
    let tries = 0;
    while (!hasMove() && tries < 50) {
      for (const row of g.grid) for (const t of row) if (isFood(t)) t.kind = pickKind();
      tries++;
      if (g.phase === 'play') g.events.push({ type: 'shuffle' });
    }
  }
  g.hasMove = hasMove;

  // ---------- おかず ----------
  function setRecipe() {
    // はじめのメニューは選んだもの（options.startRecipe）。完成すると同じコースの次のメニューへ。一周すると材料が少し増える
    const base = season.menu[(g.recipeIndex + startRecipe) % season.menu.length];
    const round = Math.floor(g.recipeIndex / season.menu.length);
    const need = {};
    for (const [k, v] of Object.entries(base.need)) need[k] = Math.round(v * (1 + round * 0.35));
    const got = {};
    for (const k of Object.keys(need)) got[k] = 0;
    g.recipe = { id: base.id, name: rename[base.id] || base.name, img: base.img, need, got, kinds: Object.keys(need) };
  }

  // ---------- 落とす・足す ----------
  function gravity() {
    g.moved = new Set();
    for (let c = 0; c < config.cols; c++) {
      let write = config.rows - 1;
      for (let r = config.rows - 1; r >= 0; r--) {
        const t = g.grid[r][c];
        if (t) {
          if (write !== r) {
            g.grid[write][c] = t;
            g.grid[r][c] = null;
            t.drop = write - r;
            g.moved.add(t.id);
          }
          write--;
        }
      }
      let k = 0;
      for (let r = write; r >= 0; r--) {
        k++;
        let t;
        if (g.elapsed >= config.boxStart && boxCount() < config.boxMax && random() < config.boxChance) {
          t = { id: nextId++, kind: 'box', sp: null, box: true, drop: 0 };
        } else {
          t = newTile(pickKind());
        }
        t.drop = r + k + 0.5; // 画面の上から落ちてくる
        g.grid[r][c] = t;
        g.moved.add(t.id);
      }
    }
  }

  // ---------- なぞり終わり ----------
  g.submit = (path) => {
    if (g.phase !== 'play' || g.busy > 0 || !g.isValidChain(path)) return { ok: false, busy: g.busy > 0 };
    g.idle = 0;
    for (const row of g.grid) for (const t of row) if (t) t.drop = 0;
    const kind = pathKind(path);
    const remove = new Map(); // key → [r,c]
    const key = (r, c) => r * 10 + c;
    let usedHatoppy = false;
    let gold = 0;
    for (const [r, c] of path) {
      remove.set(key(r, c), [r, c]);
      const t = at(r, c);
      if (t.sp === 'hatoppy') usedHatoppy = true;
      if (t.sp === 'gold') gold++;
    }
    // はとっぴーパネル：同じ食材を盤面ぜんぶ集める／1つだけなら周りをまとめて
    if (usedHatoppy) {
      if (kind) {
        for (let r = 0; r < config.rows; r++) for (let c = 0; c < config.cols; c++) {
          const t = at(r, c);
          if (isFood(t) && t.kind === kind) remove.set(key(r, c), [r, c]);
        }
      } else {
        for (const [r, c] of path) for (const [dr, dc] of [...DIRS8, [0, 0]]) {
          const t = at(r + dr, c + dc);
          if (t && !t.box) remove.set(key(r + dr, c + dc), [r + dr, c + dc]);
        }
      }
    }
    // 品出しのダンボール：となり（上下左右）でつなぐと開く
    const boxes = new Map();
    for (const [r, c] of remove.values()) for (const [dr, dc] of DIRS4) {
      const t = at(r + dr, c + dc);
      if (t && t.box) boxes.set(key(r + dr, c + dc), [r + dr, c + dc]);
    }

    // 点数
    const now = g.elapsed;
    g.combo = now - g.lastChainAt <= config.comboWindow ? g.combo + 1 : 1;
    g.lastChainAt = now;
    g.maxCombo = Math.max(g.maxCombo, g.combo);
    const extra = remove.size - path.length;
    let pts = chainPoints(path.length, config.chainGrow) + extra * 15 + gold * config.goldPoints;
    pts = Math.round(pts * (1 + Math.min(g.combo - 1, 5) * 0.1));
    const sale = g.saleLeft > 0;
    if (sale) pts *= config.saleRate;
    pts += boxes.size * config.boxPoints;
    g.score += pts;

    // 集めた食材（金のパネルは、つないだ食材として数える）
    count(remove.values(), kind);
    g.chains++;
    g.maxChain = Math.max(g.maxChain, path.length);

    const cells = [...remove.values()].map(([r, c]) => ({ r, c, kind: at(r, c).kind, sp: at(r, c).sp }));
    const boxCells = [...boxes.values()].map(([r, c]) => ({ r, c }));
    for (const [r, c] of remove.values()) g.grid[r][c] = null;
    for (const [r, c] of boxes.values()) g.grid[r][c] = null;
    g.boxesOpened += boxes.size;

    // 7つ以上で はとっぴーパネル（最後になぞった場所に出る）
    let special = null;
    if (path.length >= config.specialAt) {
      const [r, c] = path[path.length - 1];
      g.grid[r][c] = { id: nextId++, kind: 'hatoppy', sp: 'hatoppy', box: false, drop: 0 };
      special = { r, c };
      g.specialsMade++;
    }
    gravity();
    if (special) g.moved.delete(g.grid[special.r][special.c]?.id);

    g.events.push({ type: 'chain', cells, path: path.map(([r, c]) => ({ r, c })), kind, points: pts, combo: g.combo, sale, boxes: boxCells, special, hatoppy: usedHatoppy });
    checkRecipe();
    g.cascadeStep = 0;
    scheduleCascade(0);
    return { ok: true, points: pts };
  };

  // 集めた食材を数える（お店に届ける数・おかずの材料・スキルのゲージ）
  function count(cells, kind) {
    let n = 0;
    for (const [r, c] of cells) {
      const t = at(r, c);
      const k = isFood(t) ? t.kind : t && t.sp === 'gold' ? kind : null;
      if (!k) continue;
      n++;
      g.collected[k] = (g.collected[k] || 0) + 1;
      if (g.recipe && k in g.recipe.need) g.recipe.got[k] = Math.min(g.recipe.need[k], g.recipe.got[k] + 1);
    }
    g.tiles += n;
    const before = g.skill;
    g.skill = Math.min(1, g.skill + n / config.skillNeed);
    if (before < 1 && g.skill >= 1) g.events.push({ type: 'skillReady' });
    return n;
  }

  // メニュー完成？
  function checkRecipe() {
    if (!(g.recipe && g.recipe.kinds.every((k) => g.recipe.got[k] >= g.recipe.need[k]))) return;
    g.score += config.recipePoints;
    g.recipesDone++;
    g.dishes.push(g.recipe.name);
    g.dishIds.push(g.recipe.id);
    const add = Math.min(config.recipeTimeBonus, config.maxExtend - g.extended);
    g.extended += add;
    g.saleLeft = config.saleTime;
    g.events.push({ type: 'recipe', name: g.recipe.name, img: g.recipe.img, timeBonus: add, points: config.recipePoints });
    g.recipeIndex++;
    setRecipe();
  }

  // ---------- 落ちコン ----------
  // 落ちてきたタイルをふくむ、同じ食材の上下左右のかたまり（cascadeMin 以上）
  function findClusters() {
    const seen = new Set();
    const out = [];
    for (let r = 0; r < config.rows; r++) for (let c = 0; c < config.cols; c++) {
      const t = at(r, c);
      if (!isFood(t) || seen.has(r * 10 + c)) continue;
      const comp = [[r, c]];
      seen.add(r * 10 + c);
      for (let i = 0; i < comp.length; i++) {
        const [cr, cc] = comp[i];
        for (const [dr, dc] of DIRS4) {
          const n = at(cr + dr, cc + dc);
          const k = (cr + dr) * 10 + cc + dc;
          if (isFood(n) && n.kind === t.kind && !seen.has(k)) { seen.add(k); comp.push([cr + dr, cc + dc]); }
        }
      }
      if (comp.length >= config.cascadeMin && comp.some(([a, b]) => g.moved.has(at(a, b).id))) out.push(comp);
    }
    return out;
  }
  g.findClusters = findClusters;
  function scheduleCascade(wait) {
    if (wait > 0 || findClusters().length) {
      g.busy = Math.max(wait, config.cascadeDelay);
      g.pendingCascade = true;
    } else {
      g.pendingCascade = false;
      ensureMove();
    }
  }
  function runCascade() {
    const clusters = findClusters();
    if (!clusters.length) { g.pendingCascade = false; ensureMove(); return; }
    g.cascadeStep++;
    g.cascades++;
    g.maxCascade = Math.max(g.maxCascade, g.cascadeStep);
    g.combo++;
    g.lastChainAt = g.elapsed;
    g.maxCombo = Math.max(g.maxCombo, g.combo);
    const key = (r, c) => r * 10 + c;
    const remove = new Map();
    for (const comp of clusters) for (const [r, c] of comp) remove.set(key(r, c), [r, c]);
    const boxes = new Map();
    for (const [r, c] of remove.values()) for (const [dr, dc] of DIRS4) {
      const t = at(r + dr, c + dc);
      if (t && t.box) boxes.set(key(r + dr, c + dc), [r + dr, c + dc]);
    }
    let pts = 0;
    for (const comp of clusters) pts += chainPoints(comp.length, config.chainGrow);
    pts = Math.round(pts * (1 + g.cascadeStep * config.cascadeGrow) * (1 + Math.min(g.combo - 1, 5) * 0.1));
    const sale = g.saleLeft > 0;
    if (sale) pts *= config.saleRate;
    pts += boxes.size * config.boxPoints;
    g.score += pts;
    count(remove.values(), null);
    const cells = [...remove.values()].map(([r, c]) => ({ r, c, kind: at(r, c).kind, sp: null }));
    const boxCells = [...boxes.values()].map(([r, c]) => ({ r, c }));
    for (const [r, c] of remove.values()) g.grid[r][c] = null;
    for (const [r, c] of boxes.values()) g.grid[r][c] = null;
    g.boxesOpened += boxes.size;
    for (const row of g.grid) for (const t of row) if (t) t.drop = 0;
    gravity();
    g.events.push({ type: 'cascade', cells, boxes: boxCells, step: g.cascadeStep, points: pts, combo: g.combo, sale });
    checkRecipe();
    scheduleCascade(0);
  }

  // ---------- はとっぴーのスキル：足りない食材を盤面からまとめて集める ----------
  g.canSkill = () => g.phase === 'play' && g.busy <= 0 && g.skill >= 1;
  g.useSkill = () => {
    if (!g.canSkill()) return null;
    const onBoard = {};
    for (const row of g.grid) for (const t of row) if (isFood(t)) onBoard[t.kind] = (onBoard[t.kind] || 0) + 1;
    let kind = null;
    if (g.recipe) {
      let best = -1;
      for (const k of g.recipe.kinds) {
        const lack = g.recipe.need[k] - g.recipe.got[k];
        if (lack > 0 && onBoard[k] && lack * 10 + onBoard[k] > best) { best = lack * 10 + onBoard[k]; kind = k; }
      }
    }
    if (!kind) kind = Object.keys(onBoard).sort((a, b) => onBoard[b] - onBoard[a])[0];
    if (!kind) return null;
    const key = (r, c) => r * 10 + c;
    const remove = new Map();
    for (let r = 0; r < config.rows; r++) for (let c = 0; c < config.cols; c++) {
      const t = at(r, c);
      if ((isFood(t) && t.kind === kind) || (t && t.box)) remove.set(key(r, c), [r, c]);
    }
    g.idle = 0;
    g.skill = 0;
    g.skillsUsed++;
    g.combo = g.elapsed - g.lastChainAt <= config.comboWindow ? g.combo + 1 : 1;
    g.lastChainAt = g.elapsed;
    g.maxCombo = Math.max(g.maxCombo, g.combo);
    const sale = g.saleLeft > 0;
    let boxN = 0;
    for (const [r, c] of remove.values()) if (at(r, c).box) boxN++;
    const pts = (remove.size - boxN) * config.skillPoints * (sale ? config.saleRate : 1) + boxN * config.boxPoints;
    g.score += pts;
    for (const row of g.grid) for (const t of row) if (t) t.drop = 0;
    count(remove.values(), kind);
    const cells = [...remove.values()].map(([r, c]) => ({ r, c, kind: at(r, c).kind, sp: at(r, c).sp, box: at(r, c).box }));
    for (const [r, c] of remove.values()) g.grid[r][c] = null;
    g.boxesOpened += boxN;
    gravity();
    g.events.push({ type: 'skill', cells, kind, points: pts, combo: g.combo, sale });
    checkRecipe();
    g.cascadeStep = 0;
    scheduleCascade(config.skillTime);
    return { kind, points: pts };
  };

  // ---------- 時間 ----------
  g.timeLeft = () => Math.max(0, config.duration + g.extended + g.bonusTime - g.elapsed);
  g.step = (dt) => {
    if (g.phase === 'ready') {
      g.readyLeft -= dt;
      if (g.readyLeft <= 0) {
        g.phase = 'play';
        g.events.push({ type: 'go' });
      }
      return;
    }
    if (g.phase !== 'play') return;
    if (g.busy > 0) {
      g.busy -= dt;
      g.paused += dt;
      if (g.busy <= 0) { g.busy = 0; if (g.pendingCascade) runCascade(); }
      return;
    }
    g.elapsed += dt;
    g.idle += dt;
    if (g.skill < 1) {
      g.skill = Math.min(1, g.skill + dt / config.skillFillTime);
      if (g.skill >= 1) g.events.push({ type: 'skillReady' });
    }
    if (g.saleLeft > 0) g.saleLeft = Math.max(0, g.saleLeft - dt);
    if (g.timeLeft() <= 0) {
      g.phase = 'result';
      g.events.push({ type: 'end' });
    }
  };
  // 実際に過ぎた時間を、一定の刻みで追いかける（遅い端末でも時間が正しい）
  g.advance = (realDt) => {
    g.acc += Math.min(Math.max(realDt, 0), 0.5);
    while (g.acc >= DT) {
      g.step(DT);
      g.acc -= DT;
    }
  };

  g.start = () => {
    g.phase = 'ready';
    g.readyLeft = config.readyTime;
    setRecipe();
    fill();
  };

  g.result = () => ({
    score: g.score,
    recipesDone: g.recipesDone,
    dishes: [...g.dishes],
    dishIds: [...g.dishIds],
    course: options.course || 'home',
    chains: g.chains,
    maxChain: g.maxChain,
    maxCombo: g.maxCombo,
    tiles: g.tiles,
    boxesOpened: g.boxesOpened,
    collected: { ...g.collected },
    cascades: g.cascades,
    maxCascade: g.maxCascade,
    skillsUsed: g.skillsUsed,
    time: Math.round(g.elapsed),
    realTime: Math.round(g.elapsed + g.paused),
  });

  g.findChains = (limit) => findChains(g, limit);
  return g;
}

// ---------- つなげる道を探す（ヒント・自動プレイ役で使う） ----------
// 各マスから、つなげる道をいくつか探して返す（長い順）
export function findChains(g, limit = 400) {
  const { rows, cols, minChain } = g.config;
  const out = [];
  let budget = limit * 40;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const t = g.at(r, c);
      if (!t || t.box) continue;
      if (t.sp === 'hatoppy') out.push([[r, c]]);
      if (!isFood(t)) continue;
      // 深さ優先で、いちばん長い道を探す
      let best = null;
      const path = [[r, c]];
      const dfs = () => {
        if (--budget < 0) return;
        if (!best || path.length > best.length) best = path.map((p) => [...p]);
        if (path.length >= 12) return;
        const [lr, lc] = path[path.length - 1];
        for (const [dr, dc] of DIRS8) {
          const nr = lr + dr;
          const nc = lc + dc;
          if (g.canLink(path, nr, nc)) {
            path.push([nr, nc]);
            dfs();
            path.pop();
          }
        }
      };
      dfs();
      if (best && best.length >= minChain) out.push(best);
    }
  }
  out.sort((a, b) => b.length - a.length);
  return out;
}
