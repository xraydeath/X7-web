/**
 * Кодировка DPI в памяти X7 — по OscarEditor.exe (@ 0x44a7d4, сенсор ADNS3080, тип 0x0D).
 *
 * Слово уровня: младший байт = диапазон·0x20 + шаг по X, старший = шаг по Y,
 * бит 15 / бит 14 — «шаг по Y / по X не попал ровно в порог диапазона».
 * Диапазон r — первый порог T[r], который не меньше DPI; шаг = round(dpi / (T[r] >> 4)).
 * Последний диапазон (r = 7) берёт порог T[7] и ограничен максимумом MAX.
 */

const T = [350, 700, 1043, 1390, 1736, 2075, 2430, 2780];
export const DPI_MAX = 3200;
export const DPI_MIN = 100;
/** Значения, которые предлагает Oscar для этого сенсора (Main.ini, [DPI.ADNS3080]). */
export const DPI_PRESETS = [400, 600, 800, 1200, 1600, 2000, 2400, 3200];
export const DPI_LEVELS_MAX = 6;

export function encodeDpi(x: number, y = x): number {
  x = Math.min(Math.round(x), DPI_MAX);
  y = Math.min(Math.round(y), DPI_MAX);
  let r = T.findIndex((t, i) => i < 7 && x <= t && y <= t);
  if (r < 0) r = 7;
  const lim = T[r];
  const c = lim >> 4;
  const h = c >> 1;
  const qx = Math.floor((x + h) / c);
  const qy = Math.floor((y + h) / c);
  let w = ((qy << 8) + qx + r * 0x20) & 0xffff;
  if (qy * c !== lim) w |= 0x8000;
  if (qx * c !== lim) w |= 0x4000;
  return w;
}

/** Обратное преобразование: DPI по X и Y (приблизительно — с точностью до шага диапазона). */
export function decodeDpi(w: number): { x: number; y: number } {
  const lo = w & 0xff, hi = (w >> 8) & 0x3f;
  const r = lo >> 5;
  const c = T[r] >> 4;
  // точное значение среди «круглых» (шаг 50), которое кодируется в то же слово
  const exact = (q: number) => {
    const approx = q * c;
    let best = approx;
    let dist = Infinity;
    for (let v = DPI_MIN; v <= DPI_MAX; v += 50) {
      if (encodeAxis(v, r) !== q) continue;
      const d = Math.abs(v - approx) - (DPI_PRESETS.includes(v) ? 1000 : 0) - (v % 100 === 0 ? 500 : 0);
      if (d < dist) { dist = d; best = v; }
    }
    return best;
  };
  return { x: exact(lo & 0x1f), y: exact(hi) };
}

function encodeAxis(v: number, r: number): number {
  const w = encodeDpi(v, v);
  return (w & 0xff) >> 5 === r ? w & 0x1f : -1;
}

