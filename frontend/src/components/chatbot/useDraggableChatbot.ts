import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  DRAG_THRESHOLD_PX,
  KEYBOARD_LARGE_STEP_PX,
  KEYBOARD_STEP_PX,
  clampChatbotPosition,
  computeExpandedPanelPosition,
  getDefaultLauncherPosition,
  loadChatbotPositionForRole,
  readViewport,
  removeChatbotPositionForRole,
  saveChatbotPositionForRole,
  type ChatbotPoint,
  type ChatbotSize,
} from './chatbot-position-utils';

/**
 * Strict button-press guard: a mouse/pen pointermove event must NEVER move
 * a chatbot unless the primary button is physically held down (`buttons & 1`).
 */
export function isPointerDragHeld(pointerType: string, buttons: number): boolean {
  if (pointerType === 'mouse') {
    return (buttons & 1) === 1;
  }
  return true;
}

interface DragSession {
  target: 'launcher' | 'panel';
  pointerId: number;
  capturedEl: HTMLElement | null;
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
  elementSize: ChatbotSize;
  moved: boolean;
}

const FALLBACK_LAUNCHER_SIZE: ChatbotSize = { width: 196, height: 58 };
const FALLBACK_PANEL_SIZE: ChatbotSize = { width: 532, height: 680 };

interface UseDraggableChatbotOptions {
  roleKey: string;
  open: boolean;
  launcherRef: React.RefObject<HTMLElement | null>;
  panelRef: React.RefObject<HTMLElement | null>;
}

/**
 * Shared, reusable drag-and-drop & viewport-clamping hook for all six
 * Lifeline Grid floating AI assistants (MIRA, VECTOR, RELAY, HAVEN, CLARITY, SENTINEL).
 * Uses Pointer Events + pointer capture + rAF direct CSS transform updates
 * so dragging stays silky-smooth with zero high-frequency React re-renders.
 */
export function useDraggableChatbot({
  roleKey,
  open,
  launcherRef,
  panelRef,
}: UseDraggableChatbotOptions) {
  const [launcherPos, setLauncherPos] = useState<ChatbotPoint | null>(null);
  const [panelPos, setPanelPos] = useState<ChatbotPoint | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [repositionMode, setRepositionMode] = useState(false);

  const dragSessionRef = useRef<DragSession | null>(null);
  const cleanupGlobalListenersRef = useRef<(() => void) | null>(null);
  const suppressNextClickRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const pendingPointRef = useRef<ChatbotPoint | null>(null);
  const savedBeforeKeyboardRef = useRef<ChatbotPoint | null>(null);
  const lastLauncherPosRef = useRef<ChatbotPoint>({ x: 0, y: 0 });
  const lastPanelPosRef = useRef<ChatbotPoint>({ x: 0, y: 0 });

  const measureLauncherSize = useCallback((): ChatbotSize => {
    const el = launcherRef.current;
    if (!el) return FALLBACK_LAUNCHER_SIZE;
    const rect = el.getBoundingClientRect();
    return {
      width: rect.width > 0 ? rect.width : FALLBACK_LAUNCHER_SIZE.width,
      height: rect.height > 0 ? rect.height : FALLBACK_LAUNCHER_SIZE.height,
    };
  }, [launcherRef]);

  const measurePanelSize = useCallback((): ChatbotSize => {
    const el = panelRef.current;
    if (!el) return FALLBACK_PANEL_SIZE;
    const rect = el.getBoundingClientRect();
    return {
      width: rect.width > 0 ? rect.width : FALLBACK_PANEL_SIZE.width,
      height: rect.height > 0 ? rect.height : FALLBACK_PANEL_SIZE.height,
    };
  }, [panelRef]);

  const applyTransform = useCallback((el: HTMLElement | null, point: ChatbotPoint) => {
    if (!el) return;
    el.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
  }, []);

  // Restore role-specific position on mount or when switching workspace role
  useLayoutEffect(() => {
    const viewport = readViewport();
    const lSize = measureLauncherSize();
    const stored = loadChatbotPositionForRole(roleKey);
    const initial = stored
      ? clampChatbotPosition(stored, lSize, viewport)
      : getDefaultLauncherPosition(lSize, viewport);

    lastLauncherPosRef.current = initial;
    setLauncherPos(initial);
    setPanelPos(null);
    setRepositionMode(false);
  }, [roleKey, measureLauncherSize]);

  // Compute intelligent viewport-fitted expanded panel position when opened
  useLayoutEffect(() => {
    if (!open) {
      setPanelPos(null);
      return;
    }
    const viewport = readViewport();
    const lSize = measureLauncherSize();
    const pSize = measurePanelSize();
    const baseLauncher = lastLauncherPosRef.current;
    const clampedLauncher = clampChatbotPosition(baseLauncher, lSize, viewport);
    const computedPanel = computeExpandedPanelPosition(clampedLauncher, lSize, pSize, viewport);
    lastPanelPosRef.current = computedPanel;
    setPanelPos(computedPanel);
  }, [open, measureLauncherSize, measurePanelSize]);

  // Re-clamp on resize, orientationchange, and visualViewport changes
  useEffect(() => {
    function handleViewportChange() {
      if (dragSessionRef.current) return;
      const viewport = readViewport();
      const lSize = measureLauncherSize();
      const clampedL = clampChatbotPosition(lastLauncherPosRef.current, lSize, viewport);
      lastLauncherPosRef.current = clampedL;
      setLauncherPos(clampedL);

      if (open) {
        const pSize = measurePanelSize();
        const clampedP = clampChatbotPosition(lastPanelPosRef.current, pSize, viewport);
        lastPanelPosRef.current = clampedP;
        setPanelPos(clampedP);
      }
    }

    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
    window.visualViewport?.addEventListener('resize', handleViewportChange);
    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
      cleanupGlobalListenersRef.current?.();
      cleanupGlobalListenersRef.current = null;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [open, measureLauncherSize, measurePanelSize]);

  const scheduleApply = useCallback(
    (target: 'launcher' | 'panel', point: ChatbotPoint) => {
      pendingPointRef.current = point;
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const pt = pendingPointRef.current;
        if (!pt) return;
        const el = target === 'launcher' ? launcherRef.current : panelRef.current;
        applyTransform(el, pt);
      });
    },
    [applyTransform, launcherRef, panelRef]
  );

  const finishDrag = useCallback(
    (pointerId?: number, commitPosition = true) => {
      const session = dragSessionRef.current;
      if (!session) return;
      if (pointerId !== undefined && session.pointerId !== pointerId) return;

      // Immediately detach global safety listeners & release pointer capture
      cleanupGlobalListenersRef.current?.();
      cleanupGlobalListenersRef.current = null;
      try {
        if (session.capturedEl?.hasPointerCapture?.(session.pointerId)) {
          session.capturedEl.releasePointerCapture(session.pointerId);
        }
      } catch {
        // Ignore release errors when element already lost capture or unmounted
      }

      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      const finalPt = pendingPointRef.current;
      pendingPointRef.current = null;
      dragSessionRef.current = null;
      setIsDragging(false);

      if (!commitPosition || !session.moved || !finalPt) return;

      if (session.target === 'launcher') {
        suppressNextClickRef.current = true;
        lastLauncherPosRef.current = finalPt;
        setLauncherPos(finalPt);
        saveChatbotPositionForRole(roleKey, finalPt);
        if (open) {
          const vp = readViewport();
          const pSize = measurePanelSize();
          const nextPanel = computeExpandedPanelPosition(
            finalPt,
            session.elementSize,
            pSize,
            vp
          );
          lastPanelPosRef.current = nextPanel;
          setPanelPos(nextPanel);
        }
      } else {
        lastPanelPosRef.current = finalPt;
        setPanelPos(finalPt);
        // Sync launcher logically below/near the dragged panel's bottom-right corner
        const vp = readViewport();
        const lSize = measureLauncherSize();
        const syncedLauncher = clampChatbotPosition(
          {
            x: finalPt.x + session.elementSize.width - lSize.width,
            y: Math.min(vp.height - lSize.height - 12, finalPt.y + session.elementSize.height + 10),
          },
          lSize,
          vp
        );
        lastLauncherPosRef.current = syncedLauncher;
        setLauncherPos(syncedLauncher);
        saveChatbotPositionForRole(roleKey, syncedLauncher);
      }
    },
    [measureLauncherSize, measurePanelSize, open, roleKey]
  );

  const beginDrag = useCallback(
    (target: 'launcher' | 'panel', e: ReactPointerEvent<HTMLElement>) => {
      // Only accept an explicit primary press (left mouse button physically held down)
      if (!e.isPrimary) return;
      if (e.pointerType === 'mouse' && (e.button !== 0 || (e.buttons & 1) !== 1)) return;
      // Clean up any stale prior session defensively
      if (dragSessionRef.current) {
        finishDrag(undefined, false);
      }
      // Never hijack clicks on nested buttons/inputs inside the expanded header
      if (target === 'panel' && (e.target as HTMLElement).closest('button, input, select, textarea, a')) {
        return;
      }

      const origin = target === 'launcher' ? lastLauncherPosRef.current : lastPanelPosRef.current;
      const elementSize = target === 'launcher' ? measureLauncherSize() : measurePanelSize();
      const targetEl = e.currentTarget;

      dragSessionRef.current = {
        target,
        pointerId: e.pointerId,
        capturedEl: targetEl,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: origin.x,
        originY: origin.y,
        elementSize,
        moved: false,
      };
      pendingPointRef.current = origin;

      // Global safety cleanup: guarantees drag ALWAYS stops on release off-window,
      // cancelled gesture, tab switch, or Safari trackpad interruption.
      const onGlobalUp = (ev: PointerEvent) => finishDrag(ev.pointerId, true);
      const onGlobalCancel = (ev: PointerEvent) => finishDrag(ev.pointerId, false);
      const onWindowBlur = () => finishDrag(undefined, false);
      const onVisibilityChange = () => {
        if (document.visibilityState === 'hidden') finishDrag(undefined, false);
      };
      window.addEventListener('pointerup', onGlobalUp, { passive: true });
      window.addEventListener('pointercancel', onGlobalCancel, { passive: true });
      window.addEventListener('blur', onWindowBlur);
      document.addEventListener('visibilitychange', onVisibilityChange);
      cleanupGlobalListenersRef.current = () => {
        window.removeEventListener('pointerup', onGlobalUp);
        window.removeEventListener('pointercancel', onGlobalCancel);
        window.removeEventListener('blur', onWindowBlur);
        document.removeEventListener('visibilitychange', onVisibilityChange);
      };

      try {
        targetEl.setPointerCapture(e.pointerId);
      } catch {
        // Fallback silently if pointer capture is unsupported
      }
    },
    [finishDrag, measureLauncherSize, measurePanelSize]
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const session = dragSessionRef.current;
      if (!session || session.pointerId !== e.pointerId) return;

      // Hover / no-button guard: if the left mouse button is NOT physically held down,
      // immediately terminate the stale session and NEVER move the chatbot.
      if (!isPointerDragHeld(e.pointerType, e.buttons)) {
        finishDrag(e.pointerId, session.moved);
        return;
      }

      const dx = e.clientX - session.startClientX;
      const dy = e.clientY - session.startClientY;

      if (!session.moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        session.moved = true;
        setIsDragging(true);
      }

      const viewport = readViewport();
      const next = clampChatbotPosition(
        { x: session.originX + dx, y: session.originY + dy },
        session.elementSize,
        viewport
      );
      scheduleApply(session.target, next);
    },
    [finishDrag, scheduleApply]
  );

  const handleLauncherClickCapture = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  const resetPosition = useCallback(() => {
    removeChatbotPositionForRole(roleKey);
    const vp = readViewport();
    const lSize = measureLauncherSize();
    const def = getDefaultLauncherPosition(lSize, vp);
    lastLauncherPosRef.current = def;
    setLauncherPos(def);
    setRepositionMode(false);
    if (open) {
      const pSize = measurePanelSize();
      const nextPanel = computeExpandedPanelPosition(def, lSize, pSize, vp);
      lastPanelPosRef.current = nextPanel;
      setPanelPos(nextPanel);
    }
  }, [measureLauncherSize, measurePanelSize, open, roleKey]);

  const handleLauncherKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLElement>) => {
      // Alt+R resets to default bottom-right position
      if (e.altKey && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        resetPosition();
        return;
      }

      // Alt+M toggles keyboard reposition mode
      if (e.altKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        setRepositionMode((prev) => {
          if (!prev) {
            savedBeforeKeyboardRef.current = { ...lastLauncherPosRef.current };
          }
          return !prev;
        });
        return;
      }

      if (!repositionMode) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        const prev = savedBeforeKeyboardRef.current;
        if (prev) {
          lastLauncherPosRef.current = prev;
          setLauncherPos(prev);
        }
        setRepositionMode(false);
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        saveChatbotPositionForRole(roleKey, lastLauncherPosRef.current);
        setRepositionMode(false);
        return;
      }

      const step = e.shiftKey ? KEYBOARD_LARGE_STEP_PX : KEYBOARD_STEP_PX;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;

      e.preventDefault();
      e.stopPropagation();
      const vp = readViewport();
      const lSize = measureLauncherSize();
      const next = clampChatbotPosition(
        { x: lastLauncherPosRef.current.x + dx, y: lastLauncherPosRef.current.y + dy },
        lSize,
        vp
      );
      lastLauncherPosRef.current = next;
      setLauncherPos(next);
    },
    [measureLauncherSize, repositionMode, resetPosition, roleKey]
  );

  const launcherDragProps = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => beginDrag('launcher', e),
    onPointerMove: handlePointerMove,
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => finishDrag(e.pointerId, true),
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => finishDrag(e.pointerId, false),
    onLostPointerCapture: () => finishDrag(undefined, true),
    onClickCapture: handleLauncherClickCapture,
    onKeyDown: handleLauncherKeyDown,
  };

  const headerDragProps = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => beginDrag('panel', e),
    onPointerMove: handlePointerMove,
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => finishDrag(e.pointerId, true),
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => finishDrag(e.pointerId, false),
    onLostPointerCapture: () => finishDrag(undefined, true),
  };

  return {
    launcherPos,
    panelPos,
    isDragging,
    repositionMode,
    launcherDragProps,
    headerDragProps,
    resetPosition,
  };
}
