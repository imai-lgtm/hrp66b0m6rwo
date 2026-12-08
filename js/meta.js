// 日をまたぐ部分のルール：連続ボーナス・メダル・お買い物タウンの成長・来店チェックイン・特典交換
// 画面は描かない。保存は main.js が行う（この端末の中だけ。個人情報はあつかわない）
import { FOODS, COURSES, LIMITED_RECIPES, limitedOf, LIMITED_RATE, GOLD_NEED, GOLD_RATE, COURSE_ORDER, ALL_RECIPES, RECIPE_STARS, RECIPE_STAR_RATE, SHOPS, SHOP_LEVELS, SHOP_COUPON_OFF, EXCHANGE, DAILY_PLAYS, ITEMS, expToNext } from './data.js';

export const STREAK_MAX_DAYS = 6; // 6日目から「メダル1.5ばい」

export function newMeta() {
  const shops = {};
  for (const s of SHOPS) shops[s.id] = { xp: 0, lv: 0 };
  return {
    v: 3,
    day: 1,             // デモの中の「何日目」
    lv: 1,              // 自分のレベル
    exp: 0,             // いまのレベルでの けいけんち
    items: { gold: 1, clock: 1, hatoppy: 1, skill: 1 }, // はじめは1こずつ（使い方をおぼえてもらう）
    receiptDay: 0,
    seenIntro: false,   // 町の説明を見たか
    recipes: {},        // メニューごとの作った回数（★とレシピ帳に使う）
    seenUnlock: 1,      // 解放のお知らせを見せたレベル
    lastPlayDay: 0,
    streak: 0,
    playsToday: 0,
    extraPlays: 0,      // 来店でもらえる「もう1回遊べるチケット」（その日だけ有効）
    checkedInDay: 0,
    medals: 0,
    best: 0,
    totalDishes: 0,
    month: new Date().getMonth() + 1, // いまの月（月替わりの限定メニューが変わる）
    limited: {},        // 限定メニューの記念メダル（月の数字 → もらった日）
    gold: {},           // 金の★のメニュー（id → もらった日）
    shops,
    coupons: [],        // もらった・交換した特典（すべて見本）
    log: [],
  };
}

// 連続日数に応じたメダルの増え方（1日目 1.0 → 6日目 1.5）
export function streakRate(streak) {
  return 1 + Math.min(Math.max(streak, 1) - 1, STREAK_MAX_DAYS - 1) * 0.1;
}

export function townLevel(meta) {
  return Object.values(meta.shops).reduce((s, x) => s + x.lv, 0);
}
// 売り場は自分のレベルで開く
export function shopUnlocked(meta, shop) {
  return meta.lv >= (shop.unlockLv || 1);
}
// メニューのコースは自分のレベルで開く。月替わりの限定メニューは、その月だけ誰でも作れる
export function courseOpen(meta, id) {
  const c = COURSES[id];
  return c.month ? c.month === meta.month : meta.lv >= c.unlockLv;
}
export const isLimited = (id) => LIMITED_RECIPES.some((r) => r.id === id);
export const limitedNow = (meta) => limitedOf(meta.month);
export function recipeName(meta, r) {
  return r.name;
}
// レシピ帳の★（限定メニューには★はない）
export function recipeStars(meta, id) {
  if (isLimited(id)) return 0;
  const n = meta.recipes[id] || 0;
  return RECIPE_STARS.filter((x) => n >= x).length;
}
export const hasGold = (meta, id) => !!meta.gold?.[id];
// メニューのメダルの倍率（★2で1.2倍・★3で1.5倍・金の★で2倍・限定メニューで2倍）
export function recipeRate(meta, id) {
  if (isLimited(id)) return LIMITED_RATE;
  if (hasGold(meta, id)) return GOLD_RATE;
  return RECIPE_STAR_RATE[recipeStars(meta, id)] || 1;
}
// きょうのおすすめ：開いているメニューから日がわり
export function osusume(meta) {
  const open = ALL_RECIPES.filter((r) => meta.lv >= COURSES[r.course].unlockLv);
  return open[(meta.day * 7 + 3) % open.length];
}
// 次に開くもの（画面で「Lv〇で解放」と見せる）
export function nextUnlock(meta) {
  const c = COURSE_ORDER.find((id) => COURSES[id].unlockLv > meta.lv);
  return c ? { course: c, lv: COURSES[c].unlockLv, shop: SHOPS.find((s) => s.unlockLv === COURSES[c].unlockLv) } : null;
}
// レベルが lvFrom から lvTo に上がったときに開くもの
export function unlocksBetween(lvFrom, lvTo) {
  return {
    courses: COURSE_ORDER.filter((id) => COURSES[id].unlockLv > lvFrom && COURSES[id].unlockLv <= lvTo),
    shops: SHOPS.filter((s) => s.unlockLv > lvFrom && s.unlockLv <= lvTo).map((s) => s.id),
  };
}

// 今日あと何回遊べるか（1日2回＋来店でもらったチケットの分）
export function playsLeft(meta) {
  return Math.max(0, DAILY_PLAYS - meta.playsToday) + meta.extraPlays;
}
export const playsMax = (meta) => DAILY_PLAYS + meta.extraPlays + Math.max(0, meta.playsToday - DAILY_PLAYS);

// パズルを始める。recipe は選んだメニューの id、use は使うアイテムの id の配列（もっている物だけ使える）
export function beginPlay(meta, { demo = false, use = [], recipe } = {}) {
  if (!demo && playsLeft(meta) <= 0) return null;
  const r = [...ALL_RECIPES, ...LIMITED_RECIPES].find((x) => x.id === recipe && courseOpen(meta, x.course)) || ALL_RECIPES[0];
  const startRecipe = COURSES[r.course].menu.findIndex((m) => m.id === r.id);
  if (meta.playsToday >= DAILY_PLAYS && meta.extraPlays > 0) meta.extraPlays--;
  meta.playsToday++;
  const opts = { course: r.course, startRecipe, rename: {}, recipe: r.id, gold: 0, boost: 0, hatoppy: 0, skillFull: false, used: [] };
  for (const id of new Set(use)) {
    if (!(meta.items[id] > 0)) continue;
    meta.items[id]--;
    opts.used.push(id);
    if (id === 'gold') opts.gold = 2;
    if (id === 'clock') opts.boost = 5;
    if (id === 'hatoppy') opts.hatoppy = 1;
    if (id === 'skill') opts.skillFull = true;
  }
  return opts;
}

// アイテムをもらう
function giveItem(meta, id, n = 1) {
  meta.items[id] = (meta.items[id] || 0) + n;
  return { id, n };
}
// 日がわりで決まるアイテム（同じ日は同じ物）
const dayItem = (meta, shift) => ITEMS[(meta.day * 3 + shift) % ITEMS.length].id;

// きょう チェックイン・レシートで もらえるアイテム（画面に先に見せる）
export function todayItems(meta) {
  return { checkin: [dayItem(meta, 0), dayItem(meta, 1)], receipt: [dayItem(meta, 2)] };
}

// 遊んだあとの けいけんち（点・おかず・遊んだこと）
export function expFor(result) {
  return 20 + Math.round(result.score / 200) + result.recipesDone * 10;
}

// 遊び終わり：メダル・連続日数・お店の経験値。何が起きたかを返す（画面の演出に使う）
export function finishPlay(meta, result) {
  const firstToday = meta.lastPlayDay !== meta.day;
  if (firstToday) {
    meta.streak = meta.lastPlayDay === meta.day - 1 ? meta.streak + 1 : 1;
    meta.lastPlayDay = meta.day;
  }
  const rate = streakRate(meta.streak);
  // きょうのおすすめを作れたら、メダル1.5倍
  const pick = osusume(meta);
  const osusumeDone = !!pick && (result.dishIds || []).includes(pick.id);
  const base = Math.floor(result.score / 500) + result.recipesDone * 3 + 3;
  // レシピ帳の★・金の★・限定メニュー：作ったメニューでメダルが増える（いちばん倍率の大きいメニューで決まる）
  const ids = [...new Set(result.dishIds || [])];
  const limited = limitedNow(meta);
  const limitedDone = !!limited && ids.includes(limited.id);
  const starRate = Math.max(1, ...ids.filter((id) => !isLimited(id)).map((id) => recipeRate(meta, id)));
  const dishRate = Math.max(starRate, limitedDone ? LIMITED_RATE : 1);
  const medals = Math.round(base * rate * (osusumeDone ? 1.5 : 1) * dishRate);

  // メニューの記録：はじめて作ったメニュー・★が上がったメニュー
  const newRecipes = [];
  const starUps = [];
  for (const id of new Set(result.dishIds || [])) {
    const before = recipeStars(meta, id);
    if (!meta.recipes[id]) newRecipes.push(id);
    meta.recipes[id] = (meta.recipes[id] || 0) + (result.dishIds || []).filter((x) => x === id).length;
    const after = recipeStars(meta, id);
    if (after > before && meta.recipes[id] > 1) starUps.push({ id, stars: after });
  }
  // 金の★：★3のメニューを、1回のプレイで3品作った
  const goldUps = [];
  for (const id of ids) {
    if (isLimited(id) || hasGold(meta, id) || recipeStars(meta, id) < 3) continue;
    if ((result.dishIds || []).filter((x) => x === id).length >= GOLD_NEED) { meta.gold[id] = meta.day; goldUps.push(id); }
  }
  // 限定メニューの記念メダル（その月に初めて作ったとき）
  let limitedFirst = null;
  if (limitedDone && !meta.limited[meta.month]) { meta.limited[meta.month] = meta.day; limitedFirst = limited.id; }
  meta.medals += medals;
  meta.best = Math.max(meta.best, result.score);
  meta.totalDishes += result.recipesDone;

  // 自分のレベル。上がるたびにアイテム1こ＋メダル10まい
  const exp = expFor(result) + newRecipes.length * 25;
  const lvBefore = meta.lv;
  const expBefore = meta.exp;
  meta.exp += exp;
  const playerUps = [];
  while (meta.exp >= expToNext(meta.lv)) {
    meta.exp -= expToNext(meta.lv);
    meta.lv++;
    const item = giveItem(meta, ITEMS[(meta.lv - 2) % ITEMS.length].id);
    meta.medals += 10;
    playerUps.push({ lv: meta.lv, item });
  }

  // 食材をお店へ届ける。作ったおかずは、おそうざい売り場へ
  const raw = {};
  for (const [k, n] of Object.entries(result.collected)) {
    const shop = FOODS[k]?.shop;
    if (shop) raw[shop] = (raw[shop] || 0) + n;
  }
  raw.souzai = (raw.souzai || 0) + result.recipesDone * 6;
  // たくさん集めた日ほど伸びるが、伸びはゆるやか（何週間かかけて町が育つ）。子どもとの差も小さくなる
  const delivered = {};
  for (const [id, n] of Object.entries(raw)) if (n > 0) delivered[id] = Math.max(1, Math.round(3 * Math.sqrt(n)));
  // 町がにぎわうと、ほかのお店にもお客さんが来る（季節に食材が出ないお店も、少しずつ育つ）
  const total = Object.values(delivered).reduce((s, x) => s + x, 0);
  for (const s of SHOPS) if (shopUnlocked(meta, s)) delivered[s.id] = (delivered[s.id] || 0) + Math.round(total * 0.12);

  const levelUps = [];
  for (const s of SHOPS) {
    const add = delivered[s.id] || 0;
    if (!add || !shopUnlocked(meta, s)) continue;
    const st = meta.shops[s.id];
    st.xp += add;
    while (st.lv < SHOP_LEVELS.length - 1 && st.xp >= SHOP_LEVELS[st.lv + 1]) {
      st.lv++;
      const coupon = { id: `${s.id}-${st.lv}-${meta.day}`, kind: 'shop', shop: s.id, title: `${s.coupon} ${SHOP_COUPON_OFF[st.lv]}クーポン`, note: '見本', day: meta.day };
      meta.coupons.unshift(coupon);
      levelUps.push({ shop: s.id, lv: st.lv, coupon });
    }
  }
  // レベルが上がって開いた売り場とメニュー
  const opened = unlocksBetween(lvBefore, meta.lv);

  return { medals, rate, streak: meta.streak, delivered, levelUps, unlocked: opened.shops, openedCourses: opened.courses, firstToday, exp, lvBefore, expBefore, playerUps,
    osusume: pick?.id, osusumeDone, starRate, dishRate, limitedDone, limitedFirst, goldUps, newRecipes, starUps };
}

// 来店チェックイン（1日1回）：今日だけ使えるチケット（遊べる回数 +1）＋ 日がわりのアイテム2こ
export function checkIn(meta) {
  if (meta.checkedInDay === meta.day) return null;
  meta.checkedInDay = meta.day;
  meta.extraPlays += 1;
  const items = [giveItem(meta, dayItem(meta, 0)), giveItem(meta, dayItem(meta, 1))];
  return { extraPlays: 1, items };
}

// レシートを読みとる（1日1回）：日がわりのアイテム1こ
export function receiptBoost(meta) {
  if (meta.receiptDay === meta.day) return null;
  meta.receiptDay = meta.day;
  return { items: [giveItem(meta, dayItem(meta, 2))] };
}

// メダルで特典と交換（見本）
export function exchange(meta, id) {
  const item = EXCHANGE.find((x) => x.id === id);
  if (!item || meta.medals < item.cost) return null;
  meta.medals -= item.cost;
  const coupon = { id: `${id}-${Date.now()}`, kind: 'exchange', title: item.name, note: '見本', day: meta.day };
  meta.coupons.unshift(coupon);
  return coupon;
}

// デモ用：次の日へ
export function nextDay(meta) {
  meta.day++;
  meta.playsToday = 0;
  meta.extraPlays = 0; // チケットはその日かぎり
}
