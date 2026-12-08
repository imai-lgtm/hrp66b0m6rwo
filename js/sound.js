// 効果音とBGM。効果音は「効果音ラボ」の音（クレジット不要・ゲームへの組みこみ可）、BGMはこのゲーム用に作った曲
// iPhone でも音量が効くよう、どちらも Web Audio で鳴らす。最初のタップで音を使えるようにする
const ON_KEY = 'heiwado-town-sound';

// 名前 → ファイル（sound/ の中）
const SE = {
  ok: 'decision2', back: 'cancel1', miss: 'cancel2', tick: 'cursor1',
  get: 'kira1', big: 'shine1', cascade: 'papa1', box: 'treasure-chest1', special: 'cute-pose1',
  skillReady: 'gauge-recovery1', skill: 'machdash1', skillGet: 'item-get1',
  recipe: 'jajean1', register: 'clearing1', sale: 'dondonpafupafu1',
  go: 'jean1', end: 'chan-chan1', levelup: 'levelup1', medal: 'wallet1',
  checkin: 'doorchime1', door: 'autodoor-open1', ready: 'kira2',
};
const VOL = { tick: 0.45, cascade: 0.8, get: 0.7, big: 0.6, miss: 0.5, ok: 0.6, back: 0.55, medal: 0.8, door: 0.6, sale: 0.7 };
const BGM = { town: 'bgm/town.mp3', puzzle: 'bgm/puzzle.mp3', result: 'bgm/result.mp3' };
const BGM_VOL = 0.42;

let ctx = null;
let seBus = null;
let bgmBus = null;
const buffers = {};
const loading = {};
let bgmNow = null;     // { name, src, gain }
let bgmWant = null;

function load(path) {
  if (buffers[path]) return Promise.resolve(buffers[path]);
  if (loading[path] || !ctx) return loading[path] || Promise.resolve(null);
  loading[path] = fetch(path)
    .then((r) => r.arrayBuffer())
    .then((a) => new Promise((ok, ng) => ctx.decodeAudioData(a, ok, ng)))
    .then((b) => { buffers[path] = b; return b; })
    .catch(() => null);
  return loading[path];
}

export const sound = {
  on: (() => { try { return localStorage.getItem(ON_KEY) !== '0'; } catch { return true; } })(),
  unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      seBus = ctx.createGain();
      seBus.gain.value = 0.9;
      seBus.connect(ctx.destination);
      bgmBus = ctx.createGain();
      bgmBus.gain.value = this.on ? 1 : 0;
      bgmBus.connect(ctx.destination);
      for (const f of Object.values(SE)) load(`sound/${f}.mp3`);
      if (bgmWant) this.bgm(bgmWant, true);
    } catch { ctx = null; }
  },
  setOn(v) {
    this.on = v;
    try { localStorage.setItem(ON_KEY, v ? '1' : '0'); } catch { /* 何もしない */ }
    if (bgmBus) bgmBus.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.1);
  },
  // n：つないだ数・落ちコンの段など（音の高さを上げる）
  play(name, n = 0) {
    if (!this.on || !ctx) return;
    const path = `sound/${SE[name]}.mp3`;
    const b = buffers[path];
    if (!b) { load(path); return; }
    const src = ctx.createBufferSource();
    src.buffer = b;
    if (name === 'tick') src.playbackRate.value = Math.pow(2, Math.min(n, 14) / 12);
    if (name === 'cascade') src.playbackRate.value = Math.pow(2, (Math.min(n, 8) - 1) * 2 / 12);
    const g = ctx.createGain();
    g.gain.value = VOL[name] ?? 0.75;
    src.connect(g).connect(seBus);
    src.start();
    if (['recipe', 'levelup', 'skill', 'sale'].includes(name)) this.duck(1.4);
  },
  // ファンファーレの間だけBGMを小さく
  duck(sec) {
    if (!bgmNow || !ctx) return;
    const t = ctx.currentTime;
    bgmNow.gain.gain.cancelScheduledValues(t);
    bgmNow.gain.gain.setTargetAtTime(BGM_VOL * 0.35, t, 0.05);
    bgmNow.gain.gain.setTargetAtTime(BGM_VOL, t + sec, 0.3);
  },
  // BGMを切りかえる（同じ曲ならそのまま）
  async bgm(name, force) {
    bgmWant = name;
    if (!ctx) return;
    if (!force && bgmNow && bgmNow.name === name) return;
    const old = bgmNow;
    bgmNow = null;
    if (old) {
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
      setTimeout(() => { try { old.src.stop(); } catch { /* 何もしない */ } }, 1500);
    }
    if (!name) return;
    const b = await load(BGM[name]);
    if (!b || bgmWant !== name || (bgmNow && bgmNow.name === name)) return;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(BGM_VOL, ctx.currentTime, 0.4);
    src.connect(gain).connect(bgmBus);
    src.start();
    bgmNow = { name, src, gain };
  },
};
