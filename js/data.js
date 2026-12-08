// 食材・メニュー・季節のイベント・お店・特典のデータ（ルールと画面の両方で使う）

// 食材（img は site/img/food/ の画像名）
export const FOODS = {
  carrot:  { name: 'にんじん',   shop: 'yaoya' },
  onion:   { name: 'たまねぎ',   shop: 'yaoya' },
  potato:  { name: 'じゃがいも', shop: 'yaoya' },
  cabbage: { name: 'キャベツ',   shop: 'yaoya' },
  meat:    { name: 'お肉',       shop: 'niku' },
  hakusai: { name: '白菜',       shop: 'yaoya' },
  negi:    { name: 'ねぎ',       shop: 'yaoya' },
  tofu:    { name: '豆腐',       shop: 'souzai' },
  fish:    { name: 'お魚',       shop: 'sakana' },
  nori:    { name: 'のり',       shop: 'sakana' },
  rice:    { name: 'ご飯',       shop: 'souzai' },
  egg:     { name: '卵焼き',     shop: 'souzai' },
  cucumber:{ name: 'きゅうり',   shop: 'yaoya' },
  shrimp:  { name: 'えび',       shop: 'sakana' },
  tomato:  { name: 'トマト',     shop: 'yaoya' },
  bread:   { name: '食パン',     shop: 'pan' },
  cheese:  { name: 'チーズ',     shop: 'souzai' },
  strawberry: { name: 'いちご',  shop: 'yaoya' },
  banana:  { name: 'バナナ',     shop: 'yaoya' },
  milk:    { name: '牛乳',       shop: 'souzai' },
  chocolate: { name: 'チョコ',   shop: 'okashi' },
};

// メニューの種類（コース）。レベルが上がると開く。kinds＝盤面に出る5種類、menu＝作るメニュー（完成すると次へ）
// id はメニューごとの記録（作った回数・★）に使う。img は site/img/dish/ の絵
export const COURSES = {
  home: {
    name: 'おうちごはん', unlockLv: 1,
    kinds: ['carrot', 'onion', 'potato', 'meat', 'cabbage'],
    menu: [
      { id: 'curry',    name: 'カレーライス', img: 'curry', need: { carrot: 5, onion: 5, potato: 5, meat: 3 } },
      { id: 'yasai',    name: '野菜炒め', img: 'yasai', need: { cabbage: 6, carrot: 5, meat: 4 } },
      { id: 'nikujaga', name: '肉じゃが',   img: 'nikujaga', need: { potato: 6, onion: 6, meat: 5 } },
    ],
  },
  nabe: {
    name: 'お鍋', unlockLv: 3,
    kinds: ['hakusai', 'negi', 'tofu', 'fish', 'carrot'],
    menu: [
      { id: 'yosenabe', name: '寄せ鍋',     img: 'nabe', need: { hakusai: 6, negi: 5, tofu: 5, fish: 3 } },
      { id: 'yudofu',   name: '湯豆腐',     img: 'yudofu', need: { tofu: 7, negi: 5 } },
      { id: 'sakananabe', name: 'お魚の鍋', img: 'nabe2', need: { fish: 6, hakusai: 6, carrot: 5 } },
    ],
  },
  sushi: {
    name: 'お寿司', unlockLv: 6,
    kinds: ['nori', 'rice', 'egg', 'cucumber', 'shrimp'],
    menu: [
      { id: 'chirashi', name: 'ちらし寿司',   img: 'chirashi', need: { rice: 6, egg: 5, shrimp: 4, cucumber: 4 } },
      { id: 'kaisen',   name: '海鮮巻',       img: 'kaisen', need: { nori: 6, rice: 6, shrimp: 5 } },
      { id: 'makizushi', name: '太巻き',      img: 'ehomaki', need: { nori: 5, rice: 6, egg: 4, cucumber: 4, shrimp: 3 } },
    ],
  },
  pan: {
    name: 'パン', unlockLv: 10,
    kinds: ['bread', 'egg', 'tomato', 'cheese', 'meat'],
    menu: [
      { id: 'sandwich', name: 'サンドイッチ', img: 'sandwich', need: { bread: 5, egg: 4, tomato: 4, cheese: 4 } },
      { id: 'burger',   name: 'ハンバーガー', img: 'burger', need: { bread: 5, meat: 5, tomato: 4 } },
      { id: 'tamagosand', name: 'たまごサンド', img: 'tamagosand', need: { bread: 6, egg: 7 } },
    ],
  },
  okashi: {
    name: 'おやつ', unlockLv: 15,
    kinds: ['strawberry', 'banana', 'milk', 'chocolate', 'egg'],
    menu: [
      { id: 'parfait',  name: 'いちごパフェ', img: 'parfait', need: { strawberry: 5, banana: 5, chocolate: 4, milk: 3 } },
      { id: 'pancake',  name: 'ホットケーキ', img: 'pancake', need: { egg: 6, milk: 6, strawberry: 4 } },
      { id: 'crepe',    name: 'クレープ',     img: 'crepe', need: { banana: 6, chocolate: 5, strawberry: 4 } },
    ],
  },
};
export const COURSE_ORDER = ['home', 'nabe', 'sushi', 'pan', 'okashi'];
export const ALL_RECIPES = COURSE_ORDER.flatMap((c) => COURSES[c].menu.map((m) => ({ ...m, course: c })));
// メニューの★：作った回数で上がる（1回で★1・5回で★2・15回で★3）
export const RECIPE_STARS = [1, 5, 15];

// 月替わりの期間限定メニュー：その月だけ、レベルに関係なく作れる。
// 作るとメダル2倍。その月に初めて作ると「記念メダル」がレシピ帳に飾られる（12か月で全部そろう）
// kinds＝盤面に出る5種類。menu は同じ料理を3回（完成すると、同じ料理を少し多めの材料でもう一度）
const LIMITED = [
  { m: 1,  id: 'g01', name: '七草がゆ',               img: 'nanakusa', kinds: ['rice', 'negi', 'hakusai', 'carrot', 'tofu'],            need: { rice: 7, negi: 5, hakusai: 5 } },
  { m: 2,  id: 'g02', name: '節分の恵方巻',           img: 'ehomaki',  kinds: ['nori', 'rice', 'egg', 'cucumber', 'shrimp'],          need: { nori: 5, rice: 5, egg: 4, cucumber: 3, shrimp: 3 } },
  { m: 3,  id: 'g03', name: 'ひなまつりのちらし寿司', img: 'hina',     kinds: ['rice', 'egg', 'shrimp', 'cucumber', 'nori'],          need: { rice: 6, egg: 5, shrimp: 4, cucumber: 3 } },
  { m: 4,  id: 'g04', name: 'お花見弁当',             img: 'hanami',   kinds: ['rice', 'egg', 'meat', 'shrimp', 'cucumber'],          need: { rice: 6, egg: 4, meat: 4, shrimp: 3 } },
  { m: 5,  id: 'g05', name: 'こいのぼりオムライス',   img: 'omurice',  kinds: ['egg', 'rice', 'tomato', 'onion', 'meat'],             need: { egg: 6, rice: 5, tomato: 4, onion: 3 } },
  { m: 6,  id: 'g06', name: '父の日のハンバーグ',     img: 'hamburg',  kinds: ['meat', 'onion', 'tomato', 'potato', 'carrot'],        need: { meat: 7, onion: 5, potato: 4 } },
  { m: 7,  id: 'g07', name: '夏野菜カレー',           img: 'natsucurry', kinds: ['tomato', 'potato', 'meat', 'onion', 'carrot'],      need: { tomato: 5, potato: 4, meat: 4, onion: 4 } },
  { m: 8,  id: 'g08', name: 'いちごミルクかき氷',     img: 'kakigori', kinds: ['strawberry', 'milk', 'banana', 'chocolate', 'egg'],   need: { strawberry: 6, milk: 6, banana: 3 } },
  { m: 9,  id: 'g09', name: 'お月見バーガー',         img: 'tsukimi',  kinds: ['bread', 'meat', 'egg', 'tomato', 'cheese'],           need: { bread: 5, meat: 5, egg: 5 } },
  { m: 10, id: 'g10', name: 'ハロウィンのパンケーキ', img: 'halloween', kinds: ['chocolate', 'egg', 'milk', 'banana', 'strawberry'],  need: { chocolate: 5, egg: 5, milk: 4, banana: 3 } },
  { m: 11, id: 'g11', name: 'すき焼き',               img: 'sukiyaki', kinds: ['meat', 'negi', 'tofu', 'hakusai', 'egg'],             need: { meat: 6, negi: 4, tofu: 4, hakusai: 3 } },
  { m: 12, id: 'g12', name: 'クリスマスのいちごケーキ', img: 'xmascake', kinds: ['strawberry', 'milk', 'egg', 'chocolate', 'banana'], need: { strawberry: 6, milk: 5, egg: 5 } },
];
for (const g of LIMITED) {
  const dish = { id: g.id, name: g.name, img: g.img, need: g.need };
  COURSES[`m${g.m}`] = { name: `${g.m}月の限定メニュー`, unlockLv: 99, month: g.m, kinds: g.kinds, menu: [dish, dish, dish] };
}
export const LIMITED_RECIPES = LIMITED.map((g) => ({ id: g.id, name: g.name, img: g.img, need: g.need, course: `m${g.m}`, month: g.m }));
export const limitedOf = (month) => LIMITED_RECIPES.find((r) => r.month === month);
export const LIMITED_RATE = 2;   // 限定メニューを作ると、メダル2倍
// 金の★：★3のメニューを、1回のプレイで3品作るともらえる。金の★のメニューはメダル2倍
export const GOLD_NEED = 3;
export const GOLD_RATE = 2;
export const findRecipe = (id) => ALL_RECIPES.find((r) => r.id === id) || LIMITED_RECIPES.find((r) => r.id === id);

// お買い物タウンのお店（平和堂の売場に合わせる）
export const SHOPS = [
  { id: 'yaoya',  name: '野菜売り場', sign: '野菜売り場', floor: '青果',       coupon: '野菜・くだもの' },
  { id: 'sakana', name: 'お魚売り場', sign: 'お魚売り場', floor: '鮮魚',       coupon: 'お魚', unlockLv: 3 },
  { id: 'niku',   name: 'お肉売り場', sign: 'お肉売り場', floor: '精肉',       coupon: 'お肉' },
  { id: 'souzai', name: 'お惣菜売り場', sign: 'お惣菜売り場', floor: '惣菜',     coupon: 'お惣菜' },
  { id: 'pan',    name: 'パン売り場', sign: 'パン売り場', floor: 'ベーカリー', coupon: 'パン', unlockLv: 10 },
  { id: 'okashi', name: 'お菓子売り場', sign: 'お菓子売り場', floor: 'お菓子',     coupon: 'お菓子', unlockLv: 15 },
];
// お店のレベル（屋台 → 小さなお店 → お店 → 大きなお店）に必要な経験値
export const SHOP_LEVELS = [0, 90, 300, 720];

// 1日に遊べる回数（来店チェックインで、その日だけ増える）
export const DAILY_PLAYS = 2; // ふだんは1日2回（チェックインのチケットで、その日だけ+1回＝最大3回）

// パズルを有利にするアイテム（お店でチェックイン・レシート・レベルアップでもらえる）
export const ITEMS = [
  { id: 'gold',    name: '金のパネル',     desc: '最初から金のパネルが2枚（どの食材ともつながる）', img: 'img/food/gold.webp' },
  { id: 'clock',   name: 'のびる時計',    desc: '時間が5秒のびる', img: 'img/item/clock.webp' },
  { id: 'hatoppy', name: 'はとっぴーパネル', desc: '最初から、はとっぴーパネルが1枚', img: 'img/food/hatoppy.webp' },
  { id: 'skill',   name: 'はとっぴーの応援', desc: 'スキルのゲージが最初から満タン', img: 'img/item/spark.webp' },
];

// 自分のレベル：次のレベルまでに いる けいけんち
// 1日2回でも、メニューが開く日数のペースが変わらないように（1日3回のときの2/3）
export const expToNext = (lv) => 54 + lv * 27;
export const SHOP_LEVEL_NAMES = ['ワゴン売り場', '小さな売り場', 'にぎやかな売り場', '大人気の売り場'];
// 売り場の★が上がるたびにもらえるクーポン（見本）。★が多いほど割引が大きい
export const SHOP_COUPON_OFF = ['', '5%引き', '10%引き', '15%引き'];
// レシピ帳の★：そのメニューを作ったときのメダルが増える（★2で1.2倍・★3で1.5倍）
export const RECIPE_STAR_RATE = [1, 1, 1.2, 1.5];

// 特典交換（すべて見本）
export const EXCHANGE = [
  { id: 'coupon',  name: '割引クーポン',     note: '選んだ売り場で使える（見本）', cost: 150 },
  { id: 'lottery', name: '抽選券',           note: '店頭の抽選に参加できる（見本）', cost: 300 },
  { id: 'point',   name: 'ポイント引換券',   note: 'ポイントと交換できる（見本）', cost: 600 },
];
