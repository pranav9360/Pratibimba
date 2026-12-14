import { useLocation } from "wouter";
import { useState } from "react";
import { useApp } from "../context/app-context";
import { isRoleAllowed } from "./role-route-guard";

const breadcrumbMap: Record<string, string> = {
  "/audit-notifications": "Notification Rules",
  "/dashboard":       "Dashboard",
  "/my-prakalpas":    "My Prakalpas",
  "/audit-plan":      "Audit Plan",
  "/audit-calendar":  "Audit Calendar",
  "/scheduled-audits":"Scheduled Audits",
  "/all-reports":     "All Reports",
  "/open-reports":    "Open Reports",
  "/iqa-summary":     "IQA Summary",
  "/role-access":     "Roles & Permissions",
  "/user-management": "User Management",
  "/prakalpa-management": "Prakalpa Management",
};

export const ROLE_LABELS: Record<string, string> = {
  super_admin:       "Super Admin",
  admin:             "Admin",
  audit_coordinator: "Audit Coordinator",
  auditor:           "Auditor",
  prakalpa_manager:  "Manager",
};

const ROLE_BADGE: Record<string, string> = {
  super_admin:       "bg-error/10 text-error",
  admin:             "bg-error/10 text-error",
  audit_coordinator: "bg-tertiary/10 text-tertiary",
  auditor:           "bg-secondary/10 text-secondary",
  prakalpa_manager:  "bg-surface-container text-on-surface-variant",
};

export function TopNav() {
  const [pathname, setLocation] = useLocation();
  const { currentUser } = useApp();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  const breadcrumbs = (() => {
    if (!pathname) return [];
    const segments = pathname.split("/").filter(Boolean);
    const crumbs: { label: string; href: string }[] = [{ label: "Home", href: "/" }];
    let currentPath = "";
    for (const segment of segments) {
      currentPath += `/${segment}`;
      const label = breadcrumbMap[currentPath] || segment.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      crumbs.push({ label, href: currentPath });
    }
    return crumbs;
  })();

  const roleLabel = ROLE_LABELS[currentUser.role] ?? currentUser.role;

  return (
    <header className="sticky top-0 z-40 w-full min-h-16 bg-[#39456f] text-white border-b border-white/15 flex justify-between items-center px-3 sm:px-4 md:px-8">
      <div className="flex items-center min-w-0 gap-2">
        <button
          type="button"
          onClick={() => {
            setShowMobileMenu((s) => !s);
            setShowUserMenu(false);
          }}
          className="md:hidden shrink-0 w-10 h-10 rounded-lg flex items-center justify-center text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sky-300 transition-colors"
          aria-label="Open navigation"
        >
          <span className="material-symbols-outlined text-[24px]">
            {showMobileMenu ? "close" : "menu"}
          </span>
        </button>

        <nav className="flex items-center min-w-0 text-sm font-medium text-slate-200 overflow-hidden">
        {breadcrumbs.map((crumb, idx) => (
          <span key={crumb.href} className="flex items-center">
            {idx > 0 && <span className="material-symbols-outlined text-sm mx-1.5 text-slate-300">chevron_right</span>}
            {idx === breadcrumbs.length - 1 ? (
              <span aria-current="page" className="font-semibold text-white">{crumb.label}</span>
            ) : (
              <span className="text-slate-200">{crumb.label}</span>
            )}
          </span>
        ))}
        </nav>
      </div>

      <div className="flex items-center gap-1 sm:gap-2 md:gap-3 shrink-0">
        {/* Authenticated User Identity */}
        <div className="flex items-center gap-1 sm:gap-2 px-1.5 sm:px-3 py-1.5 rounded-lg">
          <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center text-white font-bold text-[11px]">
            {currentUser.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
          </div>

          <div className="hidden lg:block text-left">
            <p className="text-sm font-semibold text-white leading-tight">
              {currentUser.name}
            </p>

            <p className="text-xs text-slate-200">
              {roleLabel}
            </p>
          </div>


        </div>
      </div>

      {showMobileMenu && (
        <>
          <button
            type="button"
            aria-label="Close navigation"
            className="md:hidden fixed inset-0 top-16 bg-black/30 z-40"
            onClick={() => setShowMobileMenu(false)}
          />

          <div className="md:hidden fixed left-0 right-0 top-16 z-50 bg-secondary shadow-xl border-t border-white/10 max-h-[calc(100vh-4rem)] overflow-y-auto">
            <div className="p-3 space-y-1">
              {[
                { label: "Dashboard", href: "/dashboard", icon: "dashboard", roles: ["audit_coordinator", "auditor", "prakalpa_manager", "admin"] },
                { label: "Annual Audit Scope", href: "/annual-audit-scope", icon: "fact_check", roles: ["super_admin", "admin", "audit_coordinator"] },
                { label: "Audit Plan", href: "/audit-plan", icon: "event_note", roles: ["admin", "audit_coordinator", "auditor"] },
                { label: "Audit Availability", href: "/audit-availability", icon: "event_available", roles: ["audit_coordinator", "auditor", "prakalpa_manager", "admin", "super_admin"] },
                { label: "Audit Calendar", href: "/audit-calendar", icon: "calendar_month", roles: ["audit_coordinator", "auditor", "admin"] },
                { label: "Scheduled Audits", href: "/scheduled-audits", icon: "pending_actions", roles: ["audit_coordinator", "auditor", "admin"] },
                { label: "My Findings", href: "/my-findings", icon: "assignment", roles: ["auditor"] },
                { label: "Review Findings", href: "/lead-findings", icon: "assignment", roles: ["auditor"] },
                { label: "Checklist", href: "/checklist", icon: "checklist", roles: ["audit_coordinator", "auditor", "admin"] },
                { label: "All Reports", href: "/all-reports", icon: "fact_check", roles: ["audit_coordinator", "prakalpa_manager", "admin"] },
                { label: "Open Reports", href: "/open-reports", icon: "inbox", roles: ["audit_coordinator", "prakalpa_manager", "auditor", "admin"] },
                { label: "IQA Summary", href: "/iqa-summary", icon: "summarize", roles: ["audit_coordinator", "admin"] },
                { label: "Prakalpa Management", href: "/prakalpa-management", icon: "account_tree", roles: ["super_admin", "admin"] },
                { label: "User Management", href: "/user-management", icon: "manage_accounts", roles: ["super_admin", "admin"] },
                { label: "Notification Rules", href: "/audit-notifications", icon: "notifications", roles: ["super_admin"] },
                { label: "Roles & Permissions", href: "/role-access", icon: "admin_panel_settings", roles: ["super_admin"] },
              ]
                .filter((item) => isRoleAllowed(currentUser?.role || "", item.roles))
                .map((item) => {
                  const active =
                    pathname === item.href ||
                    pathname?.startsWith(`${item.href}/`);

                  return (
                    <button
                      type="button"
                      key={item.href}
                      onClick={() => {
                        setShowMobileMenu(false);
                        setLocation(item.href);
                      }}
                      className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-left transition-colors ${
                        active
                          ? "bg-white/20 text-on-secondary font-bold"
                          : "text-on-secondary/80 hover:bg-white/10"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        {item.icon}
                      </span>

                      <span className="font-label-md text-[13px]">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </>
      )}
    </header>
  );
}
