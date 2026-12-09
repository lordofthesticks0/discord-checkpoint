import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Slide 2 (MESSAGES SENT): 3D dark-filled cyan wireframe sculpture
 * matching Screenshot 7: floating circular speech bubble above a curved
 * segmented 3D cylinder/tower rotating gently in space.
 */
export const MessageSculpture3D: React.FC = () => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const width = 340;
    const height = 380;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    camera.position.set(0, 0.12, 8.4);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    const group = new THREE.Group();
    scene.add(group);

    const darkFillMat = new THREE.MeshBasicMaterial({
      color: 0x051c22,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x45f2ff,
      transparent: true,
      opacity: 0.92,
    });

    // Lower segmented curved tower / message stack (4 stacked curved blocks)
    const stackGroup = new THREE.Group();
    stackGroup.position.set(0.08, -0.52, 0);
    const segCount = 4;
    const segH = 0.48;
    const segGap = 0.025;
    for (let i = 0; i < segCount; i++) {
      // Curved D-shaped prism matching Screenshot 7
      const shape = new THREE.Shape();
      shape.moveTo(-0.55, -0.58);
      shape.lineTo(0.55, -0.58);
      shape.lineTo(0.55, 0.58);
      shape.lineTo(-0.55, 0.58);
      shape.quadraticCurveTo(-0.88, 0, -0.55, -0.58);

      const geom = new THREE.ExtrudeGeometry(shape, {
        depth: segH,
        bevelEnabled: false,
        curveSegments: 14,
      });
      geom.rotateX(Math.PI / 2);
      geom.center();

      const mesh = new THREE.Mesh(geom, darkFillMat);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom, 18), wireMat);
      const wrap = new THREE.Group();
      wrap.add(mesh);
      wrap.add(edges);
      wrap.position.y = (i - (segCount - 1) / 2) * (segH + segGap);
      // Slight gentle curve along the column
      const bow = Math.sin((i / (segCount - 1)) * Math.PI) * 0.08;
      wrap.position.x = -bow;
      stackGroup.add(wrap);
    }
    group.add(stackGroup);

    // Floating circular speech bubble hovering above the tower (like Screenshot 7)
    const bubbleShape = new THREE.Shape();
    bubbleShape.absarc(0, 0, 0.54, 0, Math.PI * 2, false);
    // Little chat tail at bottom-right
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0.22, -0.45);
    tailShape.lineTo(0.58, -0.66);
    tailShape.lineTo(0.47, -0.26);
    tailShape.closePath();

    const bubbleGroup = new THREE.Group();
    bubbleGroup.position.set(-0.22, 1.15, 0.15);

    const bGeom = new THREE.ExtrudeGeometry(bubbleShape, { depth: 0.14, bevelEnabled: false, curveSegments: 32 });
    bGeom.center();
    bubbleGroup.add(new THREE.Mesh(bGeom, darkFillMat));
    bubbleGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(bGeom, 24), wireMat));

    const tGeom = new THREE.ExtrudeGeometry(tailShape, { depth: 0.12, bevelEnabled: false });
    tGeom.translate(0, 0, -0.06);
    bubbleGroup.add(new THREE.Mesh(tGeom, darkFillMat));
    bubbleGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(tGeom, 20), wireMat));

    group.add(bubbleGroup);

    let raf = 0;
    const start = performance.now();
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const t = (now - start) * 0.001;
      stackGroup.rotation.y = Math.sin(t * 0.55) * 0.38 - 0.18;
      stackGroup.rotation.x = 0.06;
      bubbleGroup.position.y = 1.16 + Math.sin(t * 1.4) * 0.08;
      bubbleGroup.rotation.y = Math.sin(t * 0.7) * 0.25 - 0.12;
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={hostRef} className="sculpture-3d" aria-hidden="true" />;
};

interface EmojiCube3DProps {
  emojiUrl: string;
  fallbackChar: string;
}

/**
 * Slide 6 (EMOJI USED): Interactive Three.js 3D rotating cube with all 6 faces
 * textured with the selected Twemoji SVG on pure black + crisp electric-cyan wireframe edges,
 * matching Screenshot 2. Supports pointer drag-to-spin!
 */
export const EmojiCube3D: React.FC<EmojiCube3DProps> = ({ emojiUrl, fallbackChar }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const materialRef = useRef<THREE.MeshBasicMaterial | null>(null);

  // Build crisp 512x512 canvas texture from local SVG (zero CORS issues!)
  const updateTexture = (url: string, char: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    const paintBg = () => {
      ctx.fillStyle = '#02090b';
      ctx.fillRect(0, 0, 512, 512);
    };

    const applyCanvas = () => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      if (materialRef.current) {
        if (materialRef.current.map) materialRef.current.map.dispose();
        materialRef.current.map = tex;
        materialRef.current.needsUpdate = true;
      }
    };

    paintBg();
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      paintBg();
      // Fill almost the entire face just like Screenshot 2's oversized crying emoji cube!
      const pad = 26;
      ctx.drawImage(img, pad, pad, 512 - pad * 2, 512 - pad * 2);
      applyCanvas();
    };
    img.onerror = () => {
      paintBg();
      ctx.font = '380px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(char, 256, 272);
      applyCanvas();
    };
    img.src = url;
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const size = 360;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0, 5.95);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(size, size, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    const geom = new THREE.BoxGeometry(2.15, 2.15, 2.15);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    materialRef.current = mat;

    const cube = new THREE.Mesh(geom, mat);
    // Crisp cyan wireframe border edges matching Screenshot 2
    const edgeGeom = new THREE.EdgesGeometry(geom);
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x45f2ff });
    const edges = new THREE.LineSegments(edgeGeom, edgeMat);
    cube.add(edges);

    // Initial tilted pose matching Screenshot 2
    cube.rotation.set(0.42, 0.52, -0.18);
    scene.add(cube);

    updateTexture(emojiUrl, fallbackChar);

    let dragging = false;
    let prevX = 0;
    let prevY = 0;
    // Angular velocity in radians/second for silky frame-rate-independent motion
    let velX = 0.28;
    let velY = 0.54;
    let lastTime = performance.now();

    const onDown = (e: PointerEvent) => {
      dragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
      dom.style.cursor = 'grabbing';
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;
      const rotY = dx * 0.011;
      const rotX = dy * 0.011;
      cube.rotation.y += rotY;
      cube.rotation.x += rotX;
      velY = rotY * 45;
      velX = rotX * 45;
    };
    const onUp = () => {
      dragging = false;
      dom.style.cursor = 'grab';
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('pointermove', onMove);
    dom.addEventListener('pointerup', onUp);
    dom.addEventListener('pointercancel', onUp);

    let raf = 0;
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      if (!dragging) {
        const damp = 1 - Math.exp(-3.2 * dt);
        velX += (0.28 - velX) * damp;
        velY += (0.54 - velY) * damp;
        cube.rotation.x += velX * dt;
        cube.rotation.y += velY * dt;
      }
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointermove', onMove);
      dom.removeEventListener('pointerup', onUp);
      dom.removeEventListener('pointercancel', onUp);
      geom.dispose();
      edgeGeom.dispose();
      edgeMat.dispose();
      if (mat.map) mat.map.dispose();
      mat.dispose();
      renderer.dispose();
      if (dom.parentNode === host) host.removeChild(dom);
    };
  }, []);

  useEffect(() => {
    updateTexture(emojiUrl, fallbackChar);
  }, [emojiUrl, fallbackChar]);

  return (
    <div
      ref={hostRef}
      className="emoji-cube-host"
      title="Drag to spin"
    />
  );
};
