import { useEffect, useState } from 'react';

interface StartupSplashProps {
  siteName?: string;
}

export function StartupSplash({ siteName = 'HourDrop' }: StartupSplashProps) {
  const [exiting, setExiting] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [prefersReducedMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
  const [dismissed, setDismissed] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1'
  );

  useEffect(() => {
    if (dismissed || (!prefersReducedMotion && !videoFailed)) return;

    const exitDelay = prefersReducedMotion ? 350 : 1800;
    const exitTimer = window.setTimeout(() => setExiting(true), exitDelay);
    const dismissTimer = window.setTimeout(() => setDismissed(true), exitDelay + 420);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(dismissTimer);
    };
  }, [dismissed, prefersReducedMotion, videoFailed]);

  if (dismissed) return null;

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => setDismissed(true), 280);
  };

  return (
    <div
      role="status"
      aria-label={`Loading ${siteName}`}
      className={`fixed inset-0 z-[100] bg-[#111113] flex flex-col items-center justify-center select-none overflow-hidden transition-all duration-400 ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      <div className="fixed top-0 left-0 right-0 h-[3px] valence-spectrum-bar" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[560px] h-[560px] rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.2)_0%,rgba(234,88,12,0.11)_42%,rgba(220,38,38,0.07)_68%,transparent_80%)] blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full border border-amber-400/45 animate-hourdrop-ring-pulse"
      />
      <div className="relative max-h-[78dvh] h-[min(78dvh,720px)] aspect-[9/16] max-w-[90vw] rounded-[2rem] overflow-hidden border border-amber-400/35 bg-[#19191B] shadow-[0_24px_70px_-12px_rgba(245,158,11,0.42)] animate-hourdrop-emblem-reveal">
        {!videoFailed && !prefersReducedMotion ? (
          <video
            src="/assets/startup-animation.mp4"
            autoPlay
            muted
            playsInline
            preload="auto"
            onEnded={handleSkip}
            onError={() => setVideoFailed(true)}
            aria-hidden="true"
            className="w-full h-full object-cover"
          />
        ) : null}
      </div>
      <button
        type="button"
        onClick={handleSkip}
        className="absolute bottom-6 rounded-full border border-amber-400/30 bg-black/40 px-4 py-2 text-xs font-medium text-amber-100 backdrop-blur transition-colors hover:bg-black/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"
        aria-label="Skip startup animation"
      >
        Skip startup animation
      </button>
    </div>
  );
}
