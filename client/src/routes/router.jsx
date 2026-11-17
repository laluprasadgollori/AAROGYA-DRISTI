import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from '../layouts/AppLayout.jsx';
import { PublicLayout } from '../layouts/PublicLayout.jsx';
import { RoleLayout } from '../layouts/RoleLayout.jsx';
import { HomePage } from '../pages/HomePage.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { RegisterPage } from '../pages/RegisterPage.jsx';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage.jsx';
import { ResetPasswordPage } from '../pages/ResetPasswordPage.jsx';
import { MfaSetupPage, MfaVerifyPage } from '../pages/MfaPage.jsx';
import { AccountPage, SessionsPage } from '../pages/AccountPage.jsx';
import { ForbiddenPage } from '../pages/ForbiddenPage.jsx';
import { DashboardRedirect, RoleDashboardPage } from '../pages/RoleDashboardPage.jsx';
import { DoctorPatientsPage } from '../pages/DoctorPatientsPage.jsx';
import { ProtectedRoute, RoleRoute } from './ProtectedRoute.jsx';
import { EmergencyPage, OfflineEducationPage, PatientFeaturePage } from '../pages/PatientPages.jsx';
import { AiAdminSettingsPage } from '../pages/AiAdminSettingsPage.jsx';
import { OfflinePage } from '../pages/OfflinePage.jsx';
import { VideoConsultationPage } from '../pages/VideoConsultationPage.jsx';
import { DoctorAppointmentsPage } from '../pages/DoctorAppointmentsPage.jsx';
import { DoctorCaseDetailPage, DoctorCaseQueuePage } from '../pages/DoctorCasePages.jsx';
import {
  DoctorScreeningQueuePage,
  DoctorScreeningReviewPage,
  HealthWorkerScreeningPage,
} from '../pages/ScreeningPages.jsx';
import { CareManagementPage } from '../pages/CareManagementPage.jsx';
import { HospitalAdminConsolePage, SuperAdminConsolePage } from '../pages/AdminConsolePages.jsx';
import {
  CaseTimelinePage,
  DiagnosticQueuePage,
  HealthWorkerRegistrationPage,
} from '../pages/OralScreeningPages.jsx';
import { NavigationWorkspacePage } from '../pages/NavigationWorkspacePage.jsx';
import { DistrictDashboardPage } from '../pages/DistrictDashboardPage.jsx';
import { ConsentCenterPage } from '../pages/ConsentCenterPage.jsx';
import { GuidedDemoPage } from '../pages/GuidedDemoPage.jsx';
import { ModelTransparencyPage } from '../pages/ModelTransparencyPage.jsx';
import { PortalSelectionPage } from '../pages/PortalSelectionPage.jsx';
import { DepartmentsPage } from '../pages/DepartmentsPage.jsx';

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'login', element: <LoginPage /> },
          { path: 'login/:portal', element: <LoginPage /> },
          { path: 'portals', element: <PortalSelectionPage /> },
          { path: 'departments', element: <DepartmentsPage /> },
          { path: 'register', element: <RegisterPage /> },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
          { path: 'reset-password', element: <ResetPasswordPage /> },
          { path: 'mfa/setup', element: <MfaSetupPage /> },
          { path: 'mfa/verify', element: <MfaVerifyPage /> },
          { path: '403', element: <ForbiddenPage /> },
          { path: 'emergency', element: <EmergencyPage /> },
          { path: 'offline/education', element: <OfflineEducationPage /> },
          { path: 'offline-storage', element: <OfflinePage /> },
        ],
      },
      {
        path: 'dashboard',
        element: (
          <ProtectedRoute>
            <DashboardRedirect />
          </ProtectedRoute>
        ),
      },
      {
        path: 'account',
        element: (
          <ProtectedRoute>
            <AccountPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'account/password',
        element: (
          <ProtectedRoute>
            <AccountPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'account/sessions',
        element: (
          <ProtectedRoute>
            <SessionsPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'video/appointments/:id',
        element: (
          <ProtectedRoute>
            <VideoConsultationPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'workspace/doctor/appointments',
        element: (
          <ProtectedRoute>
            <RoleRoute role="doctor">
              <RoleLayout role="doctor">
                <DoctorAppointmentsPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      {
        path: 'workspace/doctor/patients',
        element: (
          <ProtectedRoute>
            <RoleRoute role="doctor">
              <RoleLayout role="doctor">
                <DoctorPatientsPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      {
        path: 'workspace/doctor/queue',
        element: (
          <ProtectedRoute>
            <RoleRoute role="doctor">
              <RoleLayout role="doctor">
                <DoctorCaseQueuePage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      {
        path: 'workspace/doctor/cases/:id',
        element: (
          <ProtectedRoute>
            <RoleRoute role="doctor">
              <RoleLayout role="doctor">
                <DoctorCaseDetailPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      {
        path: 'workspace/health_worker/registration',
        element: (
          <ProtectedRoute>
            <RoleRoute role="health_worker">
              <RoleLayout role="health_worker">
                <HealthWorkerRegistrationPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      ...['doctor', 'navigator'].map((role) => ({
        path: `workspace/${role}/diagnostics`,
        element: (
          <ProtectedRoute>
            <RoleRoute role={role}>
              <RoleLayout role={role}>
                <DiagnosticQueuePage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      })),
      {
        path: 'workspace/navigator/tasks',
        element: (
          <ProtectedRoute>
            <RoleRoute role="navigator">
              <RoleLayout role="navigator">
                <NavigationWorkspacePage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      ...['district_officer', 'super_admin'].map((role) => ({
        path: `workspace/${role}/district`,
        element: (
          <ProtectedRoute>
            <RoleRoute role={role}>
              <RoleLayout role={role}>
                <DistrictDashboardPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      })),
      ...['health_worker', 'doctor', 'navigator'].map((role) => ({
        path: `workspace/${role}/timeline`,
        element: (
          <ProtectedRoute>
            <RoleRoute role={role}>
              <RoleLayout role={role}>
                <CaseTimelinePage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      })),
      {
        path: 'workspace/health_worker/screenings',
        element: (
          <ProtectedRoute>
            <RoleRoute role="health_worker">
              <RoleLayout role="health_worker">
                <HealthWorkerScreeningPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      {
        path: 'workspace/doctor/screenings',
        element: (
          <ProtectedRoute>
            <RoleRoute role="doctor">
              <RoleLayout role="doctor">
                <DoctorScreeningQueuePage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      {
        path: 'workspace/doctor/screenings/:id',
        element: (
          <ProtectedRoute>
            <RoleRoute role="doctor">
              <RoleLayout role="doctor">
                <DoctorScreeningReviewPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      ...[
        'patient',
        'health_worker',
        'doctor',
        'navigator',
        'hospital_admin',
        'district_officer',
        'super_admin',
      ].map((role) => ({
        path: `workspace/${role}`,
        element: (
          <ProtectedRoute>
            <RoleRoute role={role}>
              <RoleLayout role={role}>
                <RoleDashboardPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      })),
      {
        path: 'workspace/super_admin/ai-settings',
        element: (
          <ProtectedRoute>
            <RoleRoute role="super_admin">
              <RoleLayout role="super_admin">
                <AiAdminSettingsPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      {
        path: 'workspace/hospital_admin/console',
        element: (
          <ProtectedRoute>
            <RoleRoute role="hospital_admin">
              <RoleLayout role="hospital_admin">
                <HospitalAdminConsolePage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      {
        path: 'workspace/super_admin/console',
        element: (
          <ProtectedRoute>
            <RoleRoute role="super_admin">
              <RoleLayout role="super_admin">
                <SuperAdminConsolePage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      {
        path: 'workspace/super_admin/guided-demo',
        element: (
          <ProtectedRoute>
            <RoleRoute role="super_admin">
              <RoleLayout role="super_admin">
                <GuidedDemoPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      },
      ...['doctor', 'super_admin'].map((role) => ({
        path: `workspace/${role}/model-transparency`,
        element: (
          <ProtectedRoute>
            <RoleRoute role={role}>
              <RoleLayout role={role}>
                <ModelTransparencyPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      })),
      ...['super_admin', 'hospital_admin'].map((role) => ({
        path: `workspace/${role}/care-assignments`,
        element: (
          <ProtectedRoute>
            <RoleRoute role={role}>
              <RoleLayout role={role}>
                <CareManagementPage />
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      })),
      ...[
        ['consent', 'consent'],
        ['profile', 'profile'],
        ['timeline', 'timeline'],
        ['hospitals', 'hospitals'],
        ['appointments', 'appointments'],
        ['medical-records', 'medical-records'],
        ['prescriptions', 'prescriptions'],
        ['reports', 'reports'],
        ['reminders', 'reminders'],
        ['content', 'content'],
        ['ai-doctor', 'ai-doctor'],
      ].map(([path, feature]) => ({
        path: `workspace/patient/${path}`,
        element: (
          <ProtectedRoute>
            <RoleRoute role="patient">
              <RoleLayout role="patient">
                {feature === 'consent' ? (
                  <ConsentCenterPage />
                ) : (
                  <PatientFeaturePage feature={feature} />
                )}
              </RoleLayout>
            </RoleRoute>
          </ProtectedRoute>
        ),
      })),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
