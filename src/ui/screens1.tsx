import { useState } from "preact/hooks";
import {
  device, draft, saved, edit, scrubbing, liveLevel, liveSetLevel, image, allModesEqual,
  browserProfiles, activeBrowserProfileId, saveBrowserProfile, updateBrowserProfile, loadBrowserProfile, deleteBrowserProfile,
} from "../store";
import { Config, layout, macroCapacity, macroWords, usedMacros } from "../core/x7";
import { DPI_LEVELS_MAX, DPI_MAX, DPI_MIN } from "../core/dpi";
import { Card, Chip, Icon, Segmented, Slider } from "./m3";
import { MouseArt } from "./MouseArt";
import { lang, tr } from "../core/i18n";

export type Tab = "home" | "buttons" | "dpi" | "macros" | "device";

const rateOf = (ms: number) => Math.round(1000 / (ms || 8));

// ---------- Обзор ----------

export function Home({ go }: { go: (t: Tab) => void }) {
  const c = draft.value!;
  const g = device.value!;
  const L = layout(image.value!);
  const free = macroCapacity(L);
  const lvl = c.dpi.values;
  const live = liveLevel.value;
  const row = (t: Tab, icon: string, title: string, value: string) => (
    <button class="list-item state" onClick={() => go(t)}>
      <span class="lead"><Icon name={icon} /></span>
      <span class="grow"><span class="headline">{title}</span><span class="supporting">{value}</span></span>
      <Icon name="chevron_right" class="muted" />
    </button>
  );
  return (
    <div class="column">
      <section class="stage" style={{ position: "relative", top: 0, height: "auto", minHeight: 0, padding: "28px 0 28px", alignItems: "center" }}>
        <MouseArt width={250} />
      </section>
      <dl class="stats" style={{ margin: 0 }}>
        <div class="stat"><dt>{tr("Сейчас", "Current")}</dt><dd>{live !== null && lvl[live] ? lvl[live] : "—"} <span class="body-s muted">DPI</span></dd></div>
        <div class="stat"><dt>{tr("Частота", "Rate")}</dt><dd>{rateOf(c.reportMs)} <span class="body-s muted">{tr("Гц", "Hz")}</span></dd></div>
      </dl>
      <section class="list">
        {row("buttons", "touch_app", tr("Кнопки", "Buttons"), tr(`Назначения, команды, режим Scroll Lock${allModesEqual(c) ? "" : " (настроен отдельно)"}`, `Bindings, commands, Scroll Lock mode${allModesEqual(c) ? "" : " (set separately)"}`))}
        {row("dpi", "speed", "DPI", tr(`${lvl.length} ур. · ${lvl[c.dpi.def] ?? "—"} по умолчанию`, `${lvl.length} levels · ${lvl[c.dpi.def] ?? "—"} default`))}
        {row("macros", "keyboard", tr("Макросы", "Macros"), tr(`${c.macros.length} на сайте · ${usedMacros(c).length} в мыши · ${macroWords(c)}/${free} слов`, `${c.macros.length} in browser · ${usedMacros(c).length} on mouse · ${macroWords(c)}/${free} words`))}
        {row("device", "settings", tr("Мышь", "Mouse"), tr(`${g.name} · PID 0x${g.pid.toString(16)} · бэкап`, `${g.name} · PID 0x${g.pid.toString(16)} · backup`))}
      </section>
      <BrowserProfilesCard />
    </div>
  );
}

function BrowserProfilesCard() {
  const list = browserProfiles.value;
  const activeId = activeBrowserProfileId.value;
  const active = list.find((x) => x.id === activeId);
  return (
    <Card title={tr("Профили в браузере", "Browser profiles")} icon="bookmarks" extra={
      <div class="row">
        {active && (
          <button class="btn outlined small" onClick={() => updateBrowserProfile(active.id)} title={tr("Перезаписать выбранный профиль текущими настройками", "Overwrite selected profile with current settings")}>
            <Icon name="sync" />{tr("Обновить", "Update")}
          </button>
        )}
        <button class="btn tonal small" onClick={() => saveBrowserProfile()} title={tr("Сохранить текущие настройки как новый профиль в браузере", "Save current settings as a new browser profile")}>
          <Icon name="add" />{tr("Сохранить новый", "Save new")}
        </button>
      </div>
    }>
      {!list.length ? (
        <div class="body-s muted">{tr("Сохранённых профилей пока нет. Нажмите «Сохранить новый», чтобы запомнить текущие настройки в браузере и быстро переключаться между ними.", "No saved profiles yet. Click “Save new” to store your current settings in the browser and switch between them.")}</div>
      ) : (
        <>
          <div class="list">
            {list.map((bp) => {
              const on = bp.id === activeId;
              const v = bp.cfg.dpi.values;
              const sub = `${v[bp.cfg.dpi.def] ?? v[0] ?? "—"} DPI · ${v.length} ${tr("ур.", "levels")} · ${rateOf(bp.cfg.reportMs)} ${tr("Гц", "Hz")}`;
              return (
                <div key={bp.id} class={`list-item state ${on ? "on" : ""}`} onClick={() => loadBrowserProfile(bp.id)}>
                  <span class="lead"><Icon name={on ? "bookmark_added" : "bookmark"} fill={on} /></span>
                  <span class="grow">
                    <span class="headline">{bp.name}</span>
                    <span class="supporting">{sub}</span>
                  </span>
                  <button class="icon-btn state" title={tr("Удалить профиль из браузера", "Delete profile from browser")} onClick={(e) => {
                    e.stopPropagation();
                    deleteBrowserProfile(bp.id);
                  }}><Icon name="delete" /></button>
                </div>
              );
            })}
          </div>
          <div class="body-s muted">{tr("Нажмите на профиль, чтобы загрузить его в редактор. Для записи в мышь нажмите «Записать» (⌘S).", "Click a profile to load it into the editor. Click “Write” (⌘S) to flash it to the mouse.")}</div>
        </>
      )}
    </Card>
  );
}

// ---------- DPI ----------

const LEVEL_COLORS = ["#4f8cff", "#3ecf6e", "#ffa23e", "#ff5c8a", "#b07cff", "#2fd3d3"];
const PRESETS = [400, 800, 1200, 1600, 2400, 3200];
const clampDpi = (v: number) => Math.max(DPI_MIN, Math.min(DPI_MAX, Math.round(v / 50) * 50));

export function Dpi() {
  const c = draft.value!;
  const d = c.dpi;
  const n = d.values.length;
  const live = liveLevel.value;
  const [sel, setSelRaw] = useState(Math.min(live ?? d.def, n - 1));
  const s = Math.min(sel, n - 1);
  const selDpi = d.values[s] ?? 0;
  /** Уровень уже записан в мышь таким же — его можно включить на мыши сразу. */
  const inMouse = (i: number) => saved.value?.dpi.values[i] === d.values[i];
  const setSel = (i: number) => { setSelRaw(i); if (inMouse(i) && live !== i) void liveSetLevel(i); };

  const setDpi = (i: number, v: number) => edit((x) => { x.dpi.values[i] = clampDpi(v); });
  const reorder = (order: number[], x: Config) => {
    x.dpi.values = order.map((i) => x.dpi.values[i]);
    x.dpi.raw = order.map((i) => x.dpi.raw[i] ?? -1);
    x.dpi.def = Math.max(0, order.indexOf(x.dpi.def));
  };
  const add = () => edit((x) => {
    if (x.dpi.values.length >= DPI_LEVELS_MAX) return;
    x.dpi.values.push(Math.min(DPI_MAX, (x.dpi.values[x.dpi.values.length - 1] ?? 800) + 400));
    setSelRaw(x.dpi.values.length - 1);
  });
  const remove = (i: number) => edit((x) => {
    if (x.dpi.values.length < 2) return;
    reorder(x.dpi.values.map((_, k) => k).filter((k) => k !== i), x);
    setSelRaw(Math.max(0, i - 1));
  });
  const sortAsc = () => edit((x) => {
    const order = x.dpi.values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v).map((q) => q.i);
    reorder(order, x);
    setSelRaw(order.indexOf(s));
  });
  const sorted = d.values.every((v, k, a) => k === 0 || a[k - 1] <= v);

  return (
    <div class="split">
      <div class="panel">
        <Card title={tr("Уровни DPI", "DPI levels")} icon="speed"
          extra={<><span class="badge" data-tip={tr("Мышь хранит до шести уровней DPI", "Mouse stores up to 6 DPI levels")}>{tr(`${n} из ${DPI_LEVELS_MAX}`, `${n} of ${DPI_LEVELS_MAX}`)}</span><button class="icon-btn" title={tr("Расставить уровни по возрастанию — кнопка DPI будет переключать от меньшего к большему", "Sort ascending — the DPI button will cycle from lowest to highest")} disabled={sorted || n < 2} onClick={sortAsc}><Icon name="sort" /></button></>}>
          <div class="list dpi-list">
            {d.values.map((v, i) => {
              const on = s === i;
              const isDef = d.def === i, isLive = live === i;
              return (
                <div key={i} class={`list-item dpi-level ${on ? "on" : "state"}`} onClick={() => setSel(i)}>
                  <div class="row" style={{ gap: 16 }}>
                    <span class="dpi-dot" data-tip={tr(`Уровень ${i + 1}: кнопка DPI включает уровни по порядку`, `Level ${i + 1}: the DPI button cycles levels in order`)} style={{ background: LEVEL_COLORS[i] }}>{i + 1}</span>
                    <span class="grow">
                      <span class="dpi-value">{v.toLocaleString(lang.value)}<small> DPI</small></span>
                      <span class="supporting">{[isDef ? tr("По умолчанию", "Default") : tr(`Уровень ${i + 1}`, `Level ${i + 1}`), isLive ? tr("сейчас в мыши", "on the mouse now") : ""].filter(Boolean).join(" · ")}</span>
                    </span>
                    {isLive && <Icon name="my_location" class="dpi-tag" />}
                    {isDef && <Icon name="star" fill class="dpi-tag" />}
                    <Icon name={on ? "expand_less" : "expand_more"} class="muted" />
                  </div>
                  {on && (
                    <div class="dpi-editor" onClick={(e) => e.stopPropagation()}>
                      <div class="dpi-stepper">
                        <button class="icon-btn state" title={tr("Уменьшить на 50", "Decrease by 50")} disabled={v <= DPI_MIN} onClick={() => setDpi(i, v - 50)}><Icon name="remove" /></button>
                        <input class="mono" type="number" min={DPI_MIN} max={DPI_MAX} step={50} value={v}
                          onChange={(e) => setDpi(i, Number((e.target as HTMLInputElement).value))}
                          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
                        <button class="icon-btn state" title={tr("Увеличить на 50", "Increase by 50")} disabled={v >= DPI_MAX} onClick={() => setDpi(i, v + 50)}><Icon name="add" /></button>
                      </div>
                      <Slider min={DPI_MIN} max={DPI_MAX} step={50} value={v} color={LEVEL_COLORS[i]}
                        onScrub={(a) => (scrubbing.value = a)} onInput={(nv) => setDpi(i, nv)} />
                      <div class="button-group small presets">
                        {PRESETS.map((p) => (
                          <button key={p} class="state" aria-pressed={v === p} onClick={() => setDpi(i, p)}>{p}</button>
                        ))}
                      </div>
                      <div class="row" style={{ flexWrap: "wrap" }}>
                        <Chip icon="star" title={tr("С этого уровня мышь начинает работу после подключения", "Default DPI after power-on")} selected={isDef} onClick={() => edit((x) => { x.dpi.def = i; })}>{tr("По умолчанию", "Default")}</Chip>
                        <span class="grow" style={{ flex: 1 }} />
                        <button class="icon-btn state error-text" title={tr("Убрать уровень", "Remove level")} disabled={n < 2} onClick={() => remove(i)}><Icon name="delete" /></button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <button class="btn tonal" disabled={n >= DPI_LEVELS_MAX} onClick={add}><Icon name="add" />{tr("Добавить уровень", "Add level")}</button>
          <div class="hint-row" style={{ padding: 0 }}><Icon name="info" />{tr("Кнопка DPI (6) перебирает уровни сверху вниз. Сенсор принимает значения шагами, поэтому записывается ближайшее возможное.", "The DPI button (6) cycles levels from top to bottom. The sensor takes values in steps, so the nearest possible value is written.")}</div>
        </Card>

        <Card title={tr("Частота опроса", "Polling rate")} icon="monitoring">
          <Segmented value={c.reportMs} onChange={(v) => edit((x) => { x.reportMs = v; })}
            options={[8, 4, 2, 1].map((ms) => { const hz = rateOf(ms); return { value: ms, label: String(hz), tip: tr(`Мышь сообщает о движении ${hz} раз в секунду (каждые ${ms} мс)`, `Reports movement ${hz} times/sec (every ${ms} ms)`) }; })} />
          <div class="body-s muted">{tr("В герцах. Применяется после записи в мышь.", "In Hz. Applied after writing to the mouse.")}</div>
        </Card>
      </div>

      <div class="stage" style={{ padding: 24 }}>
        <div style={{ textAlign: "center" }}>
          <div class="display-l">{selDpi.toLocaleString(lang.value)}</div>
          <div class="label-l muted">{tr(`DPI · уровень ${s + 1} из ${n}`, `DPI · level ${s + 1} of ${n}`)}
            {d.def === s && <> · <Icon name="star" sm fill /></>}
          </div>
        </div>
        <DpiScale c={c} sel={s} setSel={setSelRaw} setDpi={setDpi} live={live} />
        <div style={{ flex: 1, display: "grid", placeItems: "center", minHeight: 0 }}>
          <MouseArt width={190} />
        </div>
        <div class="hint-row" style={{ justifyContent: "center" }}><Icon name="visibility" />{inMouse(s)
          ? tr("Выбранный уровень сразу включается на мыши — попробуйте, как ощущается.", "The selected level is switched on the mouse right away so you can feel it.")
          : tr("Этот уровень ещё не записан — на мыши он появится после «Записать».", "This level is not written yet — it reaches the mouse after “Write”.")}</div>
      </div>
    </div>
  );
}

/**
 * Шкала уровней DPI — слайдер M3 Expressive, как в GayClub102: трек со скруглёнными концами, активная часть
 * до выбранного уровня, ручки-штрихи, пузырь значения над выбранной, точки-остановки на тысячах.
 * Ручки можно тянуть и двигать стрелками (±50, с Shift ±500). Отметка — уровень, на котором мышь сейчас.
 */
function DpiScale({ c, sel, setSel, setDpi, live }: {
  c: Config; sel: number; setSel: (i: number) => void; setDpi: (i: number, v: number) => void; live: number | null;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const span = DPI_MAX - DPI_MIN;
  const f = (v: number) => Math.max(0, Math.min(1, (v - DPI_MIN) / span));
  const x = (v: number) => `${f(v) * 100}%`;
  const vals = c.dpi.values;
  const start = (i: number) => (e: PointerEvent) => {
    const track = (e.currentTarget as HTMLElement).closest(".dpi-scale")!.querySelector(".ds-track") as HTMLElement;
    e.preventDefault();
    (e.currentTarget as HTMLElement).focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    setSel(i); setDrag(i);
    scrubbing.value = true;
    const move = (ev: PointerEvent) => {
      const r = track.getBoundingClientRect();
      setDpi(i, DPI_MIN + Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * span);
    };
    const up = () => {
      scrubbing.value = false; setDrag(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const key = (i: number) => (e: KeyboardEvent) => {
    const step = e.shiftKey ? 500 : 50;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); setDpi(i, vals[i] + step); }
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); setDpi(i, vals[i] - step); }
  };
  const selV = vals[sel] ?? DPI_MIN;
  const liveV = live !== null ? vals[live] : undefined;
  return (
    <div class="dpi-scale">
      <div class="ds-track">
        <div class="ds-active" style={{ width: x(selV), background: LEVEL_COLORS[sel] }} />
        {[1000, 2000, 3000].map((t) => (
          <span key={t} class={`ds-stop ${t <= selV ? "on" : ""}`} style={{ left: x(t) }} />
        ))}
        {liveV && <span class="ds-live" style={{ left: x(liveV) }} data-tip={tr(`Сейчас в мыши: уровень ${live! + 1}, ${liveV} DPI`, `On the mouse now: level ${live! + 1}, ${liveV} DPI`)} />}
      </div>
      {vals.map((v, i) => {
        const on = sel === i;
        return (
          <button key={i} class={`ds-handle ${on ? "on" : ""} ${drag === i ? "drag" : ""}`} style={{ left: x(v), "--c": LEVEL_COLORS[i], zIndex: on ? 3 : 2 }}
            role="slider" aria-valuemin={DPI_MIN} aria-valuemax={DPI_MAX} aria-valuenow={v} aria-label={tr(`Уровень ${i + 1}`, `Level ${i + 1}`)}
            onPointerDown={start(i) as never} onKeyDown={key(i) as never} onFocus={() => setSel(i)}
            data-tip={on ? undefined : tr(`Уровень ${i + 1}: ${v} DPI`, `Level ${i + 1}: ${v} DPI`)}>
            <span class="ds-bar" />
            {on && <span class="ds-label bubble">{c.dpi.def === i ? "★ " : ""}{v}</span>}
          </button>
        );
      })}
      <div class="ds-ticks">
        {[100, 800, 1600, 2400, 3200].map((t) => (
          <span key={t} style={{ left: x(t) }}>{t >= 1000 ? `${t / 1000}K` : t}</span>
        ))}
      </div>
    </div>
  );
}
