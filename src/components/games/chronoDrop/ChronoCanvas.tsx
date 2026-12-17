import { useEffect, useRef } from 'react';
import type { BetRecord, ChronoDropRisk, ChronoDropRows } from '../../../types';
import { chronoAudio } from './chronoAudio';
import {
  formatChronoMultiplier,
  getChronoMultipliers,
  getChronoSlotColor,
} from './chronoMultipliers';

export interface ChronoDropOutcome {
  hmacHex: string;
  directions: ('L' | 'R')[];
  slotIndex: number;
  goldenRow: number;
  goldenPin: number;
  goldenHit: boolean;
  baseMultiplier: number;
  finalMultiplier: number;
}

export interface ActiveChronoOrb {
  id: string;
  betAmount: number;
  risk: ChronoDropRisk;
  rows: ChronoDropRows;
  outcome: ChronoDropOutcome;
  betRecord: BetRecord;
  payout: number;
  profit: number;
  startTime: number;
  durationMs: number;
  lastPlayedStep: number;
  goldenFlashTriggered: boolean;
  finished: boolean;
}

interface ChronoCanvasProps {
  rows: ChronoDropRows;
  risk: ChronoDropRisk;
  houseEdge: number;
  activeOrbs: ActiveChronoOrb[];
  onOrbComplete: (orb: ActiveChronoOrb) => void;
  turbo: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  decay: number;
  gravity: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

interface FloatingCallout {
  x: number;
  y: number;
  text: string;
  subtext?: string;
  color: string;
  alpha: number;
  vy: number;
}

interface PinFlash {
  intensity: number;
  color: string;
}

const LOGO_URL = '/assets/aistudio/1797083378671_bf045f2e.jpg';

const RISK_COLORS: Record<ChronoDropRisk, string> = {
  steady: '#D92B2B',
  balanced: '#F5B81D',
  surge: '#E85D1A',
};

export function ChronoCanvas({
  rows,
  risk,
  houseEdge,
  activeOrbs,
  onOrbComplete,
  turbo,
}: ChronoCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const logoLoadedRef = useRef(false);

  const stateRef = useRef({
    rows,
    risk,
    houseEdge,
    activeOrbs,
    onOrbComplete,
    turbo,
  });
  stateRef.current = { rows, risk, houseEdge, activeOrbs, onOrbComplete, turbo };

  const particlesRef = useRef<Particle[]>([]);
  const shockwavesRef = useRef<Shockwave[]>([]);
  const calloutsRef = useRef<FloatingCallout[]>([]);
  const pinFlashesRef = useRef<Map<string, PinFlash>>(new Map());
  const slotRecoilRef = useRef<number[]>(new Array(17).fill(0));
  const slotGlowRef = useRef<number[]>(new Array(17).fill(0));
  const emitterPulseRef = useRef(0);
  const orbTrailsRef = useRef<Map<string, { x: number; y: number }[]>>(new Map());
  const completedIdsRef = useRef<Set<string>>(new Set());
  const hoveredSlotRef = useRef<number | null>(null);

  useEffect(() => {
    const img = new Image();
    img.src = LOGO_URL;
    img.onload = () => {
      logoImgRef.current = img;
      logoLoadedRef.current = true;
    };
  }, []);

  const prevOrbCountRef = useRef(0);
  useEffect(() => {
    if (activeOrbs.length > prevOrbCountRef.current) {
      emitterPulseRef.current = 1;
    }
    prevOrbCountRef.current = activeOrbs.length;
  }, [activeOrbs.length]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let animationFrameId = 0;

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    };

    handleResize();
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const getLayoutMetrics = (w: number, h: number, currentRows: number) => {
      const centerX = w / 2;
      const emitterY = Math.max(34, h * 0.088);
      const topY = Math.max(74, h * 0.19);
      const bottomY = h - 46;
      const maxSpanWidth = Math.min(w * 0.86, 620);
      const colSpacing = maxSpanWidth / (currentRows + 1.0);
      const rowSpacing = (bottomY - topY) / (currentRows + 0.35);
      const pinRadius = Math.max(2.8, Math.min(5.0, colSpacing * 0.135));
      const slotY = bottomY + 8;
      const slotWidth = Math.max(16, colSpacing * 0.84);
      const slotHeight = Math.max(18, Math.min(23, colSpacing * 0.62));
      return {
        centerX,
        emitterY,
        topY,
        bottomY,
        colSpacing,
        rowSpacing,
        pinRadius,
        slotY,
        slotWidth,
        slotHeight,
      };
    };

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const w = rect.width;
      const h = rect.height;
      const currentRows = stateRef.current.rows;
      const { centerX, colSpacing, slotY, slotHeight } = getLayoutMetrics(w, h, currentRows);

      if (my >= slotY - 6 && my <= slotY + slotHeight + 6) {
        let found: number | null = null;
        for (let s = 0; s <= currentRows; s++) {
          const sx = centerX + (s - currentRows / 2) * colSpacing;
          if (Math.abs(mx - sx) <= colSpacing * 0.46) {
            found = s;
            break;
          }
        }
        hoveredSlotRef.current = found;
      } else {
        hoveredSlotRef.current = null;
      }
    };

    const handleMouseLeave = () => {
      hoveredSlotRef.current = null;
    };

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseleave', handleMouseLeave);

    const spawnParticles = (
      x: number,
      y: number,
      count: number,
      color: string,
      speedScale = 1,
      gravity = 0.12
    ) => {
      if (prefersReducedMotion) return;
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (1.1 + Math.random() * 2.8) * speedScale;
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.8 * speedScale,
          radius: 1.5 + Math.random() * 2.2,
          color,
          alpha: 1,
          decay: 0.022 + Math.random() * 0.022,
          gravity,
        });
      }
    };

    const drawHexagon = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      radius: number
    ) => {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 2;
        const px = cx + radius * Math.cos(angle);
        const py = cy + radius * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };

    const drawRoundedRect = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      r: number
    ) => {
      const radius = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
    };

    const renderFrame = (now: number) => {
      const {
        rows: currentRows,
        risk: currentRisk,
        houseEdge: currentEdge,
        activeOrbs: currentOrbs,
        onOrbComplete: completeCb,
        turbo: isTurbo,
      } = stateRef.current;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = '#111115';
      ctx.fillRect(0, 0, w, h);

      const bgGrad = ctx.createRadialGradient(w / 2, h * 0.32, 20, w / 2, h * 0.45, Math.max(w, h) * 0.72);
      bgGrad.addColorStop(0, 'rgba(245, 184, 29, 0.055)');
      bgGrad.addColorStop(0.45, 'rgba(232, 93, 26, 0.02)');
      bgGrad.addColorStop(1, 'rgba(13, 13, 16, 0.4)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.028)';
      ctx.lineWidth = 1;
      const gridStep = 44;
      for (let gx = (w / 2) % gridStep; gx < w; gx += gridStep) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = (h / 2) % gridStep; gy < h; gy += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      const {
        centerX,
        emitterY,
        topY,
        bottomY,
        colSpacing,
        rowSpacing,
        pinRadius,
        slotY,
        slotWidth,
        slotHeight,
      } = getLayoutMetrics(w, h, currentRows);

      const firstPinX = centerX;
      const leftBottomX = centerX - (currentRows / 2) * colSpacing - colSpacing * 0.5;
      const rightBottomX = centerX + (currentRows / 2) * colSpacing + colSpacing * 0.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(firstPinX - colSpacing * 1.1, topY - 12);
      ctx.lineTo(leftBottomX, bottomY - 4);
      ctx.moveTo(firstPinX + colSpacing * 1.1, topY - 12);
      ctx.lineTo(rightBottomX, bottomY - 4);
      ctx.stroke();

      const goldenRow = Math.floor(currentRows / 2);
      let highlightedGoldenPin = Math.floor((goldenRow + 1) / 2);
      const latestOrb = currentOrbs[currentOrbs.length - 1];
      if (latestOrb && !latestOrb.finished) {
        highlightedGoldenPin = latestOrb.outcome.goldenPin;
      }

      for (let r = 0; r < currentRows; r++) {
        for (let c = 0; c <= r; c++) {
          const px = centerX + (c - r / 2) * colSpacing;
          const py = topY + r * rowSpacing;
          const key = `${r}-${c}`;
          const flash = pinFlashesRef.current.get(key);
          const isGoldenPin = r === goldenRow && c === highlightedGoldenPin;

          if (isGoldenPin) {
            const pulse = prefersReducedMotion ? 1 : 1 + Math.sin(now * 0.005) * 0.12;
            const gRadius = pinRadius * 1.65 * pulse;

            const aura = ctx.createRadialGradient(px, py, 2, px, py, gRadius * 2.8);
            aura.addColorStop(0, 'rgba(245, 184, 29, 0.38)');
            aura.addColorStop(1, 'rgba(245, 184, 29, 0)');
            ctx.fillStyle = aura;
            ctx.beginPath();
            ctx.arc(px, py, gRadius * 2.8, 0, Math.PI * 2);
            ctx.fill();

            ctx.save();
            ctx.translate(px, py);
            if (!prefersReducedMotion) {
              ctx.rotate(Math.sin(now * 0.0018) * 0.18);
            }
            drawHexagon(ctx, 0, 0, gRadius);
            ctx.fillStyle = '#F5B81D';
            ctx.fill();
            ctx.strokeStyle = '#FEF08A';
            ctx.lineWidth = 1.4;
            ctx.stroke();

            const hg = gRadius * 0.52;
            ctx.fillStyle = '#141418';
            ctx.beginPath();
            ctx.moveTo(-hg * 0.75, -hg * 0.85);
            ctx.lineTo(hg * 0.75, -hg * 0.85);
            ctx.lineTo(0, 0);
            ctx.lineTo(hg * 0.75, hg * 0.85);
            ctx.lineTo(-hg * 0.75, hg * 0.85);
            ctx.lineTo(0, 0);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          } else {
            const flashVal = flash ? flash.intensity : 0;
            const drawRad = pinRadius * (1 + flashVal * 0.32);

            if (flashVal > 0.05 && flash) {
              const glowGrad = ctx.createRadialGradient(px, py, 1, px, py, drawRad * 2.6);
              glowGrad.addColorStop(0, `${flash.color}66`);
              glowGrad.addColorStop(1, `${flash.color}00`);
              ctx.fillStyle = glowGrad;
              ctx.beginPath();
              ctx.arc(px, py, drawRad * 2.6, 0, Math.PI * 2);
              ctx.fill();
            }

            drawHexagon(ctx, px, py, drawRad);
            ctx.fillStyle = flashVal > 0.15 && flash ? flash.color : '#2A2A35';
            ctx.fill();
            ctx.strokeStyle = flashVal > 0.15 ? '#FFFFFF' : '#434354';
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          if (flash) {
            flash.intensity *= 0.86;
            if (flash.intensity < 0.02) {
              pinFlashesRef.current.delete(key);
            }
          }
        }
      }

      const goldenPinX = centerX + (highlightedGoldenPin - goldenRow / 2) * colSpacing;
      const goldenPinY = topY + goldenRow * rowSpacing;
      if (w > 460) {
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(245, 184, 29, 0.85)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('2×', goldenPinX + pinRadius * 2.2 + 4, goldenPinY);
      }

      emitterPulseRef.current *= 0.88;
      const emitterRadius =
        Math.max(20, Math.min(27, h * 0.062)) * (1 + emitterPulseRef.current * 0.09);

      const emitGlow = ctx.createRadialGradient(
        centerX,
        emitterY,
        emitterRadius * 0.4,
        centerX,
        emitterY,
        emitterRadius * 2.2
      );
      emitGlow.addColorStop(0, `rgba(245, 184, 29, ${0.18 + emitterPulseRef.current * 0.28})`);
      emitGlow.addColorStop(1, 'rgba(245, 184, 29, 0)');
      ctx.fillStyle = emitGlow;
      ctx.beginPath();
      ctx.arc(centerX, emitterY, emitterRadius * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      drawHexagon(ctx, centerX, emitterY, emitterRadius);
      ctx.clip();
      ctx.fillStyle = '#141418';
      ctx.fillRect(
        centerX - emitterRadius,
        emitterY - emitterRadius,
        emitterRadius * 2,
        emitterRadius * 2
      );
      if (logoLoadedRef.current && logoImgRef.current) {
        const imgSize = emitterRadius * 2.35;
        ctx.drawImage(
          logoImgRef.current,
          centerX - imgSize / 2,
          emitterY - imgSize / 2,
          imgSize,
          imgSize
        );
      }
      ctx.restore();

      drawHexagon(ctx, centerX, emitterY, emitterRadius);
      ctx.strokeStyle = emitterPulseRef.current > 0.15 ? '#FDE047' : 'rgba(245, 184, 29, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const multipliers = getChronoMultipliers(currentRisk, currentRows, currentEdge);

      for (let s = 0; s <= currentRows; s++) {
        const sx = centerX + (s - currentRows / 2) * colSpacing;
        const mult = multipliers[s];
        const palette = getChronoSlotColor(mult);

        slotRecoilRef.current[s] *= 0.82;
        slotGlowRef.current[s] *= 0.9;
        const recoilY = Math.min(5, slotRecoilRef.current[s]);
        const glowAmt = slotGlowRef.current[s];
        const isHovered = hoveredSlotRef.current === s;

        if (glowAmt > 0.05 || isHovered) {
          ctx.save();
          ctx.shadowColor = palette.glow;
          ctx.shadowBlur = 14 * Math.max(glowAmt, isHovered ? 0.7 : 0);
          drawRoundedRect(ctx, sx - slotWidth / 2, slotY + recoilY, slotWidth, slotHeight, 4);
          ctx.fillStyle = palette.bg;
          ctx.fill();
          ctx.restore();
        } else {
          drawRoundedRect(ctx, sx - slotWidth / 2, slotY + recoilY, slotWidth, slotHeight, 4);
          ctx.fillStyle = palette.bg;
          ctx.fill();
        }

        drawRoundedRect(ctx, sx - slotWidth / 2, slotY + recoilY, slotWidth, slotHeight, 4);
        ctx.strokeStyle = glowAmt > 0.15 ? '#FFFFFF' : palette.border;
        ctx.lineWidth = glowAmt > 0.15 ? 1.4 : 1;
        ctx.stroke();

        const label = formatChronoMultiplier(mult);
        let fontSize = Math.min(10.5, Math.max(7.2, slotHeight * 0.45));
        ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
        const maxTextWidth = slotWidth - 4;
        const measured = ctx.measureText(label).width;
        if (measured > maxTextWidth && measured > 0) {
          fontSize = Math.max(6.2, fontSize * (maxTextWidth / measured));
          ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
        }
        ctx.fillStyle = palette.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, sx, slotY + recoilY + slotHeight / 2 + 0.5);
      }

      const computeOrbPosition = (
        directions: ('L' | 'R')[],
        orbRows: number,
        progress: number
      ): { x: number; y: number; currentStep: number; pinCol: number } => {
        const totalSteps = orbRows + 1;
        const scaled = Math.min(totalSteps - 0.0001, Math.max(0, progress * totalSteps));
        const step = Math.floor(scaled);
        const u = scaled - step;

        if (step === 0) {
          const x0 = centerX;
          const y0 = emitterY + emitterRadius * 0.7;
          const x1 = centerX;
          const y1 = topY - pinRadius - 3;
          const easeY = u * u * 0.75 + u * 0.25;
          return {
            x: x0 + (x1 - x0) * u,
            y: y0 + (y1 - y0) * easeY,
            currentStep: -1,
            pinCol: 0,
          };
        }

        const pinRow = step - 1;
        let col = 0;
        for (let i = 0; i < pinRow; i++) {
          if (directions[i] === 'R') col++;
        }

        const startX = centerX + (col - pinRow / 2) * colSpacing;
        const startY = topY + pinRow * rowSpacing - pinRadius - 2;

        const dir = directions[pinRow];
        const nextCol = dir === 'R' ? col + 1 : col;
        const endX = centerX + (nextCol - (pinRow + 1) / 2) * colSpacing;
        const endY =
          pinRow === orbRows - 1
            ? slotY + 2
            : topY + (pinRow + 1) * rowSpacing - pinRadius - 2;

        const horizEase = 1 - Math.pow(1 - u, 1.35);
        const bx = startX + (endX - startX) * horizEase;
        const bounceArc = prefersReducedMotion
          ? 0
          : Math.sin(u * Math.PI) * Math.min(11, rowSpacing * 0.28);
        const vertEase = u * u * 0.74 + u * 0.26;
        const by = startY + (endY - startY) * vertEase - bounceArc;

        return { x: bx, y: by, currentStep: pinRow, pinCol: col };
      };

      for (const orb of currentOrbs) {
        if (completedIdsRef.current.has(orb.id)) continue;

        const elapsed = now - orb.startTime;
        const progress = prefersReducedMotion ? 1 : Math.min(1, elapsed / orb.durationMs);
        const pos = computeOrbPosition(orb.outcome.directions, orb.rows, progress);

        if (pos.currentStep > orb.lastPlayedStep && pos.currentStep >= 0) {
          orb.lastPlayedStep = pos.currentStep;
          const pinX = centerX + (pos.pinCol - pos.currentStep / 2) * colSpacing;
          const pinY = topY + pos.currentStep * rowSpacing;
          const isGoldenHitStep =
            pos.currentStep === orb.outcome.goldenRow &&
            pos.pinCol === orb.outcome.goldenPin;

          const accent = RISK_COLORS[orb.risk];
          pinFlashesRef.current.set(`${pos.currentStep}-${pos.pinCol}`, {
            intensity: isGoldenHitStep ? 1.5 : 1.0,
            color: isGoldenHitStep ? '#F5B81D' : accent,
          });

          if (!prefersReducedMotion) {
            shockwavesRef.current.push({
              x: pinX,
              y: pinY,
              radius: pinRadius,
              maxRadius: isGoldenHitStep ? 46 : 22,
              color: isGoldenHitStep ? '#F5B81D' : accent,
              alpha: isGoldenHitStep ? 0.95 : 0.65,
              lineWidth: isGoldenHitStep ? 2.5 : 1.4,
            });
            spawnParticles(
              pinX,
              pinY,
              isGoldenHitStep ? 18 : 5,
              isGoldenHitStep ? '#FDE047' : accent,
              isGoldenHitStep ? 1.45 : 0.8
            );
          }

          if (isGoldenHitStep && !orb.goldenFlashTriggered) {
            orb.goldenFlashTriggered = true;
            chronoAudio.playGoldenPrismHit();
            calloutsRef.current.push({
              x: pinX,
              y: pinY - 14,
              text: '2× GOLDEN PRISM',
              color: '#FDE047',
              alpha: 1,
              vy: -0.7,
            });
          } else {
            const centerDist = Math.abs(pos.pinCol - pos.currentStep / 2);
            chronoAudio.playPegTick(pos.currentStep, orb.rows, centerDist > pos.currentStep * 0.28);
          }
        }

        const trail = orbTrailsRef.current.get(orb.id) || [];
        trail.push({ x: pos.x, y: pos.y });
        if (trail.length > (isTurbo ? 8 : 14)) {
          trail.shift();
        }
        orbTrailsRef.current.set(orb.id, trail);

        const isSupercharged = orb.outcome.goldenHit && pos.currentStep >= orb.outcome.goldenRow;
        const orbColor = isSupercharged ? '#FEF08A' : '#F5B81D';
        const trailColor = isSupercharged ? 'rgba(253, 224, 71,' : 'rgba(245, 184, 29,';

        if (trail.length > 1 && !prefersReducedMotion) {
          for (let i = 1; i < trail.length; i++) {
            const tAlpha = (i / trail.length) * 0.55;
            ctx.strokeStyle = `${trailColor} ${tAlpha})`;
            ctx.lineWidth = (i / trail.length) * (pinRadius * 1.4);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
            ctx.lineTo(trail[i].x, trail[i].y);
            ctx.stroke();
          }
        }

        const orbRadius = Math.max(5.2, pinRadius * 1.15);
        const orbGlow = ctx.createRadialGradient(pos.x, pos.y, 1, pos.x, pos.y, orbRadius * 2.8);
        orbGlow.addColorStop(
          0,
          isSupercharged ? 'rgba(254, 240, 138, 0.85)' : 'rgba(245, 184, 29, 0.65)'
        );
        orbGlow.addColorStop(1, 'rgba(245, 184, 29, 0)');
        ctx.fillStyle = orbGlow;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, orbRadius * 2.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(pos.x, pos.y, orbRadius, 0, Math.PI * 2);
        ctx.fillStyle = orbColor;
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        if (progress >= 1 && !orb.finished) {
          completedIdsRef.current.add(orb.id);
          orbTrailsRef.current.delete(orb.id);
          const slot = orb.outcome.slotIndex;
          slotRecoilRef.current[slot] = 8;
          slotGlowRef.current[slot] = 1;

          const landX = centerX + (slot - orb.rows / 2) * colSpacing;
          const mult = orb.outcome.finalMultiplier;
          const palette = getChronoSlotColor(mult, orb.outcome.goldenHit);

          chronoAudio.playSlotLand(mult);

          if (!prefersReducedMotion) {
            const burstCount = mult >= 10 ? 32 : mult >= 2 ? 18 : 8;
            spawnParticles(landX, slotY, burstCount, palette.bg, mult >= 5 ? 1.5 : 1.0, 0.14);
            shockwavesRef.current.push({
              x: landX,
              y: slotY + 4,
              radius: 8,
              maxRadius: mult >= 5 ? 56 : 30,
              color: palette.bg,
              alpha: 0.9,
              lineWidth: 2,
            });
          }

          calloutsRef.current.push({
            x: landX,
            y: slotY - 12,
            text: formatChronoMultiplier(mult),
            subtext: orb.profit > 0 ? `+${orb.profit.toFixed(2)}` : undefined,
            color: mult >= 1 ? '#F5B81D' : '#A1A1AA',
            alpha: 1,
            vy: -0.9,
          });

          completeCb(orb);
        }
      }

      const nextShockwaves: Shockwave[] = [];
      for (const sw of shockwavesRef.current) {
        sw.radius += (sw.maxRadius - sw.radius) * 0.16;
        sw.alpha *= 0.88;
        if (sw.alpha > 0.03) {
          ctx.save();
          ctx.globalAlpha = sw.alpha;
          ctx.strokeStyle = sw.color;
          ctx.lineWidth = sw.lineWidth;
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          nextShockwaves.push(sw);
        }
      }
      shockwavesRef.current = nextShockwaves;

      const nextParticles: Particle[] = [];
      for (const p of particlesRef.current) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.alpha -= p.decay;
        if (p.alpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          nextParticles.push(p);
        }
      }
      particlesRef.current = nextParticles;

      const nextCallouts: FloatingCallout[] = [];
      for (const c of calloutsRef.current) {
        c.y += c.vy;
        c.alpha -= 0.016;
        if (c.alpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = Math.min(1, c.alpha * 1.4);
          ctx.font = '700 13px "JetBrains Mono", monospace';
          ctx.fillStyle = c.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(c.text, c.x, c.y);
          if (c.subtext) {
            ctx.font = '600 10px "JetBrains Mono", monospace';
            ctx.fillStyle = '#34D399';
            ctx.fillText(c.subtext, c.x, c.y + 13);
          }
          ctx.restore();
          nextCallouts.push(c);
        }
      }
      calloutsRef.current = nextCallouts;

      if (hoveredSlotRef.current !== null) {
        const s = hoveredSlotRef.current;
        const mult = multipliers[s];
        const sx = Math.min(
          w - 64,
          Math.max(64, centerX + (s - currentRows / 2) * colSpacing)
        );
        const tipY = slotY - 22;
        const tipText = `${formatChronoMultiplier(mult)} · ${formatChronoMultiplier(mult * 2)} w/ 2×`;

        ctx.font = '500 10px "JetBrains Mono", monospace';
        const textWidth = ctx.measureText(tipText).width;
        const boxW = textWidth + 16;
        drawRoundedRect(ctx, sx - boxW / 2, tipY - 11, boxW, 20, 4);
        ctx.fillStyle = '#1D1D24';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#F4F4F5';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tipText, sx, tipY - 1);
      }

      ctx.restore();
      animationFrameId = requestAnimationFrame(renderFrame);
    };

    animationFrameId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-[250px] overflow-hidden bg-[#111115]"
    >
      <canvas ref={canvasRef} className="block w-full h-full cursor-crosshair" />
    </div>
  );
}
