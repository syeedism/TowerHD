import { useMemo, useState } from 'react';
import type { TargetDropRound } from './types';

const HOURDROP_EMBLEM_URL = '/assets/aistudio/1797083378671_bf045f2e.jpg';
import { buildCurveSamples } from './targetDropMath';

interface TargetDropVisualStageProps {
  phase: 'idle' | 'sweeping' | 'settled';
  displayRoll: number;
  guessMultiplier: number;
  exactHitMult: number;
  zoneMin: number;
  zoneMax: number;
  activeRound: TargetDropRound | null;
  rtp?: number;
}

function mapMultiplierToLogPct(mult: number): number {
  const clamped = Math.min(1000, Math.max(1.0, mult));
  return (Math.log10(clamped) / 3) * 100;
}

export function TargetDropVisualStage({
  phase,
  displayRoll,
  guessMultiplier,
  exactHitMult,
  zoneMin,
  zoneMax,
  activeRound,
  rtp,
}: TargetDropVisualStageProps) {
  const [emblemFailed, setEmblemFailed] = useState(false);

  const curveSamples = useMemo(() => buildCurveSamples(guessMultiplier, 55, rtp), [guessMultiplier, rtp]);

  const curveSvg = useMemo(() => {
    const w = 540;
    const h = 158;
    const padX = 28;
    const padTop = 18;
    const padBottom = 26;
    const innerW = w - padX * 2;
    const innerH = h - padTop - padBottom;

    const rMin = curveSamples[0]?.r ?? zoneMin;
    const rMax = curveSamples[curveSamples.length - 1]?.r ?? zoneMax;
    const rSpan = Math.max(0.01, rMax - rMin);
    const maxY = Math.max(1, exactHitMult);

    const toX = (r: number) => padX + ((r - rMin) / rSpan) * innerW;
    const toY = (mult: number) => padTop + innerH - (mult / maxY) * innerH;

    const points = curveSamples.map((pt) => ({
      x: toX(pt.r),
      y: toY(pt.mult),
      r: pt.r,
      mult: pt.mult,
    }));

    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');

    const baseY = padTop + innerH;
    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY.toFixed(
      1
    )} L ${points[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;

    const guessX = toX(guessMultiplier);
    const guessY = toY(exactHitMult);

    let landedPt: { x: number; y: number; inBounds: boolean } | null = null;
    if (activeRound && phase === 'settled' && activeRound.guessMultiplier === guessMultiplier) {
      const clampedR = Math.min(rMax, Math.max(rMin, activeRound.rolledMultiplier));
      landedPt = {
        x: toX(clampedR),
        y: toY(activeRound.payoutMultiplier),
        inBounds: activeRound.isHit,
      };
    }

    return {
      w,
      h,
      padX,
      baseY,
      rMin,
      rMax,
      linePath,
      areaPath,
      guessX,
      guessY,
      landedPt,
    };
  }, [curveSamples, zoneMin, zoneMax, exactHitMult, guessMultiplier, activeRound, phase]);

  const zoneLeftPct = mapMultiplierToLogPct(zoneMin);
  const zoneRightPct = mapMultiplierToLogPct(zoneMax);
  const guessPct = mapMultiplierToLogPct(guessMultiplier);
  const needlePct = mapMultiplierToLogPct(displayRoll);

  const settledHit = phase === 'settled' && activeRound?.isHit;
  const settledBullseye = phase === 'settled' && activeRound?.isBullseye;
  const settledMiss = phase === 'settled' && activeRound && !activeRound.isHit;

  // Closeness radial arc math (0..100%)
  const closenessVal = settledHit && activeRound ? activeRound.closenessPct : 0;
  const arcCircumference = 2 * Math.PI * 22;
  const arcOffset = arcCircumference * (1 - closenessVal / 100);

  return (
    <section
      aria-label="Hourdrop Target Drop Arena"
      className="relative overflow-hidden rounded-xl border border-[#2A282D] bg-[#161518] p-5 sm:p-6 space-y-6"
    >
      {/* Reference-Palette Ambient Backdrop: Deep Obsidian + Subtle Crimson/Gold/Orange Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(250,204,21,0.11),_transparent_56%),radial-gradient(circle_at_12%_70%,_rgba(220,38,38,0.10),_transparent_45%),radial-gradient(circle_at_88%_70%,_rgba(234,88,12,0.10),_transparent_45%)]"
      />

      <div className="relative z-10 space-y-6">
        {/* Top Row: Reference Emblem Crest + Animated Hourglass Core + Closeness Gauge */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-4">
          {/* Left Reference Emblem Anchor */}
          <div className="flex items-center gap-3 justify-center sm:justify-start">
            {!emblemFailed ? (
              <img
                src={HOURDROP_EMBLEM_URL}
                alt="Hourdrop Hexagonal Emblem"
                referrerPolicy="no-referrer"
                onError={() => setEmblemFailed(true)}
                className="w-11 h-11 rounded-xl object-cover border border-amber-500/35 shadow-lg shrink-0"
              />
            ) : null}
            <div className="text-left">
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400">
                Target Guess
              </div>
              <div className="font-mono text-base font-bold tabular-nums text-white">
                {guessMultiplier.toFixed(2)}×
                <span className="text-slate-400 font-normal text-xs ml-1.5">
                  ({exactHitMult.toFixed(2)}× max)
                </span>
              </div>
            </div>
          </div>

          {/* Centerpiece Animated 3-Column Hexagonal Hourdrop Reactor */}
          <div className="flex flex-col items-center">
            <div className="relative flex items-center justify-center">
              {/* Impact Shockwaves */}
              {settledBullseye && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-5 rounded-full border-2 border-yellow-400/80 animate-bullseye-ring"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-3 rounded-2xl border border-orange-500/70 animate-shard-burst"
                  />
                </>
              )}
              {settledHit && !settledBullseye && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-3 rounded-2xl border border-amber-400/60 animate-bullseye-ring"
                />
              )}

              {/* Animated SVG Hourglass Vessel + Crimson & Orange Architectural Gates */}
              <svg
                viewBox="0 0 220 112"
                className="w-56 sm:w-64 h-28 drop-shadow-xl"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="hdGoldFlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FEF08A" />
                    <stop offset="55%" stopColor="#FACC15" />
                    <stop offset="100%" stopColor="#EA580C" />
                  </linearGradient>
                  <linearGradient id="hdLeftRed" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#EF4444" />
                    <stop offset="100%" stopColor="#B91C1C" />
                  </linearGradient>
                  <linearGradient id="hdRightOrange" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FB923C" />
                    <stop offset="100%" stopColor="#C2410C" />
                  </linearGradient>
                </defs>

                {/* Left Crimson Gate Bracket (reacts inward while sweeping) */}
                <g
                  className="transition-transform duration-300"
                  style={{
                    transform:
                      phase === 'sweeping'
                        ? 'translateX(6px)'
                        : settledMiss
                          ? 'translateX(-4px)'
                          : 'translateX(0px)',
                  }}
                >
                  <path
                    d="M72 16L36 33V79L72 96V74L52 64.5V47.5L72 38V16Z"
                    fill="url(#hdLeftRed)"
                  />
                  <rect x="61" y="51" width="11" height="10" rx="2" fill="#DC2626" />
                </g>

                {/* Center Solar Gold Hourglass Chamber */}
                <path d="M110 4L94 12V24H126V12L110 4Z" fill="#FACC15" />
                <path
                  d="M95 28H125V36C125 44 116 50 110 56C104 50 95 44 95 36V28Z"
                  fill="#262329"
                  stroke="#FACC15"
                  strokeWidth="2.5"
                />
                {/* Upper chamber gold sand level */}
                <path
                  d={
                    phase === 'sweeping'
                      ? 'M98 35H122C120 42 114 48 110 52C106 48 100 42 98 35Z'
                      : 'M97 31H123C122 41 115 48 110 53C105 48 98 41 97 31Z'
                  }
                  fill="#FACC15"
                  className="transition-all duration-300"
                />

                {/* Lower chamber Hourglass Vessel */}
                <path
                  d="M95 84H125V76C125 68 116 62 110 56C104 62 95 68 95 76V84Z"
                  fill="#262329"
                  stroke="#EAB308"
                  strokeWidth="2.5"
                />
                {/* Lower chamber sand pile */}
                <path
                  d={
                    phase === 'settled'
                      ? 'M97 82L110 64L123 82H97Z'
                      : phase === 'sweeping'
                        ? 'M100 82L110 69L120 82H100Z'
                        : 'M102 82L110 73L118 82H102Z'
                  }
                  fill="url(#hdGoldFlow)"
                  className="transition-all duration-300"
                />

                {/* Animated Falling Gold Sand Stream & Droplets during Drop */}
                {phase === 'sweeping' && (
                  <g className="animate-sand-stream">
                    <line
                      x1="110"
                      y1="52"
                      x2="110"
                      y2="72"
                      stroke="#FEF08A"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                    <circle cx="110" cy="60" r="2.2" fill="#FEF08A" />
                    <circle cx="110" cy="68" r="1.8" fill="#FACC15" />
                  </g>
                )}

                {phase !== 'sweeping' && (
                  <circle cx="110" cy="60" r="2" fill="#FEF08A" opacity="0.85" />
                )}

                <path d="M110 108L94 100V88H126V100L110 108Z" fill="#EAB308" />

                {/* Right Amber-Orange Gate Bracket */}
                <g
                  className="transition-transform duration-300"
                  style={{
                    transform:
                      phase === 'sweeping'
                        ? 'translateX(-6px)'
                        : settledMiss
                          ? 'translateX(4px)'
                          : 'translateX(0px)',
                  }}
                >
                  <path
                    d="M148 16L184 33V79L148 96V77L168 67.5V44.5L148 35V16Z"
                    fill="url(#hdRightOrange)"
                  />
                  <path d="M148 41L160 47V65L148 71V41Z" fill="#EA580C" />
                </g>
              </svg>
            </div>
          </div>

          {/* Right Closeness Radial Meter */}
          <div className="flex items-center gap-3 justify-center sm:justify-end">
            <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 56 56" className="w-14 h-14 -rotate-90" aria-hidden="true">
                <circle
                  cx="28"
                  cy="28"
                  r="22"
                  fill="none"
                  stroke="#262329"
                  strokeWidth="4.5"
                />
                <circle
                  cx="28"
                  cy="28"
                  r="22"
                  fill="none"
                  stroke={settledBullseye ? '#FACC15' : settledHit ? '#F97316' : '#52525B'}
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={arcCircumference}
                  strokeDashoffset={settledHit ? arcOffset : arcCircumference}
                  className="transition-all duration-300"
                />
              </svg>
              <span className="absolute font-mono text-[11px] font-bold tabular-nums text-white">
                {settledHit ? `${Math.round(closenessVal)}%` : '--'}
              </span>
            </div>
            <div className="text-left">
              <div className="text-[11px] font-mono uppercase tracking-wider text-orange-400">
                Accuracy
              </div>
              <div className="font-mono text-sm font-semibold tabular-nums text-slate-200">
                {settledHit && activeRound
                  ? `${activeRound.payoutMultiplier.toFixed(2)}× Paid`
                  : `${zoneMin.toFixed(2)}–${zoneMax.toFixed(2)}×`}
              </div>
            </div>
          </div>
        </div>

        {/* Center Multiplier Readout Box + Result Banner */}
        <div className="flex flex-col items-center text-center">
          <div
            className={`px-8 py-4 rounded-2xl border transition-colors ${
              phase === 'sweeping'
                ? 'border-yellow-400/60 bg-[#111113]'
                : settledBullseye
                  ? 'border-yellow-400 bg-yellow-400/10'
                  : settledHit
                    ? 'border-orange-500 bg-orange-500/10'
                    : settledMiss
                      ? 'border-red-600/50 bg-[#111113]'
                      : 'border-[#2D2B30] bg-[#111113]'
            }`}
          >
            <div
              className={`font-mono text-4xl sm:text-5xl font-bold tabular-nums tracking-tight ${
                phase === 'sweeping'
                  ? 'text-yellow-300'
                  : settledBullseye
                    ? 'text-yellow-300'
                    : settledHit
                      ? 'text-orange-400'
                      : settledMiss
                        ? 'text-red-400'
                        : 'text-white'
              }`}
            >
              {displayRoll.toFixed(2)}×
            </div>
          </div>

          <div className="mt-3 min-h-[28px] flex items-center justify-center text-xs font-medium">
            {phase === 'idle' && (
              <span className="text-slate-400">
                Drop the Hourdrop sand core inside{' '}
                <strong className="text-amber-400 font-mono">
                  {zoneMin.toFixed(2)}×–{zoneMax.toFixed(2)}×
                </strong>{' '}
                to score up to{' '}
                <strong className="text-yellow-300 font-mono">
                  {exactHitMult.toFixed(2)}×
                </strong>
                .
              </span>
            )}
            {phase === 'sweeping' && (
              <span className="font-mono text-yellow-300">
                Hourglass dropping onto provably fair curve...
              </span>
            )}
            {phase === 'settled' && activeRound && (
              <div className="flex flex-wrap items-center justify-center gap-2 font-mono tabular-nums animate-chip-drop">
                <span
                  className={`font-bold ${
                    activeRound.isBullseye
                      ? 'text-yellow-300'
                      : activeRound.isHit
                        ? 'text-orange-400'
                        : 'text-red-400'
                  }`}
                >
                  {activeRound.isBullseye
                    ? 'BULLSEYE HIT'
                    : activeRound.isHit
                      ? 'ZONE HIT'
                      : 'MISSED ZONE'}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                {activeRound.isHit ? (
                  <span className="text-slate-200">
                    {activeRound.closenessPct.toFixed(1)}% close · Paid{' '}
                    <strong className="text-yellow-300">
                      {activeRound.payoutMultiplier.toFixed(2)}×
                    </strong>{' '}
                    (+{(activeRound.payoutAmount - activeRound.betAmount).toFixed(2)} USDT)
                  </span>
                ) : (
                  <span className="text-slate-400">
                    Landed {activeRound.rolledMultiplier.toFixed(2)}× (
                    {activeRound.rolledMultiplier < activeRound.guessMultiplier
                      ? `short by ${(
                          activeRound.guessMultiplier - activeRound.rolledMultiplier
                        ).toFixed(2)}×`
                      : `overshot by +${(
                          activeRound.rolledMultiplier - activeRound.guessMultiplier
                        ).toFixed(2)}×`}
                    )
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Log-Scale Multiplier Comet Track (1.00x -> 1000.00x) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
            <span>1.00×</span>
            <span>3.16×</span>
            <span>10.0×</span>
            <span>31.6×</span>
            <span>100×</span>
            <span>1000×</span>
          </div>

          <div className="relative h-10 rounded-xl border border-[#2A282D] bg-[#111113] overflow-hidden">
            {/* Hit Zone Amber-Gold Band */}
            <div
              className="absolute top-0 bottom-0 bg-gradient-to-r from-red-600/20 via-amber-400/30 to-orange-500/20 border-x border-amber-400/60 transition-all duration-200"
              style={{
                left: `${Math.max(0, zoneLeftPct)}%`,
                width: `${Math.max(1.5, zoneRightPct - zoneLeftPct)}%`,
              }}
            />

            {/* Exact Guess Solar Gold Line */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-yellow-300 transition-all duration-200"
              style={{ left: `${guessPct}%` }}
            />

            {/* Animated Comet Trail from 1.00x up to DisplayRoll */}
            {(phase === 'sweeping' || phase === 'settled') && (
              <div
                className="absolute top-3.5 bottom-3.5 left-0 rounded-r-full bg-gradient-to-r from-red-600/40 via-orange-500/60 to-yellow-300/90 pointer-events-none"
                style={{ width: `${Math.min(100, Math.max(0, needlePct))}%` }}
              />
            )}

            {/* Drop Comet Head */}
            {(phase === 'sweeping' || phase === 'settled') && (
              <div
                className="absolute top-1 bottom-1 -translate-x-1/2 flex flex-col items-center justify-center pointer-events-none"
                style={{ left: `${needlePct}%` }}
              >
                <div
                  className={`w-3.5 h-3.5 rounded-full border-2 border-[#111113] shadow-lg ${
                    phase === 'sweeping'
                      ? 'bg-yellow-300'
                      : settledBullseye
                        ? 'bg-yellow-300'
                        : settledHit
                          ? 'bg-orange-400'
                          : 'bg-red-500'
                  }`}
                />
              </div>
            )}
          </div>
        </div>

        {/* Interactive Closeness Payout Curve (Crimson -> Orange -> Gold Peak) */}
        <div className="rounded-xl border border-[#2A282D] bg-[#111113] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
            <span className="font-medium text-slate-300">
              Closeness Multiplier Curve ({zoneMin.toFixed(2)}× – {zoneMax.toFixed(2)}×)
            </span>
            <span className="font-mono text-[11px] tabular-nums text-yellow-300">
              Bullseye Peak at {guessMultiplier.toFixed(2)}× = {exactHitMult.toFixed(2)}×
            </span>
          </div>

          <svg
            viewBox={`0 0 ${curveSvg.w} ${curveSvg.h}`}
            className="w-full h-36 sm:h-40"
            role="img"
            aria-label="Target payout closeness curve"
          >
            <defs>
              <linearGradient id="tdCurveStroke" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#DC2626" />
                <stop offset="50%" stopColor="#FACC15" />
                <stop offset="100%" stopColor="#EA580C" />
              </linearGradient>
              <linearGradient id="tdCurveFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FACC15" stopOpacity="0.34" />
                <stop offset="55%" stopColor="#EA580C" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#DC2626" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            <line
              x1={curveSvg.padX}
              x2={curveSvg.w - curveSvg.padX}
              y1={curveSvg.baseY}
              y2={curveSvg.baseY}
              stroke="#262329"
              strokeWidth="1.5"
            />

            <line
              x1={curveSvg.guessX}
              x2={curveSvg.guessX}
              y1={14}
              y2={curveSvg.baseY}
              stroke="#FACC15"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />

            <path d={curveSvg.areaPath} fill="url(#tdCurveFill)" />
            <path
              d={curveSvg.linePath}
              fill="none"
              stroke="url(#tdCurveStroke)"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />

            <circle
              cx={curveSvg.guessX}
              cy={curveSvg.guessY}
              r="4.5"
              fill="#FACC15"
              stroke="#111113"
              strokeWidth="1.5"
            />

            {curveSvg.landedPt && (
              <g>
                <line
                  x1={curveSvg.landedPt.x}
                  x2={curveSvg.landedPt.x}
                  y1={10}
                  y2={curveSvg.baseY}
                  stroke={curveSvg.landedPt.inBounds ? '#FACC15' : '#EF4444'}
                  strokeWidth="2"
                />
                <circle
                  cx={curveSvg.landedPt.x}
                  cy={curveSvg.landedPt.y}
                  r="5.5"
                  fill={curveSvg.landedPt.inBounds ? '#FACC15' : '#EF4444'}
                  stroke="#111113"
                  strokeWidth="2"
                />
              </g>
            )}

            <text
              x={curveSvg.padX}
              y={curveSvg.h - 6}
              fill="#94a3b8"
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
            >
              {curveSvg.rMin.toFixed(2)}×
            </text>
            <text
              x={curveSvg.guessX}
              y={curveSvg.h - 6}
              textAnchor="middle"
              fill="#FACC15"
              fontSize="11"
              fontWeight="bold"
              fontFamily="JetBrains Mono, monospace"
            >
              {guessMultiplier.toFixed(2)}×
            </text>
            <text
              x={curveSvg.w - curveSvg.padX}
              y={curveSvg.h - 6}
              textAnchor="end"
              fill="#94a3b8"
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
            >
              {curveSvg.rMax.toFixed(2)}×
            </text>
          </svg>
        </div>
      </div>
    </section>
  );
}
