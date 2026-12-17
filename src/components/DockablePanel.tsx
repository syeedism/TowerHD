import React, { useEffect, useRef, useState } from 'react';
import { GripHorizontal, PictureInPicture2, Pin } from 'lucide-react';
import type { FloatingPosition, PanelId } from '../types/game';

interface DockablePanelProps {
  id: PanelId;
  title: string;
  isFloating: boolean;
  position: FloatingPosition;
  onToggleFloat: (id: PanelId) => void;
  onUpdateGeometry: (
    id: PanelId,
    geom: { x: number; y: number; width?: number; height?: number }
  ) => void;
  onFocus: (id: PanelId) => void;
  className?: string;
  defaultWidth?: number;
  minWidth?: number;
  minHeight?: number;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

type GestureMode = 'drag' | 'resize-se' | 'resize-e' | 'resize-s' | null;

export const DockablePanel: React.FC<DockablePanelProps> = ({
  id,
  title,
  isFloating,
  position,
  onToggleFloat,
  onUpdateGeometry,
  onFocus,
  className = '',
  defaultWidth = 380,
  minWidth = 280,
  minHeight = 220,
  headerExtra,
  children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [gesture, setGesture] = useState<GestureMode>(null);
  const rafRef = useRef<number | null>(null);

  const liveGeom = useRef<{
    x: number;
    y: number;
    width: number | undefined;
    height: number | undefined;
  }>({
    x: position.x,
    y: position.y,
    width: position.width,
    height: position.height,
  });

  const gestureOrigin = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  }>({
    pointerX: 0,
    pointerY: 0,
    startX: 0,
    startY: 0,
    startW: defaultWidth,
    startH: 360,
  });

  useEffect(() => {
    if (!gesture) {
      liveGeom.current = {
        x: position.x,
        y: position.y,
        width: position.width,
        height: position.height,
      };
    }
  }, [position.x, position.y, position.width, position.height, gesture]);

  useEffect(() => {
    if (!gesture || !isFloating) return;

    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const applyToDom = () => {
      rafRef.current = null;
      const el = panelRef.current;
      if (!el) return;
      const g = liveGeom.current;
      el.style.transform = `translate3d(${g.x}px, ${g.y}px, 0)`;
      if (g.width !== undefined) {
        el.style.width = `${g.width}px`;
      }
      if (g.height !== undefined) {
        el.style.height = `${g.height}px`;
      }
    };

    const scheduleFrame = () => {
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(applyToDom);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const orig = gestureOrigin.current;
      const dx = e.clientX - orig.pointerX;
      const dy = e.clientY - orig.pointerY;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const headerTopLimit = 58;

      if (gesture === 'drag') {
        const curW = liveGeom.current.width ?? orig.startW;
        const maxX = Math.max(8, vw - Math.min(curW, vw - 16) - 8);
        const maxY = Math.max(headerTopLimit, vh - 84);
        liveGeom.current.x = Math.min(Math.max(8, orig.startX + dx), maxX);
        liveGeom.current.y = Math.min(Math.max(headerTopLimit, orig.startY + dy), maxY);
      } else {
        const maxAllowedW = Math.max(minWidth, vw - orig.startX - 12);
        const maxAllowedH = Math.max(minHeight, vh - orig.startY - 12);

        if (gesture === 'resize-e' || gesture === 'resize-se') {
          liveGeom.current.width = Math.min(
            Math.max(minWidth, orig.startW + dx),
            maxAllowedW
          );
        }
        if (gesture === 'resize-s' || gesture === 'resize-se') {
          liveGeom.current.height = Math.min(
            Math.max(minHeight, orig.startH + dy),
            maxAllowedH
          );
        }
      }

      scheduleFrame();
    };

    const finishGesture = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      document.body.style.userSelect = prevUserSelect;
      onUpdateGeometry(id, {
        x: Math.round(liveGeom.current.x),
        y: Math.round(liveGeom.current.y),
        width:
          liveGeom.current.width !== undefined
            ? Math.round(liveGeom.current.width)
            : undefined,
        height:
          liveGeom.current.height !== undefined
            ? Math.round(liveGeom.current.height)
            : undefined,
      });
      setGesture(null);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', finishGesture);
    window.addEventListener('pointercancel', finishGesture);

    return () => {
      document.body.style.userSelect = prevUserSelect;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishGesture);
      window.removeEventListener('pointercancel', finishGesture);
    };
  }, [gesture, isFloating, id, minWidth, minHeight, onUpdateGeometry]);

  const beginGesture = (mode: GestureMode, e: React.PointerEvent<HTMLElement>) => {
    if (!isFloating || !mode) return;
    if (mode === 'drag') {
      const target = e.target as HTMLElement;
      if (target.closest('button, input, select, a')) return;
    }

    e.preventDefault();
    e.stopPropagation();
    onFocus(id);

    const el = panelRef.current;
    const rect = el?.getBoundingClientRect();
    const currentW = position.width ?? rect?.width ?? defaultWidth;
    const currentH = position.height ?? rect?.height ?? 360;

    gestureOrigin.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: position.x,
      startY: position.y,
      startW: currentW,
      startH: currentH,
    };
    liveGeom.current = {
      x: position.x,
      y: position.y,
      width: position.width,
      height: position.height,
    };
    setGesture(mode);
  };

  if (isFloating) {
    const clampedMaxWidth = `calc(100vw - 16px)`;
    const resolvedWidth = position.width ?? defaultWidth;

    return (
      <section
        ref={panelRef}
        data-panel-id={id}
        data-floating="true"
        onPointerDown={() => onFocus(id)}
        style={{
          left: 0,
          top: 0,
          transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
          width: `${resolvedWidth}px`,
          maxWidth: clampedMaxWidth,
          height: position.height ? `${position.height}px` : undefined,
          maxHeight: 'calc(100vh - 70px)',
          zIndex: position.zIndex,
          willChange: gesture ? 'transform, width, height' : undefined,
        }}
        className={`fixed rounded-xl bg-[#15171D] border flex flex-col shadow-[0_24px_64px_rgba(0,0,0,0.82)] ${
          gesture
            ? 'border-[#F5C438] ring-2 ring-[#F5C438]/40'
            : 'border-[#F5C438]/40'
        }`}
      >
        {/* Drag Handle Header */}
        <div
          onPointerDown={(e) => beginGesture('drag', e)}
          style={{ touchAction: 'none' }}
          className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#252834] bg-[#191C24] rounded-t-xl cursor-grab active:cursor-grabbing select-none shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <GripHorizontal className="w-4 h-4 text-[#F5C438]/80 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#F3F4F6] truncate">{title}</h2>
            {headerExtra}
          </div>
          <button
            type="button"
            onClick={() => onToggleFloat(id)}
            aria-label={`Fix ${title} back to layout`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#F5C438]/15 text-[#F5C438] border border-[#F5C438]/40 hover:bg-[#F5C438]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pin className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Fix</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-4 overflow-y-auto flex-1 min-h-0">{children}</div>

        {/* Right Edge Resize Handle */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={`Resize ${title} width`}
          onPointerDown={(e) => beginGesture('resize-e', e)}
          style={{ touchAction: 'none' }}
          className="hidden sm:block absolute top-10 right-0 bottom-4 w-2 cursor-ew-resize hover:bg-[#F5C438]/25 transition-colors"
        />

        {/* Bottom Edge Resize Handle */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label={`Resize ${title} height`}
          onPointerDown={(e) => beginGesture('resize-s', e)}
          style={{ touchAction: 'none' }}
          className="hidden sm:block absolute left-3 right-4 bottom-0 h-2 cursor-ns-resize hover:bg-[#F5C438]/25 transition-colors"
        />

        {/* Bottom-Right Corner Resize Grip */}
        <button
          type="button"
          aria-label={`Resize ${title}`}
          onPointerDown={(e) => beginGesture('resize-se', e)}
          style={{ touchAction: 'none' }}
          className="absolute right-0 bottom-0 w-5 h-5 flex items-end justify-end p-1 cursor-nwse-resize text-[#6E7585] hover:text-[#F5C438] transition-colors rounded-br-xl"
        >
          <svg viewBox="0 0 12 12" className="w-3 h-3" aria-hidden="true">
            <path
              d="M11 3L3 11M11 7L7 11"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </section>
    );
  }

  return (
    <section
      ref={panelRef}
      data-panel-id={id}
      data-floating="false"
      className={`rounded-xl bg-[#15171D] border border-[#242733] flex flex-col ${className}`}
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#222530]">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="text-sm font-semibold text-[#F3F4F6] truncate">{title}</h2>
          {headerExtra}
        </div>
        <button
          type="button"
          onClick={() => onToggleFloat(id)}
          aria-label={`Float ${title}`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#1C1F27] text-[#C5CAD6] border border-[#2E3240] hover:border-[#F5C438]/50 hover:text-[#F5C438] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <PictureInPicture2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Float</span>
        </button>
      </div>
      <div className="p-4 flex-1">{children}</div>
    </section>
  );
};
