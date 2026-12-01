import { useEffect, useRef, useState } from "preact/hooks";

/**
 * Подсказки M3 (plain tooltip): у любого элемента с title или data-tip через полсекунды после наведения.
 * title переносим в data-tip, чтобы не всплывала ещё и системная подсказка браузера.
 */
export function Tooltips() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  const timer = useRef(0);
  const cur = useRef<Element | null>(null);

  useEffect(() => {
    const hide = () => { clearTimeout(timer.current); cur.current = null; setTip(null); };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = (e.target as Element | null)?.closest?.("[data-tip],[title]");
      if (!el || el === cur.current) return;
      if (el instanceof SVGElement && el.tagName === "svg") return;
      const t = el.getAttribute("title");
      if (t) {
        el.setAttribute("data-tip", t);
        el.removeAttribute("title");
        if (!el.getAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", t);
      }
      const text = el.getAttribute("data-tip");
      hide();
      if (!text) return;
      cur.current = el;
      timer.current = window.setTimeout(() => {
        if (cur.current !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const below = r.top < 72;
        setDx(0);
        setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below });
      }, 450);
    };
    const out = (e: PointerEvent) => {
      const to = e.relatedTarget as Node | null;
      if (cur.current && to && cur.current.contains(to)) return;
      if (cur.current && (e.target as Element)?.closest?.("[data-tip]") === cur.current) hide();
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointerdown", hide, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, []);

  // держим подсказку в пределах окна
  const ref = useRef<HTMLDivElement>(null);
  const [dx, setDx] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || !tip) return;
    const r = el.getBoundingClientRect();
    if (dx === 0) setDx(r.left < 8 ? 8 - r.left : r.right > innerWidth - 8 ? innerWidth - 8 - r.right : 0);
  }, [tip?.text, tip?.x, tip?.y]);

  if (!tip) return null;
  return (
    <div ref={ref} class={`tooltip ${tip.below ? "below" : ""}`} role="tooltip"
      style={{ left: tip.x + dx, top: tip.y }}>{tip.text}</div>
  );
}
