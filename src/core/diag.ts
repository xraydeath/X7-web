/**
 * Журнал для разбора проблем: обмен с мышью, нажатия клавиш, ошибки, закрытие страницы.
 * Хранится в localStorage, поэтому переживает закрытие вкладки; последние 400 записей.
 */
const KEY = "x7web.diag";
const MAX = 400;
let buf: string[] = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } })();
let dirty = false;

const hex = (a: ArrayLike<number>) => Array.from(a, (x) => x.toString(16).padStart(2, "0")).join(" ");
const stamp = () => {
  const d = new Date();
  return `${d.toLocaleTimeString("ru", { hour12: false })}.${String(d.getMilliseconds()).padStart(3, "0")}`;
};

function flush() {
  dirty = false;
  try { localStorage.setItem(KEY, JSON.stringify(buf)); } catch { /* переполнено */ }
}

export function log(msg: string) {
  buf.push(`${stamp()} ${msg}`);
  if (buf.length > MAX) buf = buf.slice(-MAX);
  // пишем сразу: при закрытии вкладки отложенная запись может не успеть
  if (!dirty) { dirty = true; queueMicrotask(flush); }
}

export const logTx = (pkt: ArrayLike<number>) => log(`→ ${hex(pkt)}`);
export const logRx = (rid: number, b: ArrayLike<number>) => log(`← ${rid.toString(16)} ${hex(b)}`);

export function diagText(): string { return buf.join("\n"); }
export function clearDiag() { buf = []; flush(); }

let installed = false;
export function installDiag() {
  if (installed) return;
  installed = true;
  log(`--- страница открыта: ${navigator.userAgent.match(/(Chrome|Edg|OPR)\/[\d.]+/)?.[0] ?? "браузер"}`);
  window.addEventListener("error", (e) => log(`ошибка: ${e.message}`));
  window.addEventListener("unhandledrejection", (e) => log(`ошибка (promise): ${String((e.reason as Error)?.message ?? e.reason)}`));
  document.addEventListener("visibilitychange", () => log(`вкладка ${document.visibilityState === "hidden" ? "скрыта" : "видна"}`));
  window.addEventListener("pagehide", () => { log("--- страница закрывается"); flush(); });
}

/**
 * Боковые кнопки мыши «Назад/Вперёд» браузер понимает как навигацию по истории — страница уходила,
 * пока G4/G5 ещё не переназначены (или в долю секунды host-режима при перечитывании профиля).
 * Глушим навигацию браузера и держим запасную запись в истории, не обрывая всплытие (нужно для PressTester).
 */
export function guardHistoryNavigation(onBack?: () => void) {
  const stop = (e: MouseEvent) => {
    if (e.button === 3 || e.button === 4) e.preventDefault();
  };
  window.addEventListener("mousedown", stop, true);
  window.addEventListener("mouseup", stop, true);
  window.addEventListener("auxclick", stop, true);
  // Chrome пропускает записи истории без действия пользователя — ставим запасную по первому клику
  const arm = () => {
    if (history.state?.x7web !== "top") history.pushState({ x7web: "top" }, "");
    window.removeEventListener("pointerdown", arm, true);
    window.removeEventListener("keydown", arm, true);
  };
  window.addEventListener("pointerdown", arm, true);
  window.addEventListener("keydown", arm, true);
  window.addEventListener("popstate", () => {
    log("навигация «Назад/Вперёд» — остаёмся на странице");
    history.pushState({ x7web: "top" }, "");
    onBack?.();
  });
}
