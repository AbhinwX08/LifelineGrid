import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { LoadingState } from '../components/ui/LoadingState';
import { PublicLayout } from '../layouts/PublicLayout';
import { LandingPage } from '../pages/LandingPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { resolveRouteDocumentTitle } from '../utils/route-title';
import {
  AccessDeniedPage,
  PendingApprovalPage,
  SuspendedAccountPage,
  UnauthorizedPage,
} from '../pages/StatusPages';

const LoginPage = lazy(() =>
  import('../pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const EmergencyIntakePage = lazy(() =>
  import('../pages/EmergencyIntakePage').then((m) => ({ default: m.EmergencyIntakePage }))
);
const FamilyStatusPage = lazy(() =>
  import('../pages/FamilyStatusPage').then((m) => ({ default: m.FamilyStatusPage }))
);
const PublicStatsPage = lazy(() =>
  import('../pages/PublicStatsPage').then((m) => ({ default: m.PublicStatsPage }))
);
const TrustPortalPage = lazy(() =>
  import('../pages/TrustPortalPage').then((m) => ({ default: m.TrustPortalPage }))
);
const WorkspaceSelectorPage = lazy(() =>
  import('../pages/WorkspaceSelectorPage').then((m) => ({ default: m.WorkspaceSelectorPage }))
);
const PatientDashboardPage = lazy(() =>
  import('../pages/PatientDashboardPage').then((m) => ({ default: m.PatientDashboardPage }))
);
const DispatcherDashboardPage = lazy(() =>
  import('../pages/DispatcherDashboardPage').then((m) => ({ default: m.DispatcherDashboardPage }))
);
const HospitalDashboardPage = lazy(() =>
  import('../pages/HospitalDashboardPage').then((m) => ({ default: m.HospitalDashboardPage }))
);
const HospitalDirectoryPage = lazy(() =>
  import('../pages/HospitalDirectoryPage').then((m) => ({ default: m.HospitalDirectoryPage }))
);
const HospitalFacilitySignupPage = lazy(() =>
  import('../pages/HospitalFacilitySignupPage').then((m) => ({
    default: m.HospitalFacilitySignupPage,
  }))
);
const ClinicianDashboardPage = lazy(() =>
  import('../pages/ClinicianDashboardPage').then((m) => ({ default: m.ClinicianDashboardPage }))
);
const AmbulanceDashboardPage = lazy(() =>
  import('../pages/AmbulanceDashboardPage').then((m) => ({ default: m.AmbulanceDashboardPage }))
);
const RelayFleetSelectionPage = lazy(() =>
  import('../pages/RelayFleetSelectionPage').then((m) => ({ default: m.RelayFleetSelectionPage }))
);
const RelayCrewSignupPage = lazy(() =>
  import('../pages/RelayCrewSignupPage').then((m) => ({ default: m.RelayCrewSignupPage }))
);
const AdminDashboardPage = lazy(() =>
  import('../pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);

function RouteFallback() {
  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <LoadingState label="Loading Lifeline Grid view..." />
    </div>
  );
}

function RouteTitleSync() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    document.title = resolveRouteDocumentTitle(pathname, search);
  }, [pathname, search]);
  return null;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <RouteTitleSync />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/intake" element={<EmergencyIntakePage />} />
            <Route path="/family-status" element={<FamilyStatusPage />} />
            <Route path="/public-stats" element={<PublicStatsPage />} />
            <Route path="/trust" element={<TrustPortalPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/access-denied" element={<AccessDeniedPage />} />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />
            <Route path="/pending-approval" element={<PendingApprovalPage />} />
            <Route path="/suspended" element={<SuspendedAccountPage />} />
            <Route
              path="/select-workspace"
              element={
                <ProtectedRoute>
                  <WorkspaceSelectorPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Phase 2 RELAY dynamic fleet selection & vehicle-specific crew sign-in */}
          <Route path="/relay/fleet" element={<RelayFleetSelectionPage />} />
          <Route path="/relay/signup/:ambulanceId" element={<RelayCrewSignupPage />} />
          <Route
            path="/relay/ambulance/:ambulanceId/*"
            element={
              <ProtectedRoute requiredWorkspace="AMBULANCE">
                <AmbulanceDashboardPage />
              </ProtectedRoute>
            }
          />

          {/* HAVEN Multi-Hospital Directory, Facility Sign-In & Facility-Specific Workspaces */}
          <Route path="/hospital/directory" element={<HospitalDirectoryPage />} />
          <Route path="/hospital/signup/:facilityCode" element={<HospitalFacilitySignupPage />} />
          <Route
            path="/hospital/:facilityCode/*"
            element={
              <ProtectedRoute requiredWorkspace="HOSPITAL">
                <HospitalDashboardPage />
              </ProtectedRoute>
            }
          />

          {/* Six independent, server-authorized operational workspaces */}
          <Route
            path="/patient/*"
            element={
              <ProtectedRoute requiredWorkspace="PATIENT">
                <PatientDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dispatcher/*"
            element={
              <ProtectedRoute requiredWorkspace="DISPATCHER">
                <DispatcherDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ambulance/*"
            element={
              <ProtectedRoute requiredWorkspace="AMBULANCE">
                <AmbulanceDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/hospital/*"
            element={
              <ProtectedRoute requiredWorkspace="HOSPITAL">
                <HospitalDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/clinician/*"
            element={
              <ProtectedRoute requiredWorkspace="CLINICIAN">
                <ClinicianDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute requiredWorkspace="ADMIN">
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
