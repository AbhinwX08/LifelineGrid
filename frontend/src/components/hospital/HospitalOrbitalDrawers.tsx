import { useEffect } from 'react';
import { X } from 'lucide-react';
import type {
  HospitalActivityRow,
  HospitalCapabilityRow,
  HospitalDepartmentCapacity,
  HospitalServiceRow,
} from '../../services/hospital-ops.service';
import { HospitalRecentActivityCard } from './HospitalRecentActivityCard';
import { HospitalResourceAvailabilityCard } from './HospitalResourceAvailabilityCard';

export type OrbitalDrawerType = 'recent-activity' | 'resource-availability' | null;

interface HospitalOrbitalDrawersProps {
  openDrawer: OrbitalDrawerType;
  departments: HospitalDepartmentCapacity[];
  capabilities: HospitalCapabilityRow[];
  services: HospitalServiceRow[];
  recentActivity: HospitalActivityRow[];
  loadError: string | null;
  onClose: () => void;
  onSelectDepartment: (departmentId: string) => void;
  onOpenFullResources: () => void;
  onOpenIncoming: () => void;
}

/**
 * Accessible slide-over destination panels launched from the 5-node orbital navigation hub.
 * Reuses the existing Phase 05 Resource Availability & Recent Activity components with zero duplication.
 */
export function HospitalOrbitalDrawers({
  openDrawer,
  departments,
  capabilities,
  services,
  recentActivity,
  loadError,
  onClose,
  onSelectDepartment,
  onOpenFullResources,
  onOpenIncoming,
}: HospitalOrbitalDrawersProps) {
  useEffect(() => {
    if (!openDrawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [openDrawer, onClose]);

  if (!openDrawer) return null;

  const isActivity = openDrawer === 'recent-activity';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isActivity ? 'Recent Activity Destination' : 'Resource Availability Destination'}
      className="fixed inset-0 z-50 flex justify-end bg-[#020c14]/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#17445b] bg-[#041422] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#17445b] px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-extrabold text-[#eaf7fc]">
              {isActivity ? 'Recent Activity' : 'Resource Availability'}
            </h2>
            <p className="text-[11px] text-[#96b3c4]">
              {isActivity
                ? 'Chronological mission events (separate from Notification Centre)'
                : 'Operational readiness, verification & freshness shown independently'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isActivity ? 'Close Recent Activity' : 'Close Resource Availability'}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#17445b] text-[#a9c2d0] hover:bg-[#0b273b] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#27e8f2]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {isActivity ? (
            <HospitalRecentActivityCard
              recentActivity={recentActivity}
              loadError={loadError}
              onOpenIncoming={() => {
                onClose();
                onOpenIncoming();
              }}
            />
          ) : (
            <HospitalResourceAvailabilityCard
              departments={departments}
              capabilities={capabilities}
              services={services}
              loadError={loadError}
              onSelectDepartment={(deptId) => {
                onClose();
                onSelectDepartment(deptId);
              }}
              onOpenFullResources={() => {
                onClose();
                onOpenFullResources();
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
