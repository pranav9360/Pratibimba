import { useState } from "react";
import { Link, useLocation } from "wouter";
import { clsx } from "clsx";
import { useApp } from "../context/app-context";
import pratibimbaLogo from "../assets/pratibimba-logo.jpeg";
import { AccountCenter } from "./account-center";
import { isRoleAllowed } from "./role-route-guard";

import { clearAuthenticatedSession } from "../services/authService";

interface NavItem {
  label: string;
  href: string;
  icon: string;
  roles: string[];
}

const navItems: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: "dashboard",
    roles: [
      "audit_coordinator",
      "auditor",
      "prakalpa_manager",
      "admin",
      "super_admin",
    ],
  },
  {
    label: "Annual Audit Scope",
    href: "/annual-audit-scope",
    icon: "fact_check",
    roles: ["super_admin", "admin", "audit_coordinator"],
  },
  {
    label: "Audit Plan",
    href: "/audit-plan",
    icon: "event_note",
    roles: ["admin", "audit_coordinator", "auditor"],
  },
  {
    label: "Audit Availability",
    href: "/audit-availability",
    icon: "event_available",
    roles: ["audit_coordinator", "auditor", "prakalpa_manager", "admin", "super_admin"],
  },
  {
    label: "Audit Calendar",
    href: "/audit-calendar",
    icon: "calendar_month",
    roles: [
      "audit_coordinator",
      "auditor",
      "admin",
    ],
  },
  {
    label: "Scheduled Audits",
    href: "/scheduled-audits",
    icon: "pending_actions",
    roles: [
      "prakalpa_manager",
      "audit_coordinator",
      "auditor",
      "admin",
    ],
  },
  {
    label: "My Findings",
    href: "/my-findings",
    icon: "assignment",
    roles: ["auditor"],
  },
  {
    label: "Review Findings",
    href: "/lead-findings",
    icon: "assignment",
    roles: ["auditor"],
  },
  {
    label: "Checklist",
    href: "/checklist",
    icon: "checklist",
    roles: [
      "audit_coordinator",
      "auditor",
      "admin",
    ],
  },
  {
    label: "All Reports",
    href: "/all-reports",
    icon: "fact_check",
    roles: [
      "audit_coordinator",
      "prakalpa_manager",
      "admin",
    ],
  },
  {
    label: "Open Reports",
    href: "/open-reports",
    icon: "inbox",
    roles: [
      "audit_coordinator",
      "prakalpa_manager",
      "auditor",
      "admin",
    ],
  },
  {
    label: "IQA Summary",
    href: "/iqa-summary",
    icon: "summarize",
    roles: [
      "audit_coordinator",
      "admin",
    ],
  },
  {
    label: "Prakalpa Management",
    href: "/prakalpa-management",
    icon: "account_tree",
    roles: ["super_admin", "admin"],
  },
  {
    label: "User Management",
    href: "/user-management",
    icon: "manage_accounts",
    roles: ["super_admin", "admin"],
  },
  {
    label: "Notification Rules",
    href: "/audit-notifications",
    icon: "notifications",
    roles: ["super_admin"],
  },
  {
    label: "Roles & Permissions",
    href: "/role-access",
    icon: "admin_panel_settings",
    roles: ["super_admin"],
  },
];

export const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  audit_coordinator: "Audit Coordinator",
  auditor: "Auditor",
  prakalpa_manager: "Manager",
};

export function SideNav() {
  const [pathname, setLocation] = useLocation();
  const { currentUser } = useApp();

  const [showLogoutConfirm, setShowLogoutConfirm] =
    useState(false);

  const [isLoggingOut, setIsLoggingOut] =
    useState(false);

  const confirmLogout = () => {
    setIsLoggingOut(true);

    setTimeout(() => {
      clearAuthenticatedSession();

      setIsLoggingOut(false);
      setShowLogoutConfirm(false);
      setLocation("/login");
    }, 1000);
  };

  const visible = navItems.filter((item) =>
    isRoleAllowed(currentUser?.role || "", item.roles)
  );

  return (
    <>
      <aside className="hidden md:flex fixed left-0 top-0 h-full w-[240px] bg-blue-950 shadow-md flex-col py-5 z-50">

        <div className="mb-3 border-b border-white/10 px-5 pb-4">

          <div className="flex justify-center mb-1">
            <div className="relative w-[85px]">
              <img src={pratibimbaLogo} alt="Pratibimba" className="block h-auto w-full" />
              {/* Recolor only the wordmark below the emblem in the shared logo asset. */}
              <img
                src={pratibimbaLogo}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full brightness-0 invert"
                style={{ clipPath: "polygon(0 79.6%, 25% 79.6%, 25% 82%, 58.8% 82%, 58.8% 82.4%, 65.4% 82.4%, 65.4% 82%, 100% 82%, 100% 100%, 0 100%)" }}
              />
            </div>
          </div>

          <p className="font-label-md text-blue-100 uppercase tracking-widest text-[10px] text-center">
            IQA Management System
          </p>

        </div>

        <nav aria-label="Main navigation" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 [scrollbar-width:thin] [scrollbar-color:#64748b_transparent]">

          {visible.map((item) => {
            const isActive =
              pathname === item.href ||
              pathname?.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={clsx(
                  "flex items-center gap-3 rounded-lg border-l-2 px-3 py-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-300",
                  isActive
                    ? "border-sky-300 bg-white/15 font-semibold text-white"
                    : "border-transparent font-medium text-slate-200 hover:bg-white/10 hover:text-white"
                )}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[19px]">
                  {item.icon}
                </span>

                <span className="font-label-md text-[13px]">
                  {item.label}
                </span>
              </Link>
            );
          })}

        </nav>

        <div className="px-3 mt-auto pt-4 border-t border-white/10">
          <AccountCenter onLogout={() => setShowLogoutConfirm(true)} />


        </div>
      </aside>

      {showLogoutConfirm && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[100] flex items-center justify-center p-4">

          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-2xl border border-outline-variant/20">

            {isLoggingOut ? (
              <div className="flex flex-col items-center py-6 text-center">

                <div className="w-10 h-10 border-4 border-red-600 border-t-transparent rounded-full animate-spin mb-4" />

                <h3 className="font-headline-sm font-bold text-on-surface">
                  Logging out...
                </h3>

                <p className="text-on-surface-variant/70 text-xs mt-1">
                  Clearing your session safely.
                </p>

              </div>
            ) : (
              <div>

                <div className="flex items-center gap-3 text-red-600 mb-3">

                  <span className="material-symbols-outlined text-2xl">
                    logout
                  </span>

                  <h3 className="font-headline-sm font-bold text-on-surface">
                    Confirm Logout
                  </h3>

                </div>

                <p className="text-on-surface-variant text-sm mb-6">
                  Are you sure you want to log out of Pratibimba?
                </p>

                <div className="flex justify-end gap-3">

                  <button
                    onClick={() =>
                      setShowLogoutConfirm(false)
                    }
                    className="px-4 py-2 text-sm font-medium text-on-surface-variant hover:bg-black/5 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>

                  <button
                    onClick={confirmLogout}
                    className="px-4 py-2 text-sm font-bold bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors shadow-sm"
                  >
                    Yes, Logout
                  </button>

                </div>
              </div>
            )}

          </div>
        </div>
      )}
    </>
  );
}
