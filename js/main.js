// 画面と操作。ルールは logic.js（パズル）と meta.js（日をまたぐ部分）
import { createGame, seededRandom } from './logic.js';
import { FOODS, COURSES, COURSE_ORDER, ALL_RECIPES, LIMITED_RECIPES, findRecipe, GOLD_NEED, GOLD_RATE, LIMITED_RATE, RECIPE_STARS, RECIPE_STAR_RATE, SHOPS, SHOP_LEVELS, SHOP_LEVEL_NAMES, SHOP_COUPON_OFF, EXCHANGE, ITEMS, DAILY_PLAYS, expToNext } from './data.js';
import { newMeta, courseOpen, isLimited, limitedNow, hasGold, recipeRate, recipeName, recipeStars, osusume, nextUnlock, beginPlay, finishPlay, checkIn, receiptBoost, exchange, nextDay, playsLeft, playsMax, townLevel, shopUnlocked, todayItems } from './meta.js';
import { sound } from './sound.js';
import { startCamera, stopCamera, detectCode, snapshot, readReceipt } from './scanner.js';

const params = new URLSearchParams(location.search);
const TS = Math.max(0.1, Number(params.get('ts')) || 1);   // 倍速（テスト用）
let scanMode = '';   // カメラで読み取り中なら 'qr' か 'receipt'
let scanTimers = [];
const SEED = params.get('seed') ? Number(params.get('seed')) : null;
const SAVE_KEY = 'heiwado-town-demo-v1';
const $ = (id) => document.getElementById(id);
// 保存データから画面に出す文字は、タグとして読まれないようにする
const esc = (t) => String(t).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const app = $('app');

// ---------- 保存（この端末の中だけ。個人情報はあつかわない） ----------
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && (s.v === 1 || s.v === 2 || s.v === 3)) {
      const base = newMeta();
      return { ...base, ...s, v: 3, recipes: { ...(s.recipes || {}) }, items: { ...base.items, ...(s.items || {}) }, shops: { ...base.shops, ...s.shops } };
    }
  } catch { /* 保存できない環境でも動く */ }
  return newMeta();
}
function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(meta)); } catch { /* 何もしない */ }
}
let meta = load();
if (Number(params.get('month')) >= 1 && Number(params.get('month')) <= 12) meta.month = Number(params.get('month'));
const seasonClass = () => `season-${[12, 1, 2].includes(meta.month) ? 'winter' : 'normal'}`;

// ---------- 画像 ----------
const IMG = {};
function img(src) {
  if (!IMG[src]) { IMG[src] = new Image(); IMG[src].src = src; }
  return IMG[src];
}
const foodSrc = (k) => `img/food/${k}.webp`;
const dishSrc = (k) => `img/dish/${k}.webp`;
for (const k of [...Object.keys(FOODS), 'gold', 'hatoppy']) img(foodSrc(k));
img('img/item/box.webp');
for (const pose of ['cheer', 'joy', 'peace', 'surprise', 'wave', 'basket']) img(`img/hatoppy/${pose}.webp`);
const itemById = (id) => ITEMS.find((x) => x.id === id);
const itemsHTML = (list) => list.map((x, i, all) => { const it = itemById(x.id || x); return `<span class="it"><img src="${it.img}" alt="">${it.name}${i < all.length - 1 ? '・' : ''}</span>`; }).join('');

// 食材ごとの粒の色
const COLOR = {
  carrot: '#ff8a2a', onion: '#e9b35a', potato: '#c9a060', meat: '#f07b8a', cabbage: '#7ccf5a', hakusai: '#c8e89a', negi: '#8fd06a',
  tofu: '#f1ead2', fish: '#7fb5e0', nori: '#4f7a4a', rice: '#fff6dc', egg: '#ffd23e', cucumber: '#4fae4a', shrimp: '#ff7a5a',
  tomato: '#e8473c', gold: '#ffd23e', hatoppy: '#ffffff', box: '#d9a25a',
  bread: '#f3c27a', cheese: '#ffd84a', strawberry: '#ff4f5e', banana: '#ffe14a', milk: '#cfe6ff', chocolate: '#8a5232',
};

// ---------- 画面の切りかえ ----------
let current = 'title';
const MODALS = ['menu', 'result', 'exchange', 'checkin', 'demo', 'shop', 'wallet'];
let modalBase = 'town';
let howtoFrom = 'town';
function show(id) {
  if (scanMode) closeScanner();
  const base = id === 'result' ? 'play' : modalBase;
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id && !(MODALS.includes(id) && s.id === base);
  current = id;
  app.dataset.screen = id;
  $('btn-demo').hidden = id === 'demo';
  document.body.className = seasonClass();
  if (id === 'town') renderTown();
  sound.bgm(id === 'play' ? 'puzzle' : id === 'result' ? 'result' : 'town');
}

// ---------- お店の中（ホーム） ----------
// 看板の位置（店内マップ 1024x1536 の中の、無地の吊り看板のまん中）
const SIGN_POS = {
  yaoya: [274, 231], sakana: [749, 231], niku: [274, 574],
  pan: [748, 574], souzai: [274, 925], okashi: [749, 925],
};
const stars = (lv) => [1, 2, 3].map((i) => `<i class="${lv >= i ? 'on' : ''}">★</i>`).join('');
function shopPct(st) {
  const next = SHOP_LEVELS[st.lv + 1];
  const prev = SHOP_LEVELS[st.lv];
  return next ? Math.min(100, ((st.xp - prev) / (next - prev)) * 100) : 100;
}
function renderStatus() {
  $('st-lv').textContent = meta.lv;
  const need = expToNext(meta.lv);
  $('st-exp-bar').style.width = `${Math.min(100, (meta.exp / need) * 100)}%`;
  $('st-next').innerHTML = `次のレベルまで あと <b>${need - meta.exp}</b>`;
  $('st-medal').textContent = meta.medals.toLocaleString();
  $('t-day').textContent = meta.day;
  $('t-streak').textContent = meta.streak;
  $('t-streak-chip').classList.toggle('hot', meta.streak >= 3);
  const total = playsMax(meta);
  const left = playsLeft(meta);
  const used = total - left;
  $('t-plays').innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i >= used ? 'on' : ''}${i >= DAILY_PLAYS ? ' extra' : ''}"></i>`).join('');
  $('btn-play').disabled = left <= 0;
  $('plays-left').textContent = left > 0 ? `今日の残り ${left}回` : '今日はおしまい・チェックインでもう1回';
}
function renderTown() {
  renderStatus();
  renderWalletCount();
  const box = $('shop-signs');
  box.innerHTML = '';
  for (const s of SHOPS) {
    const st = meta.shops[s.id];
    const [x, y] = SIGN_POS[s.id];
    const el = document.createElement('div');
    el.className = 'sign';
    el.dataset.shop = s.id;
    el.style.left = `${(x / 1024) * 100}%`;
    el.style.top = `${(y / 1536) * 100}%`;
    if (!shopUnlocked(meta, s)) {
      el.classList.add('locked');
      el.innerHTML = `<span class="sign-name">${s.sign}</span>`;
      const v = document.createElement('div');
      v.className = 'veil';
      v.dataset.shop = s.id;
      v.style.left = el.style.left;
      v.style.top = `${((y + 150) / 1536) * 100}%`;
      const c = COURSE_ORDER.find((id) => COURSES[id].unlockLv === s.unlockLv);
      v.innerHTML = `<b>Lv${s.unlockLv}でオープン</b>${c ? `<span class="veil-dishes">${COURSES[c].menu.map((m) => `<img src="${dishSrc(m.img)}" alt="">`).join('')}</span>` : ''}`;
      box.append(v);
    } else {
      el.innerHTML = `<span class="sign-name">${s.sign}</span><span class="sign-tag"><span class="sign-lv">${stars(st.lv)}</span><span class="sign-gauge"><b style="width:${shopPct(st)}%"></b></span></span>`;
    }
    box.append(el);
  }
  if (!meta.seenIntro) startIntro();
}
$('shop-signs').addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-shop]');
  if (el) { sound.play('ok'); openShop(el.dataset.shop); }
});

// はとっぴーの ふきだし
const INTRO = [
  'ようこそ！ここはみんなの<b>おかいものTOWN</b>のお店だよ',
  'パズルで集めた食材は、<b>売り場に届く</b>よ',
  '売り場の<b>★を増やして</b>、お店をにぎやかにしよう！',
  'まずは「<b>お買い物スタート</b>」を押してね',
];
const TIPS = [
  '<b>7つ</b>つなぐと、はとっぴーパネルができるよ',
  'パズルでゲージがたまったら、<b>スキルのボタンをタップ</b>してね',
  'お店で<b>チェックイン</b>すると、チケットでもう1回遊べるよ',
  '売り場を<b>タップ</b>すると、詳しく見られるよ',
  '毎日遊ぶと<b>メダルが増える</b>よ',
];
let introStep = -1;
let bubbleTimer = 0;
function say(html, ms) {
  const b = $('map-bubble');
  b.innerHTML = `<div>${html}</div>`;
  b.hidden = false;
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = '';
  clearTimeout(bubbleTimer);
  if (ms) bubbleTimer = setTimeout(() => { b.hidden = true; }, ms);
}
function startIntro() {
  if (introStep >= 0) return;
  introStep = 0;
  say(`${INTRO[0]}<br><small>（タップで次へ）</small>`);
}
$('map-bubble').addEventListener('click', () => {
  if (introStep < 0) { $('map-bubble').hidden = true; return; }
  introStep++;
  if (introStep >= INTRO.length) {
    introStep = -1;
    meta.seenIntro = true;
    save();
    $('map-bubble').hidden = true;
    return;
  }
  sound.play('ok');
  say(INTRO[introStep] + (introStep < INTRO.length - 1 ? '<br><small>（タップで次へ）</small>' : ''));
});
let tipI = 0;
$('map-hatoppy').addEventListener('click', () => {
  if (introStep >= 0) return;
  sound.play('special');
  $('map-hatoppy').animate([{ transform: 'translateX(-50%) translateY(0)' }, { transform: 'translateX(-50%) translateY(-18px) rotate(-6deg)' }, { transform: 'translateX(-50%) translateY(0)' }], { duration: 450, easing: 'ease-out' });
  say(TIPS[tipI++ % TIPS.length], 3200);
});

// 売り場のくわしい説明
function openShop(id) {
  const s = SHOPS.find((x) => x.id === id);
  const st = meta.shops[id];
  $('sh-name').textContent = s.name;
  const open = shopUnlocked(meta, s);
  $('sh-stars').innerHTML = stars(open ? st.lv : 0);
  $('sh-lvname').textContent = open ? SHOP_LEVEL_NAMES[st.lv] : '準備中';
  $('sh-ladder').innerHTML = [1, 2, 3].map((k) => `<li class="${open && st.lv >= k ? 'got' : open && st.lv + 1 === k ? 'next' : ''}"><span class="stars">${'★'.repeat(k)}</span><span>「${SHOP_LEVEL_NAMES[k]}」になり、<b>${s.coupon} ${SHOP_COUPON_OFF[k]}クーポン</b></span>${open && st.lv >= k ? '<em>もらった</em>' : open && st.lv + 1 === k ? '<em class="nx">次</em>' : ''}</li>`).join('');
  $('sh-bar').style.width = `${open ? shopPct(st) : 0}%`;
  const next = SHOP_LEVELS[st.lv + 1];
  $('sh-next').innerHTML = !open ? `レベル${s.unlockLv}になるとオープン！ 新しいメニューが作れるようになります`
    : next ? `次の★まで あと${next - st.xp}（★${st.lv + 1}で ${s.coupon} ${SHOP_COUPON_OFF[st.lv + 1]}クーポン）` : '最高の売り場になりました！';
  const foods = Object.entries(FOODS).filter(([, f]) => f.shop === id).map(([k, f]) => `<img src="${foodSrc(k)}" alt="${f.name}" title="${f.name}">`);
  $('sh-foods').innerHTML = foods.join('') + (id === 'souzai' ? '<p style="width:100%">完成したメニューも、ここに届きます</p>' : '');
  modalBase = 'town';
  show('shop');
}

// ---------- メニューを選ぶ（レシピ帳もかねる） ----------
function needHTML(need, got) {
  return Object.entries(need).map(([k, n]) => {
    const g = got ? got[k] : 0;
    const done = got && g >= n;
    return `<span class="need${done ? ' done' : ''}" data-kind="${k}"><img src="${foodSrc(k)}" alt="${FOODS[k].name}"><b>${got ? `${g}/${n}` : `×${n}`}</b></span>`;
  }).join('');
}
const chosen = new Set();
function renderPicks() {
  $('item-picks').innerHTML = ITEMS.map((it) => {
    const n = meta.items[it.id] || 0;
    return `<button class="pick${chosen.has(it.id) ? ' on' : ''}" data-item="${it.id}" ${n ? '' : 'disabled'}><img src="${it.img}" alt=""><small>${it.name.replace(/^(はとっぴー)(の?)(.+)$/, '<span>$1$2</span><br><span>$3</span>')}</small><span class="n">${n}</span></button>`;
  }).join('');
}
$('item-picks').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-item]');
  if (!b || b.disabled) return;
  const id = b.dataset.item;
  if (chosen.has(id)) chosen.delete(id); else chosen.add(id);
  sound.play(chosen.has(id) ? 'ok' : 'back');
  renderPicks();
  const it = itemById(id);
  if (chosen.has(id)) toast(`<img src="${it.img}" alt="">${it.desc}`, 1500);
});
const dishSrcOf = (id) => dishSrc(findRecipe(id).img);
const starHTML = (n, gold) => [1, 2, 3].map((i) => `<i class="${gold ? 'gold' : n >= i ? 'on' : ''}">★</i>`).join('');
let selRecipe = null;
function selectRecipe(id) {
  const r = findRecipe(id);
  selRecipe = id;
  $('menu-dish').src = dishSrc(r.img);
  $('menu-name').textContent = recipeName(meta, r);
  $('menu-need').innerHTML = needHTML(r.need);
  const pick = osusume(meta);
  const tags = [];
  const lim = isLimited(id);
  if (lim) {
    // 月替わりの限定メニュー：何がもらえるかを、その場に書く
    tags.push(`<em class="tag-event">${r.month}月だけの限定メニュー：メダル${LIMITED_RATE}倍</em>`);
    tags.push(meta.limited[r.month] ? '<em class="tag-star">記念メダルはもらいました</em>' : '<em class="tag-new">作ると記念メダルがレシピ帳に飾られます</em>');
  }
  if (pick && pick.id === id) tags.push('<em class="tag-osusume">今日のおすすめ：メダル1.5倍</em>');
  if (!lim && !meta.recipes[id]) tags.push('<em class="tag-new">初めて作ると経験値ボーナス</em>');
  // レシピ帳の★の意味を、その場に書く
  const st = recipeStars(meta, id);
  const made = meta.recipes[id] || 0;
  if (!lim && hasGold(meta, id)) tags.push(`<em class="tag-gold">金の★：メダル${GOLD_RATE}倍</em>`);
  else if (!lim && st >= 3) tags.push(`<em class="tag-star">★3：メダル${RECIPE_STAR_RATE[3]}倍</em><em class="tag-gold-next">金の★チャレンジ：1回で${GOLD_NEED}品作ると、メダル${GOLD_RATE}倍に</em>`);
  else if (!lim) {
    if (st >= 2) tags.push(`<em class="tag-star">★${st}：メダル${RECIPE_STAR_RATE[st]}倍</em>`);
    tags.push(`<em class="tag-star-next">あと${RECIPE_STARS[st] - made}回作ると★${st + 1}${st + 1 >= 2 ? `（メダル${RECIPE_STAR_RATE[st + 1]}倍）` : ''}</em>`);
  }
  $('menu-tag').innerHTML = tags.join('');
  for (const c of $('menu-list').querySelectorAll('.ml-card')) c.classList.toggle('on', c.dataset.recipe === id);
  const course = COURSES[r.course].menu;
  const i = course.findIndex((m) => m.id === id);
  const after = [1, 2].map((k) => course[(i + k) % course.length]);
  $('menu-bonus').innerHTML = (lim ? '<span class="bonus next-dishes">完成すると、材料を少し増やしてもう一度作ります</span>'
    : `<span class="bonus next-dishes">完成すると次へ：${after.map((d) => `<img src="${dishSrc(d.img)}" alt="">${recipeName(meta, d)}`).join(' → ')}</span>`)
    + (meta.streak >= 1 && meta.lastPlayDay === meta.day - 1 ? `<span class="bonus"><img src="img/item/medal.webp" alt="">${meta.streak + 1}日続けて遊ぶと、メダルが増えます</span>` : '');
}
function renderMenuList() {
  const pick = osusume(meta);
  const made = ALL_RECIPES.filter((r) => meta.recipes[r.id]).length;
  const golds = ALL_RECIPES.filter((r) => hasGold(meta, r.id)).length;
  const medalsGot = Object.keys(meta.limited || {}).length;
  let html = `<div class="ml-head">レシピ帳 <b>${made}</b>/${ALL_RECIPES.length}<span class="ml-sum"><i>★</i>金の★ ${golds}/${ALL_RECIPES.length}・記念メダル ${medalsGot}/12</span><small>作るほど★が増え、★2でメダル1.2倍・★3で1.5倍。★3のメニューを1回で${GOLD_NEED}品作ると金の★（メダル${GOLD_RATE}倍）</small></div>`;
  // 今月の限定メニュー（いちばん上に）
  const lm = limitedNow(meta);
  if (lm) {
    html += `<div class="ml-course ml-limited"><h4>${lm.month}月の限定メニュー<em class="tag-event">今月だけ</em></h4><div class="ml-row">`
      + `<button class="ml-card limited" data-recipe="${lm.id}"><img src="${dishSrc(lm.img)}" alt=""><span class="ml-name">${lm.name}</span><span class="ml-medal${meta.limited[lm.month] ? ' got' : ''}">${meta.limited[lm.month] ? '記念メダル済み' : 'メダル2倍'}</span></button>`
      + `<div class="ml-kinen"><small>記念メダル（12か月）</small>${Array.from({ length: 12 }, (_, k) => `<span class="${meta.limited[k + 1] ? 'got' : ''}${k + 1 === lm.month ? ' now' : ''}"><img src="img/ui/kinen.webp" alt="">${k + 1}月</span>`).join('')}</div></div></div>`;
  }
  for (const cid of COURSE_ORDER) {
    const c = COURSES[cid];
    const open = courseOpen(meta, cid);
    html += `<div class="ml-course${open ? '' : ' locked'}"><h4>${c.name}${open ? '' : `<small>Lv${c.unlockLv}で解放</small>`}</h4><div class="ml-row">`;
    for (const m of c.menu) {
      const st = recipeStars(meta, m.id);
      html += open
        ? `<button class="ml-card${pick && pick.id === m.id ? ' osusume' : ''}" data-recipe="${m.id}"><img src="${dishSrc(m.img)}" alt=""><span class="ml-name">${recipeName(meta, m)}</span><span class="ml-stars">${starHTML(st, hasGold(meta, m.id))}</span>${!meta.recipes[m.id] ? '<em class="ml-new">NEW</em>' : ''}</button>`
        : `<button class="ml-card" disabled><img class="sil" src="${dishSrc(m.img)}" alt=""><span class="ml-name">？？？</span></button>`;
    }
    html += '</div></div>';
  }
  $('menu-list').innerHTML = html;
}
$('menu-list').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-recipe]');
  if (!b) return;
  sound.play('ok');
  selectRecipe(b.dataset.recipe);
});
function openMenu() {
  chosen.clear();
  renderPicks();
  renderMenuList();
  const pick = osusume(meta);
  const first = pick && courseOpen(meta, pick.course) ? pick.id : ALL_RECIPES[0].id;
  selectRecipe(selRecipe && [...ALL_RECIPES, ...LIMITED_RECIPES].some((r) => r.id === selRecipe && courseOpen(meta, r.course)) && current !== 'town' ? selRecipe : first);
  modalBase = 'town';
  show('menu');
  const on = $('menu-list').querySelector('.ml-card.on');
  if (on) on.scrollIntoView({ block: 'nearest' });
}

// ---------- パズル ----------
let game = null;
let lastT = 0;
let path = [];
let pointerOn = false;
let T = 60;          // 1マスの大きさ（CSS px）
const canvas = $('board');
const ctx = canvas.getContext('2d');
const vis = new Map();   // タイルごとの落ちる動き
let ghosts = [];         // 消えるタイル（はじけて消える）
let hint = null;
let hatoppyTimer = 0;
let shake = 0;
let hitStop = 0;

function startGame() {
  const opts = beginPlay(meta, { demo: true, use: [...chosen], recipe: selRecipe });
  save();
  const seed = SEED ?? Math.floor(Math.random() * 1e9);
  game = createGame({ ...opts, random: seededRandom(seed) });
  game.start();
  vis.clear();
  ghosts = [];
  parts.length = 0;
  path = [];
  hint = null;
  shake = 0;
  modalBase = 'play';
  show('play');
  layoutBoard();
  renderRecipe();
  hudCache = {};
  updateHud(true);
  $('sale').hidden = true;
  $('tray').classList.remove('sale-on');
  $('combo').hidden = true;
  setHatoppy('cheer');
  const used = opts.used.length ? `<span class="note">${opts.used.map((id) => itemById(id).name).join('・')} を使うよ</span>` : '';
  banner(`<div class="big">よーい…</div>${used}`, 1300);
  sound.play('ready');
}

function layoutBoard() {
  if (!game) return;
  const area = $('board-area');
  const cs = getComputedStyle(area);
  const w = area.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const h = area.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const { cols, rows } = game.config;
  const border = parseFloat(getComputedStyle(canvas.parentElement).borderLeftWidth) || 16;
  T = Math.floor(Math.min((w - border * 2 - 2) / cols, (h - border * 2 - 2) / rows, 80));
  T = Math.max(T, 28);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.style.width = `${T * cols}px`;
  canvas.style.height = `${T * rows}px`;
  canvas.width = Math.round(T * cols * dpr);
  canvas.height = Math.round(T * rows * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', () => { layoutBoard(); sizeFx(); });

function renderRecipe() {
  const r = game.recipe;
  $('recipe-dish').src = dishSrc(r.img);
  const round = game.recipesDone;
  $('recipe-name').innerHTML = `${r.name}${round ? `<small>${round + 1}品目</small>` : ''}`;
  $('recipe-need').innerHTML = needHTML(r.need, r.got);
}
let hudCache = {};
function updateHud(force) {
  const left = game.timeLeft();
  const sec = Math.ceil(left);
  if (force || hudCache.sec !== sec) {
    $('timer-text').textContent = sec;
    $('timer-bar').parentElement.classList.toggle('low', left <= 10 && game.phase === 'play');
    hudCache.sec = sec;
  }
  const full = Math.max(game.config.duration + game.bonusTime, left);
  $('timer-bar').style.width = `${(left / full) * 100}%`;
  if (force || hudCache.score !== game.score) {
    $('score').textContent = game.score.toLocaleString();
    if (!force) { const sc = $('score').parentElement; sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump'); }
    hudCache.score = game.score;
  }
  const sale = game.saleLeft > 0 && game.phase === 'play';
  if (force || hudCache.sale !== sale) {
    $('sale').hidden = !sale;
    $('tray').classList.toggle('sale-on', sale);
    $('play').classList.toggle('sale-time', sale);
    hudCache.sale = sale;
    if (sale && !force) sound.play('sale');
  }
  const p = Math.min(1, game.skill);
  if (force || Math.abs((hudCache.skill ?? -1) - p) > 0.004) {
    $('skill').style.setProperty('--p', p.toFixed(3));
    $('skill').classList.toggle('full', p >= 1);
    $('skill-tag').textContent = p >= 1 ? 'タップ！' : 'スキル';
    hudCache.skill = p;
  }
  // れんさ：前に消えてから comboWindow 秒の間に次をつなぐと続く（残り時間をバーで見せる）
  if (!$('combo').hidden) {
    const left = game.busy > 0 ? 1 : Math.max(0, 1 - (game.elapsed - game.lastChainAt) / game.config.comboWindow);
    $('combo-bar').style.width = `${left * 100}%`;
    if (left <= 0 && game.busy <= 0) $('combo').hidden = true;
  }
  const busy = game.busy > 0;
  if (hudCache.busy !== busy) { $('tray').classList.toggle('busy', busy); hudCache.busy = busy; }
}
function updateNeeds() {
  if (!game) return;
  const r = game.recipe;
  for (const el of $('recipe-need').querySelectorAll('.need')) {
    const k = el.dataset.kind;
    if (!(k in r.got)) continue;
    const txt = `${r.got[k]}/${r.need[k]}`;
    const b = el.querySelector('b');
    if (b.textContent !== txt) {
      b.textContent = txt;
      el.classList.toggle('done', r.got[k] >= r.need[k]);
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
  }
}

// ---------- 描く ----------
function tileXY(r, c) {
  const v = vis.get(game.grid[r]?.[c]?.id);
  return [c * T + T / 2, (r - (v ? v.off : 0)) * T + T / 2];
}
function roundRect(x, y, w, h, rad) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
function drawTile(t, x, y, s, sel, pulse, hintOn) {
  const w = T * 0.92 * s;
  if (!t.box) {
    // 食材の絵と同じ描き方：ぼかさず、下に1段だけくっきりした厚み
    const d = Math.max(2, T * 0.05);
    ctx.fillStyle = sel ? '#e8b64a' : t.sp === 'gold' ? '#e9bf55' : t.sp === 'hatoppy' ? '#8fcfc4' : '#e6cfa6';
    roundRect(x - w / 2, y - w / 2 + d, w, w, T * 0.2);
    ctx.fill();
    ctx.fillStyle = sel ? '#ffeaa0' : t.sp === 'gold' ? '#fff0bf' : t.sp === 'hatoppy' ? '#e2f6f1' : '#fffaf0';
    roundRect(x - w / 2, y - w / 2, w, w, T * 0.2);
    ctx.fill();
    roundRect(x - w / 2, y - w / 2, w, w, T * 0.2);
    if (sel) { ctx.lineWidth = 3.5; ctx.strokeStyle = '#e8473c'; ctx.stroke(); }
    else if (hintOn) { ctx.lineWidth = 3; ctx.strokeStyle = `rgba(0,161,150,${0.35 + pulse * 0.6})`; ctx.stroke(); }
    else if (t.sp) { ctx.lineWidth = 3; ctx.strokeStyle = t.sp === 'gold' ? `rgba(230,170,0,${0.5 + pulse * 0.5})` : `rgba(0,161,150,${0.5 + pulse * 0.5})`; ctx.stroke(); }
  }
  const im = img(t.box ? 'img/item/box.webp' : foodSrc(t.kind));
  const iw = t.box ? T * 0.98 : T * 0.86 * s * (t.sp ? 0.95 + pulse * 0.08 : 1);
  if (im.complete && im.naturalWidth) ctx.drawImage(im, x - iw / 2, y - iw / 2, iw, iw);
}
function draw(now) {
  const { cols, rows } = game.config;
  ctx.clearRect(0, 0, cols * T, rows * T);
  const inPath = new Set(path.map(([r, c]) => r * 10 + c));
  const hintSet = new Set((hint || []).map(([r, c]) => r * 10 + c));
  const pulse = (Math.sin(now / 180) + 1) / 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const t = game.grid[r][c];
      if (!t) continue;
      const [x, y] = tileXY(r, c);
      const sel = inPath.has(r * 10 + c);
      const v = vis.get(t.id);
      // 着地のときに少しつぶれる
      const squash = v && v.squash > 0 ? 1 - v.squash * 0.12 : 1;
      ctx.save();
      if (squash !== 1) { ctx.translate(x, y + T * 0.4); ctx.scale(1 + (1 - squash), squash); ctx.translate(-x, -(y + T * 0.4)); }
      drawTile(t, x, y, sel ? 1.08 + Math.sin(now / 90) * 0.02 : 1, sel, pulse, hintSet.has(r * 10 + c) && !pointerOn);
      ctx.restore();
    }
  }
  // はじけて消えるタイル
  for (const g of ghosts) {
    if (g.delay > 0) {
      ctx.save();
      drawTile(g.t, g.x, g.y, 1, false, pulse, false);
      ctx.restore();
      continue;
    }
    const p = g.age / g.dur;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p);
    const s = 1 + p * 0.6;
    ctx.translate(g.x, g.y);
    ctx.scale(s, s);
    ctx.translate(-g.x, -g.y);
    drawTile(g.t, g.x, g.y, 1, true, pulse, false);
    ctx.restore();
  }
  // なぞっている道
  if (path.length) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    path.forEach(([r, c], i) => { const [x, y] = tileXY(r, c); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    const big = path.length >= game.config.specialAt;
    ctx.shadowColor = big ? 'rgba(0,161,150,.8)' : 'rgba(232,71,60,.6)';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
    ctx.lineWidth = T * 0.28;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = big ? 'rgba(0,161,150,.9)' : 'rgba(232,71,60,.8)';
    ctx.lineWidth = T * 0.14;
    ctx.stroke();
    // つないだ数（7つで はとっぴーパネル）
    const [lr, lc] = path[path.length - 1];
    const [x, y] = tileXY(lr, lc);
    const n = path.length;
    const bx = Math.min(Math.max(x + T * 0.42, T * 0.35), cols * T - T * 0.35);
    const by = Math.max(y - T * 0.48, T * 0.32);
    const rad = T * (0.3 + Math.min(n, 10) * 0.012);
    ctx.fillStyle = big ? '#00a196' : n >= game.config.minChain ? '#e8473c' : '#b9a89c';
    ctx.beginPath();
    ctx.arc(bx, by, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#6b3f24';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `900 ${Math.round(T * 0.36)}px "M PLUS Rounded 1c", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), bx, by + 1);
    ctx.restore();
  }
}

// 落ちる動き（ばねのように少しはねて、着地でつぶれる）
function animate(dt) {
  for (const [id, v] of vis) {
    if (v.squash > 0) v.squash = Math.max(0, v.squash - dt * 6);
    if (v.delay > 0) { v.delay -= dt; continue; }
    if (v.off <= 0 && v.done) { if (v.squash <= 0) vis.delete(id); continue; }
    v.vel += 70 * dt;
    v.off -= v.vel * dt;
    if (v.off <= 0) {
      v.off = 0;
      if (v.vel > 6 && !v.bounced) { v.vel = -v.vel * 0.2; v.bounced = true; v.squash = 1; } else { v.done = true; v.squash = Math.max(v.squash, 0.6); }
    }
  }
  for (const g of ghosts) { if (g.delay > 0) g.delay -= dt; else g.age += dt; }
  ghosts = ghosts.filter((g) => g.age < g.dur);
}
function syncDrops(delay = 0) {
  for (const row of game.grid) for (const t of row) {
    if (t && t.drop > 0) { vis.set(t.id, { off: t.drop, vel: 0, bounced: false, delay, squash: 0 }); t.drop = 0; }
  }
}
function addGhosts(cells, delayOf) {
  cells.forEach((cell, i) => {
    const t = { kind: cell.box ? 'box' : cell.sp === 'gold' ? 'gold' : cell.kind, sp: cell.sp, box: !!cell.box };
    ghosts.push({ t, x: cell.c * T + T / 2, y: cell.r * T + T / 2, age: 0, dur: 0.24, delay: delayOf ? delayOf(i) : 0 });
  });
}

// ---------- 粒（パーティクル） ----------
const fxc = $('fxc');
const fctx = fxc.getContext('2d');
const parts = [];
function sizeFx() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  fxc.width = app.clientWidth * dpr;
  fxc.height = app.clientHeight * dpr;
  fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
sizeFx();
function burst(x, y, color, n = 8, power = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (90 + Math.random() * 200) * power;
    parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80 * power, life: 0, max: 0.5 + Math.random() * 0.4, size: 3 + Math.random() * 5 * power, color, star: Math.random() < 0.35, rot: Math.random() * 6 });
  }
  if (parts.length > 500) parts.splice(0, parts.length - 500);
}
function confetti(n = 60) {
  const w = app.clientWidth;
  const cols = ['#e8473c', '#ffd23e', '#00a196', '#7ccf5a', '#ff8ac0', '#ffffff'];
  for (let i = 0; i < n; i++) {
    parts.push({ x: Math.random() * w, y: -10 - Math.random() * 60, vx: (Math.random() - 0.5) * 80, vy: 80 + Math.random() * 160, life: 0, max: 1.6 + Math.random() * 0.8, size: 5 + Math.random() * 5, color: cols[i % cols.length], paper: true, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 12 });
  }
}
function starPath(c, x, y, r) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
}
function stepParts(dt) {
  fctx.clearRect(0, 0, app.clientWidth, app.clientHeight);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life += dt;
    if (p.life >= p.max) { parts.splice(i, 1); continue; }
    if (p.paper) { p.vy = Math.min(p.vy + 40 * dt, 170); p.vx += Math.sin(p.life * 5) * 4; p.rot += p.spin * dt; } else { p.vy += 520 * dt; p.vx *= 0.985; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const k = 1 - p.life / p.max;
    fctx.globalAlpha = Math.min(1, k * 1.6);
    fctx.fillStyle = p.color;
    if (p.paper) {
      fctx.save(); fctx.translate(p.x, p.y); fctx.rotate(p.rot); fctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); fctx.restore();
    } else if (p.star) {
      starPath(fctx, p.x, p.y, p.size * 1.3 * (0.6 + k * 0.4)); fctx.fill();
      fctx.strokeStyle = 'rgba(107,63,36,.5)'; fctx.lineWidth = 1; fctx.stroke();
    } else {
      fctx.beginPath(); fctx.arc(p.x, p.y, p.size * (0.5 + k * 0.5), 0, Math.PI * 2); fctx.fill();
    }
  }
  fctx.globalAlpha = 1;
}

// ---------- なぞる ----------
function cellAt(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = ev.clientX - rect.left;
  const y = ev.clientY - rect.top;
  const c = Math.floor(x / T);
  const r = Math.floor(y / T);
  if (r < 0 || c < 0 || r >= game.config.rows || c >= game.config.cols) return null;
  // ななめにも入りやすいよう、マスのまん中に近いときだけ反応
  const dx = x - (c * T + T / 2);
  const dy = y - (r * T + T / 2);
  if (Math.hypot(dx, dy) > T * 0.47) return null;
  return [r, c];
}
canvas.addEventListener('pointerdown', (ev) => {
  if (!game || game.phase !== 'play' || game.busy > 0) return;
  sound.unlock();
  const cell = cellAt(ev);
  if (!cell || !game.canLink([], ...cell)) return;
  canvas.setPointerCapture(ev.pointerId);
  pointerOn = true;
  path = [cell];
  hint = null;
  sound.play('tick', 0);
});
canvas.addEventListener('pointermove', (ev) => {
  if (!pointerOn || !game || game.phase !== 'play') return;
  let events = ev.getCoalescedEvents ? ev.getCoalescedEvents() : null;
  if (!events || !events.length) events = [ev];
  for (const e of events) {
    const cell = cellAt(e);
    if (!cell) continue;
    const [r, c] = cell;
    const last = path[path.length - 1];
    if (last[0] === r && last[1] === c) continue;
    const prev = path[path.length - 2];
    if (prev && prev[0] === r && prev[1] === c) { path.pop(); sound.play('tick', path.length - 1); continue; }
    if (game.canLink(path, r, c)) {
      path.push([r, c]);
      sound.play('tick', path.length - 1);
      if (path.length === game.config.specialAt) { const [bx, by] = boardXY(r, c); burst(bx, by, '#00a196', 10, 0.7); }
    }
  }
});
function release() {
  if (!pointerOn) return;
  pointerOn = false;
  if (game && game.phase === 'play' && game.busy <= 0 && game.isValidChain(path)) {
    submit(path);
  } else if (path.length > 1) {
    sound.play('miss');
  }
  path = [];
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

function submit(p) {
  const res = game.submit(p);
  if (res.ok) syncDrops();
  return res.ok;
}
$('skill').addEventListener('click', () => {
  sound.unlock();
  if (!game || game.phase !== 'play') return;
  if (game.canSkill()) { game.useSkill(); return; }
  $('skill').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 250 });
  if (game.skill < 1) popText(...appXY($('skill')), '食材を集めるとたまります', 'combo');
});

// ---------- 演出 ----------
function appXY(el) {
  const a = app.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return [r.left - a.left + r.width / 2, r.top - a.top + r.height / 2];
}
function boardXY(r, c) {
  const a = app.getBoundingClientRect();
  const b = canvas.getBoundingClientRect();
  return [b.left - a.left + c * T + T / 2, b.top - a.top + r * T + T / 2];
}
function popText(x, y, html, cls = '') {
  const el = document.createElement('div');
  el.className = `pop ${cls}`;
  el.innerHTML = html;
  el.style.left = `${Math.min(Math.max(x, 70), app.clientWidth - 70)}px`;
  el.style.top = `${y}px`;
  $('fx').append(el);
  el.animate([{ transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.15)', opacity: 1, offset: 0.22 }, { transform: 'translate(-50%,-110%) scale(1)', opacity: 1, offset: 0.6 }, { transform: 'translate(-50%,-180%) scale(.95)', opacity: 0 }], { duration: 1050, easing: 'ease-out' }).onfinish = () => el.remove();
}
// 大きな知らせ（はとっぴーパネル・おちコン など）は、盤面の上の1か所に1つずつ順番に出す
// （同時に出すと文字が重なって読めないため）
const calls = [];
let callBusy = false;
function callout(html, cls = 'combo') {
  if (calls.length >= 3) calls.shift();
  calls.push([html, cls]);
  pumpCalls();
}
function pumpCalls() {
  if (callBusy || !calls.length) return;
  if (!$('banner').hidden) { setTimeout(pumpCalls, 120); return; }
  const [html, cls] = calls.shift();
  callBusy = true;
  const a = app.getBoundingClientRect();
  const t = $('tray').getBoundingClientRect();
  const el = document.createElement('div');
  el.className = `pop call ${cls}`;
  el.innerHTML = html;
  el.style.left = `${t.left - a.left + t.width / 2}px`;
  el.style.top = `${t.top - a.top + 4}px`;
  $('fx').append(el);
  el.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.12)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.75 }, { transform: 'translate(-50%,-90%) scale(1)', opacity: 0 }], { duration: 820 / Math.max(1, TS / 2), easing: 'ease-out' }).onfinish = () => el.remove();
  setTimeout(() => { callBusy = false; pumpCalls(); }, 460 / Math.max(1, TS / 2));
}
function fly(src, from, to, delay, onEnd) {
  const el = document.createElement('img');
  el.className = 'fly';
  el.src = src;
  el.style.left = `${from[0]}px`;
  el.style.top = `${from[1]}px`;
  $('fx').append(el);
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const lift = -60 - Math.random() * 50;
  const side = (Math.random() - 0.5) * 60;
  el.animate([
    { transform: 'translate(0,0) scale(1.25)', opacity: 1 },
    { transform: `translate(${dx * 0.35 + side}px,${dy * 0.35 + lift}px) scale(1.05) rotate(${side}deg)`, opacity: 1, offset: 0.45 },
    { transform: `translate(${dx}px,${dy}px) scale(.5)`, opacity: 0.9 },
  ], { duration: 560, delay, easing: 'cubic-bezier(.45,.05,.55,1)', fill: 'backwards' }).onfinish = () => { el.remove(); onEnd && onEnd(); };
}
let bannerTimer = 0;
function banner(html, ms) {
  const el = $('banner');
  el.innerHTML = html;
  el.hidden = false;
  el.animate([{ transform: 'translate(-50%,-50%) scale(.3) rotate(-8deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.12) rotate(2deg)', opacity: 1, offset: 0.35 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }], { duration: 420, easing: 'ease-out' });
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.hidden = true; }, ms / Math.max(1, TS / 2));
}
function setHatoppy(pose, ms) {
  const h = $('play-hatoppy');
  h.src = `img/hatoppy/${pose}.webp`;
  h.classList.remove('jump'); void h.offsetWidth; h.classList.add('jump');
  clearTimeout(hatoppyTimer);
  if (ms) hatoppyTimer = setTimeout(() => { h.src = 'img/hatoppy/cheer.webp'; }, ms);
}
let comboTimer = 0;
function showCombo(n) {
  if (n < 2) return;
  const el = $('combo');
  $('combo-n').textContent = n;
  el.classList.toggle('hot', n >= 5);
  el.hidden = false;
  el.animate([{ transform: 'scale(1.8) rotate(-10deg)' }, { transform: 'scale(.9) rotate(3deg)', offset: 0.5 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
  clearTimeout(comboTimer);
}
function clearFx() {
  calls.length = 0;
  $('fx').innerHTML = '';
  $('banner').hidden = true;
  $('combo').hidden = true;
  parts.length = 0;
}
function flyToNeeds(cells, kindOf) {
  const needEls = {};
  for (const el of $('recipe-need').querySelectorAll('.need')) needEls[el.dataset.kind] = el;
  const scoreXY = appXY($('score'));
  const max = Math.min(cells.length, 20);
  cells.slice(0, max).forEach((cell, i) => {
    const k = kindOf(cell);
    if (!k) return;
    const target = needEls[k] ? appXY(needEls[k]) : scoreXY;
    fly(foodSrc(cell.sp === 'gold' ? 'gold' : k), boardXY(cell.r, cell.c), target, i * 22, i === max - 1 ? updateNeeds : null);
  });
  setTimeout(updateNeeds, 700);
}

function handleEvents() {
  while (game && game.events.length) {
    const e = game.events.shift();
    if (e.type === 'go') { banner(`<div class="big">スタート！</div>`, 700); sound.play('go'); }
    if (e.type === 'chain') onChain(e);
    if (e.type === 'cascade') onCascade(e);
    if (e.type === 'skill') onSkill(e);
    if (e.type === 'skillReady') { sound.play('skillReady'); popText(...appXY($('skill')), 'スキル OK！', 'combo'); setHatoppy('surprise', 900); }
    if (e.type === 'recipe') onRecipe(e);
    if (e.type === 'shuffle') callout('シャッフル！');
    if (e.type === 'end') onEnd();
  }
}
function onChain(e) {
  addGhosts(e.cells);
  const n = e.path.length;
  for (const cell of e.cells.slice(0, 24)) { const [x, y] = boardXY(cell.r, cell.c); burst(x, y, COLOR[cell.sp === 'gold' ? 'gold' : cell.kind] || '#fff', n >= 7 ? 8 : 5, n >= 7 ? 1.2 : 0.8); }
  flyToNeeds(e.cells, (cell) => (cell.sp === 'gold' ? e.kind : cell.kind));
  const last = e.path[e.path.length - 1];
  const [lx, ly] = boardXY(last.r, last.c);
  popText(lx, ly - 10, `+${e.points}`, n >= 7 || e.hatoppy ? 'big' : '');
  showCombo(e.combo);
  for (const b of e.boxes) {
    const [bx, by] = boardXY(b.r, b.c);
    burst(bx, by, COLOR.box, 10, 1);
    popText(bx, by, `品出し +${game.config.boxPoints}`, 'box');
  }
  if (e.boxes.length) sound.play('box');
  if (e.special) {
    const [sx, sy] = boardXY(e.special.r, e.special.c);
    burst(sx, sy, '#00a196', 16, 1.3);
    callout('はとっぴーパネル できた！');
    setHatoppy('surprise', 900);
    sound.play('special');
  }
  if (e.hatoppy) { setHatoppy('peace', 1000); shake = 14; hitStop = 0.09; banner(`<div class="big teal">全部集めた！</div>`, 800); sound.play('special'); }
  else if (n >= 7) { shake = 9; hitStop = 0.06; }
  else shake = Math.max(shake, 2 + n * 0.6);
  sound.play(n >= 7 || e.hatoppy ? 'big' : 'get');
}
function onCascade(e) {
  syncDrops();
  addGhosts(e.cells);
  for (const cell of e.cells) { const [x, y] = boardXY(cell.r, cell.c); burst(x, y, COLOR[cell.kind] || '#fff', 6, 0.9 + e.step * 0.1); }
  flyToNeeds(e.cells, (cell) => cell.kind);
  const mid = e.cells[Math.floor(e.cells.length / 2)];
  const [mx, my] = boardXY(mid.r, mid.c);
  popText(mx, my - 6, `+${e.points}`, 'big');
  callout(e.step >= 2 ? `落ちコン ${e.step}回目！` : '落ちコン！', 'ochi');
  showCombo(e.combo);
  if (e.boxes.length) sound.play('box');
  shake = Math.max(shake, 5 + e.step * 2);
  if (e.step >= 3) setHatoppy('joy', 900);
  sound.play('cascade', e.step);
}
function onSkill(e) {
  // はとっぴーが盤面を飛びまわって、食材を順番に集める
  const order = [...e.cells].sort((a, b) => (a.r - b.r) || (a.r % 2 ? b.c - a.c : a.c - b.c));
  const total = game.config.skillTime * 0.75;
  const step = order.length > 1 ? total / order.length : 0;
  const idx = new Map(order.map((c, i) => [c, i]));
  addGhosts(e.cells, (i) => idx.get(e.cells[i]) * step + 0.12);
  syncDrops(total + 0.15);
  hitStop = 0.1;
  banner(`<div class="big gold long">はとっぴー ラッシュ！</div>`, 900);
  setHatoppy('peace', 1600);
  sound.play('skill');
  const sprite = document.createElement('img');
  sprite.src = 'img/hatoppy/joy.webp';
  sprite.className = 'skill-fly';
  $('fx').append(sprite);
  const start = appXY($('skill'));
  const pts = [start, ...order.map((c) => boardXY(c.r, c.c))];
  const frames = pts.map(([x, y], i) => ({ transform: `translate(${x}px, ${y}px) rotate(${i % 2 ? -10 : 10}deg) scale(${i ? 0.8 : 0.5})` }));
  frames.push({ transform: `translate(${appXY($('play-hatoppy')).join('px,')}px) scale(.4)`, opacity: 0 });
  sprite.style.left = '0px';
  sprite.style.top = '0px';
  sprite.animate(frames, { duration: (total + 0.35) * 1000 / TS, easing: 'linear' }).onfinish = () => sprite.remove();
  order.forEach((cell, i) => setTimeout(() => {
    if (!game) return;
    const [x, y] = boardXY(cell.r, cell.c);
    burst(x, y, COLOR[cell.kind] || '#fff', 6, 1);
    shake = Math.max(shake, 4);
    sound.play('tick', Math.min(i, 14));
  }, ((i * step + 0.12) * 1000) / TS));
  setTimeout(() => {
    if (!game) return;
    flyToNeeds(e.cells, (cell) => (cell.box ? null : cell.kind));
    const [cx, cy] = appXY(canvas);
    popText(cx, cy, `+${e.points}`, 'big');
    sound.play('skillGet');
    shake = 10;
  }, ((total + 0.1) * 1000) / TS);
  showCombo(e.combo);
}
function onRecipe(e) {
  banner(`<div class="card"><img class="dish" src="${dishSrc(e.img)}" alt=""><div class="mid">${e.name}</div><div class="big">完成！</div><div class="chips">${e.timeBonus ? `<span class="note">時間 +${e.timeBonus}秒</span>` : ''}<span class="note red">タイムセール</span></div></div>`, 1400);
  setHatoppy('joy', 1500);
  confetti(70);
  sound.play('recipe');
  setTimeout(() => sound.play('register'), 650 / TS);
  if (e.timeBonus) {
    const plus = document.createElement('span');
    plus.className = 'plus';
    plus.textContent = `+${e.timeBonus}`;
    $('timer-bar').parentElement.append(plus);
    setTimeout(() => plus.remove(), 1000);
  }
  setTimeout(() => { if (game && game.phase === 'play') renderRecipe(); }, 700 / TS);
}
let endTimer = 0;
function onEnd() {
  path = [];
  pointerOn = false;
  banner(`<div class="big">終了！</div>`, 1300);
  setHatoppy('joy');
  sound.play('end');
  clearTimeout(endTimer);
  endTimer = setTimeout(showResult, 1500 / TS);
}

// ---------- 結果 ----------
const RANK_SAMPLE = [
  ['アル・プラザ近江八幡', 98420], ['ビバシティ彦根', 91260], ['アル・プラザ八日市', 85880], ['アル・プラザ城陽', 74310], ['アル・プラザ宇治東', 62950],
];
function countUp(el, to, ms) {
  const t0 = performance.now();
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / ms);
    el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))).toLocaleString();
    if (k < 1 && current === 'result') requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function showResult() {
  clearFx();
  const r = game.result();
  const prevBest = meta.best;
  const fin = finishPlay(meta, r);
  save();
  show('result');
  countUp($('r-score'), r.score, 900 / TS);
  $('r-best').hidden = !(r.score > prevBest && prevBest > 0);
  const seenNew = new Set();
  $('r-dishes').innerHTML = r.dishIds.length
    ? r.dishIds.map((id, i) => {
      const isNew = fin.newRecipes.includes(id) && !seenNew.has(id);
      seenNew.add(id);
      return `<span class="rd${isNew ? ' new' : ''}" style="animation-delay:${0.3 + i * 0.08}s"><img src="${dishSrcOf(id)}" alt="${r.dishes[i]}" title="${r.dishes[i]}">${isNew ? '<em>NEW</em>' : ''}</span>`;
    }).join('')
    : '<span class="none">次はメニューを完成させよう！</span>';
  $('r-stats').innerHTML = `<span>メニュー ${r.recipesDone}品</span><span>最長 ${r.maxChain}つなぎ</span><span>最大 ${r.maxCombo}連鎖</span>${r.cascades ? `<span>落ちコン ${r.cascades}回</span>` : ''}${r.skillsUsed ? `<span>スキル ${r.skillsUsed}回</span>` : ''}`;
  // けいけんち
  $('r-exp').textContent = `+${fin.exp}`;
  $('r-lv').textContent = fin.lvBefore;
  const bar = $('r-exp-bar');
  bar.style.transition = 'none';
  bar.style.width = `${(fin.expBefore / expToNext(fin.lvBefore)) * 100}%`;
  void bar.offsetWidth;
  bar.style.transition = '';
  $('r-next').textContent = `次のレベルまで あと${expToNext(meta.lv) - meta.exp}`;
  setTimeout(() => {
    if (fin.playerUps.length) {
      bar.style.width = '100%';
      setTimeout(() => {
        $('r-lv').textContent = meta.lv;
        const badge = $('r-lv').parentElement;
        badge.classList.remove('lv-pop'); void badge.offsetWidth; badge.classList.add('lv-pop');
        bar.style.transition = 'none';
        bar.style.width = '0%';
        void bar.offsetWidth;
        bar.style.transition = '';
        bar.style.width = `${(meta.exp / expToNext(meta.lv)) * 100}%`;
        sound.play('levelup');
        confetti(50);
      }, 650);
    } else bar.style.width = `${(meta.exp / expToNext(meta.lv)) * 100}%`;
  }, 500);
  const unlockCards = fin.openedCourses.map((cid) => {
    const c = COURSES[cid];
    const shop = SHOPS.find((x) => x.unlockLv === c.unlockLv);
    return `<div class="unlock"><b>新しいメニューが作れるようになりました！</b><div class="unlock-dishes">${c.menu.map((m) => `<span><img src="${dishSrc(m.img)}" alt="">${m.name}</span>`).join('')}</div>${shop ? `<small>${shop.name}がオープン！</small>` : ''}</div>`;
  }).join('');
  // レベルアップ・★アップは、何回あっても1枚ずつにまとめる（縦にずらっと並ぶと読まれないため）
  const ups = fin.playerUps;
  const lvCard = ups.length ? `<div class="levelup"><span class="up-icons">${ups.map((u) => `<img src="${itemById(u.item.id).img}" alt="">`).join('')}</span><div><b>レベル${ups[ups.length - 1].lv}にアップ！</b><br>${ups.length === 1 ? itemById(ups[0].item.id).name : `アイテム${ups.length}個`}とメダル${ups.length * 10}枚をもらいました</div></div>` : '';
  const stars = fin.starUps.map((u) => findRecipe(u.id));
  const starCard = stars.length ? `<div class="levelup"><span class="up-icons">${stars.map((m) => `<img src="${dishSrc(m.img)}" alt="">`).join('')}</span><div><b>${stars.length === 1 ? `${recipeName(meta, stars[0])}が★${fin.starUps[0].stars}に！` : `レシピ帳の★が${stars.length}つアップ！`}</b><br>作るほど、レシピ帳の★が増えます</div></div>` : '';
  const golds = fin.goldUps.map((id) => findRecipe(id));
  const goldCard = golds.length ? `<div class="levelup gold"><span class="up-icons">${golds.map((m) => `<img src="${dishSrc(m.img)}" alt="">`).join('')}</span><div><b>${golds.map((m) => m.name).join('・')}が金の★に！</b><br>1回で${GOLD_NEED}品作りました。これからメダル${GOLD_RATE}倍です</div></div>` : '';
  const lm = fin.limitedFirst ? findRecipe(fin.limitedFirst) : null;
  const limitedCard = lm ? `<div class="levelup kinen"><span class="up-icons"><img src="img/ui/kinen.webp" alt=""><img src="${dishSrc(lm.img)}" alt=""></span><div><b>${lm.month}月の記念メダルをもらいました！</b><br>「${lm.name}」を作りました。レシピ帳に飾られます</div></div>` : '';
  $('r-ups').innerHTML = unlockCards + limitedCard + goldCard + lvCard + starCard;
  if (lm || golds.length) setTimeout(() => { sound.play('levelup'); confetti(60); }, 1600);
  if (fin.openedCourses.length) setTimeout(() => { sound.play('levelup'); confetti(80); }, 1400);
  $('r-medal').textContent = `+${fin.medals}`;
  $('r-rate').textContent = [fin.osusumeDone ? '今日のおすすめを作ったので1.5倍！' : '', fin.limitedDone && fin.dishRate === LIMITED_RATE ? `${meta.month}月の限定メニューを作ったので${LIMITED_RATE}倍！` : fin.dishRate > 1 ? `★の多いメニューを作ったので${fin.dishRate}倍` : '', fin.streak >= 2 ? `${fin.streak}日続けて遊んだので${fin.rate.toFixed(1)}倍` : '明日も遊ぶと、メダルが増えます'].filter(Boolean).join('・');
  setTimeout(() => sound.play('medal'), 300);
  // 売り場に届ける
  const shops = $('r-shops');
  shops.innerHTML = '';
  for (const s of SHOPS) {
    const add = fin.delivered[s.id];
    if (!add || !shopUnlocked(meta, s)) continue;
    const st = meta.shops[s.id];
    const row = document.createElement('div');
    row.className = 'rshop';
    row.innerHTML = `<span class="nm">${s.sign}</span><span class="gauge"><b></b></span><span class="plus">+${add}</span>`;
    shops.append(row);
    const pct = shopPct(st);
    requestAnimationFrame(() => requestAnimationFrame(() => { row.querySelector('b').style.width = `${pct}%`; }));
  }
  for (const lu of fin.levelUps) {
    const s = SHOPS.find((x) => x.id === lu.shop);
    const el = document.createElement('div');
    el.className = 'levelup';
    el.innerHTML = `<img src="img/item/coupon.webp" alt=""><div><b>${s.name}が「${SHOP_LEVEL_NAMES[lu.lv]}」に！</b><br>${lu.coupon.title}（見本）をもらいました。お財布に入れました</div>`;
    shops.append(el);
  }
  // 店舗たいこう（見本）
  const mine = 'ビバシティ彦根';
  const list = RANK_SAMPLE.map(([n, p]) => [n, n === mine ? p + r.score : p]).sort((a, b) => b[1] - a[1]);
  $('r-ranking').innerHTML = `<h3>今週の店舗対抗 <small>（見本）</small></h3><ol>${list.map(([n, p]) => `<li class="${n === mine ? 'me' : ''}">${n} <small>${p.toLocaleString()}点${n === mine ? '（あなたの お気に入り店舗）' : ''}</small></li>`).join('')}</ol>`;
  lastLevelUps = fin.levelUps.map((x) => x.shop);
  lastOpened = fin.openedCourses;
}
let lastLevelUps = [];
let lastOpened = [];

// ---------- 交換・チェックイン ----------
function renderExchange() {
  $('x-medal').textContent = meta.medals.toLocaleString();
  $('x-items').innerHTML = EXCHANGE.map((x) => `<div class="x-item"><img src="img/item/${x.id === 'lottery' ? 'lottery' : x.id === 'point' ? 'gift' : 'coupon'}.webp" alt=""><div><b>${x.name}</b><small>${x.note}</small></div><button class="btn btn-yellow btn-s" data-x="${x.id}" ${meta.medals < x.cost ? 'disabled' : ''}><img src="img/item/medal.webp" alt="">${x.cost}</button></div>`).join('');
  renderWalletCount();
}

// ---------- お財布（もらった特典をしまっておく。開くと出てきて、選んで使える） ----------
const unusedCoupons = () => meta.coupons.filter((c) => !c.used);
function couponIcon(c) {
  if (c.kind === 'shop') { const f = Object.entries(FOODS).find(([, x]) => x.shop === c.shop); return f ? foodSrc(f[0]) : 'img/item/coupon.webp'; }
  const id = String(c.id).split('-')[0];
  return `img/item/${id === 'lottery' ? 'lottery' : id === 'point' ? 'gift' : 'coupon'}.webp`;
}
function couponHTML(c, i) {
  return `<button class="wl-card${c.used ? ' used' : ''}" data-i="${i}" style="--d:${i}"><img src="${couponIcon(c)}" alt=""><span><b>${esc(c.title)}</b><small>${c.day}日目にもらった・見本</small></span>${c.used ? '<em>使用済み</em>' : ''}</button>`;
}
function renderWalletCount() {
  const n = unusedCoupons().length;
  $('wallet-n').textContent = n;
  $('wallet-n').hidden = n === 0;
  $('x-wallet-n').textContent = n ? `（${n}枚）` : '';
}
let walletFrom = 'town';
let walletTimers = [];
function openWallet(from) {
  walletFrom = from;
  for (const t of walletTimers) clearTimeout(t);
  walletTimers = [];
  const stage = $('wallet-stage');
  stage.className = 'wallet-stage';
  $('wl-img').src = 'img/ui/wallet.webp';
  $('wl-detail').hidden = true;
  // 使っていない特典を上に、使用済みは下に
  const list = meta.coupons.map((c, i) => [c, i]).sort((a, b) => (a[0].used ? 1 : 0) - (b[0].used ? 1 : 0)).slice(0, 40);
  $('wl-cards').innerHTML = list.map(([c, i], k) => couponHTML(c, i).replace(`--d:${i}`, `--d:${k}`)).join('');
  $('wl-empty').hidden = list.length > 0;
  modalBase = from;
  show('wallet');
  // ① 閉じたお財布がぷるっとゆれる → ② ぱかっと開く → ③ 特典が順に出てくる
  stage.classList.add('shake');
  walletTimers.push(setTimeout(() => {
    $('wl-img').src = 'img/ui/wallet_open.webp';
    stage.classList.remove('shake');
    stage.classList.add('open');
    sound.play('medal');
  }, 420 / TS));
}
function closeWallet() {
  for (const t of walletTimers) clearTimeout(t);
  sound.play('back');
  show(walletFrom);
  if (walletFrom === 'exchange') renderExchange();
}
let walletPick = -1;
$('wl-cards').onclick = (ev) => {
  const b = ev.target.closest('.wl-card');
  if (!b) return;
  const c = meta.coupons[Number(b.dataset.i)];
  if (!c) return;
  walletPick = Number(b.dataset.i);
  sound.play('ok');
  $('wl-big').innerHTML = `<img src="${couponIcon(c)}" alt=""><b>${esc(c.title)}</b><small>${c.day}日目にもらった特典（見本）</small><span class="wl-barcode" aria-hidden="true"></span><small>${c.used ? `${c.used}日目に使いました` : 'お会計のときに、この画面をレジで見せます（本番）'}</small>`;
  $('wl-use').hidden = !!c.used;
  $('wl-detail').hidden = false;
  $('wallet-stage').classList.add('picked');
};
$('wl-put').onclick = () => { sound.play('back'); $('wl-detail').hidden = true; $('wallet-stage').classList.remove('picked'); };
$('wl-use').onclick = () => {
  const c = meta.coupons[walletPick];
  if (!c || c.used) return;
  c.used = meta.day;
  save();
  sound.play('register');
  toast('見本なので、実際には使えません<br>（本番では、お会計で割引されます）', 2600);
  openWallet(walletFrom);
  renderWalletCount();
};
$('wl-close').onclick = closeWallet;
$('btn-wallet').onclick = () => { sound.play('ok'); openWallet('town'); };
$('x-wallet').onclick = () => { sound.play('ok'); openWallet('exchange'); };
// 交換した特典が、お財布に飛びこむ
function flyToWallet(fromEl, src) {
  const to = $('x-wallet-img');
  if (!fromEl || !to) return;
  fly(src, appXY(fromEl), appXY(to), 0, () => {
    to.classList.remove('gulp'); void to.offsetWidth; to.classList.add('gulp');
    sound.play('medal');
  });
}
// 提案用のデモなので、チェックインとレシートは何回でも試せる（本番は1日1回：meta.js のルール）
const DEMO_UNLIMITED_CHECKIN = true;
function renderCheckin() {
  const t = todayItems(meta);
  const done1 = !DEMO_UNLIMITED_CHECKIN && meta.checkedInDay === meta.day;
  const done2 = !DEMO_UNLIMITED_CHECKIN && meta.receiptDay === meta.day;
  const note = DEMO_UNLIMITED_CHECKIN ? '<small>デモなので何回でも試せます（本番は1日1回）</small>' : '';
  $('ci-today-1').className = `ci-today${done1 ? ' done' : ''}`;
  $('ci-today-1').innerHTML = done1 ? '今日はチェックイン済み' : `今日のアイテム：${itemsHTML(t.checkin)}${note}`;
  $('ci-today-2').className = `ci-today${done2 ? ' done' : ''}`;
  $('ci-today-2').innerHTML = done2 ? '今日は読み取り済み' : `今日のアイテム：${itemsHTML(t.receipt)}${note}`;
  $('btn-ci-scan').disabled = done1;
  $('btn-ci-receipt').disabled = done2;
}
function toast(html, ms = 1800) {
  for (const old of app.querySelectorAll('.toast')) old.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = html;
  app.append(el);
  el.animate([{ transform: 'translateX(-50%) scale(.5)', opacity: 0 }, { transform: 'translateX(-50%) scale(1.05)', opacity: 1, offset: 0.6 }, { transform: 'translateX(-50%) scale(1)', opacity: 1 }], { duration: 280, easing: 'ease-out' });
  setTimeout(() => el.remove(), ms);
}

// ---------- あそびかた ----------
let howtoTimers = [];
function later(fn, ms) { howtoTimers.push(setTimeout(fn, ms)); }
function stopHowto() { howtoTimers.forEach(clearTimeout); howtoTimers = []; }
function buildMini(el, kinds, cols) {
  el.style.gridTemplateColumns = `repeat(${cols}, 48px)`;
  el.innerHTML = kinds.map((k) => `<div class="t"><img src="${foodSrc(k)}" alt=""></div>`).join('') + '<svg><polyline fill="none" stroke="#e8473c" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" opacity=".75"/></svg>';
}
function traceDemo() {
  const mini = $('hw-mini1');
  const kinds = ['carrot', 'onion', 'carrot', 'potato', 'potato', 'carrot', 'onion', 'carrot', 'onion', 'potato', 'carrot', 'onion'];
  buildMini(mini, kinds, 4);
  const route = [[0, 0], [1, 1], [0, 2], [1, 3], [2, 2]];
  const hand = mini.parentElement.querySelector('.hand');
  const tiles = [...mini.querySelectorAll('.t')];
  const line = mini.querySelector('polyline');
  const pos = ([r, c]) => [c * 52 + 24, r * 52 + 24];
  const place = (rc, ms) => {
    const box = mini.parentElement.getBoundingClientRect();
    const m = mini.getBoundingClientRect();
    const [x, y] = pos(rc);
    hand.animate([{ transform: hand.style.transform || 'translate(0,0)' }, { transform: `translate(${m.left - box.left + x - 14}px, ${m.top - box.top + y - 5}px)` }], { duration: ms, fill: 'forwards', easing: 'ease-in-out' });
    hand.style.transform = `translate(${m.left - box.left + x - 14}px, ${m.top - box.top + y - 5}px)`;
  };
  const run = () => {
    tiles.forEach((t) => t.classList.remove('lit', 'gone', 'drop'));
    line.setAttribute('points', '');
    place(route[0], 500);
    const pts = [];
    route.forEach((rc, i) => later(() => {
      if (i) place(rc, 330);
      later(() => {
        tiles[rc[0] * 4 + rc[1]].classList.add('lit');
        pts.push(pos(rc).join(','));
        line.setAttribute('points', pts.join(' '));
        if (current === 'howto') sound.play('tick', i);
      }, i ? 300 : 0);
    }, 600 + i * 380));
    later(() => {
      line.setAttribute('points', '');
      route.forEach((rc) => tiles[rc[0] * 4 + rc[1]].classList.add('gone'));
      if (current === 'howto') sound.play('get');
    }, 600 + route.length * 380 + 250);
    later(() => route.forEach((rc) => { const t = tiles[rc[0] * 4 + rc[1]]; t.classList.remove('gone', 'lit'); t.classList.add('drop'); }), 600 + route.length * 380 + 800);
    later(run, 600 + route.length * 380 + 1900);
  };
  run();
}
function cascadeDemo() {
  const mini = $('hw-mini2');
  const A = ['onion', 'onion', 'onion', 'potato', 'cabbage', 'carrot', 'potato', 'cabbage', 'cabbage', 'cabbage', 'carrot', 'cabbage', 'carrot', 'cabbage', 'cabbage', 'potato'];
  const run = () => {
    buildMini(mini, A, 4);
    const tiles = () => [...mini.querySelectorAll('.t')];
    later(() => [0, 1, 2].forEach((i) => tiles()[i].classList.add('lit')), 500);
    later(() => [0, 1, 2].forEach((i) => tiles()[i].classList.add('gone')), 1100);
    later(() => {
      const B = ['cabbage', 'cabbage', 'carrot', ...A.slice(3)];
      buildMini(mini, B, 4);
      [0, 1, 2].forEach((i) => tiles()[i].classList.add('drop'));
    }, 1400);
    const cluster = [0, 1, 4, 8, 9, 13, 14];
    later(() => cluster.forEach((i) => tiles()[i].classList.add('glow')), 1900);
    later(() => {
      cluster.forEach((i) => tiles()[i].classList.add('gone'));
      const f = mini.parentElement.querySelector('.hw-flash');
      f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
      if (current === 'howto') sound.play('cascade', 2);
    }, 2500);
    later(run, 4000);
  };
  run();
}
function openHowto(from) {
  howtoFrom = from;
  $('hw-items').innerHTML = ITEMS.map((it) => `<div><img src="${it.img}" alt=""><span><b>${it.name}</b>${it.desc}</span></div>`).join('');
  show('howto');
  $('howto-scroll').scrollTop = 0;
  stopHowto();
  requestAnimationFrame(() => { traceDemo(); cascadeDemo(); });
}

// ---------- ボタン ----------
$('btn-start').onclick = () => { sound.unlock(); sound.play('door'); show('town'); };
$('btn-howto-title').onclick = () => { sound.unlock(); sound.play('ok'); openHowto('title'); };
$('btn-howto').onclick = () => { sound.play('ok'); openHowto('town'); };
$('btn-play').onclick = () => { sound.play('ok'); $('map-bubble').hidden = true; openMenu(); };
$('btn-go').onclick = () => { sound.play('ok'); startGame(); };
$('btn-result-ok').onclick = () => {
  sound.play('ok');
  game = null;
  show('town');
  for (const id of lastLevelUps) document.querySelector(`.sign[data-shop="${id}"]`)?.classList.add('grow');
  lastLevelUps = [];
  // レベルが上がって開いたものを、はとっぴーが知らせる
  if (lastOpened.length) {
    const c = COURSES[lastOpened[lastOpened.length - 1]];
    const shop = SHOPS.find((x) => x.unlockLv === c.unlockLv);
    if (shop) document.querySelector(`.sign[data-shop="${shop.id}"]`)?.classList.add('grow');
    say(`${shop ? `<b>${shop.name}</b>がオープン！<br>` : ''}「${c.name}」のメニューが作れるようになりました！`, 4500);
    lastOpened = [];
  }
};
$('btn-exchange').onclick = () => { sound.play('ok'); renderExchange(); modalBase = 'town'; show('exchange'); };
$('btn-checkin').onclick = () => { sound.play('ok'); renderCheckin(); modalBase = 'town'; show('checkin'); };
$('x-items').onclick = (ev) => {
  const b = ev.target.closest('[data-x]');
  if (!b) return;
  const c = exchange(meta, b.dataset.x);
  if (c) {
    save();
    sound.play('register');
    const from = b.closest('.x-item')?.querySelector('img');
    flyToWallet(from, couponIcon(c));
    toast(`${c.title}（見本）と交換しました<br>お財布に入れました`);
    renderExchange();
  }
};
// ---------- カメラで読み取る ----------
// お店のコード：カメラを起動して読み取る（デモでは、コードがなくても3秒で読み取ったことにする）
// レシート：撮影した写真の文字を読み、平和堂のレシートだと分かったときだけアイテムを渡す
const DEMO_QR_MS = 3000;
const scanLater = (fn, ms) => scanTimers.push(setTimeout(fn, ms / TS));
function scanMsg(text, cls = '') {
  $('sc-msg').textContent = text;
  $('sc-msg').className = `sc-msg ${cls}`;
}
function closeScanner() {
  scanMode = '';
  for (const t of scanTimers) clearTimeout(t);
  scanTimers = [];
  stopCamera();
  $('scanner').hidden = true;
}
async function openScanner(mode) {
  closeScanner();
  scanMode = mode;
  const sc = $('scanner');
  sc.className = `scanner${mode === 'receipt' ? ' receipt' : ''}`;
  sc.hidden = false;
  $('sc-shot').hidden = true;
  $('sc-video').hidden = false;
  $('sc-prog').hidden = true;
  $('sc-guide').textContent = mode === 'receipt' ? 'お店の名前が写るように、レシートの上の方を枠に入れてください' : 'お店のPOPのコードを枠に合わせてください';
  scanMsg('カメラを起動しています…');
  const err = await startCamera($('sc-video'));
  if (scanMode !== mode) { stopCamera(); return; }
  if (mode === 'receipt') {
    scanMsg(err ? `${err}。「写真から選ぶ」でも試せます` : 'レシートを枠に入れて、下の丸いボタンで撮影してください', err ? 'ng' : '');
    return;
  }
  if (err) {
    scanMsg(`${err}。デモなので、このまま読み取ったことにします`, 'ng');
    scanLater(() => qrDone(), 2400);
    return;
  }
  scanMsg('読み取り中…');
  const t0 = performance.now();
  const loop = async () => {
    if (scanMode !== 'qr') return;
    const code = await detectCode($('sc-video'));
    if (code || (performance.now() - t0) * TS > DEMO_QR_MS) { qrDone(); return; }
    scanLater(loop, 250);
  };
  loop();
}
function qrDone() {
  if (scanMode !== 'qr') return;
  $('scanner').classList.add('done');
  stopCamera();
  scanMsg('読み取りました！', 'ok');
  sound.play('checkin');
  scanLater(() => { closeScanner(); giveCheckin(); }, 700);
}
function giveCheckin() {
  if (DEMO_UNLIMITED_CHECKIN) meta.checkedInDay = 0;
  const r = checkIn(meta);
  if (r) { save(); toast(`いらっしゃいませ！<br><img src="img/item/gift.webp" alt="">今日だけ使えるチケットで、もう1回遊べます<br>${itemsHTML(r.items)}をもらいました`, 3200); renderCheckin(); }
  else toast('チェックインは1日1回です');
}
function giveReceipt(demo) {
  if (DEMO_UNLIMITED_CHECKIN) meta.receiptDay = 0;
  const r = receiptBoost(meta);
  if (r) { save(); sound.play('register'); toast(`${demo ? '（デモ）' : '平和堂のレシートを確認しました！'}<br>${itemsHTML(r.items)}をもらいました`, 2800); renderCheckin(); }
  else toast('レシートの読み取りは1日1回です');
}
async function checkReceipt(canvas) {
  if (scanMode !== 'receipt') return;
  const sc = $('scanner');
  sc.classList.add('busy');
  stopCamera();
  $('sc-shot').src = canvas.toDataURL('image/jpeg', 0.8);
  $('sc-shot').hidden = false;
  $('sc-video').hidden = true;
  $('sc-prog').hidden = false;
  $('sc-prog-bar').style.width = '4%';
  scanMsg('レシートを確認しています…');
  const r = await readReceipt(canvas, (p) => { $('sc-prog-bar').style.width = `${Math.max(4, Math.round(p * 100))}%`; });
  if (scanMode !== 'receipt') return;
  $('sc-prog').hidden = true;
  if (r.ok) {
    sc.classList.add('done');
    scanMsg('平和堂のレシートを確認しました！', 'ok');
    scanLater(() => { closeScanner(); giveReceipt(false); }, 900);
    return;
  }
  sound.play('back');
  scanMsg(r.error || '平和堂のレシートを確認できませんでした。お店の名前がはっきり写るように、撮り直してください', 'ng');
  sc.classList.remove('busy');
  $('sc-shot').hidden = true;
  $('sc-video').hidden = false;
  const err = await startCamera($('sc-video'));
  if (err && scanMode === 'receipt') scanMsg(`${r.error || '平和堂のレシートを確認できませんでした'}。「写真から選ぶ」でも試せます`, 'ng');
}
$('btn-ci-scan').onclick = () => openScanner('qr');
$('btn-ci-receipt').onclick = () => openScanner('receipt');
$('sc-close').onclick = () => { sound.play('back'); closeScanner(); };
$('sc-demo').onclick = () => { closeScanner(); giveReceipt(true); };
$('sc-shutter').onclick = () => {
  const v = $('sc-video');
  if (!v.videoWidth) { scanMsg('カメラが使えないときは「写真から選ぶ」で試せます', 'ng'); return; }
  sound.play('ok');
  checkReceipt(snapshot(v));
};
$('sc-file').onchange = (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const im = new Image();
  im.onload = () => { URL.revokeObjectURL(im.src); checkReceipt(snapshot(im)); };
  im.src = URL.createObjectURL(f);
};
for (const b of document.querySelectorAll('.js-back')) {
  b.addEventListener('click', () => {
    sound.play('back');
    if (current === 'howto') { stopHowto(); show(howtoFrom); return; }
    if (current === 'menu' || current === 'shop' || current === 'exchange' || current === 'checkin') { show('town'); return; }
    if (current === 'demo') show(demoFrom);
  });
}

// デモ操作
let demoFrom = 'town';
$('btn-demo').onclick = () => {
  demoFrom = current === 'title' ? 'title' : current === 'town' ? 'town' : current;
  if (['play', 'result', 'menu'].includes(demoFrom)) return;
  modalBase = demoFrom;
  for (const b of document.querySelectorAll('#seg-month button')) b.classList.toggle('on', Number(b.dataset.month) === meta.month);
  show('demo');
};
$('demo').onclick = (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.month) {
    meta.month = Number(b.dataset.month);
    save();
    for (const x of document.querySelectorAll('#seg-month button')) x.classList.toggle('on', Number(x.dataset.month) === meta.month);
    document.body.className = seasonClass();
    toast(`${meta.month}月になりました<br>限定メニュー：${limitedNow(meta).name}`);
  }
  const d = b.dataset.demo;
  if (d === 'nextday') { nextDay(meta); save(); toast(`${meta.day}日目になりました`); }
  if (d === 'lvup') {
    const before = meta.lv;
    meta.lv++;
    meta.exp = 0;
    const opened = COURSE_ORDER.filter((id) => COURSES[id].unlockLv > before && COURSES[id].unlockLv <= meta.lv);
    save();
    toast(`レベル${meta.lv}になりました${opened.length ? `<br>「${opened.map((id) => COURSES[id].name).join('・')}」のメニューが作れる！` : ''}`, 2200);
  }
  if (d === 'star3') { for (const r of ALL_RECIPES) meta.recipes[r.id] = Math.max(meta.recipes[r.id] || 0, RECIPE_STARS[2]); meta.lv = Math.max(meta.lv, 15); save(); toast('すべてのメニューを★3にしました<br>（金の★チャレンジを試せます）', 2400); }
  if (d === 'moreplay') { meta.extraPlays++; save(); toast('もう1回遊べるようにしました'); }
  if (d === 'items') { for (const it of ITEMS) meta.items[it.id] = (meta.items[it.id] || 0) + 1; save(); toast('アイテムを1個ずつ増やしました'); }
  if (d === 'medals') { meta.medals += 500; save(); toast('メダル +500'); }
  if (d === 'reset') { meta = newMeta(); save(); introStep = -1; toast('最初の状態に戻しました'); }
};
function syncSoundBtn() { $('btn-sound').textContent = sound.on ? '音 オン' : '音 オフ'; }
syncSoundBtn();
$('btn-sound').onclick = () => {
  sound.unlock();
  sound.setOn(!sound.on);
  syncSoundBtn();
  if (sound.on) sound.play('ok');
};
// どこかを最初にさわったら音を使えるようにする（スマホの決まり）
app.addEventListener('pointerdown', () => sound.unlock(), { once: true });

// ---------- まわす ----------
function frame(t) {
  const dt = Math.min(0.25, (t - (lastT || t)) / 1000); // 遅いスマホでも制限時間が延びすぎないように
  lastT = t;
  if (game && current === 'play') {
    if (hitStop > 0) hitStop -= dt;
    else {
      game.advance(dt * TS);
      animate(dt * TS);
      handleEvents();
    }
    if (game) {
      if (game.phase === 'play' && game.busy <= 0 && game.idle > game.config.hintAfter && !pointerOn && !hint) {
        const ch = game.findChains(120);
        hint = ch[0] && ch[0].length >= 3 ? ch[0].slice(0, Math.min(ch[0].length, 5)) : null;
      }
      if (hint && game.idle < 0.1) hint = null;
      updateHud();
      draw(t);
    }
    // ゆれ
    const tray = $('tray');
    if (shake > 0.3) {
      tray.style.transform = `translate(${(Math.random() - 0.5) * shake}px, ${(Math.random() - 0.5) * shake}px)`;
      shake *= Math.pow(0.0006, dt);
    } else if (shake) { shake = 0; tray.style.transform = ''; }
  }
  if (parts.length || fctx.__dirty) { stepParts(dt); fctx.__dirty = parts.length > 0; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
show('title');

// ---------- テスト用の入口 ----------
window.__game = {
  get state() { return game; },
  get meta() { return meta; },
  get screen() { return current; },
  autoChain() {
    if (!game || game.phase !== 'play' || game.busy > 0) return false;
    if (game.canSkill()) { game.useSkill(); return true; }
    const ch = game.findChains(200);
    if (!ch.length) return false;
    submit(ch[0]);
    return true;
  },
  tileSize: () => T,
};
