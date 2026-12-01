import { tr } from "../core/i18n";

// ---------- Фото мыши (public/x7/x710bk.webp: вырезано из фото товара, фон убран) ----------
// Координаты — в пикселях фото 522×946.
const PHOTO_W = 522, PHOTO_H = 946;
const PK = 520 / PHOTO_H;                       // фото вписано в viewBox по высоте 520
const PX = 150 - (PHOTO_W * PK) / 2;            // и отцентрировано на x = 150
const photoUrl = `${import.meta.env.BASE_URL}x7/x710bk.webp`;

/** Точки кнопок на фото (номера как в Oscar Editor). */
const PHOTO_MARKERS: Record<number, { x: number; y: number }> = {
  0: { x: 110, y: 170 },   // 1 левая
  1: { x: 400, y: 170 },   // 2 правая
  2: { x: 262, y: 175 },   // 3 колесо
  3: { x: 16, y: 340 },    // 4 передняя боковая
  4: { x: 16, y: 468 },    // 5 задняя боковая
  5: { x: 262, y: 338 },   // 6 DPI
  6: { x: 192, y: 130 },   // 7 «3X»
};
export const MARKERS = Object.keys(PHOTO_MARKERS).map(Number);

/** Точка кнопки i в координатах viewBox (−40 −10 380 560). */
export function markerAt(i: number): { x: number; y: number } {
  const m = PHOTO_MARKERS[i];
  return { x: PX + m.x * PK, y: m.y * PK };
}

export function MouseArt({ width = 260, markers, active, onMarker }: {
  width?: number; markers?: boolean; active?: number | null; onMarker?: (i: number) => void;
}) {
  return (
    <svg viewBox="-40 -10 380 560" width={width} height={(width * 560) / 380} style={{ overflow: "visible", display: "block" }}
      role="img" aria-label={tr("Мышь A4Tech X7 X-710BK", "A4Tech X7 X-710BK mouse")}>
      <defs>
        <filter id="x7-sh" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="22" /></filter>
      </defs>
      {/* тень на столе */}
      <ellipse cx="150" cy="285" rx="128" ry="250" fill="#000" opacity="0.4" filter="url(#x7-sh)" />
      <image href={photoUrl} x={PX} y={0} width={PHOTO_W * PK} height={PHOTO_H * PK} />

      {markers && MARKERS.map((i) => {
        const p = markerAt(i);
        const on = active === i;
        return (
          <g key={i} transform={`translate(${p.x} ${p.y})`} style={{ cursor: "pointer" }} onClick={() => onMarker?.(i)}>
            <circle r="18" fill="transparent" />
            {on && <circle r="17" fill="var(--md-sys-color-primary)" opacity="0.25" />}
            <circle r="10" fill={on ? "var(--md-sys-color-primary)" : "var(--md-sys-color-surface)"} stroke={on ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface)"} stroke-width="2.5" />
            <circle r="3.5" fill={on ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface)"} />
          </g>
        );
      })}
    </svg>
  );
}
