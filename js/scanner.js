// カメラで読み取る（お店のコードでチェックイン・レシート）
// 写真はスマホの中だけで処理し、どこにも送らない。
// レシートの文字読み取りは Tesseract.js（無料・Apache-2.0）を、使うときだけ読みこむ。

let stream = null;

// カメラを起動して video に映す。使えなければ理由の文を返す
export async function startCamera(video) {
  stopCamera();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return 'この画面ではカメラを使えません（https で開くと使えます）';
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    video.srcObject = stream;
    video.setAttribute('playsinline', '');
    video.muted = true;
    await video.play().catch(() => {});
    return '';
  } catch (e) {
    stopCamera();
    if (e && e.name === 'NotAllowedError') return 'カメラの使用が許可されませんでした';
    if (e && e.name === 'NotFoundError') return 'カメラが見つかりませんでした';
    return 'カメラを起動できませんでした';
  }
}

export function stopCamera() {
  if (stream) for (const t of stream.getTracks()) t.stop();
  stream = null;
}

// QR・バーコードを探す（ブラウザが対応していれば）。見つかれば中身の文字を返す
let detector = null;
export async function detectCode(video) {
  if (!('BarcodeDetector' in window) || !video.videoWidth) return null;
  try {
    detector = detector || new window.BarcodeDetector({ formats: ['qr_code'] });
    const codes = await detector.detect(video);
    return codes.length ? codes[0].rawValue || 'code' : null;
  } catch { return null; }
}

// video か画像から、読み取りやすい白黒の絵を作る
export function snapshot(src) {
  const w0 = src.videoWidth || src.naturalWidth || src.width;
  const h0 = src.videoHeight || src.naturalHeight || src.height;
  const scale = Math.min(1, 1400 / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * scale);
  c.height = Math.round(h0 * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
function toGray(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const im = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    const v = Math.max(0, Math.min(255, (g - 128) * 1.6 + 140)); // 少しくっきり
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(im, 0, 0);
  return canvas;
}

// 平和堂グループのレシートかどうか（お店の名前・会社名・ポイントカードの名前で見分ける）
const HEIWADO = /平和堂|株式会社平和|HEIWADO|アル・?プラザ|アルプラザ|フレンドマート|ＨＯＰカード|HOPカード|HOPポイント|ＨＯＰポイント/i;
export function isHeiwadoText(text) {
  const t = (text || '').normalize('NFKC').replace(/\s+/g, '');
  return HEIWADO.test(t);
}

const TESS_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let workerP = null;
function loadScript(url) {
  return new Promise((ok, ng) => {
    if (window.Tesseract) { ok(); return; }
    const s = document.createElement('script');
    s.src = url;
    s.onload = ok;
    s.onerror = () => ng(new Error('load'));
    document.head.append(s);
  });
}
async function getWorker(onProgress) {
  if (!workerP) {
    workerP = (async () => {
      await loadScript(TESS_URL);
      return window.Tesseract.createWorker('jpn', 1, {
        logger: (m) => { if (m.status === 'recognizing text' && workerP.onProgress) workerP.onProgress(m.progress); },
      });
    })();
    workerP.catch(() => { workerP = null; });
  }
  workerP.onProgress = onProgress;
  return workerP;
}

// レシートの文字を読む。{ ok: 平和堂のレシートか, text } を返す。読めなければ error に理由
export async function readReceipt(canvas, onProgress = () => {}) {
  try {
    const worker = await getWorker(onProgress);
    const { data } = await worker.recognize(toGray(canvas));
    return { ok: isHeiwadoText(data.text), text: data.text };
  } catch {
    return { ok: false, text: '', error: '文字を読み取る準備ができませんでした（インターネットにつながっているか確かめてください）' };
  }
}
