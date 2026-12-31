import { describe, expect, it } from 'vitest';
import {
  clampChatbotPosition,
  computeExpandedPanelPosition,
  getDefaultLauncherPosition,
  isValidPoint,
  resolveChatbotRoleKey,
} from '../../frontend/src/components/chatbot/chatbot-position-utils';
import { isPointerDragHeld } from '../../frontend/src/components/chatbot/useDraggableChatbot';

describe('Draggable chatbot position utilities', () => {
  it('maps all six assistant IDs to distinct independent role keys', () => {
    const ids = [
      'AST_PATIENT',
      'AST_DISPATCHER',
      'AST_AMBULANCE',
      'AST_HOSPITAL',
      'AST_CLINICIAN',
      'AST_ADMIN',
    ];
    const keys = ids.map(resolveChatbotRoleKey);
    expect(keys).toEqual(['patient', 'dispatcher', 'ambulance', 'hospital', 'clinician', 'admin']);
    expect(new Set(keys).size).toBe(6);
  });

  it('validates stored coordinate shapes and rejects malformed values', () => {
    expect(isValidPoint({ x: 100, y: 200 })).toBe(true);
    expect(isValidPoint({ x: NaN, y: 200 })).toBe(false);
    expect(isValidPoint({ x: Infinity, y: 0 })).toBe(false);
    expect(isValidPoint({ x: '100', y: 200 })).toBe(false);
    expect(isValidPoint(null)).toBe(false);
  });

  it('clamps positions strictly within visible viewport safe margins', () => {
    const vp = { width: 1440, height: 900 };
    const size = { width: 196, height: 58 };
    expect(clampChatbotPosition({ x: -200, y: -50 }, size, vp, 12)).toEqual({ x: 12, y: 12 });
    expect(clampChatbotPosition({ x: 9999, y: 9999 }, size, vp, 12)).toEqual({
      x: 1440 - 196 - 12,
      y: 900 - 58 - 12,
    });
  });

  it('computes safe default bottom-right desktop position', () => {
    const pos = getDefaultLauncherPosition({ width: 196, height: 58 }, { width: 1440, height: 900 });
    expect(pos.x).toBe(1440 - 196 - 20);
    expect(pos.y).toBe(900 - 58 - 20);
  });

  it('flips expanded panel below launcher when near top edge and left-aligns near left edge', () => {
    const vp = { width: 1440, height: 900 };
    const lSize = { width: 196, height: 58 };
    const pSize = { width: 532, height: 600 };

    // Top-left launcher -> must open BELOW and LEFT-ALIGNED inside viewport
    const topLeftPanel = computeExpandedPanelPosition({ x: 20, y: 20 }, lSize, pSize, vp);
    expect(topLeftPanel.y).toBeGreaterThanOrEqual(78);
    expect(topLeftPanel.x).toBe(20);

    // Bottom-right launcher -> must open ABOVE and RIGHT-ALIGNED inside viewport
    const bottomRightPanel = computeExpandedPanelPosition({ x: 1220, y: 820 }, lSize, pSize, vp);
    expect(bottomRightPanel.y).toBeLessThan(820);
    expect(bottomRightPanel.x + pSize.width).toBeLessThanOrEqual(1440 - 12);
  });

  it('rejects mouse hover pointermove events when left button is not held down', () => {
    expect(isPointerDragHeld('mouse', 0)).toBe(false);
    expect(isPointerDragHeld('mouse', 2)).toBe(false);
    expect(isPointerDragHeld('mouse', 1)).toBe(true);
    expect(isPointerDragHeld('mouse', 3)).toBe(true);
    expect(isPointerDragHeld('touch', 0)).toBe(true);
  });
});
