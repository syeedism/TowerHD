import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  LayoutGrid,
  Music,
  Pin,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatCurrency } from '../game/towerEngine';
import type { AudioSettings, PanelId, PanelLayoutState } from '../types/game';

interface HeaderBarProps {
  balance: number;
  onOpenTopUp: () => void;
  layout: PanelLayoutState;
  onTogglePanelVisible: (id: PanelId) => void;
  onFixAll: () => void;
  onOpenProvablyFair: () => void;
  audio: AudioSettings;
  onUpdateAudio: (next: AudioSettings) => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  balance,
  onOpenTopUp,
  layout,
  onTogglePanelVisible,
  onFixAll,
  onOpenProvablyFair,
  audio,
  onUpdateAudio,
}) => {
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!audioMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAudioMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [audioMenuOpen]);

  const anyFloating = Object.values(layout.floating).some(Boolean);

  return (
    <header className="sticky top-0 z-40 w-full bg-[#111217]/95 border-b border-[#222531] px-2.5 sm:px-6 py-2">
      <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-2">
        {/* Left: Aurelia Crest + Brand + Balance */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <svg
              viewBox="0 0 36 36"
              className="w-7 h-7 sm:w-8 sm:h-8 shrink-0"
              aria-hidden="true"
            >
              <polygon
                points="18,2 32,10 32,26 18,34 4,26 4,10"
                fill="#1B1D24"
                stroke="#F5C438"
                strokeWidth="2.2"
              />
              <polygon points="18,2 32,10 18,18" fill="#F5C438" opacity="0.88" />
              <polygon points="4,10 18,18 4,26" fill="#D92D3A" opacity="0.92" />
              <polygon points="18,18 32,26 18,34" fill="#E56B1F" opacity="0.9" />
              <rect
                x="13"
                y="13"
                width="10"
                height="10"
                rx="1.5"
                fill="#0D0E12"
                stroke="#F5C438"
                strokeWidth="1.5"
              />
              <polygon points="18,15 21,18 18,21 15,18" fill="#F5C438" />
            </svg>
            <span
              style={{ fontFamily: 'var(--font-display)' }}
              className="text-lg sm:text-2xl font-extrabold tracking-wide text-[#F5C438] whitespace-nowrap"
            >
              TOWER
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 bg-[#171920] border border-[#282B37] rounded-lg px-2 sm:px-3 py-1 sm:py-1.5 shrink-0">
            <span className="font-mono text-xs sm:text-base font-semibold text-[#F3F4F6] tabular-nums whitespace-nowrap">
              {formatCurrency(balance)}
            </span>
            <button
              type="button"
              onClick={onOpenTopUp}
              aria-label="Top up virtual balance"
              className="w-5 h-5 sm:w-6 sm:h-6 rounded-md bg-[#222632] hover:bg-[#F5C438] hover:text-[#0D0E12] text-[#F5C438] border border-[#34394A] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Right: Panel Visibility / Layout, Provably Fair, Audio Controls */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {anyFloating && (
            <button
              type="button"
              onClick={onFixAll}
              aria-label="Fix all floating panels"
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 h-8 sm:h-9 rounded-lg text-xs font-semibold bg-[#F5C438]/15 text-[#F5C438] border border-[#F5C438]/40 hover:bg-[#F5C438]/25 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Pin className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Fix All</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onTogglePanelVisible('board')}
            aria-label="Toggle Tower Board panel"
            aria-pressed={layout.visible.board}
            title="Tower Board"
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              layout.visible.board
                ? 'bg-[#262112] border-[#F5C438]/70 text-[#F5C438]'
                : 'bg-[#191B22] border-[#2A2D3A] text-[#8E95A5] hover:text-[#F3F4F6]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onTogglePanelVisible('auto')}
            aria-label="Toggle Auto Bet panel"
            aria-pressed={layout.visible.auto}
            title="Auto Bet"
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              layout.visible.auto
                ? 'bg-[#262112] border-[#F5C438]/70 text-[#F5C438]'
                : 'bg-[#191B22] border-[#2A2D3A] text-[#8E95A5] hover:text-[#F3F4F6]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onTogglePanelVisible('stats')}
            aria-label="Toggle Live Stats panel"
            aria-pressed={layout.visible.stats}
            title="Live Stats"
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              layout.visible.stats
                ? 'bg-[#262112] border-[#F5C438]/70 text-[#F5C438]'
                : 'bg-[#191B22] border-[#2A2D3A] text-[#8E95A5] hover:text-[#F3F4F6]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenProvablyFair}
            aria-label="Open Provably Fair Verifier"
            title="Provably Fair"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#191B22] border border-[#2A2D3A] text-[#C5CAD6] hover:border-[#F5C438]/60 hover:text-[#F5C438] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
          </button>

          {/* Sound & Music Control Popover */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setAudioMenuOpen((prev) => !prev)}
              aria-label="Audio and music settings"
              aria-expanded={audioMenuOpen}
              title="Sound & Music"
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                audio.muted
                  ? 'bg-[#191B22] border-[#D92D3A]/60 text-[#D92D3A]'
                  : 'bg-[#191B22] border-[#2A2D3A] text-[#F5C438] hover:border-[#F5C438]/60'
              }`}
            >
              {audio.muted ? (
                <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              )}
            </button>

            {audioMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[#161820] border border-[#2D3140] shadow-[0_18px_48px_rgba(0,0,0,0.8)] p-4 z-50 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F3F4F6]">Audio Controls</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAudio({ ...audio, muted: !audio.muted })
                    }
                    className={`px-2 py-0.5 rounded text-xs font-medium cursor-pointer ${
                      audio.muted
                        ? 'bg-[#D92D3A]/20 text-[#FF6B76] border border-[#D92D3A]/40'
                        : 'bg-[#F5C438]/15 text-[#F5C438] border border-[#F5C438]/40'
                    }`}
                  >
                    {audio.muted ? 'Muted' : 'Active'}
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[#C5CAD6]">
                      <Music className="w-3.5 h-3.5 text-[#F5C438]" aria-hidden="true" />
                      Ambient Music
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAudio({ ...audio, musicEnabled: !audio.musicEnabled })
                      }
                      className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                        audio.musicEnabled
                          ? 'bg-[#E56B1F]/25 text-[#F5C438]'
                          : 'bg-[#222530] text-[#8E95A5]'
                      }`}
                    >
                      {audio.musicEnabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  <input
                    type="range"
                    aria-label="Ambient music volume"
                    min={0}
                    max={100}
                    value={Math.round(audio.musicVolume * 100)}
                    onChange={(e) =>
                      onUpdateAudio({
                        ...audio,
                        musicVolume: Number(e.target.value) / 100,
                      })
                    }
                    className="w-full accent-[#F5C438] cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[#C5CAD6]">
                      <Volume2 className="w-3.5 h-3.5 text-[#E56B1F]" aria-hidden="true" />
                      Sound Effects
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAudio({ ...audio, sfxEnabled: !audio.sfxEnabled })
                      }
                      className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                        audio.sfxEnabled
                          ? 'bg-[#E56B1F]/25 text-[#F5C438]'
                          : 'bg-[#222530] text-[#8E95A5]'
                      }`}
                    >
                      {audio.sfxEnabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  <input
                    type="range"
                    aria-label="Sound effects volume"
                    min={0}
                    max={100}
                    value={Math.round(audio.sfxVolume * 100)}
                    onChange={(e) =>
                      onUpdateAudio({
                        ...audio,
                        sfxVolume: Number(e.target.value) / 100,
                      })
                    }
                    className="w-full accent-[#E56B1F] cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
