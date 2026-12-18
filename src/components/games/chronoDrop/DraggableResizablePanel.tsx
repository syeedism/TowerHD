import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { GripHorizontal, Maximize2, Minimize2 } from 'lucide-react';

export interface PanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DraggableResizablePanelProps {
  id: string;
  title: string;
  subtitle?: string;
  isFloating: boolean;
  onToggleFloat: (initialRect?: PanelRect) => void;
  rect: PanelRect;
  zIndex: number;
  onFocus: () => void;
  onRectChange: (next: PanelRect) => void;
  minWidth?: number;
  minHeight?: number;
  dockedClassName?: string;
  bodyClassName?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

type ResizeDirection = 'e' | 's' | 'se' | 'w' | 'sw';

export function DraggableResizablePanel({
  title,
  subtitle,
  isFloating,
  onToggleFloat,
  rect,
  zIndex,
  onFocus,
  onRectChange,
  minWidth = 290,
  minHeight = 240,
  dockedClassName = '',
  bodyClassName = '',
  headerRight,
  children,
}: DraggableResizablePanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [isInteracting, setIsInteracting] = useState(false);

  const dragStateRef = useRef<{
    type: 'drag' | 'resize';
    dir?: ResizeDirection;
    startX: number;
    startY: number;
    startRect: PanelRect;
  } | null>(null);

  const clampRect = (candidate: PanelRect): PanelRect => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

    const width = Math.min(vw - 24, Math.max(minWidth, candidate.width));
    const height = Math.min(vh - 80, Math.max(minHeight, candidate.height));

    const minX = Math.min(12, 120 - width);
    const maxX = Math.max(12, vw - 120);
    const x = Math.min(maxX, Math.max(minX, candidate.x));
    const y = Math.min(vh - 56, Math.max(68, candidate.y));

    return { x, y, width, height };
  };

  const handleFloatButtonClick = () => {
    if (!isFloating && panelRef.current) {
      const domRect = panelRef.current.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const clamped = clampRect({
        x: Math.max(16, Math.min(vw - domRect.width - 16, domRect.left)),
        y: Math.max(72, Math.min(vh - Math.min(domRect.height, vh - 96) - 16, domRect.top)),
        width: Math.max(minWidth, Math.min(vw - 32, domRect.width)),
        height: Math.max(minHeight, Math.min(vh - 96, domRect.height)),
      });
      onToggleFloat(clamped);
    } else {
      onToggleFloat();
    }
  };

  const startDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!isFloating) return;
    if ((e.target as HTMLElement).closest('button, input, select, a')) return;

    e.preventDefault();
    onFocus();
    setIsInteracting(true);
    e.currentTarget.setPointerCapture(e.pointerId);

    dragStateRef.current = {
      type: 'drag',
      startX: e.clientX,
      startY: e.clientY,
      startRect: { ...rect },
    };
  };

  const startResize = (dir: ResizeDirection) => (e: PointerEvent<HTMLDivElement>) => {
    if (!isFloating) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus();
    setIsInteracting(true);
    e.currentTarget.setPointerCapture(e.pointerId);

    dragStateRef.current = {
      type: 'resize',
      dir,
      startX: e.clientX,
      startY: e.clientY,
      startRect: { ...rect },
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const s = state.startRect;

    if (state.type === 'drag') {
      onRectChange(
        clampRect({
          x: s.x + dx,
          y: s.y + dy,
          width: s.width,
          height: s.height,
        })
      );
      return;
    }

    if (state.type === 'resize' && state.dir) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let nextX = s.x;
      const nextY = s.y;
      let nextW = s.width;
      let nextH = s.height;

      if (state.dir.includes('e')) {
        nextW = Math.max(minWidth, Math.min(vw - s.x - 12, s.width + dx));
      }
      if (state.dir.includes('s')) {
        nextH = Math.max(minHeight, Math.min(vh - s.y - 12, s.height + dy));
      }
      if (state.dir.includes('w')) {
        const maxDelta = s.width - minWidth;
        const clampedDx = Math.min(maxDelta, Math.max(12 - s.x, dx));
        nextX = s.x + clampedDx;
        nextW = s.width - clampedDx;
      }

      onRectChange({ x: nextX, y: nextY, width: nextW, height: nextH });
    }
  };

  const endInteraction = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    setIsInteracting(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const floatingStyle: CSSProperties | undefined = isFloating
    ? {
        position: 'fixed',
        left: 0,
        top: 0,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`,
        zIndex,
        willChange: isInteracting ? 'transform, width, height' : 'auto',
      }
    : undefined;

  return (
    <div
      ref={panelRef}
      style={floatingStyle}
      onPointerDown={() => {
        if (isFloating) onFocus();
      }}
      className={`flex flex-col bg-white dark:bg-[#15151a] border rounded-xl overflow-hidden ${
        isFloating
          ? 'border-amber-500/45 shadow-2xl shadow-black/60'
          : `border-stone-200 dark:border-amber-500/[0.14] ${dockedClassName}`
      } ${isInteracting ? 'select-none' : ''}`}
    >
      <div
        onPointerDown={startDrag}
        onPointerMove={handlePointerMove}
        onPointerUp={endInteraction}
        onPointerCancel={endInteraction}
        style={{ touchAction: isFloating ? 'none' : 'auto' }}
        className={`h-11 px-4 border-b border-stone-200 dark:border-amber-500/[0.12] bg-stone-50 dark:bg-[#191920] flex items-center justify-between gap-3 shrink-0 ${
          isFloating ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isFloating && (
            <GripHorizontal className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
          )}
          <span className="text-xs font-display font-semibold text-stone-900 dark:text-stone-100 truncate">
            {title}
          </span>
          {subtitle && (
            <span className="hidden sm:inline text-xs text-stone-500 dark:text-stone-400 truncate">
              · {subtitle}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {headerRight}
          <button
            type="button"
            onClick={handleFloatButtonClick}
            title={isFloating ? `Dock ${title}` : `Float ${title}`}
            className={`min-h-[28px] px-2.5 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isFloating
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400 hover:bg-amber-500/25 border border-amber-500/40'
                : 'bg-stone-200/80 dark:bg-[#22222b] text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-white border border-stone-300 dark:border-white/[0.08]'
            }`}
          >
            {isFloating ? (
              <>
                <Minimize2 className="w-3 h-3" />
                <span>Dock</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3 h-3" />
                <span>Float</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className={`flex-1 min-h-0 overflow-auto ${bodyClassName}`}>{children}</div>

      {isFloating && (
        <>
          <div
            onPointerDown={startResize('e')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            style={{ touchAction: 'none' }}
            className="absolute top-11 right-0 bottom-3 w-2 cursor-ew-resize hover:bg-amber-500/25 transition-colors"
          />
          <div
            onPointerDown={startResize('w')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            style={{ touchAction: 'none' }}
            className="absolute top-11 left-0 bottom-3 w-2 cursor-ew-resize hover:bg-amber-500/25 transition-colors"
          />
          <div
            onPointerDown={startResize('s')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            style={{ touchAction: 'none' }}
            className="absolute left-3 right-3 bottom-0 h-2 cursor-ns-resize hover:bg-amber-500/25 transition-colors"
          />
          <div
            onPointerDown={startResize('sw')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            style={{ touchAction: 'none' }}
            className="absolute left-0 bottom-0 w-3.5 h-3.5 cursor-nesw-resize"
          />
          <div
            onPointerDown={startResize('se')}
            onPointerMove={handlePointerMove}
            onPointerUp={endInteraction}
            onPointerCancel={endInteraction}
            style={{ touchAction: 'none' }}
            aria-label={`Resize ${title}`}
            className="absolute right-0 bottom-0 w-5 h-5 cursor-nwse-resize flex items-end justify-end p-1 group"
          >
            <svg
              viewBox="0 0 10 10"
              className="w-2.5 h-2.5 text-stone-400 group-hover:text-amber-500 transition-colors"
              fill="currentColor"
            >
              <path d="M9 1v8H1L9 1z" />
            </svg>
          </div>
        </>
      )}
    </div>
  );
}
