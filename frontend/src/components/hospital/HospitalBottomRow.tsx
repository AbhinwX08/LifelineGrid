import type {
  HospitalActivityRow,
  HospitalCapabilityRow,
  HospitalDepartmentCapacity,
  HospitalServiceRow,
} from '../../services/hospital-ops.service';
import type { HospitalSectionId } from './HospitalSidebar';
import { HospitalDepartmentOverviewPanel } from './HospitalDepartmentOverviewPanel';
import { HospitalOrbitalNavigation } from './HospitalOrbitalNavigation';

interface HospitalBottomRowProps {
  hospitalName: string;
  isSimulatedData?: boolean;
  departments: HospitalDepartmentCapacity[];
  capabilities: HospitalCapabilityRow[];
  services?: HospitalServiceRow[];
  recentActivity: HospitalActivityRow[];
  onNavigate: (section: HospitalSectionId) => void;
  onSelectDepartment?: (departmentId: string) => void;
  onOpenRecentActivity: () => void;
  onOpenResourceAvailability: () => void;
}

/**
 * Hospital Dashboard bottom row:
 * - Left: Redesigned Department Overview (proportional horizontal stacked capacity intelligence)
 * - Right: Interactive 5-Destination Orbital Navigation Hub
 */
export function HospitalBottomRow({
  hospitalName,
  isSimulatedData,
  departments,
  capabilities,
  services = [],
  recentActivity,
  onNavigate,
  onSelectDepartment,
  onOpenRecentActivity,
  onOpenResourceAvailability,
}: HospitalBottomRowProps) {
  return (
    <section
      aria-label="Hospital department overview and orbital operations navigation"
      className="grid min-w-0 items-start gap-3.5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]"
    >
      <HospitalDepartmentOverviewPanel
        departments={departments}
        isSimulatedData={isSimulatedData}
        onSelectDepartment={onSelectDepartment}
        onViewAnalytics={() => onNavigate('reports')}
      />

      <HospitalOrbitalNavigation
        hospitalName={hospitalName}
        departments={departments}
        capabilities={capabilities}
        services={services}
        recentActivity={recentActivity}
        onOpenRecentActivity={onOpenRecentActivity}
        onOpenResourceAvailability={onOpenResourceAvailability}
        onOpenManagement={() => onNavigate('management')}
        onOpenResources={() => onNavigate('resources')}
        onOpenReports={() => onNavigate('reports')}
      />
    </section>
  );
}
