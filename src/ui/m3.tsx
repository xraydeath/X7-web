import { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";

export const Icon = ({ name, fill, sm, class: c = "" }: { name: string; fill?: boolean; sm?: boolean; class?: string }) => (
  <span class={`icon ${fill ? "fill" : ""} ${sm ? "sm" : ""} ${c}`} aria-hidden="true">{name}</span>
);

export function Switch({ on, onChange, label, sub, tip }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string; tip?: string }) {
  return (
    <div class="switch-row" onClick={() => onChange(!on)} data-tip={tip}>
      <div class="grow">
        <div class="label-l">{label}</div>
        {sub && <div class="body-s muted">{sub}</div>}
      </div>
      <button type="button" class="switch" role="switch" aria-checked={on} aria-label={label} />
    </div>
  );
}

/** Слайдер M3. onCommit — когда пользователь отпустил ползунок. */
export function Slider({ value, min, max, step = 1, onInput, onScrub, color, label, suffix = "" }: {
  value: number; min: number; max: number; step?: number; onInput: (v: number) => void;
  onScrub?: (active: boolean) => void; color?: string; label?: string; suffix?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  const input = (
    <input
      class="slider" type="range" min={min} max={max} step={step} value={value}
      style={{ "--pct": `${pct}%`, ...(color ? { "--c": color } : {}) }}
      onInput={(e) => onInput(Number((e.target as HTMLInputElement).value))}
      onPointerDown={() => onScrub?.(true)}
      onPointerUp={() => onScrub?.(false)}
      onPointerCancel={() => onScrub?.(false)}
    />
  );
  if (!label) return input;
  return (
    <div class="slider-row">
      <span class="label-l">{label}</span>
      {input}
      <span class="label-m muted" style={{ textAlign: "right" }}>{value}{suffix}</span>
    </div>
  );
}

/** Connected button group (M3 Expressive) — выбор одного из нескольких. */
export function Segmented<T extends string | number | boolean>({ value, options, onChange, small }: {
  value: T; options: { value: T; label: string; icon?: string; tip?: string }[]; onChange: (v: T) => void; small?: boolean;
}) {
  return (
    <div class={`button-group ${small ? "small" : ""}`} role="radiogroup">
      {options.map((o) => (
        <button key={String(o.value)} class="state" aria-pressed={o.value === value} data-tip={o.tip} onClick={() => onChange(o.value)}>
          {o.value === value ? <Icon name="check" /> : o.icon ? <Icon name={o.icon} /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const Chip = ({ selected, onClick, icon, children, title }: {
  selected?: boolean; onClick?: () => void; icon?: string; children: ComponentChildren; title?: string;
}) => (
  <button class={`chip ${selected ? "selected" : ""}`} aria-pressed={!!selected} onClick={onClick} title={title}>
    {selected ? <Icon name="check" /> : icon ? <Icon name={icon} /> : null}
    {children}
  </button>
);

export const Card = ({ title, icon, extra, children, kind = "outlined" }: {
  title?: string; icon?: string; extra?: ComponentChildren; children: ComponentChildren; kind?: "filled" | "elevated" | "outlined";
}) => (
  <section class={`card ${kind}`}>
    {(title || extra) && (
      <div class="card-head">
        {icon && <Icon name={icon} />}
        <div class="title-m grow">{title}</div>
        {extra}
      </div>
    )}
    {children}
  </section>
);

/** Время для анимаций подсветки (обновляется только когда нужно). */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    let id = 0;
    let last = 0;
    const tick = (t: number) => {
      if (t - last > 33) { setNow(t); last = t; }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [active]);
  return now;
}

export const rgb = (c: [number, number, number]) => `rgb(${c[0]} ${c[1]} ${c[2]})`;
export const toHex = (c: [number, number, number]) => "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("");
export const fromHex = (h: string): [number, number, number] | undefined => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return undefined;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
