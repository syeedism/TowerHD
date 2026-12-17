import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { GripHorizontal, Maximize2, Minimize2, Pin, PictureInPicture2 } from 'lucide-react';
import { aureliaAudio } from './aureliaAudio';

export type AureliaPanelId = 'board' | 'bet' | 'autobet' | 'stats';

export interface FloatingGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface AureliaDockablePanelProps {
  id: AureliaPanelId;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  isFloating: boolean;
  zIndex: number;
  geometry: FloatingGeometry;
  minWidth?: number;
  minHeight?: number;
  headerActions?: ReactNode;
  className?: string;
  onToggleFloat: (id: AureliaPanelId) => void;
  onGeometryChange: (id: AureliaPanelId, next: FloatingGeometry) => void;
  onBringToFront: (id: AureliaPanelId) => void;
  children: ReactNode;
}

export function AureliaDockablePanel({
  id,
  title,
  subtitle,
  icon,
  isFloating,
  zIndex,
  geometry,
  minWidth = 280,
  minHeight = 220,
  headerActions,
  className = '',
  onToggleFloat,
  onGeometryChange,
  onBringToFront,
  children,
}: AureliaDockablePanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [interacting, setInteracting] = useState<'drag' | 'resize' | null>(null);

  const clampGeometry = useCallback(
    (g: FloatingGeometry): FloatingGeometry => {
      if (typeof window === 'undefined') return g;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const maxW = Math.max(minWidth, vw - 24);
      const maxH = Math.max(minHeight, vh - 80);
      const width = Math.min(maxW, Math.max(minWidth, g.width));
      const height = Math.min(maxH, Math.max(minHeight, g.height));
      const x = Math.min(Math.max(8, vw - width - 8), Math.max(8, g.x));
      const y = Math.min(Math.max(64, vh - 80), Math.max(64, g.y));
      return { x, y, width, height };
    },
    [minWidth, minHeight]
  );

  // Clamp when viewport resizes
  useEffect(() => {
    if (!isFloating) return;
    const onResize = () => {
      onGeometryChange(id, clampGeometry(geometry));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isFloating, id, geometry, clampGeometry, onGeometryChange]);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isFloating) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input') || target.closest('select')) {
      return;
    }
    e.preventDefault();
    onBringToFront(id);
    setInteracting('drag');

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = geometry.x;
    const origY = geometry.y;
    let latest = { ...geometry };

    const el = panelRef.current;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      latest = clampGeometry({
        ...geometry,
        x: origX + dx,
        y: origY + dy,
      });

      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        if (el) {
          el.style.transform = `translate3d(${latest.x}px, ${latest.y}px, 0)`;
        }
      });
    };

    const onUp = () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      setInteracting(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      onGeometryChange(id, latest);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startResize = (
    edge: 'e' | 's' | 'se',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (!isFloating) return;
    e.preventDefault();
    e.stopPropagation();
    onBringToFront(id);
    setInteracting('resize');

    const startX = e.clientX;
    const startY = e.clientY;
    const origW = geometry.width;
    const origH = geometry.height;
    let latest = { ...geometry };

    const el = panelRef.current;
    e.currentTarget.setPointerCapture(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      const dx = edge === 's' ? 0 : ev.clientX - startX;
      const dy = edge === 'e' ? 0 : ev.clientY - startY;
      latest = clampGeometry({
        ...geometry,
        width: origW + dx,
        height: origH + dy,
      });

      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        if (el) {
          el.style.width = `${latest.width}px`;
          el.style.height = `${latest.height}px`;
          el.style.transform = `translate3d(${latest.x}px, ${latest.y}px, 0)`;
        }
      });
    };

    const onUp = () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      setInteracting(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      onGeometryChange(id, latest);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const containerStyle = isFloating
    ? {
        position: 'fixed' as const,
        left: 0,
        top: 0,
        transform: `translate3d(${geometry.x}px, ${geometry.y}px, 0)`,
        width: `${geometry.width}px`,
        height: `${geometry.height}px`,
        zIndex,
        willChange: interacting ? ('transform, width, height' as const) : ('auto' as const),
      }
    : undefined;

  return (
    <section
      ref={panelRef}
      data-panel-id={id}
      data-floating={isFloating ? 'true' : 'false'}
      onPointerDown={() => {
        if (isFloating) onBringToFront(id);
      }}
      style={containerStyle}
      className={`not-italic flex flex-col rounded-2xl border bg-[#15171D]/95 backdrop-blur-md text-stone-100 ${
        isFloating
          ? 'border-[#F5C438]/55 shadow-[0_24px_60px_rgba(0,0,0,0.72),0_0_24px_rgba(245,196,56,0.14)] overflow-hidden'
          : 'border-[#272A36] shadow-[0_12px_32px_rgba(0,0,0,0.42)]'
      } ${interacting ? 'select-none ring-1 ring-[#F5C438]/60' : ''} ${className}`}
    >
      {/* Header Bar (drag handle when floating) */}
      <div
        onPointerDown={startDrag}
        style={isFloating ? { touchAction: 'none' } : undefined}
        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#252834] bg-[#12141A]/90 rounded-t-2xl shrink-0 ${
          isFloating ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isFloating && (
            <GripHorizontal className="w-3.5 h-3.5 text-[#F5C438]/75 shrink-0" />
          )}
          {icon && <span className="shrink-0">{icon}</span>}
          <div className="min-w-0">
            <div className="text-xs font-bold tracking-wide text-white truncate flex items-center gap-1.5">
              <span>{title}</span>
              {isFloating && (
                <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#F5C438]/15 text-[#F5C438] border border-[#F5C438]/35">
                  Floating
                </span>
              )}
            </div>
            {subtitle && (
              <div className="text-[10px] font-mono text-stone-400 truncate">
                {subtitle}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerActions}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              aureliaAudio.unlockAndStart();
              aureliaAudio.playPanelToggle();
              onToggleFloat(id);
            }}
            data-testid={`toggle-float-${id}`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              isFloating
                ? 'bg-[#F5C438]/15 hover:bg-[#F5C438]/25 border-[#F5C438]/55 text-[#F5C438]'
                : 'bg-[#1D2029] hover:bg-[#262A36] border-[#2E3242] text-stone-200'
            }`}
            title={isFloating ? `Fix ${title} back into grid` : `Float ${title} window`}
          >
            {isFloating ? (
              <>
                <Pin className="w-3 h-3" />
                <span>Fix</span>
              </>
            ) : (
              <>
                <PictureInPicture2 className="w-3 h-3 text-[#F5C438]" />
                <span>Float</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Panel Body */}
      <div className={`flex-1 min-h-0 ${isFloating ? 'overflow-y-auto' : ''}`}>
        {children}
      </div>

      {/* Smooth multi-edge resize handles when floating */}
      {isFloating && (
        <>
          <div
            onPointerDown={(e) => startResize('e', e)}
            style={{ touchAction: 'none' }}
            className="absolute top-10 right-0 bottom-4 w-2 cursor-ew-resize hover:bg-[#F5C438]/25 transition-colors"
            title="Resize width"
          />
          <div
            onPointerDown={(e) => startResize('s', e)}
            style={{ touchAction: 'none' }}
            className="absolute left-4 right-4 bottom-0 h-2 cursor-ns-resize hover:bg-[#F5C438]/25 transition-colors"
            title="Resize height"
          />
          <div
            onPointerDown={(e) => startResize('se', e)}
            onDoubleClick={() =>
              onGeometryChange(
                id,
                clampGeometry({
                  ...geometry,
                  width: Math.max(minWidth, 400),
                  height: Math.max(minHeight, 440),
                })
              )
            }
            style={{ touchAction: 'none' }}
            data-testid={`resize-se-${id}`}
            className="absolute right-0.5 bottom-0.5 w-5 h-5 cursor-nwse-resize flex items-center justify-center text-stone-400 hover:text-[#F5C438] transition-colors"
            title="Drag to resize · Double-click to reset"
          >
            <Maximize2 className="w-3 h-3 rotate-90 opacity-75" />
          </div>
        </>
      )}
    </section>
  );
}

export function AureliaFixAllIcon() {
  return <Minimize2 className="w-3.5 h-3.5" />;
}
