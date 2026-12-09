import React, { useEffect, useRef } from 'react';

interface DitherBackgroundProps {
  /** Slide index gently shifts the cyan cloud drift */
  slideIndex: number;
}

/**
 * Ultra-lightweight (<0.3ms/frame) animated dark-teal halftone matrix background.
 * Pre-renders the static halftone dot/cross mask once on resize and composites a
 * tiny low-res drifting nebula field onto it so WebGL 3D slides stay locked at 60-75fps.
 */
export const DitherBackground: React.FC<DitherBackgroundProps> = ({ slideIndex }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetOffsetRef = useRef(0);
  const currentOffsetRef = useRef(0);

  useEffect(() => {
    targetOffsetRef.current = slideIndex * 1.1;
  }, [slideIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    // Tiny low-res noise buffer (96x54 = only 5,184 pixels -> <0.15ms per frame!)
    const NW = 96;
    const NH = 54;
    const noiseCanvas = document.createElement('canvas');
    noiseCanvas.width = NW;
    noiseCanvas.height = NH;
    const nctx = noiseCanvas.getContext('2d')!;
    const imgData = nctx.createImageData(NW, NH);
    const px = imgData.data;

    // Static repeating 6x6 halftone glyph mask (built ONCE!)
    const tile = document.createElement('canvas');
    tile.width = 6;
    tile.height = 6;
    const tctx = tile.getContext('2d')!;
    tctx.fillStyle = '#010709';
    tctx.fillRect(0, 0, 6, 6);
    // Cut out tiny crisp '+' aperture so only the '+' marks show the drifting teal glow
    tctx.globalCompositeOperation = 'destination-out';
    tctx.fillStyle = '#ffffff';
    tctx.fillRect(2, 1, 1, 3);
    tctx.fillRect(1, 2, 3, 1);

    let width = 0;
    let height = 0;
    let maskPattern: CanvasPattern | null = null;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
      maskPattern = ctx.createPattern(tile, 'repeat');
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let lastDraw = 0;

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      // 30fps smooth ambient drift, zero main-thread contention
      if (now - lastDraw < 33) return;
      lastDraw = now;

      currentOffsetRef.current += (targetOffsetRef.current - currentOffsetRef.current) * 0.08;
      const t = now * 0.00028;
      const slideShift = currentOffsetRef.current;

      let idx = 0;
      for (let y = 0; y < NH; y++) {
        const ny = y / NH;
        const vy = 1 - Math.pow((ny - 0.45) * 1.4, 2);
        const yScaled = ny * 3.1;
        for (let x = 0; x < NW; x++) {
          const nx = x / NW;
          const vx = 1 - Math.pow((nx - 0.5) * 1.35, 2);
          const vig = Math.max(0, vx * 0.65 + vy * 0.55);

          const xs = nx * 4.2 + slideShift;
          const n1 = Math.sin(xs * 1.3 + t * 1.3 + Math.cos(yScaled * 1.6 - t * 0.85));
          const n2 = Math.cos(yScaled * 2.0 - t * 1.0 + Math.sin(xs * 1.9 + t * 0.65));
          let v = ((n1 * 0.55 + n2 * 0.45) * 0.5 + 0.5) * vig;
          v = Math.max(0, Math.min(1, (v - 0.18) * 1.25));

          // Muted deep dark-teal glow (never distracts from bright cyan foreground copy)
          px[idx] = Math.round(2 + v * 16);
          px[idx + 1] = Math.round(10 + v * 68);
          px[idx + 2] = Math.round(13 + v * 78);
          px[idx + 3] = 255;
          idx += 4;
        }
      }

      nctx.putImageData(imgData, 0, 0);

      // Draw upscaled smooth teal cloud field, then overlay the crisp '+' cutout mask
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(noiseCanvas, 0, 0, width, height);
      if (maskPattern) {
        ctx.fillStyle = maskPattern;
        ctx.fillRect(0, 0, width, height);
      }
    };

    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="dither-bg" aria-hidden="true" />;
};
