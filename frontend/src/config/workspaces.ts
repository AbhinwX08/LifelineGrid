import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  HelpCircle,
  History,
  KeyRound,
  LayoutDashboard,
  Layers,
  MapPin,
  MessageSquare,
  Navigation,
  Plug,
  Radio,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { WorkspaceType } from '../types/auth';

export interface WorkspaceNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  requiredPermission?: string;
}

export interface WorkspaceConfig {
  type: WorkspaceType;
  route: string;
  title: string;
  subtitle: string;
  shellStyle: 'calm-light' | 'command-dark-rail' | 'mobile-ops' | 'facility-slate' | 'clinical-focused' | 'governance-dense';
  accentClass: string;
  emptyStateMessage: string;
  disclaimer?: string;
  navItems: WorkspaceNavItem[];
}

export const WORKSPACE_CONFIGS: Record<WorkspaceType, WorkspaceConfig> = {
  PATIENT: {
    type: 'PATIENT',
    route: '/patient',
    title: 'Patient & Caller Portal',
    subtitle: 'Track your own emergency coordination requests and receiving hospital updates.',
    shellStyle: 'calm-light',
    accentClass: 'border-[var(--color-teal)] text-[var(--color-teal-ink)]',
    emptyStateMessage: 'No emergency coordination requests linked to your account yet.',
    disclaimer:
      'This prototype does not replace official emergency telephone services. Call local emergency numbers for life-threatening emergencies.',
    navItems: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'request', label: 'Request Assistance', icon: ShieldAlert },
      { id: 'missions', label: 'My Missions', icon: Activity },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'profile', label: 'Profile', icon: UserRound },
      { id: 'help', label: 'Help', icon: HelpCircle },
    ],
  },
  DISPATCHER: {
    type: 'DISPATCHER',
    route: '/dispatcher',
    title: 'Emergency Control Centre',
    subtitle: 'Human-controlled resource coordination, eligibility checks, and Coverage Guard oversight.',
    shellStyle: 'command-dark-rail',
    accentClass: 'border-[var(--color-coral)] text-[var(--color-coral)]',
    emptyStateMessage: 'No active missions currently inside your authorized jurisdiction.',
    navItems: [
      { id: 'command', label: 'Command Overview', icon: Radio },
      { id: 'active', label: 'Active Missions', icon: Activity },
      { id: 'network', label: 'Resource Network', icon: Layers },
      { id: 'fleet', label: 'Ambulance Fleet', icon: Truck },
      { id: 'hospitals', label: 'Hospital Network', icon: Building2 },
      { id: 'referrals', label: 'Referral Monitoring', icon: Send },
      { id: 'coverage', label: 'Coverage Guard', icon: ShieldAlert },
      { id: 'history', label: 'Mission History', icon: History },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'profile', label: 'Profile', icon: UserRound },
    ],
  },
  AMBULANCE: {
    type: 'AMBULANCE',
    route: '/ambulance',
    title: 'Ambulance & Crew Operations',
    subtitle: 'Readiness checks, incoming assignments, mandatory decline reasons, and journey status.',
    shellStyle: 'mobile-ops',
    accentClass: 'border-[var(--color-amber)] text-[var(--color-amber-ink)]',
    emptyStateMessage: 'No active missions currently assigned to your unit.',
    navItems: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'incoming', label: 'Incoming Assignments', icon: Bell },
      { id: 'active', label: 'Active Mission', icon: Navigation },
      { id: 'fleet', label: 'Fleet', icon: Truck, requiredPermission: 'fleet.read.organization' },
      { id: 'crew', label: 'Crew', icon: Users },
      { id: 'readiness', label: 'Readiness', icon: ClipboardCheck },
      { id: 'trustnet', label: 'TRUSTNET', icon: ShieldCheck },
      { id: 'history', label: 'History', icon: History },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'profile', label: 'Profile', icon: UserRound },
    ],
  },
  HOSPITAL: {
    type: 'HOSPITAL',
    route: '/hospital',
    title: 'Hospital Operations',
    subtitle: 'Manage incoming referrals, tokens, facility availability, and handover acknowledgements.',
    shellStyle: 'facility-slate',
    accentClass: 'border-[var(--color-teal)] text-[var(--color-teal-ink)]',
    emptyStateMessage: 'No incoming referral requests currently addressed to your facility.',
    navItems: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'incoming', label: 'Incoming Referrals', icon: Send },
      { id: 'history', label: 'Referral History', icon: History },
      { id: 'departments', label: 'Departments', icon: Layers },
      { id: 'capabilities', label: 'Capabilities', icon: ShieldCheck },
      { id: 'availability', label: 'Availability', icon: Activity },
      { id: 'handover', label: 'Handover', icon: FileCheck2 },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'profile', label: 'Profile', icon: UserRound },
    ],
  },
  CLINICIAN: {
    type: 'CLINICIAN',
    route: '/clinician',
    title: 'Clinician Referral Workspace',
    subtitle: 'Prepare, review, version, and authorise referral packets with clear provenance.',
    shellStyle: 'clinical-focused',
    accentClass: 'border-[var(--color-navy)] text-[var(--color-navy)]',
    emptyStateMessage: 'No referral packets currently authored or awaiting review.',
    navItems: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'missions', label: 'Assigned Missions', icon: Activity },
      { id: 'workspace', label: 'Referral Workspace', icon: FileText },
      { id: 'reviews', label: 'Pending Reviews', icon: ClipboardCheck },
      { id: 'submitted', label: 'Submitted Referrals', icon: Send },
      { id: 'clarifications', label: 'Clarifications', icon: MessageSquare },
      { id: 'credentials', label: 'Professional Credentials', icon: KeyRound },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'profile', label: 'Profile', icon: UserRound },
    ],
  },
  ADMIN: {
    type: 'ADMIN',
    route: '/admin',
    title: 'Platform Governance & Admin',
    subtitle: 'Tenant, organization, role, policy, TRUSTNET, and audit oversight. No default clinical access.',
    shellStyle: 'governance-dense',
    accentClass: 'border-[var(--color-navy)] text-[var(--color-navy)]',
    emptyStateMessage: 'No administrative alerts currently queued.',
    navItems: [
      { id: 'overview', label: 'Platform Overview', icon: LayoutDashboard },
      { id: 'organizations', label: 'Organizations', icon: Building2 },
      { id: 'users', label: 'Users', icon: Users },
      { id: 'roles', label: 'Roles & Permissions', icon: KeyRound },
      { id: 'operators', label: 'Ambulance Operators', icon: Truck },
      { id: 'hospitals', label: 'Hospitals', icon: Building2 },
      { id: 'zones', label: 'Service Zones', icon: MapPin },
      { id: 'trustnet', label: 'TRUSTNET', icon: ShieldCheck },
      { id: 'policies', label: 'Verification Policies', icon: ClipboardCheck },
      { id: 'audit', label: 'Audit Logs', icon: FileText },
      { id: 'integrations', label: 'Integrations', icon: Plug },
      { id: 'analytics', label: 'Analytics', icon: BarChart3 },
      { id: 'settings', label: 'System Settings', icon: Settings },
    ],
  },
};
