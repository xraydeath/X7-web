import { computed, signal } from "@preact/signals";
import { X7Device, knownMice, requestMouse, usbSupported } from "./core/usb";
import { demoDevice } from "./core/demo";
import {
  Config, FitError, Macro, Step, cloneCfg, isChordMacro, parse, serialize, setModelLang, validate, usedMacros, MODES, layout,
} from "./core/x7";
import { lang, tr } from "./core/i18n";
import { log } from "./core/diag";
import { comboText } from "./core/keyboard";
import { Binding, LibAction, templateSteps } from "./core/presets";
import type { Action, Ev } from "./core/x7";

export const device = signal<X7Device | null>(null);
/** Образ памяти, каким он сейчас лежит в мыши. */
export const image = signal<number[] | null>(null);
/** Разобранное содержимое мыши и редактируемый черновик. */
export const saved = signal<Config | null>(null);
export const draft = signal<Config | null>(null);
export const busy = signal(false);
export const progress = signal<number | null>(null);
export const toast = signal<{ text: string; tone?: "error" | "ok"; id: number } | null>(null);
/** Какой режим (1–5) сейчас редактируем; null — все режимы сразу. */
export const editMode = signal<number | null>(null);
/** Ползунок тянут — плашку «Не записано» показываем, когда отпустят (как в GayClub102). */
export const scrubbing = signal(false);
/** Уровень DPI, на котором мышь сейчас (с нуля), — опрашивается раз в полсекунды. */
export const liveLevel = signal<number | null>(null);
let livePoll = 0;
function startLivePoll() {
  clearInterval(livePoll);
  livePoll = window.setInterval(async () => {
    const x = device.value;
    if (!x || busy.value) return;
    try { liveLevel.value = await x.liveDpiLevel(); } catch { /* мышь отключили */ }
  }, 500);
}
export { usbSupported };

const isDemo = typeof location !== "undefined" && new URLSearchParams(location.search).has("demo");
lang.subscribe((v) => setModelLang(v === "ru"));

let toastId = 0;
export function say(text: string, tone?: "error" | "ok") {
  toast.value = { text, tone, id: ++toastId };
  log(`${tone ?? "info"}: ${text}`);
}
const errText = (e: unknown) => (e as Error)?.message ?? String(e);

async function withBusy<T>(fn: () => Promise<T>): Promise<T | undefined> {
  busy.value = true;
  try { return await fn(); }
  catch (e) { say(errText(e), "error"); return undefined; }
  finally { busy.value = false; progress.value = null; }
}

async function attach(x: X7Device) {
  device.value = x;
  await reload();
  startLivePoll();
}

export async function connect(dev?: USBDevice) {
  await withBusy(async () => {
    if (isDemo) { await attach(demoDevice()); return; }
    let d = dev;
    if (!d) {
      try { d = await requestMouse(); }
      catch (e) { if ((e as DOMException)?.name === "NotFoundError") return; throw e; }
    }
    try { await attach(await X7Device.open(d)); }
    catch (e) {
      const msg = errText(e);
      if (/access denied|unable to open|security/i.test(msg)) {
        throw new Error(tr(`Браузер не смог открыть мышь (${msg}). Закройте Oscar Editor и другие программы для мыши и переподключите её.`, `Browser could not open the mouse (${msg}). Close Oscar Editor and other mouse tools, then replug it.`));
      }
      throw e;
    }
  });
}

export async function disconnect() {
  const d = device.value;
  clearInterval(livePoll); liveLevel.value = null;
  device.value = null; image.value = null; saved.value = null; draft.value = null;
  await d?.close();
}

export async function autoConnect() {
  if (isDemo) { await connect(); return; }
  if (!usbSupported) return;
  const list = await knownMice();
  if (list[0]) await connect(list[0]);
  navigator.usb.addEventListener("disconnect", (e) => {
    if (device.value && e.device === device.value.dev) { void disconnect(); say(tr("Мышь отключена", "Mouse disconnected")); }
  });
  navigator.usb.addEventListener("connect", (e) => { if (!device.value) void connect(e.device); });
}

/** Перечитать всю память мыши. */
export async function reload(message?: string) {
  const x = device.value;
  if (!x) return;
  progress.value = 0;
  const img = await x.readImage((f) => (progress.value = f));
  progress.value = null;
  image.value = img;
  const bad = validate(img);
  if (bad) {
    saved.value = null; draft.value = null;
    throw new Error(tr(`Память мыши не похожа на настройки Oscar: ${bad}. Можно восстановить бэкап в разделе «Мышь».`, `Mouse memory does not look like Oscar settings: ${bad}. You can restore a backup in the Mouse tab.`));
  }
  const cfg = linkLibrary(parse(img));
  saved.value = cfg;
  draft.value = cloneCfg(cfg);
  if (editMode.value === null && !allModesEqual(cfg)) editMode.value = 0;
  if (message) say(message, "ok");
}

export function sameSteps(a: Step[], b: Step[]) { return JSON.stringify(a) === JSON.stringify(b); }

// ---------- библиотека макросов в браузере ----------
// В памяти мыши у макросов нет названий: храним их здесь и узнаём макросы мыши по шагам.

const readJson = <T,>(key: string, def: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? "") as T; } catch { return def; } };
const LIB_KEY = "x7web.macros";

function saveLibrary(list: Macro[]) {
  try { localStorage.setItem(LIB_KEY, JSON.stringify(list.map((m) => ({ id: m.id, name: m.name, steps: m.steps, ...(m.auto ? { auto: true } : {}) })))); } catch { /* переполнено */ }
}

/** Заводской макрос X7 — три клика левой с паузами: узнаём его по форме. */
function guessName(m: Macro): string | undefined {
  const onlyLeft = m.steps.every((s) => s.t === "delay" || ((s.t === "mouseDown" || s.t === "mouseUp") && s.button === 1));
  const clicks = m.steps.filter((s) => s.t === "mouseDown").length;
  if (onlyLeft && clicks === 3) return "3XFire";
  if (onlyLeft && clicks === 2) return tr("Двойной клик", "Double Click");
  return undefined;
}

/** Макросы мыши получают id и название из библиотеки; библиотечные, которых нет в мыши, тоже в списке. */
function linkLibrary(cfg: Config): Config {
  const lib = readJson<Macro[]>(LIB_KEY, []);
  const remap = new Map<string, string>();
  const macros: Macro[] = [];
  for (const m of cfg.macros) {
    const hit = lib.find((l) => sameSteps(l.steps, m.steps) && !macros.some((x) => x.id === l.id));
    if (hit) {
      remap.set(m.id, hit.id);
      // безликое «Макрос N» меняем на узнанное название (например, заводской 3XFire)
      const name = /^(Макрос|Macro) \d+$/.test(hit.name) ? guessName(m) ?? hit.name : hit.name;
      macros.push({ ...m, id: hit.id, name, auto: hit.auto || isChordMacro(m) || undefined });
    }
    else macros.push({ ...m, name: guessName(m) ?? m.name, auto: isChordMacro(m) || undefined });
  }
  for (const l of lib) {
    if (macros.some((x) => x.id === l.id)) continue;
    // копия 3XFire от старого шаблона (без паузы 10 мс в конце) — дубль заводского, не нужен
    if (l.name === "3XFire" && macros.some((x) => x.name === "3XFire")) continue;
    macros.push({ ...l, auto: l.auto || isChordMacro(l) || undefined });
  }
  const modes = cfg.modes.map((mode) => ({
    ...mode,
    buttons: mode.buttons.map((a) => (a.kind === "macro" && remap.has(a.id) ? { kind: "macro" as const, id: remap.get(a.id)! } : a)),
  }));
  const out = dropUnusedAuto({ ...cfg, modes, macros });
  saveLibrary(macros);
  return out;
}

draft.subscribe((d) => { if (d) saveLibrary(d.macros); });

export function allModesEqual(c: Config) {
  const first = JSON.stringify(c.modes[0]);
  return c.modes.every((m) => JSON.stringify(m) === first);
}

/** Образ для записи или ошибка, если не помещается. */
export const nextImage = computed<{ img: number[] | null; error: string | null }>(() => {
  const d = draft.value, img = image.value;
  if (!d || !img) return { img: null, error: null };
  try { return { img: serialize(d, img), error: null }; }
  catch (e) {
    if (e instanceof FitError) return { img: null, error: e.longest > e.maxLen
      ? tr(`Макрос слишком длинный: ${e.longest} слов, а самый большой свободный кусок памяти — ${e.maxLen}. Уберите паузы или шаги.`, `A macro is too long: ${e.longest} words, the largest free memory block is ${e.maxLen}. Remove delays or steps.`)
      : tr(`Макросы не помещаются: нужно ${e.need} слов, в мыши ${e.have}`, `Macros do not fit: need ${e.need} words, mouse has ${e.have}`) };
    return { img: null, error: errText(e) };
  }
});

/** Названия изменённых разделов (для плашки «Не записано»). */
export const changes = computed<string[]>(() => {
  const d = draft.value, s = saved.value;
  if (!d || !s) return [];
  const out: string[] = [];
  if (d.reportMs !== s.reportMs) out.push(tr("частота", "rate"));
  if (JSON.stringify(d.dpi.values) !== JSON.stringify(s.dpi.values) || d.dpi.def !== s.dpi.def) out.push("DPI");
  const btn = d.modes.some((m, i) => JSON.stringify(m.buttons.map(stripMacroId)) !== JSON.stringify(s.modes[i].buttons.map(stripMacroId)));
  // служебные макросы-сочетания — часть назначения кнопки, «макросами» их не считаем
  const own = (c: Config) => JSON.stringify(usedMacros(c).filter((m) => !m.auto && !isChordMacro(m)).map((m) => m.steps));
  const macroChanged = own(d) !== own(s);
  if (btn) out.push(tr("кнопки", "buttons"));
  if (d.modes.some((m, i) => m.invertWheel !== s.modes[i].invertWheel)) out.push(tr("колесо", "wheel"));
  if (macroChanged) out.push(tr("макросы", "macros"));
  // запасная проверка по самим словам памяти
  const n = nextImage.value.img, img = image.value;
  if (!out.length && n && img && n.some((w, i) => w !== img[i])) out.push(tr("память", "memory"));
  return out;
});

function stripMacroId(a: Config["modes"][number]["buttons"][number]) {
  if (a.kind !== "macro") return a;
  const m = draft.value?.macros.find((x) => x.id === a.id) ?? saved.value?.macros.find((x) => x.id === a.id);
  return { kind: "macro", steps: m?.steps };
}

/** Служебные макросы-сочетания, которые ни на одной кнопке ни в одном режиме, убираем. */
function dropUnusedAuto(c: Config): Config {
  const used = new Set(c.modes.flatMap((m) => m.buttons.flatMap((a) => (a.kind === "macro" ? [a.id] : []))));
  c.macros = c.macros.filter((m) => !m.auto || used.has(m.id));
  return c;
}

export function edit(fn: (c: Config) => void) {
  const d = draft.value;
  if (!d) return;
  const next = cloneCfg(d);
  fn(next);
  draft.value = dropUnusedAuto(next);
}

/** Изменить кнопку в выбранном режиме или сразу во всех. */
export function setButton(index: number, action: Config["modes"][number]["buttons"][number]) {
  edit((c) => {
    const modes = editMode.value === null ? [...Array(MODES).keys()] : [editMode.value];
    for (const m of modes) c.modes[m].buttons[index] = { ...action };
  });
}

export function setInvertWheel(on: boolean) {
  edit((c) => {
    const modes = editMode.value === null ? [...Array(MODES).keys()] : [editMode.value];
    for (const m of modes) c.modes[m].invertWheel = on;
  });
}

export function revert() {
  if (saved.value) draft.value = cloneCfg(saved.value);
}

export async function write() {
  const x = device.value, n = nextImage.value;
  if (!x || !image.value) return;
  if (n.error || !n.img) { say(n.error ?? tr("Нечего записывать", "Nothing to write"), "error"); return; }
  const before = image.value;
  if (n.img.every((w, i) => w === before[i])) { say(tr("В мыши уже всё так", "Mouse already has these settings")); return; }
  await withBusy(async () => {
    backupToLocal(before);
    const keep = await levelToKeep(x, n.img!);
    progress.value = 0;
    await x.writeImage(n.img!, (f) => (progress.value = f), keep);
    progress.value = null;
    await reload();
    const now = image.value!;
    const diff = n.img!.findIndex((w, i) => w !== now[i] && i !== 0);
    if (diff >= 0) throw new Error(tr(`После записи слово 0x${diff.toString(16)} отличается. Бэкап до записи сохранён в разделе «Мышь».`, `Word 0x${diff.toString(16)} differs after write. A pre-write backup is saved in the Mouse tab.`));
    say(tr("Записано в память мыши", "Written to mouse memory"), "ok");
  });
}

// ---------- назначения (библиотека действий как в GayClub102) ----------

/** Режимы, которые сейчас меняются: выбранный или все пять. */
const targetModes = () => (editMode.value === null ? [...Array(MODES).keys()] : [editMode.value]);

function bindingAction(b: Binding): Action | { chord: Step[]; name: string } {
  switch (b.kind) {
    case "default": return { kind: "default" };
    case "dpi": return { kind: "dpi" };
    case "dpiLevel": return { kind: "raw", down: 0x2bf0 + b.level, up: 0x2bfe, macroDown: false, macroUp: false };
    case "mouse": return { kind: "press", ev: { t: "btn", mask: 1 << (b.button - 1) } };
    case "consumer": return { kind: "press", ev: { t: "media", usage: b.usage } };
    case "system": return { kind: "press", ev: { t: "system", usage: b.usage } };
    case "key": {
      if (b.key && !b.mod) return { kind: "press", ev: { t: "key", usage: b.key } };
      if (!b.key && b.mod) return { kind: "press", ev: { t: "mod", mask: b.mod } as Ev };
      return { chord: [{ t: "keyDown", mod: b.mod, key: b.key }, { t: "keyUp", mod: b.mod, key: b.key }], name: comboText(b.mod, [b.key]) };
    }
  }
}

/** Макрос с такими шагами (уже есть — берём его, нет — создаём). */
function macroWith(name: string, steps: Step[], c: Config, auto = false): string {
  const hit = c.macros.find((m) => sameSteps(m.steps, steps));
  if (hit) return hit.id;
  const m: Macro = { id: `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, steps, ...(auto ? { auto: true } : {}) };
  c.macros.push(m);
  return m.id;
}

/** Поставить действие из библиотеки на кнопку i (в выбранном режиме или во всех). */
export function assign(a: LibAction, index: number, title?: string) {
  edit((c) => {
    let act: Action;
    if (a.kind === "binding") {
      const r = bindingAction(a.binding);
      act = "chord" in r ? { kind: "macro", id: macroWith(title ?? r.name, r.chord, c, true) } : r;
    } else if (a.kind === "template") {
      const t = templateSteps(a.id);
      if (!t) return;
      act = { kind: "macro", id: macroWith(title ?? t.name, t.steps, c) };
    } else if (a.kind === "steps") {
      act = { kind: "macro", id: macroWith(a.name, a.steps, c, true) };
    } else {
      act = { kind: "macro", id: a.id };
    }
    for (const m of targetModes()) c.modes[m].buttons[index] = { ...act };
  });
}

/** На каких кнопках стоит макрос (в показанном режиме). */
export function macroUsage(id: string): number[] {
  const c = draft.value;
  if (!c) return [];
  return c.modes[editMode.value ?? 0].buttons.flatMap((a, i) => (a.kind === "macro" && a.id === id ? [i] : []));
}

// ---------- мои команды (сочетания, как в GayClub102) ----------

export interface UserCommand { id: string; name: string; binding?: Binding; steps?: Step[]; combo?: string }
export const userCommands = signal<UserCommand[]>(readJson<UserCommand[]>("x7web.commands", []));
userCommands.subscribe((v) => { try { localStorage.setItem("x7web.commands", JSON.stringify(v)); } catch { /* */ } });

// ---------- профили в браузере ----------

export interface BrowserProfile { id: string; name: string; date: string; cfg: Config }
export const browserProfiles = signal<BrowserProfile[]>(readJson<BrowserProfile[]>("x7web.profiles", []));
browserProfiles.subscribe((v) => { try { localStorage.setItem("x7web.profiles", JSON.stringify(v)); } catch { /* */ } });
export const activeBrowserProfileId = signal<string | null>(null);

export function saveBrowserProfile(name?: string) {
  const d = draft.value;
  if (!d) return;
  const p: BrowserProfile = { id: crypto.randomUUID(), name: name ?? `${tr("Профиль", "Profile")} ${browserProfiles.value.length + 1}`, date: new Date().toISOString(), cfg: cloneCfg(d) };
  browserProfiles.value = [...browserProfiles.value, p];
  activeBrowserProfileId.value = p.id;
  say(tr(`Сохранено: «${p.name}»`, `Saved: “${p.name}”`), "ok");
}
export function updateBrowserProfile(id: string) {
  const d = draft.value;
  if (!d) return;
  browserProfiles.value = browserProfiles.value.map((p) => (p.id === id ? { ...p, cfg: cloneCfg(d), date: new Date().toISOString() } : p));
  say(tr("Профиль обновлён", "Profile updated"), "ok");
}
export function loadBrowserProfile(id: string) {
  const p = browserProfiles.value.find((x) => x.id === id);
  const s = saved.value;
  if (!p || !s) return;
  const c = cloneCfg(p.cfg);
  // слова DPI берём из мыши, чтобы неизменённые уровни не пересчитывались
  c.dpi.raw = s.dpi.raw.slice(0, c.dpi.values.length);
  draft.value = c;
  activeBrowserProfileId.value = id;
}
export function deleteBrowserProfile(id: string) {
  browserProfiles.value = browserProfiles.value.filter((p) => p.id !== id);
  if (activeBrowserProfileId.value === id) activeBrowserProfileId.value = null;
}

// ---------- макросы ----------

export function newMacro(name?: string, steps?: Step[]): Macro {
  const m: Macro = {
    id: `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name ?? `${tr("Макрос", "Macro")} ${(draft.value?.macros.length ?? 0) + 1}`,
    steps: steps ?? [],
  };
  edit((c) => { c.macros.push(m); });
  return m;
}

export function updateMacro(id: string, fn: (m: Macro) => void) {
  edit((c) => { const m = c.macros.find((x) => x.id === id); if (m) fn(m); });
}

export function deleteMacro(id: string) {
  edit((c) => {
    c.macros = c.macros.filter((m) => m.id !== id);
    for (const mode of c.modes) mode.buttons = mode.buttons.map((a) => (a.kind === "macro" && a.id === id ? { kind: "default" } : a));
  });
}

// ---------- бэкапы ----------

export interface Backup { app: "x7web"; version: 1; date: string; pid: number; info: number[][]; words: number[] }

const LOCAL_KEY = "x7web.backups";
export const localBackups = signal<Backup[]>((() => { try { return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]"); } catch { return []; } })());

function makeBackup(words: number[]): Backup {
  const x = device.value!;
  return { app: "x7web", version: 1, date: new Date().toISOString(), pid: x.pid, info: x.info.raw, words: [...words] };
}

/** Перед каждой записью — копия памяти в браузере (последние 10). */
function backupToLocal(words: number[]) {
  const list = [makeBackup(words), ...localBackups.value].slice(0, 10);
  localBackups.value = list;
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); } catch { /* переполнено */ }
}

export function downloadBackup(b?: Backup) {
  const data = b ?? (image.value && makeBackup(image.value));
  if (!data) return;
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `x7-${data.date.slice(0, 19).replace(/[:T]/g, "-")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function restoreBackup(src: File | Backup) {
  const x = device.value;
  if (!x) return;
  await withBusy(async () => {
    const b: Backup = src instanceof File ? JSON.parse(await src.text()) : src;
    if (b.app !== "x7web" || !Array.isArray(b.words)) throw new Error(tr("Это не бэкап X7Web", "Not an X7Web backup"));
    if (b.words.length !== x.info.size) throw new Error(tr(`Бэкап на ${b.words.length} слов, а в мыши ${x.info.size}`, `Backup has ${b.words.length} words, mouse has ${x.info.size}`));
    const bad = validate(b.words);
    if (bad) throw new Error(tr(`Бэкап повреждён: ${bad}`, `Backup is damaged: ${bad}`));
    if (image.value) backupToLocal(image.value);
    const keep = await levelToKeep(x, b.words);
    progress.value = 0;
    await x.writeImage(b.words, (f) => (progress.value = f), keep);
    await reload(tr("Бэкап восстановлен", "Backup restored"));
  });
}

export async function refresh(message?: string) {
  await withBusy(() => reload(message));
}

/** Уровень DPI, на котором мышь сейчас, — чтобы после записи вернуть её на него (не больше числа уровней в новом образе). */
async function levelToKeep(x: X7Device, img: number[]): Promise<number> {
  const count = (img[layout(img).dpiTable] >> 12) + 1;
  let cur = 1;
  try { cur = await x.liveDpiLevel(); } catch { /* оставим как у Oscar */ }
  return Math.min(Math.max(0, cur), count - 1);
}

/** Включить уровень DPI на мыши сразу (как live-превью в GayClub102). */
export async function liveSetLevel(i: number) {
  const x = device.value;
  if (!x || busy.value) return;
  try { await x.setDpiLevel(i); liveLevel.value = i; } catch (e) { say(errText(e), "error"); }
}

export const closeGuarded = () => busy.value || changes.value.length > 0;

// Только для разработки: состояние сайта из консоли (контрольные проверки на мыши).
if (import.meta.env.DEV && typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__x7 = { image, draft, saved, liveLevel, changes, nextImage, editMode, restoreBackup, device };
}
