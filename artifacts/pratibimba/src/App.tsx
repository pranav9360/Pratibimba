import ChecklistPage from "./pages/checklist";
import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { AppProvider } from "./context/app-context";
import { SideNav } from "./components/side-nav";
import { TopNav } from "./components/top-nav";
import { RoleRouteGuard } from "./components/role-route-guard";
import { Link } from "wouter";
import pratibimbaLogo from "./assets/pratibimba-logo.jpeg";

import HelpPage from "./pages/help";
import LoginPage from "./pages/login";
import ForgotPasswordPage from "./pages/forgot-password";
import OTPVerificationPage from "./pages/otp-verification";
import ResetPasswordPage from "./pages/reset-password";

import DashboardPage from "./pages/dashboard";
import AuditPlanPage from "./pages/audit-plan";
import AnnualAuditScopePage from "./pages/annual-audit-scope";
import AuditCalendarPage from "./pages/audit-calendar";
import ScheduledAuditsPage from "./pages/scheduled-audits";
import EditScheduledAuditPage from "./pages/edit-scheduled-audit";
import AllReportsPage from "./pages/all-reports";
import OpenReportsPage from "./pages/open-reports";
import CreateReportPage from "./pages/create-report";
import IQASummaryPage from "./pages/iqa-summary";
import { Toaster } from "sonner";
import AuditNotificationsPage from "./pages/audit-notifications";
import AuditAvailabilityPage from "./pages/audit-availability";
import RoleAccessPage from "./pages/role-access";
import UserManagementPage from "./pages/user-management";
import PrakalpaManagementPage from "./pages/prakalpa-management";
import MyPrakalpasPage from "./pages/my-prakalpas";
import MyFindingsPage from "./pages/my-findings";

import LeadFindingsPage from "./pages/lead-findings";
import CoordinatorFindingsPage from "./pages/coordinator-findings";
import ZeroFindingsPage from "./pages/zero-findings";
function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-cream-bg">
      <header className="fixed top-0 left-0 right-0 z-50 bg-cream-bg/90 backdrop-blur-sm border-b border-outline-variant/20">
        <div className="flex justify-between items-center w-full px-4 sm:px-6 py-3 max-w-[1440px] mx-auto">
          <Link
            href="/login"
            className="flex items-center"
          >
            <img
              src={pratibimbaLogo}
              alt="Pratibimba"
              className="h-14 sm:h-16 w-auto object-contain"
            />
          </Link>

          <a
            href="/help"
            className="text-on-surface-variant font-label-md hover:text-primary transition-colors"
          >
            Help & Support
          </a>
        </div>
      </header>

      <main className="flex-grow flex items-center justify-center px-4 py-28 sm:py-32 relative">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-[10%] -right-[5%] w-[400px] h-[400px] rounded-full bg-secondary/5 blur-[100px]" />
          <div className="absolute -bottom-[10%] -left-[5%] w-[300px] h-[300px] rounded-full bg-primary/5 blur-[80px]" />
        </div>

        {children}
      </main>

      <footer className="w-full px-6 py-4 border-t border-outline-variant/30">
        <div className="max-w-[1440px] mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <span className="font-label-md text-on-surface-variant">
            &copy; 2026 Rashtrotthana Group. All rights reserved.
          </span>

          <div className="flex gap-6">
            <span className="font-label-md text-on-surface-variant/60">
              Privacy Policy
            </span>

            <span className="font-label-md text-on-surface-variant/60">
              Security
            </span>

            <span className="font-label-md text-on-surface-variant/60">
              Compliance
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#f0f4ff]">
      <SideNav />

      <main className="min-h-screen flex flex-col md:ml-[240px]">
        <TopNav />

        <div className="flex-1">
          {children}
        </div>
      </main>
    </div>
  );
}

function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-cream-bg gap-4">
      <span className="material-symbols-outlined text-[64px] text-on-surface-variant/20">
        search_off
      </span>

      <h1 className="font-headline-md text-on-surface">
        Page Not Found
      </h1>

      <Link
        href="/dashboard"
        className="mt-4 px-6 py-3 bg-primary text-on-primary rounded-lg font-label-md font-bold"
      >
        Go to Dashboard
      </Link>
    </div>
  );
}

function ProtectedRouter() {
  return (
    <Switch>
      <Route path="/dashboard">
        <DashboardLayout>
          <DashboardPage />
        </DashboardLayout>
      </Route>

      <Route path="/audit-plan">
        <DashboardLayout>
            <RoleRouteGuard allowedRoles={["admin", "audit_coordinator", "auditor"]}>
            <AuditPlanPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/annual-audit-scope">
        <DashboardLayout>
          <RoleRouteGuard allowedRoles={["admin", "audit_coordinator"]}>
            <AnnualAuditScopePage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/audit-calendar">
        <DashboardLayout>
            <RoleRouteGuard allowedRoles={["audit_coordinator", "auditor", "admin"]}>
            <AuditCalendarPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

          <Route path="/my-findings">
        <DashboardLayout>
          <RoleRouteGuard allowedRoles={["auditor"]}>
            <MyFindingsPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>
      <Route path="/scheduled-audits">
        <DashboardLayout>
            <RoleRouteGuard allowedRoles={["audit_coordinator", "auditor", "admin", "prakalpa_manager"]}>
            <ScheduledAuditsPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>
        <Route path="/lead-findings">
        <DashboardLayout>
            <RoleRouteGuard allowedRoles={["auditor"]}>
            <LeadFindingsPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/coordinator-findings">
        <DashboardLayout>
          <RoleRouteGuard allowedRoles={["audit_coordinator"]}>
            <CoordinatorFindingsPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>


      <Route path="/zero-findings/:id">
        <DashboardLayout>
          <RoleRouteGuard allowedRoles={["auditor", "audit_coordinator", "admin"]}>
            <ZeroFindingsPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/scheduled-audits/:id/edit">
        <DashboardLayout>
            <RoleRouteGuard allowedRoles={["audit_coordinator", "admin"]}>
            <EditScheduledAuditPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/all-reports">
        <DashboardLayout>
            <RoleRouteGuard allowedRoles={["auditor", "audit_coordinator", "prakalpa_manager", "admin"]}>
            <AllReportsPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/open-reports">
        <DashboardLayout>
          <RoleRouteGuard allowedRoles={["audit_coordinator", "prakalpa_manager", "auditor", "admin"]}>
            <OpenReportsPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/create-report/:id">
        <DashboardLayout>
            <RoleRouteGuard allowedRoles={["auditor", "audit_coordinator", "admin"]}>
            <CreateReportPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/iqa-summary">
        <DashboardLayout>
          <RoleRouteGuard allowedRoles={["audit_coordinator", "admin"]}>
            <IQASummaryPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/audit-notifications">
        <DashboardLayout>
          <RoleRouteGuard allowedRoles={["super_admin"]}>
            <AuditNotificationsPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>
      <Route path="/audit-availability">
        <DashboardLayout><AuditAvailabilityPage /></DashboardLayout>
      </Route>
      <Route path="/role-access">
        <DashboardLayout>
            <RoleRouteGuard allowedRoles={["super_admin"]}>
            <RoleAccessPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

<Route path="/user-management">
        <DashboardLayout>
            <RoleRouteGuard allowedRoles={["super_admin", "admin"]}>
            <UserManagementPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/prakalpa-management">
        <DashboardLayout>
          <RoleRouteGuard allowedRoles={["super_admin", "admin"]}>
            <PrakalpaManagementPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/my-prakalpas">
        <DashboardLayout>
          <RoleRouteGuard allowedRoles={["prakalpa_manager"]}>
            <MyPrakalpasPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route path="/checklist">
        <DashboardLayout>
          <RoleRouteGuard
            allowedRoles={[
                      "audit_coordinator",
              "auditor",
              "admin",
            ]}
          >
          <ChecklistPage />
          </RoleRouteGuard>
        </DashboardLayout>
      </Route>

      <Route component={NotFound} />
    </Switch>
  );
}

function AppRouter() {
  return (
    <Switch>
      <Route path="/">
        <Redirect to="/login" />
      </Route>

      <Route path="/login">
        <AuthLayout>
          <LoginPage />
        </AuthLayout>
      </Route>

      <Route path="/help"><AuthLayout><HelpPage /></AuthLayout></Route>

      <Route path="/forgot-password">
        <AuthLayout>
          <ForgotPasswordPage />
        </AuthLayout>
      </Route>

      <Route path="/otp-verification">
        <AuthLayout>
          <OTPVerificationPage />
        </AuthLayout>
      </Route>

      <Route path="/reset-password">
        <AuthLayout>
          <ResetPasswordPage />
        </AuthLayout>
      </Route>

      <Route>
        <AppProvider>
          <ProtectedRouter />
        </AppProvider>
      </Route>
    </Switch>
  );
}

function App() {
  return (
    <WouterRouter
      base={import.meta.env.BASE_URL.replace(/\/$/, "")}
    >
      <AppRouter />
      <Toaster position="bottom-right" richColors />
    </WouterRouter>
  );
}

export default App;
