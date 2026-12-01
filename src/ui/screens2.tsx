import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  draft, assign, userCommands, type UserCommand, device, image, editMode, allModesEqual, setInvertWheel,
  newMacro, updateMacro, deleteMacro, macroUsage, liveLevel,
  downloadBackup, restoreBackup, localBackups, busy, refresh, say,
} from "../store";
import { Action, Ev, Macro, Step, encodeSteps, hex4, layout, macroCapacity, macroWords } from "../core/x7";
import { MOD, codeToHid, codeToModBit, comboText, hidKeyName, keySymbol, modSymbols, platform } from "../core/keyboard";
import {
  Binding, LibAction, LibItem, SYSTEM, SCREENSHOTS, EDITING, BROWSER, MEDIA, MOUSE, DPI_ACTIONS, KEYS, TEMPLATES,
  allPresets, X7_BUTTONS, X7_DEFAULTS, WIN_SYSTEM, WIN_SCREENSHOTS, WIN_EDITING, WIN_BROWSER,
  TEXT_NAV, WIN_TEXT_NAV, CALLS, WIN_CALLS, CODE, WIN_CODE, MODIFIERS, FREE_F, presetTitle, buttonTitle,
} from "../core/presets";
import { Card, Chip, Icon, Segmented, Switch } from "./m3";
import { MARKERS, MouseArt, markerAt } from "./MouseArt";
import { clearDiag, diagText } from "../core/diag";
import { lang, tr } from "../core/i18n";

// ---------- общие помощники ----------

const shortcutOf = (b: Binding) => (b.kind === "key" ? comboText(b.mod, b.key ? [b.key] : []) : b.kind === "consumer" || b.kind === "system" ? tr("медиа", "media") : "");

/** Действие кнопки X7 → то же действие в терминах библиотеки (чтобы подписать его как пресет). */
function asBinding(a: Action): Binding | null {
  switch (a.kind) {
    case "default": return { kind: "default" };
    case "dpi": return { kind: "dpi" };
    case "press": {
      const e: Ev = a.ev;
      switch (e.t) {
        case "btn": return { kind: "mouse", button: e.mask ? 31 - Math.clz32(e.mask & -e.mask) + 1 : 1 };
        case "key": return { kind: "key", mod: 0, key: e.usage };
        case "mod": return { kind: "key", mod: e.mask, key: 0 };
        case "media": return { kind: "consumer", usage: e.usage };
        case "system": return { kind: "system", usage: e.usage };
      }
    }
  }
  return null;
}

const sameB = (a: Binding, b: Binding) => JSON.stringify(a) === JSON.stringify(b);

export function displayLabel(a: Action, index?: number): string {
  // «по умолчанию» (2bfe) на кнопке 1 прошивка выполняет как обычный левый клик
  if (a.kind === "default" && index === 0) return tr("Левый клик", "Left click");
  if (a.kind === "default") return tr("Отключена", "Disabled");
  if (a.kind === "macro") {
    const m = draft.value?.macros.find((x) => x.id === a.id);
    if (m?.auto) return m.name;
    return `${tr("Макрос", "Macro")}: ${m?.name ?? "?"}`;
  }
  if (a.kind === "raw") {
    if (a.down >= 0x2bf0 && a.down <= 0x2bf5 && a.up === 0x2bfe && !a.macroDown) return tr(`DPI: уровень ${a.down - 0x2bf0 + 1}`, `DPI: level ${a.down - 0x2bf0 + 1}`);
    return `${tr("Код", "Code")} ${hex4(a.down)}/${hex4(a.up)}`;
  }
  const b = asBinding(a)!;
  const cmd = userCommands.value.find((c) => c.binding && sameB(c.binding, b));
  if (cmd) return cmd.name;
  const preset = allPresets().find((p) => p.action.kind === "binding" && sameB(p.action.binding, b));
  if (preset) return presetTitle(preset);
  if (b.kind === "key") return comboText(b.mod, b.key ? [b.key] : []);
  if (b.kind === "consumer" || b.kind === "system") return `${tr("Медиа", "Media")} 0x${b.usage.toString(16)}`;
  return "?";
}

const DRAG_MIME = "application/x-x7web";

// ---------- Назначения ----------

type CatId = "commands" | "system" | "edit" | "browser" | "apps" | "media" | "mouse" | "keys" | "macros";
const getCats = (): { id: CatId; title: string; icon: string }[] => [
  { id: "commands", title: tr("Мои команды", "My commands"), icon: "star" },
  { id: "system", title: tr("Система", "System"), icon: "desktop_windows" },
  { id: "edit", title: tr("Правка", "Editing"), icon: "edit_note" },
  { id: "browser", title: tr("Браузер", "Browser"), icon: "public" },
  { id: "apps", title: tr("Программы", "Apps"), icon: "apps" },
  { id: "media", title: tr("Медиа", "Media"), icon: "play_circle" },
  { id: "mouse", title: tr("Мышь и DPI", "Mouse & DPI"), icon: "mouse" },
  { id: "keys", title: tr("Клавиши", "Keys"), icon: "keyboard" },
  { id: "macros", title: tr("Макросы", "Macros"), icon: "radio_button_checked" },
];

function sectionsFor(c: CatId): { title: string; items: LibItem[] }[] {
  switch (c) {
    case "commands": return [{ title: tr("Мои команды", "My commands"), items: userCommands.value.map((u): LibItem => ({
      id: u.id, title: u.name, icon: u.steps ? "keyboard_command_key" : "star", note: u.combo,
      action: u.steps ? { kind: "steps", name: u.name, steps: u.steps } : { kind: "binding", binding: u.binding! },
    })) }];
    case "system": return platform.value === "win"
      ? [{ title: tr("Окна и рабочие столы — Windows", "Windows & Desktops — Windows"), items: WIN_SYSTEM }, { title: tr("Снимки экрана — Windows", "Screenshots — Windows"), items: WIN_SCREENSHOTS }]
      : [{ title: tr("Окна и рабочие столы — macOS", "Windows & Desktops — macOS"), items: SYSTEM }, { title: tr("Снимки экрана — macOS", "Screenshots — macOS"), items: SCREENSHOTS }];
    case "edit": return platform.value === "win"
      ? [{ title: tr("Правка — Windows", "Editing — Windows"), items: WIN_EDITING }, { title: tr("Текст и навигация — Windows", "Text & Navigation — Windows"), items: WIN_TEXT_NAV }]
      : [{ title: tr("Правка — macOS", "Editing — macOS"), items: EDITING }, { title: tr("Текст и навигация — macOS", "Text & Navigation — macOS"), items: TEXT_NAV }];
    case "apps": return platform.value === "win"
      ? [{ title: tr("Созвоны и мессенджеры — Windows", "Calls & Messengers — Windows"), items: WIN_CALLS }, { title: "VS Code — Windows", items: WIN_CODE }]
      : [{ title: tr("Созвоны и мессенджеры — macOS", "Calls & Messengers — macOS"), items: CALLS }, { title: "VS Code — macOS", items: CODE }];
    case "browser": return [{ title: platform.value === "win" ? tr("Браузер — Windows", "Browser — Windows") : tr("Браузер — macOS", "Browser — macOS"), items: platform.value === "win" ? WIN_BROWSER : BROWSER }];
    case "media": return [{ title: tr("Медиа и звук", "Media & Audio"), items: MEDIA }];
    case "mouse": return [{ title: tr("Кнопки мыши", "Mouse Buttons"), items: MOUSE }, { title: "DPI", items: DPI_ACTIONS }];
    case "keys": return [
      { title: tr("Удерживать модификатор", "Hold Modifier"), items: MODIFIERS },
      { title: tr("Свободные F13–F24 — для своих сочетаний в системе", "Extra F13–F24 — for custom OS shortcuts"), items: FREE_F },
      { title: tr("Одиночные клавиши", "Single Keys"), items: KEYS },
    ];
    case "macros": return [
      { title: tr("Мои макросы (с сайта)", "My Macros (Browser)"), items: (draft.value?.macros ?? []).filter((m) => !m.auto).map((m): LibItem => ({ id: m.id, title: m.name, icon: "radio_button_checked", action: { kind: "lib", id: m.id } })) },
      { title: tr("Шаблоны (добавятся в «Мои макросы»)", "Templates (added to My Macros)"), items: TEMPLATES },
    ];
  }
}

/** Сочетание с модификатором занимает в памяти X7 макрос — подскажем это в списке. */
const isChord = (a: LibAction) => a.kind === "binding" && a.binding.kind === "key" && !!a.binding.mod && !!a.binding.key;

export function Buttons() {
  const c = draft.value!;
  const mode = editMode.value;
  const [target, setTarget] = useState<number | null>(null);
  const [cat, setCat] = useState<CatId>("system");
  const [q, setQ] = useState("");
  const [selItem, setSelItem] = useState<LibItem | null>(null);
  const [dropOn, setDropOn] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [flash, setFlash] = useState<number | null>(null);
  const [newCmd, setNewCmd] = useState(false);
  const list = c.modes[mode ?? 0].buttons;
  const differ = !allModesEqual(c);

  const cats = getCats();
  const sections = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return sectionsFor(cat);
    return cats.map((x) => ({ title: x.title, items: sectionsFor(x.id).flatMap((y) => y.items).filter((i) => presetTitle(i).toLowerCase().includes(s) || i.title.toLowerCase().includes(s)) }));
  }, [cat, q, userCommands.value, c.macros, platform.value, lang.value]);

  const doAssign = (a: LibAction, i: number, title?: string) => {
    if (i === 0 && !(a.kind === "binding" && (a.binding.kind === "default" || (a.binding.kind === "mouse" && a.binding.button === 1)))
      && !confirm(tr("Переназначить левую кнопку? Без левого клика сайтом будет неудобно пользоваться, пока не вернёте её.", "Remap the left button? Without left click the site is awkward to use until you restore it."))) return;
    assign(a, i, title);
    setFlash(i);
    setTimeout(() => setFlash((f) => (f === i ? null : f)), 600);
  };

  // сцена фиксированного размера, масштабируется под окно
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(Math.max(0.4, Math.min((e.contentRect.width - 24) / 760, (e.contentRect.height - 56) / 560, 1.3))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // выноски: слева 7, 1, 4, 5; справа 3, 2, 6
  const W = 760, H = 560, artW = 300, artLeft = (W - artW) / 2, artTop = 10;
  const toStage = (i: number) => {
    const m = markerAt(i);
    const s = artW / 380;
    return { x: artLeft + (m.x + 40) * s, y: artTop + (m.y + 10) * s };
  };
  const left = [6, 0, 3, 4], right = [2, 1, 5];
  const chipPos = (i: number) => {
    const isLeft = left.includes(i);
    const order = (isLeft ? left : right).indexOf(i);
    return { x: isLeft ? 20 : W - 20 - 200, y: (isLeft ? 64 : 110) + order * 92, isLeft };
  };
  const nearest = (clientX: number, clientY: number): number | null => {
    const el = stageRef.current?.querySelector(".assign-canvas") as HTMLElement | null;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const x = (clientX - r.left) / scale, y = (clientY - r.top) / scale;
    let best: [number, number] | null = null;
    for (const i of MARKERS) {
      const cp = chipPos(i), m = toStage(i);
      const dChip = Math.hypot(Math.max(cp.x - x, 0, x - (cp.x + 200)), Math.max(cp.y - y, 0, y - (cp.y + 64)));
      const d = Math.min(dChip, Math.hypot(m.x - x, m.y - y));
      if (!best || d < best[1]) best = [i, d];
    }
    return best && best[1] < 140 ? best[0] : null;
  };

  return (
    <div class="split split-buttons">
      <div class="panel">
        <Segmented small value={mode === null ? -1 : mode} onChange={(v) => (editMode.value = v < 0 ? null : v)} options={[
          { value: -1, label: tr("Оба режима", "Both modes"), tip: tr("Назначение одинаковое в обычном режиме и при включённом Scroll Lock", "Same binding in normal mode and with Scroll Lock on") },
          { value: 0, label: tr("Обычный", "Normal"), tip: tr("Режим 1 — когда Scroll Lock выключен", "Mode 1 — Scroll Lock off") },
          { value: 1, label: "Scroll Lock", tip: tr("Режим 2 — мышь переходит в него, пока горит Scroll Lock", "Mode 2 — the mouse uses it while Scroll Lock is on") },
        ]} />
        <div class="banner info"><Icon name="layers" /><div class="body-s">
          {mode === null
            ? differ
              ? tr("У X-710BK два рабочих режима: обычный и «пока горит Scroll Lock». Сейчас они настроены по-разному; показан обычный, назначение поставится в оба.", "X-710BK has two working modes: normal and “while Scroll Lock is on”. They currently differ; showing normal, a binding goes to both.")
              : tr("У X-710BK два рабочих режима: обычный и «пока горит Scroll Lock» (компьютер сообщает мыши индикатор, как клавиатуре). Сейчас назначение ставится в оба. На Mac клавиши Scroll Lock нет.", "X-710BK has two working modes: normal and “while Scroll Lock is on” (the computer reports the indicator to the mouse like to a keyboard). Bindings now go to both. Macs have no Scroll Lock key.")
            : mode === 0
              ? tr("Меняется только обычный режим (Scroll Lock выключен).", "Only normal mode is changed (Scroll Lock off).")
              : tr("Меняется только режим «Scroll Lock»: эти назначения работают, пока на компьютере включён Scroll Lock.", "Only the Scroll Lock mode is changed: these bindings work while Scroll Lock is on.")}
        </div></div>
        <Card title={tr("Кнопка", "Button")} icon="touch_app" extra={target !== null && <button class="btn text small" onClick={() => setTarget(null)}>{tr("Сбросить", "Clear")}</button>}>
          <div class="chips">
            {X7_BUTTONS.map((b, i) => (
              <Chip key={i} selected={target === i} onClick={() => setTarget(target === i ? null : i)} title={tr(`${buttonTitle(i)}: выбрать, затем действие из списка`, `${buttonTitle(i)}: select, then pick an action`)}>{b.short}</Chip>
            ))}
          </div>
          <div class="body-s muted">
            {target === null ? tr("Перетащите действие на кнопку мыши справа — или выберите кнопку здесь, затем действие.", "Drag an action onto a mouse button on the right — or select a button here first.") : `${X7_BUTTONS[target].short} · ${buttonTitle(target)}: ${displayLabel(list[target], target)}`}
          </div>
        </Card>

        <PressTester />

        <Card title={tr("Колесо", "Wheel")} icon="swap_vert">
          <Switch on={c.modes[mode ?? 0].invertWheel} onChange={setInvertWheel} label={tr("Обратная прокрутка", "Reverse scrolling")}
            sub={tr("Меняет местами прокрутку вверх и вниз в самой мыши", "Swaps scroll up and down in the mouse itself")} />
        </Card>

        <Segmented small value={platform.value} onChange={(v) => (platform.value = v)} options={[
          { value: "mac", label: "macOS", tip: tr("Пресеты и подписи сочетаний для Mac (⌘ ⌥ ⌃ ⇧)", "Presets and shortcut labels for Mac (⌘ ⌥ ⌃ ⇧)") },
          { value: "win", label: "Windows", tip: tr("Пресеты и подписи для Windows: клавиша ⌘ в мыши — это Win", "Presets and labels for Windows: ⌘ on mouse = Win key") },
        ]} />
        <div class="chips">
          {cats.map((x) => <Chip key={x.id} icon={x.icon} selected={!q && cat === x.id} onClick={() => { setCat(x.id); setQ(""); }}>{x.title}</Chip>)}
        </div>
        <label class="search"><Icon name="search" /><input class="text-field" placeholder={tr("Поиск по всем действиям", "Search all actions")} value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></label>
        {cat === "commands" && !q && <button class="btn tonal" onClick={() => setNewCmd(true)}><Icon name="add" />{tr("Новая команда", "New command")}</button>}

        <div class="list">
          {sections.every((s) => !s.items.length) && <div class="empty">{cat === "commands" && !q ? tr("Своих команд пока нет — создайте и перетащите на кнопку.", "No custom commands yet — create one and drag it onto a button.") : tr("Ничего не найдено", "Nothing found")}</div>}
          {sections.filter((s) => s.items.length).map((s) => (
            <div key={s.title}>
              <div class="list-head label-m muted">{s.title}</div>
              {s.items.map((it) => (
                <button key={it.id} class={`list-item ${selItem?.id === it.id ? "on" : ""}`} draggable
                  title={it.note ?? (isChord(it.action) ? tr("Сочетание: в мыши займёт короткий макрос (5 слов)", "Shortcut: takes a short macro on the mouse (5 words)") : tr("Перетащите на кнопку мыши", "Drag onto a mouse button"))}
                  onClick={() => setSelItem(it)}
                  onDblClick={() => target !== null && doAssign(it.action, target, presetTitle(it))}
                  onDragStart={(e) => { e.dataTransfer!.setData(DRAG_MIME, JSON.stringify({ a: it.action, title: presetTitle(it) })); e.dataTransfer!.effectAllowed = "copy"; setDragging(true); }}
                  onDragEnd={() => { setDragging(false); setDropOn(null); }}>
                  <span class="lead"><Icon name={it.icon} /></span>
                  <span class="grow label-l">{presetTitle(it)}</span>
                  <span class="trail mono">{it.action.kind === "binding" ? shortcutOf(it.action.binding) : it.action.kind === "steps" ? it.note : tr("макрос", "macro")}</span>
                </button>
              ))}
            </div>
          ))}
        </div>

        <div class="assign-bar">
          <button class="btn filled grow" disabled={!selItem || target === null} onClick={() => selItem && target !== null && doAssign(selItem.action, target, presetTitle(selItem))}>
            <Icon name="check" />{target === null ? tr("Назначить", "Assign") : tr(`Назначить на ${X7_BUTTONS[target].short}`, `Assign to ${X7_BUTTONS[target].short}`)}
          </button>
          <button class="btn outlined" disabled={target === null} onClick={() => target !== null && doAssign(X7_DEFAULTS[target], target)} title={tr("Вернуть заводское назначение этой кнопки", "Restore factory default for this button")}>
            <Icon name="restart_alt" />{tr("Сброс", "Reset")}
          </button>
        </div>
      </div>

      <div class="stage" ref={stageRef} style={{ alignItems: "center", justifyContent: "center" }}
        onDragOver={(e) => { if (!e.dataTransfer?.types.includes(DRAG_MIME)) return; e.preventDefault(); setDropOn(nearest(e.clientX, e.clientY)); }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDropOn(null); }}
        onDrop={(e) => {
          e.preventDefault();
          const i = nearest(e.clientX, e.clientY);
          const raw = e.dataTransfer?.getData(DRAG_MIME);
          setDropOn(null); setDragging(false);
          if (i !== null && raw) { const d = JSON.parse(raw); doAssign(d.a, i, d.title); }
        }}>
        <div style={{ width: W * scale, height: H * scale, position: "relative", flex: "none" }}>
        <div class="assign-canvas" style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
          <div style={{ position: "absolute", left: artLeft, top: artTop }}>
            <MouseArt width={artW} markers active={dropOn ?? target} onMarker={(i) => setTarget(target === i ? null : i)} />
          </div>
          <svg width={W} height={H} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            {MARKERS.map((i) => {
              const m = toStage(i), cp = chipPos(i);
              const on = dropOn === i || target === i || flash === i;
              const ex = cp.isLeft ? cp.x + 200 : cp.x;
              return <path key={i} d={`M ${m.x} ${m.y} L ${cp.isLeft ? artLeft - 6 : artLeft + artW + 6} ${m.y} L ${ex} ${cp.y + 32}`} fill="none"
                stroke={on ? "var(--md-sys-color-primary)" : "var(--md-sys-color-outline)"} stroke-width={on ? 2 : 1} />;
            })}
          </svg>
          {MARKERS.map((i) => {
            const cp = chipPos(i);
            const on = dropOn === i, sel = target === i, fl = flash === i;
            return (
              <button key={i} onClick={() => setTarget(sel ? null : i)}
                style={{
                  position: "absolute", left: cp.x, top: cp.y, width: 200, height: 64, borderRadius: sel || on ? 28 : 16, textAlign: "left", padding: "8px 14px", cursor: "pointer",
                  border: on || sel ? "2px solid var(--md-sys-color-primary)" : dragging ? "1px dashed var(--md-sys-color-outline)" : "1px solid var(--md-sys-color-outline-variant)",
                  background: on || fl ? "var(--md-sys-color-primary-container)" : sel ? "var(--md-sys-color-secondary-container)" : "var(--md-sys-color-surface-container-high)",
                  color: "var(--md-sys-color-on-surface)", transform: on ? "scale(1.05)" : "none",
                  transition: "background-color .3s var(--md-sys-motion-easing-standard), transform .4s var(--md-sys-motion-spring-fast-spatial), border-radius .4s var(--md-sys-motion-spring-fast-spatial)",
                }}>
                <div class="label-m" style={{ color: on || sel ? "var(--md-sys-color-primary)" : "var(--md-sys-color-on-surface-variant)" }}>{X7_BUTTONS[i].short} · {buttonTitle(i)}{sel ? " ✓" : ""}</div>
                <div class="title-s" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{on ? tr("Отпустите, чтобы назначить", "Drop to assign") : displayLabel(list[i], i)}</div>
              </button>
            );
          })}
        </div>
        </div>
        <div class="stage-foot"><span class="badge"><Icon name="drag_pan" sm />{tr("Тащите действие к кнопке — подсветится ближайшая", "Drag an action to a button — nearest highlights")}</span></div>
      </div>

      {newCmd && <NewCommandDialog onClose={() => setNewCmd(false)} />}
    </div>
  );
}

/**
 * Запись сочетания: копим всё, что зажато (модификаторы, в том числе правые, и любые клавиши),
 * и заканчиваем, когда всё отпущено. На Mac при зажатом ⌘ браузер не присылает отпускание
 * остальных клавиш — поэтому, когда отпустили ⌘, считаем отпущенными и их.
 */
function useChordRecorder(active: boolean, onDone: (mod: number, keys: number[]) => void) {
  const [mod, setMod] = useState(0);
  const [keys, setKeys] = useState<number[]>([]);
  const [run, setRun] = useState(0);
  const cur = useRef({ mod: 0, keys: [] as number[] });
  useEffect(() => {
    if (!active) return;
    let m = 0, ks: number[] = [];
    const held = new Set<string>();
    cur.current = { mod: 0, keys: [] };
    setMod(0); setKeys([]);
    const sync = () => { cur.current = { mod: m, keys: ks }; setMod(m); setKeys(ks); };
    const down = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      held.add(e.code);
      const bit = codeToModBit(e.code);
      if (bit) m |= bit;
      else {
        const k = codeToHid(e.code);
        if (k !== undefined && !ks.includes(k)) ks = [...ks, k];
      }
      sync();
    };
    const up = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      held.delete(e.code);
      if (e.code.startsWith("Meta")) for (const c of [...held]) if (!codeToModBit(c)) held.delete(c);
      if (held.size === 0 && (m || ks.length)) onDone(m, ks);
    };
    const blur = () => { held.clear(); if (m || ks.length) onDone(m, ks); };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", blur);
    };
  }, [active, run]);
  return { mod, keys, restart: () => setRun((n) => n + 1), current: () => cur.current };
}

/** Шаги для аккорда без пауз (память X7 маленькая): нажать всё по порядку, отпустить в обратном. */
function chordSteps(mod: number, keys: number[]): Step[] {
  const down = keys.map((key, i): Step => ({ t: "keyDown", mod: i === 0 ? mod : 0, key }));
  const up = [...keys].reverse().map((key, i, a): Step => ({ t: "keyUp", mod: i === a.length - 1 ? mod : 0, key }));
  return [...down, ...up];
}

function NewCommandDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [combo, setCombo] = useState<{ mod: number; keys: number[] } | null>(null);
  const [rec, setRec] = useState(false);
  const prev = useRef<{ mod: number; keys: number[] } | null>(null);
  const live = useChordRecorder(rec, (mod, keys) => { setCombo({ mod, keys }); setRec(false); });
  const text = combo ? comboText(combo.mod, combo.keys) : "";
  const chord = !!combo && combo.keys.length > 1;
  const save = () => {
    if (!combo) return;
    const title = name.trim() || text;
    const cmd: UserCommand = chord
      ? { id: crypto.randomUUID(), name: title, steps: chordSteps(combo.mod, combo.keys), combo: text }
      : { id: crypto.randomUUID(), name: title, binding: { kind: "key", mod: combo.mod, key: combo.keys[0] ?? 0 } };
    userCommands.value = [...userCommands.value, cmd];
    onClose();
  };
  const shown = rec ? comboText(live.mod, live.keys) : text;
  return (
    <div class="scrim" onClick={onClose}>
      <div class="dialog-box" onClick={(e) => e.stopPropagation()}>
        <div class="row"><Icon name="star" /><div class="headline-s">{tr("Новая команда", "New command")}</div></div>
        <input class="text-field" placeholder={tr("Название, например «Скриншот в Telegram»", "Name, e.g. “Screenshot in Telegram”")} value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        <button class={`combo-field ${rec ? "rec" : ""}`} onClick={() => { if (!rec) { prev.current = combo; setCombo(null); setRec(true); } }}>
          <Icon name={rec ? "radio_button_checked" : "keyboard"} />
          <span class="grow">{shown || (rec ? tr("Зажмите клавиши…", "Press keys…") : tr("Записать сочетание", "Record shortcut"))}</span>
          {rec ? <span class="label-m">{tr("отпустите все клавиши", "release all keys")}</span> : combo && <span class="label-m">{tr("записать заново", "record again")}</span>}
        </button>
        {rec && (
          <div class="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button class="btn tonal small" onClick={live.restart} data-tip={tr("Стереть то, что набрано, и записать с начала", "Clear and start over")}><Icon name="restart_alt" />{tr("Заново", "Restart")}</button>
            <button class="btn tonal small" disabled={!live.mod && !live.keys.length}
              onClick={() => { const c = live.current(); setCombo({ mod: c.mod, keys: c.keys }); setRec(false); }}
              data-tip={tr("Закончить запись с тем, что уже набрано — если отпускание клавиш не дошло", "Finish recording with current keys")}><Icon name="check" />{tr("Готово", "Done")}</button>
            <button class="btn text small" onClick={() => { setRec(false); setCombo(prev.current); }} data-tip={tr("Прекратить запись и оставить прежнее сочетание", "Cancel recording")}>{tr("Отмена", "Cancel")}</button>
          </div>
        )}
        {!rec && <ComboBuilder value={combo} onChange={setCombo} />}
        <div class="body-s muted">
          {tr("Одна клавиша без модификаторов ставится на кнопку напрямую. Сочетание (например ⌘C) в памяти X7 — короткий макрос: нажать и отпустить.", "A single key without modifiers goes straight onto the button. A shortcut (e.g. Ctrl+C) is a short macro in X7 memory: press and release.")}
          {" "}{tr("Сочетания, которые перехватывает система (⌘Space, ⌘Tab, Win+L), не записать — соберите их вручную выше.", "OS-reserved shortcuts (⌘Space, ⌘Tab, Win+L) cannot be recorded — build them manually above.")}
        </div>
        <div class="row" style={{ justifyContent: "flex-end" }}>
          <button class="btn text" onClick={onClose}>{tr("Отмена", "Cancel")}</button>
          <button class="btn filled" disabled={!combo || rec || (!combo.mod && !combo.keys.length)} onClick={save}>{tr("Сохранить", "Save")}</button>
        </div>
      </div>
    </div>
  );
}

/** Клавиши для ручного выбора, по группам. */
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const getKeyGroups = (): { title: string; codes: number[] }[] => [
  { title: tr("Буквы", "Letters"), codes: range(0x04, 0x1d) },
  { title: tr("Цифры", "Numbers"), codes: range(0x1e, 0x27) },
  { title: "F1–F12", codes: range(0x3a, 0x45) },
  { title: tr("F13–F24 (свободные)", "F13–F24 (extra)"), codes: range(0x68, 0x73) },
  { title: tr("Стрелки и навигация", "Arrows & Navigation"), codes: [0x52, 0x51, 0x50, 0x4f, 0x4a, 0x4d, 0x4b, 0x4e, 0x49, 0x4c] },
  { title: tr("Особые", "Special"), codes: [0x28, 0x29, 0x2a, 0x2b, 0x2c, 0x39, 0x46, 0x47, 0x48, 0x65] },
  { title: tr("Символы", "Symbols"), codes: [0x2d, 0x2e, 0x2f, 0x30, 0x31, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x64] },
  { title: tr("Цифровой блок", "Numpad"), codes: [...range(0x59, 0x62), 0x63, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x67] },
];
const keyOption = (c: number) => {
  const sym = keySymbol(c), name = hidKeyName(c);
  return sym.toLowerCase() === name ? sym : `${sym}  ${name[0].toUpperCase()}${name.slice(1)}`;
};

/** Ручная сборка сочетания: модификаторы по отдельности (левые или правые) и клавиша из списка. */
function ComboBuilder({ value, onChange }: { value: { mod: number; keys: number[] } | null; onChange: (v: { mod: number; keys: number[] }) => void }) {
  const v = value ?? { mod: 0, keys: [] };
  const win = platform.value === "win";
  const right = (v.mod & 0xf0) !== 0 && (v.mod & 0x0f) === 0;
  const has = (bit: number) => (v.mod & (bit | (bit << 4))) !== 0;
  const toggle = (bit: number) => {
    const b = right ? bit << 4 : bit;
    onChange({ ...v, mod: has(bit) ? v.mod & ~(bit | (bit << 4)) : v.mod | b });
  };
  const setSide = (r: boolean) => {
    const base = (v.mod | (v.mod >> 4)) & 0x0f;
    onChange({ ...v, mod: r ? base << 4 : base });
  };
  const MODS = [
    { bit: MOD.cmd, label: win ? "Win" : "⌘ Command", tip: win ? tr("Клавиша Windows", "Windows key") : tr("Command (на Windows это Win)", "Command (Win key on Windows)") },
    { bit: MOD.alt, label: win ? "Alt" : "⌥ Option", tip: win ? tr("Alt (справа — AltGr)", "Alt (right = AltGr)") : tr("Option (на Windows это Alt)", "Option (Alt on Windows)") },
    { bit: MOD.ctrl, label: win ? "Ctrl" : "⌃ Control", tip: "Control" },
    { bit: MOD.shift, label: win ? "Shift" : "⇧ Shift", tip: "Shift" },
  ];
  return (
    <div class="combo-builder">
      <div class="label-m muted">{tr("Или соберите вручную", "Or build manually")}</div>
      <div class="chips">
        {MODS.map((m) => <Chip key={m.bit} selected={has(m.bit)} onClick={() => toggle(m.bit)} title={m.tip}>{m.label}</Chip>)}
      </div>
      <div class="row" style={{ gap: 12, flexWrap: "wrap" }}>
        <select class="text-field small" style={{ flex: "1 1 200px" }} value={v.keys[0] ?? ""}
          onChange={(e) => { const s = (e.target as HTMLSelectElement).value; onChange({ ...v, keys: s === "" ? [] : [Number(s), ...v.keys.slice(1).filter((k) => k !== Number(s))] }); }}>
          <option value="">{tr("Без клавиши — только модификаторы", "No key — modifiers only")}</option>
          {getKeyGroups().map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.codes.map((c) => <option key={c} value={c}>{keyOption(c)}</option>)}
            </optgroup>
          ))}
        </select>
        <Segmented small value={right} onChange={setSide} options={[
          { value: false, label: tr("Левые", "Left"), tip: tr("Левые модификаторы — обычный вариант", "Left modifiers — standard") },
          { value: true, label: tr("Правые", "Right"), tip: tr("Правые ⌘/⌥/⌃/⇧ — если их отдельно настраивают в Karabiner, AutoHotkey или AltGr", "Right ⌘/⌥/⌃/⇧ — for Karabiner, AutoHotkey, or AltGr") },
        ]} />
      </div>
      {v.keys.length > 1 && <div class="body-s muted">{tr("Ещё клавиши из записи:", "Extra recorded keys:")} {v.keys.slice(1).map(keySymbol).join(" + ")}</div>}
    </div>
  );
}

// ---------- Макросы ----------

const mouseName = (b: number) => [tr("левая", "left"), tr("правая", "right"), tr("средняя", "middle"), tr("назад", "back"), tr("вперёд", "forward")][b - 1] ?? `#${b}`;
const usageName = (u: number) => {
  const p = MEDIA.find((x) => x.action.kind === "binding" && (x.action.binding.kind === "consumer" || x.action.binding.kind === "system") && x.action.binding.usage === u);
  return p ? presetTitle(p) : `0x${u.toString(16)}`;
};

function stepLabel(s: Step): string {
  const k = (mod: number, key: number) => `${modSymbols(mod)}${key ? keySymbol(key) : ""}`.replace(/\+$/, "");
  switch (s.t) {
    case "keyDown": return `${tr("Нажать", "Press")} ${k(s.mod, s.key)}`;
    case "keyUp": return `${tr("Отпустить", "Release")} ${k(s.mod, s.key)}`;
    case "mouseDown": return `${tr("Мышь", "Mouse")} ↓ ${mouseName(s.button)}`;
    case "mouseUp": return `${tr("Мышь", "Mouse")} ↑ ${mouseName(s.button)}`;
    case "delay": return `${tr("Пауза", "Delay")} ${s.ms} ${tr("мс", "ms")}`;
    case "consDown": case "sysDown": return `${tr("Медиа", "Media")} ↓ ${usageName(s.usage)}`;
    case "consUp": case "sysUp": return `${tr("Медиа", "Media")} ↑ ${usageName(s.usage)}`;
    case "wheel": return s.up ? tr("Колесо вверх", "Wheel up") : tr("Колесо вниз", "Wheel down");
    case "raw": return `${tr("Код", "Code")} ${hex4(s.code)}`;
  }
}

export function Macros() {
  const c = draft.value!;
  const lib = c.macros.filter((x) => !x.auto);
  const autos = c.macros.filter((x) => x.auto);
  const [selId, setSelId] = useState<string | null>(lib[0]?.id ?? null);
  const [rec, setRec] = useState(false);
  const m = lib.find((x) => x.id === selId) ?? null;
  const usage = m ? macroUsage(m.id) : [];
  const L = layout(image.value!);
  const free = macroCapacity(L);
  const usedAll = macroWords(c);

  const update = (fn: (m: Macro) => Macro) => {
    if (!m) return;
    updateMacro(m.id, (x) => { const n = fn({ ...x, steps: [...x.steps] }); x.name = n.name; x.steps = n.steps; });
  };
  const insert = (add: Step[]) => update((x) => ({ ...x, steps: [...x.steps, ...add] }));

  // запись нажатий клавиатуры с реальными паузами
  useEffect(() => {
    if (!rec || !m) return;
    let last = performance.now();
    let first = true;
    const h = (e: KeyboardEvent) => {
      const key = codeToHid(e.code);
      const bit = codeToModBit(e.code);
      if ((key === undefined && !bit) || e.repeat) return;
      e.preventDefault();
      const now = performance.now();
      const gap = Math.min(5000, Math.max(1, Math.round(now - last)));
      last = now;
      const t = e.type === "keydown" ? "keyDown" : "keyUp";
      const step: Step = bit ? { t, mod: bit, key: 0 } : { t, mod: 0, key: key! };
      insert(first ? [step] : [{ t: "delay", ms: gap }, step]);
      first = false;
    };
    window.addEventListener("keydown", h, true);
    window.addEventListener("keyup", h, true);
    return () => { window.removeEventListener("keydown", h, true); window.removeEventListener("keyup", h, true); };
  }, [rec, m?.id]);

  const words = (x: Macro) => encodeSteps(x.steps).length;
  return (
    <div class="split">
      <div class="panel">
        <button class="btn filled" style={{ alignSelf: "flex-start" }} onClick={() => { const n = newMacro(`${tr("Макрос", "Macro")} ${lib.length + 1}`, []); setSelId(n.id); }}><Icon name="add" />{tr("Новый макрос", "New macro")}</button>
        <div class="list">
          {!lib.length && <div class="empty">{tr("Макросов нет. Создайте здесь или возьмите шаблон в «Кнопках».", "No macros yet. Create one here or pick a template in Buttons.")}</div>}
          {lib.map((x) => {
            const use = macroUsage(x.id);
            return (
              <button key={x.id} class={`list-item ${x.id === selId ? "on" : ""}`} onClick={() => { setRec(false); setSelId(x.id); }}>
                <span class="lead"><Icon name={use.length ? "mouse" : "cloud"} /></span>
                <span class="grow"><div class="label-l">{x.name}</div>
                  <div class="body-s muted">{use.length ? `${tr("На", "On")} ${use.map((u) => X7_BUTTONS[u].short).join(", ")}` : tr("Только на сайте", "Browser only")} · {words(x)} {tr("сл.", "w")}</div></span>
              </button>
            );
          })}
        </div>
        {autos.length > 0 && <div class="hint-row"><Icon name="keyboard_command_key" />{tr(
          `Ещё ${autos.length} ${autos.length === 1 ? "сочетание" : "сочетания"} с кнопок (${autos.map((x) => x.name).join(", ")}) — X7 хранит их как короткие макросы, здесь они не показываются и удаляются сами, когда их снимают с кнопок.`,
          `${autos.length} shortcut(s) from buttons (${autos.map((x) => x.name).join(", ")}) — X7 stores them as short macros; they are hidden here and removed automatically when unassigned.`)}</div>}
        <div class="hint-row"><Icon name="info" />{tr(`Макросы хранятся здесь, в браузере. В мышь попадают только назначенные на кнопки — после «Записать». Под макросы в памяти X7 ${free} слов (хвост памяти и неиспользуемые слоты кнопок 8–16 в каждом режиме): занято ${usedAll}.`, `Macros are stored in your browser. Only macros assigned to buttons are written to the mouse on “Write”. X7 memory has ${free} words for macros (memory tail and unused button slots 8–16 in each mode): ${usedAll} used.`)}</div>
      </div>

      <div class="stage" style={{ padding: 24, gap: 16, overflowY: "auto", background: "var(--md-sys-color-surface)" }}>
        {!m ? <div style={{ margin: "auto" }} class="muted">{tr("Выберите или создайте макрос", "Select or create a macro")}</div> : (
          <>
            <div class="row">
              <input class="text-field small" style={{ maxWidth: 260 }} value={m.name} onInput={(e) => update((x) => ({ ...x, name: (e.target as HTMLInputElement).value }))} />
              <span class="grow" />
              <span class={`badge ${usedAll > free ? "warn" : ""}`} data-tip={tr("Этот макрос / все назначенные / сколько есть в мыши (слова памяти)", "This macro / all assigned / mouse capacity (memory words)")}>{words(m)} · {usedAll}/{free} {tr("сл.", "w")}</span>
              <button class="icon-btn" title={tr("Удалить макрос с сайта", "Delete macro")} onClick={() => {
                if (usage.length && !confirm(tr(
                  `Макрос стоит на ${usage.map((u) => X7_BUTTONS[u].short).join(", ")}. Удалить его? С этих кнопок он тоже снимется — им вернётся действие по умолчанию.`,
                  `This macro is bound to ${usage.map((u) => X7_BUTTONS[u].short).join(", ")}. Delete it? Those buttons will revert to their default action.`
                ))) return;
                setRec(false);
                deleteMacro(m.id); setSelId(draft.value?.macros.find((x) => !x.auto)?.id ?? null);
              }}><Icon name="delete" /></button>
            </div>
            <div class="assign-row">
              <span class="label-l">{tr("Назначить на кнопку", "Assign to button")}</span>
              <div class="chips">
                {X7_BUTTONS.map((b, i) => {
                  const on = usage.includes(i);
                  return <Chip key={i} selected={on} onClick={() => !on && i !== 0 && assign({ kind: "lib", id: m.id }, i)}
                    title={i === 0 ? tr("Левую кнопку макросом не занимаем", "Left button is not used for macros") : on ? tr(`Уже на ${b.short}`, `Already on ${b.short}`) : tr(`${buttonTitle(i)}: назначить этот макрос`, `${buttonTitle(i)}: assign this macro`)}>{b.short}</Chip>;
                })}
              </div>
              <span class="body-s muted">{usage.length ? tr("Назначен. Чтобы он попал в мышь — «Записать».", "Assigned. Click “Write” to save to the mouse.") : tr("Пока только на сайте — в мышь не пишется. Режимы и перетаскивание — во вкладке «Кнопки».", "Browser only — not on mouse yet. Modes & drag-and-drop are in Buttons.")}</span>
            </div>
            <div class="row">
              <button class={`btn ${rec ? "error" : "tonal"}`} title={tr("Нажимайте клавиши — шаги и паузы между ними запишутся в макрос", "Press keys — steps and delays will be recorded")} onClick={() => setRec(!rec)}>
                <Icon name={rec ? "stop_circle" : "fiber_manual_record"} />{rec ? tr("Остановить запись", "Stop recording") : tr("Записать нажатия", "Record keys")}
              </button>
              <button class="btn outlined" title={tr("Добавить нажатие и отпускание левой кнопки мыши", "Add left mouse click")} onClick={() => insert([{ t: "mouseDown", button: 1 }, { t: "delay", ms: 25 }, { t: "mouseUp", button: 1 }])}><Icon name="left_click" />{tr("Клик", "Click")}</button>
              <button class="btn outlined" title={tr("Добавить паузу 50 мс — длительность можно изменить в шаге", "Add 50 ms delay")} onClick={() => insert([{ t: "delay", ms: 50 }])}><Icon name="timer" />{tr("Пауза", "Delay")}</button>
              {m.steps.length > 0 && <button class="btn text" onClick={() => update((x) => ({ ...x, steps: [] }))}>{tr("Очистить", "Clear")}</button>}
            </div>
            {rec && <div class="banner info"><Icon name="keyboard" /><div class="body-s">{tr("Идёт запись — нажимайте клавиши. Паузы между нажатиями сохраняются (каждая пауза — слово памяти).", "Recording — press keys. Delays between keystrokes are saved (each delay is a memory word).")}</div></div>}
            <div class="list">
              {m.steps.map((s, i) => (
                <div key={i} class="list-item" style={{ cursor: "default", minHeight: 48, padding: "4px 4px 4px 12px", gap: 12 }}>
                  <span class="label-m muted" style={{ width: 24, textAlign: "right" }}>{i + 1}</span>
                  <Icon name={s.t === "delay" ? "timer" : s.t.startsWith("mouse") ? "mouse" : s.t.startsWith("key") ? "keyboard" : s.t === "wheel" ? "swap_vert" : "music_note"} />
                  {s.t === "delay" ? (
                    <span class="grow row">{tr("Пауза", "Delay")} <input class="text-field small mono" type="number" min={1} max={5000} style={{ width: 90 }} value={s.ms}
                      onChange={(e) => update((x) => ({ ...x, steps: x.steps.map((q, k) => (k === i ? { t: "delay", ms: Math.max(1, Math.min(5000, Number((e.target as HTMLInputElement).value) || 1)) } : q)) }))} /> {tr("мс", "ms")}</span>
                  ) : <span class="grow">{stepLabel(s)}</span>}
                  <button class="icon-btn" title={tr("Удалить этот шаг", "Delete step")} onClick={() => update((x) => ({ ...x, steps: x.steps.filter((_, k) => k !== i) }))}><Icon name="close" /></button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- Устройство и бэкап ----------

export function DeviceScreen() {
  const g = device.value!;
  const img = image.value;
  const c = draft.value;
  const live = liveLevel.value;
  const file = useRef<HTMLInputElement>(null);
  return (
    <div class="column">
      <div class="panel">
        <Card title={tr("Мышь", "Mouse")} icon="mouse" >
          <div class="grid2">
            <div><div class="label-m muted">{tr("Модель", "Model")}</div><div class="title-s">{g.name}</div></div>
            <div><div class="label-m muted">PID</div><div class="title-s mono">0x{g.pid.toString(16)}</div></div>
            <div><div class="label-m muted">{tr("Память", "Memory")}</div><div class="title-s">{g.info.size} {tr("слов", "words")} @ 0x{g.info.base.toString(16)}</div></div>
            <div><div class="label-m muted">{tr("Код проверки", "Verify code")}</div><div class="title-s mono">{img ? hex4(img[3]) : "—"}</div></div>
            <div><div class="label-m muted">{tr("Сейчас", "Current")}</div><div class="title-s">{live !== null && c?.dpi.values[live] ? `${c.dpi.values[live]} DPI · ${tr("уровень", "level")} ${live + 1}` : "—"}</div></div>
            <div><div class="label-m muted">{tr("Кнопок", "Buttons")}</div><div class="title-s">{X7_BUTTONS.length} · {tr("2 режима", "2 modes")}</div></div>
          </div>
          <button class="btn outlined" disabled={busy.value} onClick={() => refresh(tr("Память перечитана", "Memory reloaded"))}><Icon name="refresh" />{tr("Перечитать из мыши", "Re-read from mouse")}</button>
        </Card>

        <Card title={tr("Бэкап памяти", "Memory backup")} icon="backup" >
          <div class="body-s muted">{tr("Вся память мыши в JSON-файл. Восстановление записывает её обратно — например, после экспериментов или Oscar Editor. Перед каждой записью сайт сам сохраняет копию в браузере.", "The whole mouse memory in a JSON file. Restore writes it back. Before every write the site keeps a copy in the browser.")}</div>
          <div class="row">
            <button class="btn tonal" disabled={busy.value} onClick={() => downloadBackup()}><Icon name="download" />{tr("Скачать бэкап", "Download backup")}</button>
            <button class="btn outlined" disabled={busy.value} onClick={() => file.current?.click()}><Icon name="upload" />{tr("Восстановить из файла", "Restore from file")}</button>
            <input ref={file} type="file" accept="application/json" hidden onChange={(e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              if (f && confirm(tr(`Перезаписать всю память мыши из «${f.name}»?`, `Overwrite all mouse memory from “${f.name}”?`))) void restoreBackup(f);
              (e.target as HTMLInputElement).value = "";
            }} />
          </div>
          {localBackups.value.length > 0 && (
            <div class="list">
              {localBackups.value.map((b) => (
                <div key={b.date} class="list-item" style={{ cursor: "default" }}>
                  <span class="lead"><Icon name="history" /></span>
                  <span class="grow"><span class="headline">{new Date(b.date).toLocaleString(lang.value)}</span><span class="supporting">{tr("копия до записи", "copy before write")}</span></span>
                  <button class="icon-btn state" title={tr("Скачать", "Download")} onClick={() => downloadBackup(b)}><Icon name="download" /></button>
                  <button class="icon-btn state" disabled={busy.value} title={tr("Вернуть в мышь", "Write back to mouse")} onClick={() => {
                    if (confirm(tr("Вернуть в мышь эту копию?", "Write this copy back to the mouse?"))) void restoreBackup(b);
                  }}><Icon name="settings_backup_restore" /></button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <DiagCard />

        <Card title={tr("Встроенная память", "Onboard memory")} icon="info">
          <div class="body-s">
            {tr("Всё, что вы настраиваете, записывается в память самой мыши и работает без браузера, Oscar Editor и драйверов на любом компьютере. Запись идёт так же, как у Oscar: стирание, запись с проверкой каждого слова и код A4A4 в самом конце.", "Everything you configure is written to the mouse's own memory and works without the browser, Oscar Editor or drivers on any computer. Writing works like Oscar: erase, write with every word verified, and the A4A4 code last.")}
          </div>
        </Card>
      </div>
    </div>
  );
}

function DiagCard() {
  const [text, setText] = useState(diagText());
  const tail = text.split("\n").slice(-60).join("\n");
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = `x7-journal-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <Card title={tr("Журнал", "Journal")} icon="receipt_long">
      <div class="body-s muted">{tr("Обмен с мышью, ошибки и закрытие страницы — хранится в браузере и переживает закрытие вкладки. Пригодится, если что-то пошло не так.", "Mouse USB traffic, errors, and page lifecycle — stored in browser for troubleshooting.")}</div>
      <pre class="journal">{tail || tr("Пусто", "Empty")}</pre>
      <div class="row" style={{ flexWrap: "wrap" }}>
        <button class="btn tonal" onClick={() => setText(diagText())}><Icon name="refresh" />{tr("Обновить", "Refresh")}</button>
        <button class="btn outlined" onClick={() => { void navigator.clipboard.writeText(text); say(tr("Журнал скопирован", "Journal copied"), "ok"); }}><Icon name="content_copy" />{tr("Копировать", "Copy")}</button>
        <button class="btn outlined" onClick={download}><Icon name="download" />{tr("Скачать", "Download")}</button>
        <button class="btn text" onClick={() => { clearDiag(); setText(""); }}>{tr("Очистить", "Clear")}</button>
      </div>
    </Card>
  );
}

/** Проверка: что мышь на самом деле присылает (кнопки мыши и сочетания клавиш). */
function PressTester() {
  const [log, setLog] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const push = (t: string) => setLog((l) => [t, ...l].slice(0, 6));
  useEffect(() => {
    if (!over) return;
    const k = (e: KeyboardEvent) => {
      if (e.repeat || ["Meta", "Control", "Alt", "Shift"].includes(e.key)) return;
      const mod = (e.ctrlKey ? MOD.ctrl : 0) | (e.shiftKey ? MOD.shift : 0) | (e.altKey ? MOD.alt : 0) | (e.metaKey ? MOD.cmd : 0);
      const key = codeToHid(e.code);
      push(`${tr("Клавиши", "Keys")}: ${modSymbols(mod)}${key !== undefined ? keySymbol(key) : e.key}`);
      e.preventDefault();
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [over]);
  const names = [tr("левая", "left"), tr("средняя", "middle"), tr("правая", "right"), tr("назад (4)", "back (4)"), tr("вперёд (5)", "forward (5)")];
  return (
    <div class="tester" onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}
      onMouseDown={(e) => { e.preventDefault(); push(`${tr("Кнопка мыши", "Mouse button")}: ${names[e.button] ?? e.button + 1}`); }}
      onContextMenu={(e) => e.preventDefault()}
      onWheel={(e) => push(e.deltaX ? `${tr("Колесо вбок", "Wheel tilt")} ${e.deltaX > 0 ? "→" : "←"}` : `${tr("Колесо", "Wheel")} ${e.deltaY > 0 ? tr("вниз", "down") : tr("вверх", "up")}`)}
      data-tip={tr("Проверка того, что записано в мышь: наведите сюда и нажимайте кнопки", "Test what the mouse sends: hover here and press buttons")}>
      <div class="row"><Icon name="ads_click" /><span class="label-l grow">{tr("Проверка нажатий", "Press tester")}</span>
        {log.length > 0 && <button class="btn text small" onMouseDown={(e) => e.stopPropagation()} onClick={() => setLog([])}>{tr("Очистить", "Clear")}</button>}</div>
      {log.length ? log.map((l, i) => <div key={i} class={`body-s mono ${i ? "muted" : ""}`}>{l}</div>)
        : <div class="body-s muted">{tr("Наведите сюда и нажимайте кнопки мыши — тут появится, что она присылает. Медиаклавиши и кнопку DPI браузер не видит.", "Hover here and press mouse buttons to see what it sends. Media keys and the DPI button aren't visible to the browser.")}</div>}
    </div>
  );
}
