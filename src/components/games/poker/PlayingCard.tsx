import type { PokerCard, PokerRank, PokerSuit } from '../../../types';

interface PlayingCardProps {
  card?: PokerCard | null;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
  highlighted?: boolean;
  animation?: 'deal' | 'flip' | 'none';
  delayMs?: number;
}

const RANK_LABELS: Record<PokerRank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const SUIT_SYMBOLS: Record<PokerSuit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-10 h-14 text-xs rounded-md',
  md: 'w-14 h-20 text-sm rounded-lg',
  lg: 'w-16 h-24 text-base rounded-lg',
};

export function PlayingCard({
  card,
  faceDown = false,
  size = 'md',
  highlighted = false,
  animation = 'deal',
  delayMs = 0,
}: PlayingCardProps) {
  const animClass =
    animation === 'flip'
      ? 'animate-poker-card-flip'
      : animation === 'deal'
        ? 'animate-poker-card-deal'
        : '';
  const animStyle = delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined;

  if (faceDown || !card) {
    return (
      <div
        style={animStyle}
        className={`${SIZE_CLASSES[size]} ${animClass} relative select-none border border-amber-400/50 bg-gradient-to-br from-[#0d4d31] via-[#093823] to-[#041e13] shadow-[0_6px_16px_rgba(0,0,0,0.55)] flex items-center justify-center overflow-hidden`}
      >
        <div
          className="absolute inset-[3px] rounded-[4px] border border-amber-400/35 bg-slate-950/35 flex items-center justify-center"
          aria-hidden="true"
        >
          <span className="text-amber-400 text-xs">♠</span>
        </div>
      </div>
    );
  }

  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const rankLabel = RANK_LABELS[card.rank];
  const suitSymbol = SUIT_SYMBOLS[card.suit];

  return (
    <div
      style={animStyle}
      className={`${SIZE_CLASSES[size]} ${animClass} relative select-none bg-gradient-to-b from-white to-slate-100 border ${
        highlighted
          ? 'border-amber-400 ring-2 ring-amber-400/80 shadow-[0_0_22px_rgba(245,158,11,0.5)]'
          : 'border-slate-300 shadow-[0_8px_18px_rgba(0,0,0,0.45)]'
      } flex flex-col justify-between p-1.5 font-mono leading-none`}
    >
      <div className={`flex flex-col items-center self-start ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
        <span className="font-bold tracking-tight">{rankLabel}</span>
        <span className="text-[0.72em]">{suitSymbol}</span>
      </div>

      <div className={`self-center text-[1.45em] leading-none ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
        {suitSymbol}
      </div>

      <div
        className={`flex flex-col items-center self-end rotate-180 ${isRed ? 'text-rose-600' : 'text-slate-900'}`}
        aria-hidden="true"
      >
        <span className="font-bold tracking-tight">{rankLabel}</span>
      </div>
    </div>
  );
}
