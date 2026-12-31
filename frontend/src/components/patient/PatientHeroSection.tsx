import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Check,
  MapPin,
  Siren,
  Truck,
} from 'lucide-react';
import { Mark, MarkerText } from '../ui/kokonut-marker-text';
import type { OperationalMissionRow } from '../../services/mission-lifecycle.service';

const HospitalCampus3D = lazy(() => import('./HospitalCampus3D'));

class CampusErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  override state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  override render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function StaticCampusFallback({ className }: { className?: string }) {
  return (
    <img
      src="/assets/patient/hero-hospital.webp"
      alt="Connected hospital campus and emergency ambulance illustration"
      className={className}
    />
  );
}

interface PatientHeroSectionProps {
  activeMission: OperationalMissionRow | null;
  loadingMission: boolean;
  onRequestEmergency: () => void;
  onFindHospitals: () => void;
  onOpenEmergencySection: () => void;
}

const TIMELINE_STEPS = [
  { key: 'submitted', label: 'Request Submitted' },
  { key: 'accepted', label: 'Request Accepted' },
  { key: 'en_route', label: 'Ambulance En Route' },
  { key: 'arrived', label: 'Arrived' },
  { key: 'handover', label: 'Handover' },
] as const;

function resolveStepIndex(stage: string | undefined): number {
  if (!stage) return -1;
  switch (stage) {
    case 'CREATED':
    case 'AWAITING_ALLOCATION':
    case 'RESOURCE_RECOMMENDED':
    case 'NO_ELIGIBLE_RESOURCE':
      return 0;
    case 'RESOURCE_ASSIGNED':
    case 'CREW_ACKNOWLEDGED':
      return 1;
    case 'EN_ROUTE_TO_PATIENT':
    case 'ON_SCENE':
    case 'PATIENT_CONTACT_CONFIRMED':
    case 'TRANSPORT_DECISION_RECORDED':
    case 'EN_ROUTE_TO_HOSPITAL':
      return 2;
    case 'ARRIVED_AT_HOSPITAL':
      return 3;
    case 'HANDOVER_IN_PROGRESS':
    case 'HANDOVER_COMPLETED':
    case 'MISSION_COMPLETED':
      return 4;
    default:
      return 0;
  }
}

function useIsDesktopHero(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isDesktop;
}

export function PatientHeroSection({
  activeMission,
  loadingMission,
  onRequestEmergency,
  onFindHospitals,
  onOpenEmergencySection,
}: PatientHeroSectionProps) {
  const isDesktopHero = useIsDesktopHero();
  const currentIdx = resolveStepIndex(activeMission?.canonicalStage);
  const etaMinutes =
    activeMission?.etaMaxSeconds != null
      ? Math.max(1, Math.round(activeMission.etaMaxSeconds / 60))
      : null;

  return (
    <section className="grid gap-4 xl:grid-cols-[1fr_308px]">
      {/* Main Pale-Aqua Hero Banner */}
      <div className="lg-patient-hero relative flex flex-col justify-between overflow-hidden p-5 sm:p-7 md:min-h-[304px] xl:min-h-[336px]">
        {/* Interactive 3D Hospital Campus Miniature — Single WebGL Instance */}
        {isDesktopHero ? (
          <div className="absolute right-0 bottom-0 h-full w-[58%]">
            <CampusErrorBoundary
              fallback={
                <StaticCampusFallback className="lg-patient-hero-img h-full w-full object-cover object-center opacity-95" />
              }
            >
              <Suspense
                fallback={
                  <StaticCampusFallback className="lg-patient-hero-img h-full w-full object-cover object-center opacity-90" />
                }
              >
                <HospitalCampus3D className="h-full w-full" />
              </Suspense>
            </CampusErrorBoundary>
          </div>
        ) : null}

        {/* Left Text & Primary CTAs */}
        <div className="relative z-10 max-w-[385px]">
          <MarkerText as="div" gap={180}>
            <h2 className="font-display text-3xl leading-[1.08] font-extrabold tracking-tight text-[#102533] sm:text-[38px]">
              Your Health. Your Safety.{' '}
              <span className="block text-[#008e84]">
                <Mark type="highlight" color="#35d6c3" className="text-[#065f5a]">
                  Connected.
                </Mark>
              </span>
            </h2>
            <p className="mt-3 max-w-[320px] text-sm leading-relaxed text-[#38525f]">
              Access emergency assistance and stay connected with the{' '}
              <Mark type="underline" color="#00a99d" strokeWidth={2}>
                healthcare network
              </Mark>
              .
            </p>
          </MarkerText>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onRequestEmergency}
              className="lg-patient-cta-emergency inline-flex cursor-pointer items-center gap-2.5 rounded-full px-5 py-3 text-xs font-extrabold tracking-wide uppercase transition-transform hover:-translate-y-0.5 sm:text-[13px]"
            >
              <Siren className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Request Emergency Assistance</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onFindHospitals}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#077d73]/35 bg-[#e6faf8]/95 px-4 py-3 text-xs font-bold text-[#06655d] shadow-xs transition-colors hover:bg-[#ccf3ef] sm:text-[13px]"
            >
              <MapPin className="h-4 w-4 shrink-0 text-[#077d73]" aria-hidden="true" />
              <span>Find Nearby Hospitals</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Mobile/Compact Interactive 3D Campus Preview — Single WebGL Instance */}
        {!isDesktopHero ? (
          <div className="relative mt-5 h-60 overflow-hidden rounded-2xl border border-white/75 bg-[#e3f6f5]/60">
            <CampusErrorBoundary
              fallback={<StaticCampusFallback className="h-full w-full object-cover" />}
            >
              <Suspense fallback={<StaticCampusFallback className="h-full w-full object-cover" />}>
                <HospitalCampus3D compact className="h-full w-full" />
              </Suspense>
            </CampusErrorBoundary>
          </div>
        ) : null}
      </div>

      {/* Right Dark-Teal Emergency Request Status Card */}
      <aside className="lg-patient-status-card flex flex-col justify-between p-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-white">
              Emergency Request Status
            </h3>
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                activeMission ? 'bg-[#23c7b7] shadow-[0_0_8px_#23c7b7]' : 'bg-[#648791]'
              }`}
              aria-hidden="true"
            />
          </div>

          {loadingMission ? (
            <p className="mt-6 text-xs text-[#9ac8cb]">Checking active requests…</p>
          ) : !activeMission ? (
            <div className="mt-5 space-y-3">
              <div className="rounded-2xl border border-white/12 bg-white/6 p-3.5 text-center">
                <p className="text-xs font-semibold text-white">No active emergency request</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#9ac8cb]">
                  Status updates appear here only when you have an active authorized mission.
                </p>
              </div>
              <ol className="space-y-2 opacity-50" aria-label="Emergency status timeline preview">
                {TIMELINE_STEPS.map((step) => (
                  <li key={step.key} className="flex items-center gap-2.5 text-[11px] text-[#b4d6d9]">
                    <span className="h-2.5 w-2.5 rounded-full border border-[#72a6ad]" aria-hidden="true" />
                    <span>{step.label}</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <ol className="mt-4 space-y-2.5" aria-label="Active emergency request status timeline">
              {TIMELINE_STEPS.map((step, idx) => {
                const isDone = idx < currentIdx;
                const isCurrent = idx === currentIdx;
                return (
                  <li key={step.key} className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] ${
                          isDone
                            ? 'border-[#23c7b7] bg-[#00a99d] text-white'
                            : isCurrent
                              ? 'border-[#7ef0e5] bg-[#23c7b7]/25 text-white shadow-[0_0_10px_rgba(35,199,183,0.6)]'
                              : 'border-white/25 bg-transparent text-white/40'
                        }`}
                        aria-hidden="true"
                      >
                        {isDone ? (
                          <Check className="h-3 w-3" />
                        ) : isCurrent ? (
                          <span className="h-2 w-2 rounded-full bg-white" />
                        ) : null}
                      </span>
                      <span
                        className={`truncate text-xs ${
                          isDone || isCurrent ? 'font-semibold text-white' : 'text-[#89aeb5]'
                        }`}
                      >
                        {step.label}
                      </span>
                    </div>
                    {isCurrent && etaMinutes !== null ? (
                      <span
                        className="shrink-0 rounded-full bg-[#00a99d] px-2 py-0.5 font-mono text-[10px] font-bold text-white"
                        title={
                          activeMission.isSimulatedEta
                            ? 'Simulated ETA estimate — not live traffic'
                            : 'Estimated arrival'
                        }
                      >
                        {activeMission.isSimulatedEta ? `~${etaMinutes}m sim` : `ETA: ${etaMinutes}m`}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Bottom Status Footer */}
        <button
          type="button"
          onClick={onOpenEmergencySection}
          className="mt-4 flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl border border-white/15 bg-white/8 px-3.5 py-2.5 text-left transition-colors hover:bg-white/15"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#00a99d]/25 text-[#7ef0e5]">
              <Truck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-mono text-xs font-bold text-white">
                {activeMission?.assignedAmbulanceCode ?? activeMission?.missionCode ?? '112 / 108'}
              </p>
              <p className="truncate text-[10px] text-[#9ac8cb]">
                {activeMission
                  ? activeMission.canonicalStage.replaceAll('_', ' ')
                  : 'Open emergency assistance'}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#7ef0e5]" aria-hidden="true" />
        </button>
      </aside>
    </section>
  );
}
