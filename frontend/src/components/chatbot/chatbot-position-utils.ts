export interface ChatbotPoint {
  x: number;
  y: number;
}

export interface ChatbotSize {
  width: number;
  height: number;
}

export interface ChatbotViewport {
  width: number;
  height: number;
}

export const CHATBOT_POSITION_STORAGE_KEY = 'lifeline-grid:chatbot-position:v1';
export const VIEWPORT_SAFE_MARGIN_PX = 12;
export const DRAG_THRESHOLD_PX = 6;
export const KEYBOARD_STEP_PX = 16;
export const KEYBOARD_LARGE_STEP_PX = 48;

const ASSISTANT_ROLE_MAP: Readonly<Record<string, string>> = {
  AST_PATIENT: 'patient',
  AST_DISPATCHER: 'dispatcher',
  AST_AMBULANCE: 'ambulance',
  AST_HOSPITAL: 'hospital',
  AST_CLINICIAN: 'clinician',
  AST_ADMIN: 'admin',
};

export function resolveChatbotRoleKey(assistantId: string | null | undefined): string {
  if (!assistantId) return 'default';
  return ASSISTANT_ROLE_MAP[assistantId] ?? assistantId.toLowerCase();
}

export function isValidPoint(value: unknown): value is ChatbotPoint {
  if (!value || typeof value !== 'object') return false;
  const pt = value as Record<string, unknown>;
  return (
    typeof pt.x === 'number' &&
    typeof pt.y === 'number' &&
    Number.isFinite(pt.x) &&
    Number.isFinite(pt.y)
  );
}

export function readViewport(): ChatbotViewport {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 800 };
  }
  const vv = window.visualViewport;
  return {
    width: Math.max(240, vv ? vv.width : window.innerWidth),
    height: Math.max(240, vv ? vv.height : window.innerHeight),
  };
}

export function clampChatbotPosition(
  point: ChatbotPoint,
  size: ChatbotSize,
  viewport: ChatbotViewport,
  margin = VIEWPORT_SAFE_MARGIN_PX
): ChatbotPoint {
  const maxX = Math.max(margin, viewport.width - size.width - margin);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  return {
    x: Math.round(Math.min(Math.max(point.x, margin), maxX)),
    y: Math.round(Math.min(Math.max(point.y, margin), maxY)),
  };
}

export function getDefaultLauncherPosition(
  size: ChatbotSize,
  viewport: ChatbotViewport
): ChatbotPoint {
  const isDesktop = viewport.width >= 1024;
  const rightInset = viewport.width >= 640 ? 20 : 16;
  const bottomInset = isDesktop ? 20 : 78;
  return clampChatbotPosition(
    {
      x: viewport.width - size.width - rightInset,
      y: viewport.height - size.height - bottomInset,
    },
    size,
    viewport
  );
}

/**
 * Computes the expanded chat panel's top-left viewport coordinate relative
 * to the launcher so it never clips off-screen.
 */
export function computeExpandedPanelPosition(
  launcherPos: ChatbotPoint,
  launcherSize: ChatbotSize,
  panelSize: ChatbotSize,
  viewport: ChatbotViewport,
  margin = VIEWPORT_SAFE_MARGIN_PX,
  gap = 10
): ChatbotPoint {
  // On narrow mobile screens, anchor centered horizontally at the bottom safe area
  if (viewport.width < 640) {
    return clampChatbotPosition(
      {
        x: Math.round((viewport.width - panelSize.width) / 2),
        y: viewport.height - panelSize.height - Math.max(margin, 12),
      },
      panelSize,
      viewport,
      Math.min(margin, 8)
    );
  }

  // Prefer opening above the launcher; flip below if insufficient space above
  const fitsAbove = launcherPos.y - gap - panelSize.height >= margin;
  const preferredY = fitsAbove
    ? launcherPos.y - gap - panelSize.height
    : launcherPos.y + launcherSize.height + gap;

  // Prefer right-aligning with launcher; shift left-aligned if near left edge
  const rightAlignedX = launcherPos.x + launcherSize.width - panelSize.width;
  const leftAlignedX = launcherPos.x;
  const preferredX =
    rightAlignedX >= margin ? rightAlignedX : leftAlignedX;

  return clampChatbotPosition(
    { x: preferredX, y: preferredY },
    panelSize,
    viewport,
    margin
  );
}

export function readStoredChatbotPositions(): Record<string, ChatbotPoint> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CHATBOT_POSITION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, ChatbotPoint> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (isValidPoint(val)) {
        out[key] = { x: val.x, y: val.y };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function loadChatbotPositionForRole(roleKey: string): ChatbotPoint | null {
  const map = readStoredChatbotPositions();
  return map[roleKey] ?? null;
}

export function saveChatbotPositionForRole(roleKey: string, point: ChatbotPoint): void {
  if (typeof window === 'undefined' || !isValidPoint(point)) return;
  try {
    const existing = readStoredChatbotPositions();
    existing[roleKey] = { x: Math.round(point.x), y: Math.round(point.y) };
    window.localStorage.setItem(CHATBOT_POSITION_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // Storage quota or privacy mode — ignore silently without breaking UX
  }
}

export function removeChatbotPositionForRole(roleKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readStoredChatbotPositions();
    if (!(roleKey in existing)) return;
    delete existing[roleKey];
    window.localStorage.setItem(CHATBOT_POSITION_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage errors silently
  }
}
