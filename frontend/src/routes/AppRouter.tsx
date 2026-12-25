import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { LoadingState } from '../components/ui/LoadingState';
import { PublicLayout } from '../layouts/PublicLayout';
import { LandingPage } from '../pages/LandingPage';
import { NotFoundPage } from '../pages/NotFoundPage';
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
const StyleGuidePage = lazy(() =>
  import('../pages/StyleGuidePage').then((m) => ({ default: m.StyleGuidePage }))
);
const WorkspaceSelectorPage = lazy(() =>
  import('../pages/WorkspaceSelectorPage').then((m) => ({ default: m.WorkspaceSelectorPage }))
);
const WorkspaceShellPage = lazy(() =>
  import('../pages/WorkspaceShellPage').then((m) => ({ default: m.WorkspaceShellPage }))
);

function RouteFallback() {
  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <LoadingState label="Loading Lifeline Grid view..." />
    </div>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/intake" element={<EmergencyIntakePage />} />
            <Route path="/family-status" element={<FamilyStatusPage />} />
            <Route path="/style-guide" element={<StyleGuidePage />} />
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

          {/* Six independent, server-authorized operational workspaces */}
          <Route
            path="/patient/*"
            element={
              <ProtectedRoute requiredWorkspace="PATIENT">
                <WorkspaceShellPage workspaceType="PATIENT" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dispatcher/*"
            element={
              <ProtectedRoute requiredWorkspace="DISPATCHER">
                <WorkspaceShellPage workspaceType="DISPATCHER" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ambulance/*"
            element={
              <ProtectedRoute requiredWorkspace="AMBULANCE">
                <WorkspaceShellPage workspaceType="AMBULANCE" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/hospital/*"
            element={
              <ProtectedRoute requiredWorkspace="HOSPITAL">
                <WorkspaceShellPage workspaceType="HOSPITAL" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/clinician/*"
            element={
              <ProtectedRoute requiredWorkspace="CLINICIAN">
                <WorkspaceShellPage workspaceType="CLINICIAN" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute requiredWorkspace="ADMIN">
                <WorkspaceShellPage workspaceType="ADMIN" />
              </ProtectedRoute>
            }
          />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
