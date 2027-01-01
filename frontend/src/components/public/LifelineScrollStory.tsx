import { motion, useReducedMotion } from 'framer-motion';
import {
  Ambulance,
  ArrowRight,
  HeartPulse,
  Hospital,
  RadioTower,
  ShieldCheck,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { WorkspaceType } from '../../types/auth';
import { AnimatedFolder, type AnimatedFolderTheme, type FolderPreviewItem } from '../ui/3d-folder';
import { AnimatedText } from '../ui/animated-text';
import { Mark, MarkerText } from '../ui/kokonut-marker-text';
import '../../styles/lifeline-scroll-story.css';

interface WorkspaceFolderConfig {
  title: string;
  brand: string;
  workspaceType: WorkspaceType;
  to: string;
  icon: LucideIcon;
  watermarkIcon?: LucideIcon;
  showEcgWatermark?: boolean;
  theme: AnimatedFolderTheme;
  items: readonly FolderPreviewItem[];
}

const WORKSPACE_FOLDERS: readonly WorkspaceFolderConfig[] = [
  {
    title: 'Patient',
    brand: 'AURORA HEALTH',
    workspaceType: 'PATIENT',
    to: '/login?workspace=PATIENT',
    icon: HeartPulse,
    showEcgWatermark: true,
    theme: {
      gradient: 'linear-gradient(145deg, #4fa9cf 0%, #246c9e 58%, #15456c 100%)',
      highlightColor: '#8adbf5',
      tabColor: 'linear-gradient(145deg, #3c8db3 0%, #1d5780 100%)',
      accent: '#7fe2f7',
      cardBorder: '#3b8fb8',
      hoverBorder: '#72d4f0',
      hoverGlow: 'rgba(66, 178, 224, 0.34)',
      cardGradient:
        'radial-gradient(circle at 12% 0%, rgba(69, 178, 222, 0.42) 0%, rgba(21, 74, 114, 0.45) 38%, rgba(8, 25, 44, 0.96) 80%)',
      waveGlow: 'rgba(92, 200, 238, 0.28)',
      folderGlow: 'rgba(84, 198, 238, 0.45)',
      iconColor: '#f2fbff',
      buttonBg: 'rgba(18, 60, 90, 0.72)',
      buttonFg: '#eef9ff',
      buttonBorder: '#4aa5cc',
      buttonHoverBg: 'rgba(28, 92, 134, 0.9)',
      buttonHoverFg: '#ffffff',
      buttonHoverBorder: '#7fe2f7',
    },
    items: [
      { id: 'pat-1', title: 'Patient Status · Stable', subtitle: 'Patient ID PT-1047 · Health Update: Improving', image: '/assets/patient/patient-pt-1047-stable.jpg' },
      { id: 'pat-2', title: 'Patient Status · Recovering', subtitle: 'Patient ID PT-2031 · Vitals: Stable', image: '/assets/patient/patient-pt-2031-recovering.jpg' },
      { id: 'pat-3', title: 'Patient Status · Under Care', subtitle: 'Patient ID PT-3098 · Condition: Stable', image: '/assets/patient/patient-pt-3098-under-care.jpg' },
    ],
  },
  {
    title: 'Dispatcher',
    brand: 'SENTINEL COMMAND',
    workspaceType: 'DISPATCHER',
    to: '/login?workspace=DISPATCHER',
    icon: RadioTower,
    watermarkIcon: RadioTower,
    theme: {
      gradient: 'linear-gradient(145deg, #4b80f0 0%, #244db8 58%, #163078 100%)',
      highlightColor: '#98bcff',
      tabColor: 'linear-gradient(145deg, #3b66cc 0%, #1d3c91 100%)',
      accent: '#8cb5ff',
      cardBorder: '#3f68c4',
      hoverBorder: '#7fa8ff',
      hoverGlow: 'rgba(79, 128, 255, 0.36)',
      cardGradient:
        'radial-gradient(circle at 12% 0%, rgba(69, 114, 240, 0.44) 0%, rgba(22, 48, 120, 0.48) 38%, rgba(8, 18, 46, 0.96) 80%)',
      waveGlow: 'rgba(99, 149, 255, 0.28)',
      folderGlow: 'rgba(86, 138, 255, 0.48)',
      iconColor: '#f3f7ff',
      buttonBg: 'rgba(20, 44, 102, 0.72)',
      buttonFg: '#eef4ff',
      buttonBorder: '#4c7be0',
      buttonHoverBg: 'rgba(32, 68, 152, 0.9)',
      buttonHoverFg: '#ffffff',
      buttonHoverBorder: '#8cb5ff',
    },
    items: [
      { id: 'disp-1', title: 'Active Emergencies Monitor', subtitle: 'Track active emergencies, status states, and simulated ETA.', image: '/assets/dispatcher/dispatcher-active-emergencies.jpg' },
      { id: 'disp-2', title: 'Team Coordination', subtitle: 'Collaborative mission mapping and route planning.', image: '/assets/dispatcher/dispatcher-team-coordination.jpg' },
      { id: 'disp-3', title: 'Emergency Response Overview', subtitle: 'Command overview of response times and handovers.', image: '/assets/dispatcher/dispatcher-response-overview.jpg' },
    ],
  },
  {
    title: 'Ambulance Crew + Clinician',
    brand: 'FIELDOPS NEON',
    workspaceType: 'AMBULANCE',
    to: '/relay/fleet',
    icon: Ambulance,
    watermarkIcon: Ambulance,
    theme: {
      gradient: 'linear-gradient(145deg, #4cc6b6 0%, #20857d 58%, #125655 100%)',
      highlightColor: '#91f0e2',
      tabColor: 'linear-gradient(145deg, #359d91 0%, #186964 100%)',
      accent: '#7ce8d7',
      cardBorder: '#3b9f94',
      hoverBorder: '#69e0cf',
      hoverGlow: 'rgba(64, 204, 186, 0.34)',
      cardGradient:
        'radial-gradient(circle at 12% 0%, rgba(56, 182, 168, 0.42) 0%, rgba(16, 86, 86, 0.45) 38%, rgba(7, 29, 32, 0.96) 80%)',
      waveGlow: 'rgba(89, 216, 198, 0.28)',
      folderGlow: 'rgba(72, 208, 192, 0.45)',
      iconColor: '#f0fffc',
      buttonBg: 'rgba(14, 62, 62, 0.72)',
      buttonFg: '#ebfffb',
      buttonBorder: '#43b3a6',
      buttonHoverBg: 'rgba(22, 96, 94, 0.9)',
      buttonHoverFg: '#ffffff',
      buttonHoverBorder: '#7ce8d7',
    },
    items: [
      { id: 'crew-1', title: 'Vitals Stable & Share Report', subtitle: 'On-scene stabilization with live report sharing.', image: '/assets/crew/crew-vitals-share-report.jpg' },
      { id: 'crew-2', title: 'FieldOps On-Site Coordination', subtitle: 'Digital triage & ambulance loading coordination.', image: '/assets/crew/crew-fieldops-onsite.jpg' },
      { id: 'crew-3', title: 'FieldOps Neon Crew Handover', subtitle: 'Patient info, route status & handover readiness.', image: '/assets/crew/crew-fieldops-neon-team.webp' },
    ],
  },
  {
    title: 'Hospital',
    brand: 'MEDNEXUS',
    workspaceType: 'HOSPITAL',
    to: '/hospital/directory',
    icon: Hospital,
    watermarkIcon: Hospital,
    theme: {
      gradient: 'linear-gradient(145deg, #4f9be8 0%, #2463ad 58%, #154074 100%)',
      highlightColor: '#98ccff',
      tabColor: 'linear-gradient(145deg, #3a7bc2 0%, #1c4f8a 100%)',
      accent: '#82c5f8',
      cardBorder: '#3e81c4',
      hoverBorder: '#72b8f5',
      hoverGlow: 'rgba(66, 152, 238, 0.34)',
      cardGradient:
        'radial-gradient(circle at 12% 0%, rgba(56, 140, 232, 0.42) 0%, rgba(20, 68, 126, 0.46) 38%, rgba(8, 25, 48, 0.96) 80%)',
      waveGlow: 'rgba(96, 178, 248, 0.28)',
      folderGlow: 'rgba(78, 162, 242, 0.46)',
      iconColor: '#f2f9ff',
      buttonBg: 'rgba(18, 52, 96, 0.72)',
      buttonFg: '#edf6ff',
      buttonBorder: '#478dd4',
      buttonHoverBg: 'rgba(28, 82, 144, 0.9)',
      buttonHoverFg: '#ffffff',
      buttonHoverBorder: '#82c5f8',
    },
    items: [
      { id: 'hosp-1', title: 'Regional Hospital Readiness', subtitle: 'Emergency, ICU, Radiology, Ward & Pharmacy routing.', image: '/assets/hospital/hospital-regional-corridor.jpg' },
      { id: 'hosp-2', title: 'Patient Arrival Received', subtitle: 'Ambulance LG-AMB-042 arrival confirmation & intake.', image: '/assets/hospital/hospital-patient-arrival.webp' },
      { id: 'hosp-3', title: 'Emergency Bay Access', subtitle: '24/7 ambulance entrance & department navigation.', image: '/assets/hospital/hospital-exterior-entrance.webp' },
    ],
  },
  {
    title: 'Clinical Care',
    brand: 'VITALIS INTELLIGENCE',
    workspaceType: 'CLINICIAN',
    to: '/login?workspace=CLINICIAN',
    icon: Stethoscope,
    watermarkIcon: Stethoscope,
    theme: {
      gradient: 'linear-gradient(145deg, #956af0 0%, #633fc2 58%, #3f2880 100%)',
      highlightColor: '#cbb6ff',
      tabColor: 'linear-gradient(145deg, #7a52cc 0%, #4e3199 100%)',
      accent: '#c2abff',
      cardBorder: '#7c5bc9',
      hoverBorder: '#b294ff',
      hoverGlow: 'rgba(154, 114, 248, 0.4)',
      cardGradient:
        'radial-gradient(circle at 12% 0%, rgba(142, 96, 240, 0.48) 0%, rgba(64, 38, 130, 0.5) 38%, rgba(20, 14, 48, 0.96) 80%)',
      waveGlow: 'rgba(167, 132, 255, 0.3)',
      folderGlow: 'rgba(148, 108, 250, 0.52)',
      iconColor: '#f8f5ff',
      buttonBg: 'rgba(46, 30, 96, 0.75)',
      buttonFg: '#f4efff',
      buttonBorder: '#8d6ee0',
      buttonHoverBg: 'rgba(72, 46, 146, 0.92)',
      buttonHoverFg: '#ffffff',
      buttonHoverBorder: '#c2abff',
    },
    items: [
      { id: 'clin-1', title: 'Clinical Specialist Review', subtitle: 'Role-scoped pediatrician & clinician workflow.', image: '/assets/clinician/clinician-pediatrician-work.avif', accentGradient: 'linear-gradient(135deg, #6244b8, #292044)' },
      { id: 'clin-2', title: 'Vitalis Case Review', subtitle: 'Multi-patient clinical packet metrics & team review.', image: '/assets/clinician/clinician-vitalis-team-review.webp', accentGradient: 'linear-gradient(135deg, #42316e, #192d43)' },
      { id: 'clin-3', title: 'Bedside Handover Assessment', subtitle: 'Direct patient examination & live vitals monitoring.', image: '/assets/clinician/clinician-bedside-assessment.webp', accentGradient: 'linear-gradient(135deg, #7455b7, #292044)' },
    ],
  },
  {
    title: 'Admin',
    brand: 'NEXUS COMMAND',
    workspaceType: 'ADMIN',
    to: '/login?workspace=ADMIN',
    icon: ShieldCheck,
    watermarkIcon: ShieldCheck,
    theme: {
      gradient: 'linear-gradient(145deg, #45bfa8 0%, #1d8274 58%, #10554c 100%)',
      highlightColor: '#8beed8',
      tabColor: 'linear-gradient(145deg, #329987 0%, #16665b 100%)',
      accent: '#7ce8c8',
      cardBorder: '#359b89',
      hoverBorder: '#63dfb9',
      hoverGlow: 'rgba(64, 206, 168, 0.34)',
      cardGradient:
        'radial-gradient(circle at 12% 0%, rgba(50, 178, 152, 0.42) 0%, rgba(16, 86, 78, 0.45) 38%, rgba(7, 29, 28, 0.96) 80%)',
      waveGlow: 'rgba(88, 218, 186, 0.28)',
      folderGlow: 'rgba(66, 204, 174, 0.45)',
      iconColor: '#f0fff9',
      buttonBg: 'rgba(12, 62, 54, 0.72)',
      buttonFg: '#ebfff7',
      buttonBorder: '#3db39b',
      buttonHoverBg: 'rgba(20, 96, 84, 0.9)',
      buttonHoverFg: '#ffffff',
      buttonHoverBorder: '#7ce8c8',
    },
    items: [
      { id: 'adm-1', title: 'Users & RBAC Controls', subtitle: 'Manage organizations, roles, and scoped permissions.', image: '/assets/admin/admin-user-rbac-management.jpg', accentGradient: 'linear-gradient(135deg, #207f61, #0b1525)' },
      { id: 'adm-2', title: 'Admin Console & Health', subtitle: 'Service health, analytics, and system configuration.', image: '/assets/admin/admin-dashboard-settings.jpg', accentGradient: 'linear-gradient(135deg, #237e72, #0b1525)' },
      { id: 'adm-3', title: 'Audit & Verification', subtitle: 'TRUSTNET verification, immutable logs & CSV exports.', image: '/assets/admin/admin-audit-verification.jpg', accentGradient: 'linear-gradient(135deg, #14574f, #0b1525)' },
    ],
  },
];

/**
 * Unified Ecosystem Section (`#ecosystem`).
 * Uses the interactive 3D Folder presentation (@avanishverma4) for all six real
 * Lifeline Grid workspaces.
 */
const WORKSPACE_ASSISTANT_NAME: Record<WorkspaceType, string> = {
  PATIENT: 'MIRA',
  DISPATCHER: 'VECTOR',
  AMBULANCE: 'RELAY',
  HOSPITAL: 'HAVEN',
  CLINICIAN: 'CLARITY',
  ADMIN: 'SENTINEL',
};

export function LifelineScrollStory() {
  const reducedMotion = useReducedMotion();

  return (
    <section
      id="ecosystem"
      aria-labelledby="lg-story-heading"
      className="lg-story-section lg-flow-seam py-14 sm:py-16"
    >
      {/* Anchor alias so legacy /#coordination-story links resolve to this unified section */}
      <div id="coordination-story" className="sr-only" aria-hidden="true" />

      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <motion.div
          className="mb-8 flex flex-wrap items-end justify-between gap-4"
          initial={reducedMotion ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 'some' }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#277e7a] bg-[#123e47]/55 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#69e4d4]">
              Ecosystem · Six Connected Workspaces
            </span>
            <h2 id="lg-story-heading" className="lg-story-headline mt-4">
              <span className="lg-story-mask">
                <AnimatedText text="One Emergency." minWeight={560} maxWeight={800} animationDuration={1.8} delayMultiplier={0.09} />
              </span>
              <span className="lg-story-mask lg-story-headline-accent">
                <AnimatedText text="Every Critical Connection" minWeight={560} maxWeight={800} animationDuration={1.8} delayMultiplier={0.09} />
              </span>
            </h2>
            <MarkerText as="p" className="lg-story-sub" gap={180}>
              From the first emergency request to{' '}
              <Mark type="underline" color="#23c7b7" strokeWidth={2}>
                ambulance response
              </Mark>
              , hospital preparation and{' '}
              <Mark type="underline" color="#27e8f2" strokeWidth={2}>
                clinical handover
              </Mark>
              , Lifeline Grid connects every critical step through{' '}
              <Mark type="highlight" color="#8b5cf6" className="text-[#f4f8ff]">
                one coordinated platform
              </Mark>
              .
            </MarkerText>
          </div>

          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#286b76] bg-[#112d40] px-4 py-2 text-xs font-semibold text-[#78e6de] no-underline transition-all duration-200 hover:border-[#43c9bb] hover:bg-[#174c58] hover:text-[#c0fff6] hover:shadow-[0_0_18px_-6px_rgba(67,201,187,0.6)]"
          >
            <span>Explore All Dashboards</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </motion.div>

        <div className="lg-pub-card overflow-visible p-5 sm:p-6">
          <p className="mb-4 text-center font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#9ec4d4]">
            Persistent Launchpad · Every dashboard card opens in a new browser tab
          </p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {WORKSPACE_FOLDERS.map((folder) => (
              <AnimatedFolder
                key={folder.title}
                title={folder.title}
                brand={folder.brand}
                ctaTo={folder.to}
                openInNewTab
                assistantLabel={WORKSPACE_ASSISTANT_NAME[folder.workspaceType]}
                icon={folder.icon}
                watermarkIcon={folder.watermarkIcon}
                showEcgWatermark={folder.showEcgWatermark}
                theme={folder.theme}
                items={folder.items}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default LifelineScrollStory;
