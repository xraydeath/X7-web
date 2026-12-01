import { signal } from "@preact/signals";

/** Для какой системы показывать сочетания и пресеты (бит «cmd» = ⌘ на Mac и Win на Windows). */
export type Platform = "mac" | "win";
export const platform = signal<Platform>(
  ((typeof localStorage !== "undefined" ? localStorage.getItem("x7web.platform") : null) as Platform) ??
    (typeof navigator !== "undefined" && /Win/i.test(navigator.platform || navigator.userAgent) ? "win" : "mac"),
);
platform.subscribe((v) => { if (typeof localStorage !== "undefined") localStorage.setItem("x7web.platform", v); });

// ---------- Клавиши ----------

export const MOD = { ctrl: 0x01, shift: 0x02, alt: 0x04, cmd: 0x08 } as const;

export function hidKeyName(code: number): string {
  if (code >= 0x04 && code <= 0x1d) return String.fromCharCode(0x61 + code - 0x04);
  if (code >= 0x1e && code <= 0x26) return String(code - 0x1e + 1);
  if (code === 0x27) return "0";
  if (code >= 0x3a && code <= 0x45) return `f${code - 0x3a + 1}`;
  if (code >= 0x68 && code <= 0x73) return `f${code - 0x68 + 13}`;
  if (code >= 0x59 && code <= 0x61) return `num${code - 0x59 + 1}`;
  if (code === 0x62) return "num0";
  const named: Record<number, string> = {
    0x28: "enter", 0x29: "esc", 0x2a: "backspace", 0x2b: "tab", 0x2c: "space",
    0x2d: "-", 0x2e: "=", 0x2f: "[", 0x30: "]", 0x31: "\\", 0x33: ";", 0x34: "'",
    0x35: "`", 0x36: ",", 0x37: ".", 0x38: "/", 0x39: "capslock", 0x46: "printscreen", 0x47: "scrolllock", 0x48: "pause", 0x49: "insert", 0x4a: "home", 0x4b: "pageup",
    0x4c: "delete", 0x4d: "end", 0x4e: "pagedown", 0x53: "numlock", 0x54: "num/", 0x55: "num*", 0x56: "num-", 0x57: "num+", 0x58: "numenter",
    0x63: "num.", 0x64: "intl\\", 0x65: "menu", 0x67: "num=", 0x4f: "right", 0x50: "left", 0x51: "down", 0x52: "up",
  };
  return named[code] ?? `0x${code.toString(16)}`;
}

export function keySymbol(code: number): string {
  if (platform.value === "win") {
    const w: Record<number, string> = { 0x28: "Enter", 0x29: "Esc", 0x2a: "Backspace", 0x2b: "Tab", 0x2c: "Space", 0x46: "PrtSc", 0x4c: "Del",
      0x4f: "→", 0x50: "←", 0x51: "↓", 0x52: "↑" };
    return w[code] ?? hidKeyName(code).toUpperCase();
  }
  const s: Record<number, string> = {
    0x46: "PrtSc", 0x4c: "⌦",
    0x28: "↩", 0x29: "⎋", 0x2a: "⌫", 0x2b: "⇥", 0x2c: "Space",
    0x4f: "→", 0x50: "←", 0x51: "↓", 0x52: "↑",
  };
  return s[code] ?? hidKeyName(code).toUpperCase();
}

export function modSymbols(mod: number): string {
  mod = (mod | (mod >> 4)) & 0x0f; // правые Ctrl/Shift/Alt/⌘ подписываем как левые
  if (platform.value === "win") {
    return (mod & MOD.ctrl ? "Ctrl+" : "") + (mod & MOD.cmd ? "Win+" : "") + (mod & MOD.alt ? "Alt+" : "") + (mod & MOD.shift ? "Shift+" : "");
  }
  return (mod & MOD.ctrl ? "⌃" : "") + (mod & MOD.alt ? "⌥" : "") + (mod & MOD.shift ? "⇧" : "") + (mod & MOD.cmd ? "⌘" : "");
}

/** Код клавиши браузера (KeyboardEvent.code) → HID usage. */
export function codeToHid(code: string): number | undefined {
  let m = /^Key([A-Z])$/.exec(code);
  if (m) return 0x04 + m[1].charCodeAt(0) - 65;
  m = /^Digit([0-9])$/.exec(code);
  if (m) return m[1] === "0" ? 0x27 : 0x1e + Number(m[1]) - 1;
  m = /^F([0-9]{1,2})$/.exec(code);
  if (m && +m[1] >= 1 && +m[1] <= 12) return 0x3a + +m[1] - 1;
  const t: Record<string, number> = {
    Enter: 0x28, Escape: 0x29, Backspace: 0x2a, Tab: 0x2b, Space: 0x2c, Minus: 0x2d, Equal: 0x2e,
    BracketLeft: 0x2f, BracketRight: 0x30, Backslash: 0x31, Semicolon: 0x33, Quote: 0x34,
    Backquote: 0x35, Comma: 0x36, Period: 0x37, Slash: 0x38,
    ArrowRight: 0x4f, ArrowLeft: 0x50, ArrowDown: 0x51, ArrowUp: 0x52, Delete: 0x4c,
    Home: 0x4a, End: 0x4d, PageUp: 0x4b, PageDown: 0x4e,
    PrintScreen: 0x46, ScrollLock: 0x47, Pause: 0x48, Insert: 0x49, CapsLock: 0x39, ContextMenu: 0x65, IntlBackslash: 0x64,
    NumLock: 0x53, NumpadDivide: 0x54, NumpadMultiply: 0x55, NumpadSubtract: 0x56, NumpadAdd: 0x57, NumpadEnter: 0x58,
    NumpadDecimal: 0x63, NumpadEqual: 0x67,
  };
  m = /^Numpad([0-9])$/.exec(code);
  if (m) return m[1] === "0" ? 0x62 : 0x59 + Number(m[1]) - 1;
  m = /^F(1[3-9]|2[0-4])$/.exec(code);
  if (m) return 0x68 + Number(m[1]) - 13;
  return t[code];
}

/** Модификатор по коду клавиши (бит в байте модификаторов HID, правые — старшие биты). */
export function codeToModBit(code: string): number | undefined {
  return ({ ControlLeft: 0x01, ShiftLeft: 0x02, AltLeft: 0x04, MetaLeft: 0x08,
    ControlRight: 0x10, ShiftRight: 0x20, AltRight: 0x40, MetaRight: 0x80 } as Record<string, number>)[code];
}

/** Подпись сочетания: модификаторы + одна или несколько клавиш. */
export function comboText(mod: number, keys: number[]): string {
  const k = keys.map(keySymbol).join("+");
  const t = `${modSymbols(mod)}${k}`;
  return (platform.value === "win" ? t.replace(/\+$/, "") : t) || "—";
}

