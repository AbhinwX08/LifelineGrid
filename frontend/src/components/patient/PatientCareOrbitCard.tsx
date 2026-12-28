import {
  AiOrchestrationOrbit,
  type OrbitName,
} from '../ui/ai-orchestration-orbit';
import type { PatientSectionId } from './PatientSidebar';

interface PatientCareOrbitCardProps {
  patientName?: string;
  onNavigate: (section: PatientSectionId) => void;
}

const ORBIT_DESTINATIONS: Record<OrbitName, PatientSectionId> = {
  'Health Records': 'records',
  Hospitals: 'hospitals',
  'Emergency Contacts': 'contacts',
  'Emergency Assistance': 'emergency',
};

export function PatientCareOrbitCard({ onNavigate }: PatientCareOrbitCardProps) {
  const handleSelect = (name: OrbitName | null) => {
    if (!name) return;
    onNavigate(ORBIT_DESTINATIONS[name]);
  };

  return (
    <section className="lg-patient-orbit-card flex flex-col p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-sm font-bold text-[#102533]">Your Care Orbit</h3>
      </div>

      <div className="mx-auto mt-2 w-full max-w-[300px] sm:max-w-[320px]">
        <AiOrchestrationOrbit
          accent="#077d73"
          speed={1}
          showConnections
          showLabels
          alwaysShowLabels
          onSelect={handleSelect}
        />
      </div>
    </section>
  );
}
