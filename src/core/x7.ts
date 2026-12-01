/**
 * Модель EEPROM мыши A4Tech X7 на чипе Sonix (09da:9090), разобрана по Oscar Editor.
 * Память — массив 16-битных слов (LE). Подробности в PROTOCOL.md.
 *
 * Мы меняем только то, что понимаем (кнопки, колесо, частота, макросы) и
 * сохраняем все остальные слова как были в мыши.
 */

import { DPI_LEVELS_MAX, decodeDpi, encodeDpi } from "./dpi";

export const W = {
  checksum: 0x00,
  verify: 0x03,
  dpiIndex: 0x04,
  reportMs: 0x07,
  btnStyle: 0x08,
  wheelStyle: 0x09,
  btnEvents: 0x0b,
  wheelX: 0x0c,
  wheelY: 0x0d,
  dpiTable: 0x16,
} as const;

export const VERIFY = 0xa4a4;
export const MODES = 5;
/** Слов на режим в таблице событий: 16 кнопок × (нажатие, отпускание). */
export const MODE_STRIDE = 32;
/** Физических кнопок у X-710BK. */
export const BUTTONS = 7;

export const C = {
  none: 0x2bfe, // «как задумано железом» / нет действия
  end: 0x2bfd, // конец макроса
  wheelDown: 0x2bfc,
  wheelUp: 0x2bfb,
  dpi: 0x2bf6,
  delay: 0x2800,
  jump: 0xe000,
} as const;

export const MB = { left: 0x01, right: 0x02, middle: 0x04, back: 0x08, forward: 0x10 } as const;

/** Одно событие, которое мышь умеет «нажать» и «отпустить». */
export type Ev =
  | { t: "btn"; mask: number } // кнопки мыши, маска MB
  | { t: "key"; usage: number } // клавиша, HID usage (Keyboard page)
  | { t: "mod"; mask: number } // модификаторы: 01 LCtrl 02 LShift 04 LAlt 08 LWin, 10..80 — правые
  | { t: "media"; usage: number } // Consumer page, 0x000–0x2ff
  | { t: "system"; usage: number }; // System control: 0x81 питание, 0x82 сон

export function evWord(ev: Ev, down: boolean): number {
  switch (ev.t) {
    case "btn": return ((down ? 0x25 : 0x24) << 8) | (ev.mask & 0xff);
    case "key": return ((down ? 0x21 : 0x20) << 8) | (ev.usage & 0xff);
    case "mod": return ((down ? 0x23 : 0x22) << 8) | (ev.mask & 0xff);
    case "media": return (((down ? 0x34 : 0x30) + ((ev.usage >> 8) & 3)) << 8) | (ev.usage & 0xff);
    case "system": return ((down ? 0x39 : 0x38) << 8) | (ev.usage & 0xff);
  }
}

export function wordEv(w: number): { ev: Ev; down: boolean } | null {
  const hi = w >> 8, lo = w & 0xff;
  if (hi === 0x25 || hi === 0x24) return { ev: { t: "btn", mask: lo }, down: hi === 0x25 };
  if (hi === 0x21 || hi === 0x20) return { ev: { t: "key", usage: lo }, down: hi === 0x21 };
  if (hi === 0x23 || hi === 0x22) return { ev: { t: "mod", mask: lo }, down: hi === 0x23 };
  if (hi >= 0x34 && hi <= 0x36) return { ev: { t: "media", usage: ((hi - 0x34) << 8) | lo }, down: true };
  if (hi >= 0x30 && hi <= 0x32) return { ev: { t: "media", usage: ((hi - 0x30) << 8) | lo }, down: false };
  if (hi === 0x39 || hi === 0x38) return { ev: { t: "system", usage: lo }, down: hi === 0x39 };
  return null;
}

export type Action =
  | { kind: "default" }
  | { kind: "press"; ev: Ev }
  | { kind: "dpi" }
  | { kind: "macro"; id: string }
  | { kind: "raw"; down: number; up: number; macroDown: boolean; macroUp: boolean };

/** Шаг макроса — в тех же терминах, что у GayClub102 (кнопки мыши с единицы, клавиши с модификаторами). */
export type Step =
  | { t: "keyDown" | "keyUp"; mod: number; key: number }
  | { t: "mouseDown" | "mouseUp"; button: number }
  | { t: "delay"; ms: number }
  | { t: "consDown" | "consUp"; usage: number }
  | { t: "sysDown" | "sysUp"; usage: number }
  | { t: "wheel"; up: boolean }
  | { t: "raw"; code: number };

const btnOf = (mask: number) => (mask ? 31 - Math.clz32(mask & -mask) + 1 : 1);

/** Слово памяти → шаг (клавиши и модификаторы пока по отдельности). */
function wordStep(w: number): Step | null {
  const e = wordEv(w);
  if (!e) return null;
  const { ev, down } = e;
  switch (ev.t) {
    case "btn": return { t: down ? "mouseDown" : "mouseUp", button: btnOf(ev.mask) };
    case "key": return { t: down ? "keyDown" : "keyUp", mod: 0, key: ev.usage };
    case "mod": return { t: down ? "keyDown" : "keyUp", mod: ev.mask, key: 0 };
    case "media": return { t: down ? "consDown" : "consUp", usage: ev.usage };
    case "system": return { t: down ? "sysDown" : "sysUp", usage: ev.usage };
  }
}

/** Шаг → слова памяти: модификаторы нажимаются до клавиши и отпускаются после неё. */
function stepWords(s: Step): number[] {
  switch (s.t) {
    case "keyDown": return [...(s.mod ? [evWord({ t: "mod", mask: s.mod }, true)] : []), ...(s.key ? [evWord({ t: "key", usage: s.key }, true)] : [])];
    case "keyUp": return [...(s.key ? [evWord({ t: "key", usage: s.key }, false)] : []), ...(s.mod ? [evWord({ t: "mod", mask: s.mod }, false)] : [])];
    case "mouseDown": case "mouseUp": return [evWord({ t: "btn", mask: 1 << (s.button - 1) }, s.t === "mouseDown")];
    case "consDown": case "consUp": return [evWord({ t: "media", usage: s.usage }, s.t === "consDown")];
    case "sysDown": case "sysUp": return [evWord({ t: "system", usage: s.usage }, s.t === "sysDown")];
    case "wheel": return [s.up ? C.wheelUp : C.wheelDown];
    case "raw": return [s.code & 0xffff];
    case "delay": {
      const out: number[] = [];
      let ms = Math.max(0, Math.round(s.ms));
      while (ms > 0) { const n = Math.min(255, ms); out.push(C.delay | n); ms -= n; }
      return out;
    }
  }
}

export interface Macro {
  id: string;
  name: string;
  steps: Step[];
  /** Служебный: сочетание с кнопки (⌘C и т.п.) — в списке макросов не показываем, удаляем, когда ни на что не назначен. */
  auto?: boolean;
}

/** Похоже на сочетание с одной кнопки: модификаторы+клавиша нажать и отпустить. */
export function isChordMacro(m: Macro): boolean {
  return m.steps.length >= 2 && m.steps.every((s) => s.t === "keyDown" || s.t === "keyUp")
    && m.steps.some((s) => (s.t === "keyDown") && s.mod !== 0);
}

export interface ModeCfg { buttons: Action[]; invertWheel: boolean }

export interface DpiCfg {
  /** DPI уровней (X = Y), по порядку переключения кнопкой DPI. */
  values: number[];
  /** Слова из памяти — чтобы не трогать уровни, которые не меняли. */
  raw: number[];
  /** Уровень при включении мыши (с нуля). */
  def: number;
}

export interface Config {
  reportMs: number;
  dpi: DpiCfg;
  modes: ModeCfg[];
  macros: Macro[];
}

export interface Layout {
  btnStyle: number;
  btnEvents: number;
  wheelY: number;
  dpiTable: number;
  macroStart: number;
  size: number;
}

/** Адреса таблиц берём из заголовка, а не из констант: у разных прошивок они могут отличаться. */
export function layout(img: number[]): Layout {
  const btnEvents = img[W.btnEvents];
  return {
    btnStyle: img[W.btnStyle],
    btnEvents,
    wheelY: img[W.wheelY],
    dpiTable: img[W.dpiTable],
    macroStart: btnEvents + MODES * MODE_STRIDE,
    size: img.length,
  };
}

export function validate(img: number[]): string | null {
  if (img.length < 0x100) return "память меньше 256 слов";
  if (img[W.verify] !== VERIFY) return `нет кода проверки A4A4 (слово 3 = ${hex4(img[W.verify])})`;
  const L = layout(img);
  const inRange = (a: number) => a > 0x0f && a < img.length;
  if (![L.btnStyle, L.btnEvents, L.wheelY, L.dpiTable].every(inRange)) return "адреса таблиц вне памяти";
  if (L.macroStart > img.length) return "таблица кнопок не помещается в память";
  return null;
}

export const hex4 = (v: number) => (v & 0xffff).toString(16).padStart(4, "0");

let uid = 0;
const newId = () => `m${Date.now().toString(36)}${(uid++).toString(36)}`;

// ---------- разбор ----------

export function parseSteps(img: number[], addr: number, limit: number): Step[] {
  const out: Step[] = [];
  for (let a = addr; a < limit; a++) {
    const w = img[a];
    if (w === C.end || w === 0xffff) break;
    const st = wordStep(w);
    if (st) out.push(st);
    else if (w >> 8 === 0x28) out.push({ t: "delay", ms: w & 0xff });
    else if (w === C.wheelUp) out.push({ t: "wheel", up: true });
    else if (w === C.wheelDown) out.push({ t: "wheel", up: false });
    else out.push({ t: "raw", code: w });
  }
  return mergeDelays(out);
}

/**
 * Подряд идущие паузы — одной (в памяти до 255 мс на слово);
 * «модификатор ↓, клавиша ↓» и «клавиша ↑, модификатор ↑» — одним шагом с модификатором.
 */
function mergeDelays(steps: Step[]): Step[] {
  const out: Step[] = [];
  for (const s of steps) {
    const last = out[out.length - 1];
    if (s.t === "delay" && last?.t === "delay") { last.ms += s.ms; continue; }
    if (s.t === "keyDown" && last?.t === "keyDown" && last.key === 0 && last.mod && s.mod === 0 && s.key) { last.key = s.key; continue; }
    if (s.t === "keyUp" && last?.t === "keyUp" && last.mod === 0 && last.key && s.key === 0 && s.mod) { last.mod = s.mod; continue; }
    out.push({ ...s });
  }
  return out;
}

export function parse(img: number[]): Config {
  const L = layout(img);
  const macros: Macro[] = [];
  const byAddr = new Map<number, string>();
  const macroAt = (addr: number) => {
    let id = byAddr.get(addr);
    if (!id) {
      id = newId();
      byAddr.set(addr, id);
      macros.push({ id, name: `${tr0("Макрос", "Macro")} ${macros.length + 1}`, steps: parseSteps(img, addr, img.length) });
    }
    return id;
  };

  const modes: ModeCfg[] = [];
  for (let m = 0; m < MODES; m++) {
    const dnMask = img[L.btnStyle + 2 * m] ?? 0;
    const upMask = img[L.btnStyle + 2 * m + 1] ?? 0;
    const base = L.btnEvents + m * MODE_STRIDE;
    const buttons: Action[] = [];
    for (let b = 0; b < BUTTONS; b++) {
      const dn = img[base + 2 * b], up = img[base + 2 * b + 1];
      const mDn = !!(dnMask & (1 << b)), mUp = !!(upMask & (1 << b));
      buttons.push(decodeAction(dn, up, mDn, mUp, macroAt));
    }
    const wd = img[L.wheelY + 2 * m], wu = img[L.wheelY + 2 * m + 1];
    modes.push({ buttons, invertWheel: wd === C.wheelUp && wu === C.wheelDown });
  }
  const count = Math.min(DPI_LEVELS_MAX, (img[L.dpiTable] >> 12) + 1);
  const raw = img.slice(L.dpiTable + 1, L.dpiTable + 1 + count);
  const dpi: DpiCfg = { values: raw.map((w) => decodeDpi(w).x), raw, def: Math.min(count - 1, img[W.dpiIndex] >> 8) };
  return { reportMs: img[W.reportMs] || 8, dpi, modes, macros };
}

function decodeAction(dn: number, up: number, mDn: boolean, mUp: boolean, macroAt: (a: number) => string): Action {
  if (mDn && !mUp && (dn & 0xff00) === C.jump && up === C.none) return { kind: "macro", id: macroAt(dn & 0xff) };
  if (!mDn && !mUp) {
    if (dn === C.none && up === C.none) return { kind: "default" };
    if (dn === C.dpi && up === C.none) return { kind: "dpi" };
    const e = wordEv(dn);
    if (e?.down && up === evWord(e.ev, false)) return { kind: "press", ev: e.ev };
  }
  return { kind: "raw", down: dn, up, macroDown: mDn, macroUp: mUp };
}

// ---------- сборка ----------

export function encodeSteps(steps: Step[]): number[] {
  return [...steps.flatMap(stepWords), C.end];
}

/** Сколько слов займут макросы, которые реально назначены на кнопки. */
export function macroWords(cfg: Config): number {
  return usedMacros(cfg).reduce((n, m) => n + encodeSteps(m.steps).length, 0);
}

export function usedMacros(cfg: Config): Macro[] {
  const ids = new Set(cfg.modes.flatMap((m) => m.buttons.flatMap((a) => (a.kind === "macro" ? [a.id] : []))));
  return cfg.macros.filter((m) => ids.has(m.id));
}

/**
 * Где можно хранить макросы. Переход на макрос — 8-битный адрес, поэтому только в первых 256 словах.
 * 1) хвост памяти после таблиц кнопок (туда пишет Oscar);
 * 2) в каждом режиме — слоты кнопок 8–16: таблица рассчитана на 16 кнопок, у X-710BK их 7, эти слоты никогда не срабатывают;
 * 3) слова 3A–3F, которые Oscar помечает «Unused».
 * Макрос целиком лежит в одной области (переходов между областями прошивка не делает).
 */
export interface Region { start: number; end: number; fill: number }
export function macroRegions(L: Layout): Region[] {
  const r: Region[] = [{ start: L.macroStart, end: Math.min(L.size, 0x100), fill: 0xffff }];
  for (let m = 0; m < MODES; m++) {
    const base = L.btnEvents + m * MODE_STRIDE;
    r.push({ start: base + 2 * BUTTONS, end: base + MODE_STRIDE, fill: C.none });
  }
  r.push({ start: 0x3a, end: 0x40, fill: 0xffff });
  return r.filter((x) => x.end > x.start && x.end <= 0x100);
}
export const macroCapacity = (L: Layout) => macroRegions(L).reduce((n, r) => n + r.end - r.start, 0);
/** Самый длинный макрос, который ещё можно положить в одну область. */
export const macroMaxLen = (L: Layout) => Math.max(...macroRegions(L).map((r) => r.end - r.start));

export class FitError extends Error {
  constructor(public need: number, public have: number, public longest = 0, public maxLen = 0) {
    super(`макросы не помещаются в память: нужно ${need} слов, есть ${have}`);
  }
}

/** Раскладка макросов по областям: сначала длинные, каждый — в первую область, где хватает места. */
export function packMacros(macros: Macro[], L: Layout): Map<string, number> {
  const regions = macroRegions(L);
  const free = regions.map((r) => r.start);
  const sized = macros.map((m) => ({ m, w: encodeSteps(m.steps).length })).sort((a, b) => b.w - a.w);
  const at = new Map<string, number>();
  const total = sized.reduce((n, x) => n + x.w, 0);
  const cap = macroCapacity(L), maxLen = macroMaxLen(L);
  for (const { m, w } of sized) {
    const i = regions.findIndex((r, k) => r.end - free[k] >= w);
    if (i < 0) throw new FitError(total, cap, w, maxLen);
    at.set(m.id, free[i]);
    free[i] += w;
  }
  return at;
}

/** Новый образ памяти: копия старого, в которой заменены только понятные нам поля. */
export function serialize(cfg: Config, prev: number[]): number[] {
  const img = [...prev];
  const L = layout(prev);

  img[W.reportMs] = cfg.reportMs & 0xffff;

  // DPI: неизменённые уровни пишем теми же словами, что были
  const n = Math.max(1, Math.min(DPI_LEVELS_MAX, cfg.dpi.values.length));
  cfg.dpi.values.slice(0, n).forEach((v, i) => {
    const old = cfg.dpi.raw[i];
    img[L.dpiTable + 1 + i] = old !== undefined && old >= 0 && decodeDpi(old).x === v ? old : encodeDpi(v);
  });
  img[L.dpiTable] = ((n - 1) << 12) | (prev[L.dpiTable] & 0x0fff);
  img[W.dpiIndex] = (Math.min(n - 1, Math.max(0, cfg.dpi.def)) << 8) | (prev[W.dpiIndex] & 0xff);

  // макросы — по свободным областям памяти (см. macroRegions); неиспользуемое место очищаем
  const used = usedMacros(cfg);
  const addrOf = packMacros(used, L);
  for (const r of macroRegions(L)) for (let a = r.start; a < r.end; a++) img[a] = r.fill;
  for (const m of used) encodeSteps(m.steps).forEach((w, k) => { img[addrOf.get(m.id)! + k] = w; });

  for (let m = 0; m < MODES; m++) {
    const mode = cfg.modes[m];
    let dnMask = img[L.btnStyle + 2 * m] ?? 0, upMask = img[L.btnStyle + 2 * m + 1] ?? 0;
    const base = L.btnEvents + m * MODE_STRIDE;
    mode.buttons.forEach((a, b) => {
      const bit = 1 << b;
      let dn: number, up: number, mDn = false, mUp = false;
      switch (a.kind) {
        case "default": dn = C.none; up = C.none; break;
        case "dpi": dn = C.dpi; up = C.none; break;
        case "press": dn = evWord(a.ev, true); up = evWord(a.ev, false); break;
        case "macro": {
          const at = addrOf.get(a.id);
          if (at === undefined) { dn = C.none; up = C.none; break; }
          dn = C.jump | at; up = C.none; mDn = true; break;
        }
        default: dn = a.down; up = a.up; mDn = a.macroDown; mUp = a.macroUp;
      }
      img[base + 2 * b] = dn;
      img[base + 2 * b + 1] = up;
      dnMask = mDn ? dnMask | bit : dnMask & ~bit;
      upMask = mUp ? upMask | bit : upMask & ~bit;
    });
    img[L.btnStyle + 2 * m] = dnMask;
    img[L.btnStyle + 2 * m + 1] = upMask;
    img[L.wheelY + 2 * m] = mode.invertWheel ? C.wheelUp : C.wheelDown;
    img[L.wheelY + 2 * m + 1] = mode.invertWheel ? C.wheelDown : C.wheelUp;
  }
  return img;
}

export const cloneCfg = (c: Config): Config => JSON.parse(JSON.stringify(c));

// i18n без зависимости от signals (модель используется и в тестах на node)
let ru = true;
export const setModelLang = (isRu: boolean) => { ru = isRu; };
const tr0 = (r: string, e: string) => (ru ? r : e);
