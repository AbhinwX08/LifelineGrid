const LOGIN_WORKSPACE_TITLES: Readonly<Record<string, string>> = {
  PATIENT: 'Sign In — MIRA Patient | Lifeline Grid',
  DISPATCHER: 'Sign In — VECTOR Dispatcher | Lifeline Grid',
  AMBULANCE: 'Sign In — RELAY Crew | Lifeline Grid',
  HOSPITAL: 'Sign In — HAVEN Hospital | Lifeline Grid',
  CLINICIAN: 'Sign In — CLARITY Clinician | Lifeline Grid',
  ADMIN: 'Sign In — SENTINEL Admin | Lifeline Grid',
};

/**
 * Resolves a distinct, human-readable document.title for every route so open browser
 * tabs never all appear identically labeled as the landing page.
 */
export function resolveRouteDocumentTitle(pathname: string, search = ''): string {
  const normalized = pathname.replace(/\/+$/, '') || '/';

  if (normalized === '/') {
    return 'Lifeline Grid — Every Second Connects a Life to Care';
  }

  if (normalized === '/login') {
    const params = new URLSearchParams(search);
    const ws = params.get('workspace')?.trim().toUpperCase() ?? '';
    return LOGIN_WORKSPACE_TITLES[ws] ?? 'Sign In | Lifeline Grid';
  }

  if (normalized === '/relay/fleet') {
    return 'RELAY — Fleet Selection | Lifeline Grid';
  }

  if (normalized === '/hospital/directory') {
    return 'HAVEN — Hospital Directory | Lifeline Grid';
  }

  const hospSignupMatch = normalized.match(/^\/hospital\/signup\/([^/]+)$/i);
  if (hospSignupMatch?.[1]) {
    const code = decodeURIComponent(hospSignupMatch[1]).toUpperCase();
    return `Sign In — HAVEN ${code} | Lifeline Grid`;
  }

  const hospDashMatch = normalized.match(/^\/hospital\/([^/]+)(?:\/|$)/i);
  if (hospDashMatch?.[1] && hospDashMatch[1].toLowerCase() !== 'directory' && hospDashMatch[1].toLowerCase() !== 'signup') {
    const code = decodeURIComponent(hospDashMatch[1]).toUpperCase();
    return `HAVEN — ${code} Dashboard | Lifeline Grid`;
  }

  const relaySignupMatch = normalized.match(/^\/relay\/signup\/([^/]+)$/i);
  if (relaySignupMatch?.[1]) {
    const code = decodeURIComponent(relaySignupMatch[1]).toUpperCase();
    return `Sign In — RELAY ${code} | Lifeline Grid`;
  }

  const relayDashMatch = normalized.match(/^\/relay\/ambulance\/([^/]+)(?:\/|$)/i);
  if (relayDashMatch?.[1]) {
    const code = decodeURIComponent(relayDashMatch[1]).toUpperCase();
    return `RELAY — ${code} Dashboard | Lifeline Grid`;
  }

  if (normalized === '/patient' || normalized.startsWith('/patient/')) {
    return 'MIRA — Patient Dashboard | Lifeline Grid';
  }
  if (normalized === '/dispatcher' || normalized.startsWith('/dispatcher/')) {
    return 'VECTOR — Dispatcher Dashboard | Lifeline Grid';
  }
  if (normalized === '/ambulance' || normalized.startsWith('/ambulance/')) {
    return 'RELAY — Ambulance Dashboard | Lifeline Grid';
  }
  if (normalized === '/hospital' || normalized.startsWith('/hospital/')) {
    return 'HAVEN — Hospital Dashboard | Lifeline Grid';
  }
  if (normalized === '/clinician' || normalized.startsWith('/clinician/')) {
    return 'CLARITY — Clinician Dashboard | Lifeline Grid';
  }
  if (normalized === '/admin' || normalized.startsWith('/admin/')) {
    return 'SENTINEL — Admin Dashboard | Lifeline Grid';
  }
  if (normalized === '/select-workspace' || normalized.startsWith('/select-workspace/')) {
    return 'Select Workspace | Lifeline Grid';
  }
  if (normalized === '/intake') {
    return 'Emergency Intake | Lifeline Grid';
  }
  if (normalized === '/family-status') {
    return 'Family Status | Lifeline Grid';
  }
  if (normalized === '/public-stats') {
    return 'Public Stats | Lifeline Grid';
  }
  if (normalized === '/trust') {
    return 'Trust & FAQ | Lifeline Grid';
  }
  if (normalized === '/access-denied') {
    return 'Access Denied | Lifeline Grid';
  }
  if (normalized === '/unauthorized') {
    return 'Unauthorized | Lifeline Grid';
  }
  if (normalized === '/pending-approval') {
    return 'Pending Approval | Lifeline Grid';
  }
  if (normalized === '/suspended') {
    return 'Account Suspended | Lifeline Grid';
  }

  return 'Lifeline Grid';
}
