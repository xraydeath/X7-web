import { useEffect, useRef, useState } from "preact/hooks";
import { toast } from "../store";
import { Icon } from "./m3";
import { tr } from "../core/i18n";

type Toast = NonNullable<typeof toast.value>;

const ICON = { ok: "check_circle", error: "error", info: "info" } as const;

/**
 * Уведомление (M3 snackbar, expressive): значок по смыслу, пружинное появление, полоска времени.
 * Пока на нём курсор — не исчезает. Уходит плавно, а не пропадает.
 */
export function Snackbar() {
  const [shown, setShown] = useState<Toast | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const left = useRef(0);
  const started = useRef(0);
  const timer = useRef(0);
  const current = useRef<number | null>(null); // id показанного — для таймеров, которые видят старое состояние
  const t = toast.value;

  const duration = (x: Toast) => Math.min(12000, 4000 + x.text.length * 40);

  const close = () => {
    clearTimeout(timer.current);
    setLeaving(true);
    const id = current.current;
    window.setTimeout(() => {
      if (current.current !== id) return; // за это время пришло новое
      current.current = null;
      setShown(null); setLeaving(false);
      if (toast.value?.id === id) toast.value = null;
    }, 220);
  };

  // новое уведомление сменяет старое
  useEffect(() => {
    if (!t) { if (shown) close(); return; }
    if (shown?.id === t.id) return;
    clearTimeout(timer.current);
    setLeaving(false); setPaused(false);
    setShown(t);
    current.current = t.id;
    left.current = duration(t);
    started.current = performance.now();
    timer.current = window.setTimeout(close, left.current);
  }, [t?.id]);

  const pause = () => {
    if (!shown || paused) return;
    clearTimeout(timer.current);
    left.current -= performance.now() - started.current;
    setPaused(true);
  };
  const resume = () => {
    if (!shown || !paused) return;
    started.current = performance.now();
    timer.current = window.setTimeout(close, Math.max(800, left.current));
    setPaused(false);
  };

  if (!shown) return null;
  const tone = shown.tone ?? "info";
  return (
    <div key={shown.id} class={`snackbar tone-${tone} ${leaving ? "leaving" : ""} ${paused ? "paused" : ""}`}
      role={tone === "error" ? "alert" : "status"} onMouseEnter={pause} onMouseLeave={resume}
      style={{ "--dur": `${duration(shown)}ms` }}>
      <span class="snack-icon"><Icon name={ICON[tone]} fill /></span>
      <span class="snack-text">{shown.text}</span>
      <button class="icon-btn state" onClick={close} aria-label={tr("Закрыть", "Close")}><Icon name="close" /></button>
      <span class="snack-timer" />
    </div>
  );
}
