import React, { useEffect, useState } from 'react';

/**
 * Pixel-exact 4x7 bitmap numeral renderer matching Discord Checkpoint's
 * signature tall cyan pixel numerals (with dropped comma).
 */
const GLYPHS: Record<string, string[]> = {
  '0': [
    '0110',
    '1001',
    '1001',
    '1001',
    '1001',
    '1001',
    '0110',
  ],
  '1': [
    '010',
    '110',
    '010',
    '010',
    '010',
    '010',
    '010',
  ],
  '2': [
    '1110',
    '0001',
    '0001',
    '0110',
    '1000',
    '1000',
    '1111',
  ],
  '3': [
    '1110',
    '0001',
    '0001',
    '0110',
    '0001',
    '0001',
    '1110',
  ],
  '4': [
    '1010',
    '1010',
    '1010',
    '1010',
    '1111',
    '0010',
    '0010',
  ],
  '5': [
    '1111',
    '1000',
    '1000',
    '1110',
    '0001',
    '0001',
    '1110',
  ],
  '6': [
    '0110',
    '1000',
    '1000',
    '1110',
    '1001',
    '1001',
    '0110',
  ],
  '7': [
    '1111',
    '0001',
    '0001',
    '0010',
    '0010',
    '0100',
    '0100',
  ],
  '8': [
    '0110',
    '1001',
    '1001',
    '0110',
    '1001',
    '1001',
    '0110',
  ],
  '9': [
    '0110',
    '1001',
    '1001',
    '0111',
    '0001',
    '0001',
    '1110',
  ],
  ',': [
    '0',
    '0',
    '0',
    '0',
    '0',
    '0',
    '1',
    '1',
  ],
};

interface PixelNumberProps {
  value: number;
  /** Height in CSS pixels (controls scale proportionally) */
  height?: number;
  /** Whether to count up smoothly on mount */
  animate?: boolean;
  className?: string;
}

export const PixelNumber: React.FC<PixelNumberProps> = ({
  value,
  height = 112,
  animate = true,
  className = '',
}) => {
  const [display, setDisplay] = useState(animate ? 0 : value);

  useEffect(() => {
    if (!animate) {
      setDisplay(value);
      return;
    }
    let raf = 0;
    const duration = 680;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Ease out expo
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      setDisplay(Math.round(value * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, animate]);

  const formatted = display.toLocaleString('en-US');
  const chars = formatted.split('');

  // Pixel aspect: slightly taller than wide (1 : 1.28) to match Discord Checkpoint numerals
  const pxW = 10;
  const pxH = 12.8;
  const gap = 1; // 1 pixel-column gap between characters

  const rects: { x: number; y: number; w: number; h: number }[] = [];
  let cursorCol = 0;
  let maxRow = 7;

  for (const ch of chars) {
    const glyph = GLYPHS[ch];
    if (!glyph) continue;
    const cols = glyph[0].length;
    for (let r = 0; r < glyph.length; r++) {
      const row = glyph[r];
      if (r + 1 > maxRow) maxRow = r + 1;
      for (let c = 0; c < cols; c++) {
        if (row[c] === '1') {
          rects.push({
            x: (cursorCol + c) * pxW,
            y: r * pxH,
            w: pxW + 0.35, // tiny overlap eliminates subpixel hairlines
            h: pxH + 0.35,
          });
        }
      }
    }
    cursorCol += cols + gap;
  }

  const totalCols = Math.max(1, cursorCol - gap);
  const viewW = totalCols * pxW;
  const viewH = maxRow * pxH;
  // Normalize height to the 7-row body so commas hang naturally below baseline
  const svgHeight = (height * maxRow) / 7;
  const svgWidth = (svgHeight * viewW) / viewH;

  return (
    <span
      className={`pixel-number-wrap ${className}`}
      aria-label={value.toLocaleString('en-US')}
      style={{ display: 'inline-flex', alignItems: 'flex-start', lineHeight: 1 }}
    >
      <svg
        width={svgWidth}
        height={svgHeight}
        viewBox={`0 0 ${viewW} ${viewH}`}
        fill="#3df0ff"
        shapeRendering="crispEdges"
        style={{
          maxWidth: '100%',
          height: 'auto',
          filter: 'drop-shadow(0 0 18px rgba(61, 240, 255, 0.22))',
        }}
      >
        {rects.map((r, i) => (
          <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} />
        ))}
      </svg>
    </span>
  );
};
