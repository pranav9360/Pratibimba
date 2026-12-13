import { sortAuditRecords } from "../../../../shared/audit-order.mjs";
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useApp, type AuditPlan, type ScheduledAudit, type Report } from "../context/app-context";
import { getAuditPlans } from "../services/auditPlanService";
import { getScheduledAudits } from "../services/scheduledAuditService";
import { getReports } from "../services/reportService";
import api from "../services/api";

type DashboardReport = Report & { _id?: string; auditPlan?: string; scheduledAudit?: string; reportCreatedOn?: string; createdAt?: string };

type ScopeEntry = Pick<ScheduledAudit, "prakalpa" | "location" | "sublocation" | "auditAreas">;
type AnnualScope = { status: "published" | "draft"; entries: ScopeEntry[] };

const locationKey = (entry: ScopeEntry) =>
  JSON.stringify([entry.prakalpa, entry.location, entry.sublocation].map(identity));

const areaKey = (area: string) => {
  const normalized = identity(area);
  if (normalized === "facility maintenance") return "repairs & maintenance";
  if (normalized === "sqaa") return "sops & compliance";
  return normalized;
};

const dateKey = (date?: string) => date?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
const assessmentStart = (date?: string) => {
  const day = dateKey(date);
  return day ? Number(day.slice(0, 4)) - Number(day.slice(5) < "04-01") : null;
};
const yearLabel = (year: number) => `${year}-${String(year + 1).slice(2)}`;
const reportDate = (report: DashboardReport) =>
  report.reportCreatedOn || report.createdAt || report.createdDate;
const identity = (value?: string) => value?.trim().toLowerCase() || "";
const auditKey = (audit: AuditPlan | ScheduledAudit) =>
  identity(audit.iqaNumber) || ("auditPlan" in audit && audit.auditPlan) || audit._id || audit.id;

export default function DashboardPage() {
  const { currentUser } = useApp();
  const role = currentUser.role;
  const [data, setData] = useState<{
    plans: AuditPlan[]; schedules: ScheduledAudit[]; reports: DashboardReport[]; scope: AnnualScope | null; year: number;
  }>();
  const [lastRefreshed, setLastRefreshed] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
  const currentAssessment = assessmentStart(today) ?? new Date().getFullYear();
  const [assessmentYear, setAssessmentYear] = useState(Math.min(2040, Math.max(2023, currentAssessment)));
  const canSeeScope = ["super_admin", "admin", "audit_coordinator"].includes(role);
  const years = Array.from({ length: 18 }, (_, index) => 2023 + index);

  const handleRefresh = useCallback(async (signal?: AbortSignal) => {
    setIsRefreshing(true);
    setLoadError(false);
    try {
      const [plans, schedules, reports, scope] = await Promise.all([
        ["super_admin", "admin", "audit_coordinator"].includes(role) ? getAuditPlans().then(result => result.data) : Promise.resolve([]),
        getScheduledAudits(),
        getReports(),
        canSeeScope ? api.get<{ data: AnnualScope | null }>(`/annual-audit-scopes/${assessmentYear}`).then(result => result.data.data) : null,
      ]);
      if (![plans, schedules, reports].every(Array.isArray)) throw new Error("Invalid dashboard data");
      if (signal?.aborted) return;
      setData({ plans, schedules, reports, scope, year: assessmentYear });
      setLastRefreshed(new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" }));
    } catch {
      if (signal?.aborted) return;
      setLoadError(true);
      setData(undefined);
    } finally {
      if (!signal?.aborted) setIsRefreshing(false);
    }
  }, [role, canSeeScope, assessmentYear]);

  useEffect(() => {
    const request = new AbortController();
    void handleRefresh(request.signal);
    return () => request.abort();
  }, [handleRefresh]);

  if (!data || data.year !== assessmentYear) return (
    <div className="min-h-screen bg-slate-50 p-6">
      <h2 className="font-headline-md">IQA Dashboard</h2>
      {loadError ? <p role="alert">Unable to load dashboard data. <button className="underline" onClick={() => void handleRefresh()}>Retry</button></p>
        : <p role="status">Loading dashboard data…</p>}
    </div>
  );

  const planDateById = new Map(data.plans.map(plan => [plan._id || plan.id, plan.auditPlannedDate]));
  const dateByIqa = new Map(data.plans.filter(plan => plan.iqaNumber && dateKey(plan.auditPlannedDate))
    .map(plan => [identity(plan.iqaNumber), plan.auditPlannedDate]));
  const scheduleYear = (audit: ScheduledAudit) => assessmentStart(
    planDateById.get(audit.auditPlan || "") || dateByIqa.get(identity(audit.iqaNumber)) || audit.auditPlannedDate || audit.startDate
  );
  const scheduleYearById = new Map(data.schedules.map(audit => [audit._id || audit.id, scheduleYear(audit)]));
  const scheduleYearByIqa = new Map(data.schedules.map(audit => [identity(audit.iqaNumber), scheduleYear(audit)]));
  const reportYear = (report: DashboardReport) => scheduleYearById.get(report.scheduledAudit || "")
    ?? assessmentStart(planDateById.get(report.auditPlan || "") || dateByIqa.get(identity(report.iqaNumber)))
    ?? scheduleYearByIqa.get(identity(report.iqaNumber))
    ?? assessmentStart(report.visitDate || reportDate(report));

  const auditPlans = data.plans.filter(plan => assessmentStart(plan.auditPlannedDate) === assessmentYear);
  const scheduledAudits = data.schedules.filter(audit => scheduleYear(audit) === assessmentYear);
  const reports = data.reports.filter(report => reportYear(report) === assessmentYear);
  const isOverdueNC = (report: DashboardReport) => {
    const created = dateKey(report.reportCreatedOn);
    return created && (Date.parse(today) - Date.parse(created)) / 86400000 > 30;
  };

  const openReports = reports.filter((r) => r.status === "open");
  const closedReports = reports.filter((r) => r.status === "closed");

  const isNC = (report: (typeof reports)[number]) => {
    const severity = String(report.severity).toLowerCase();
    return severity === "non_conformance" || severity === "nc";
  };

  const isOFI = (report: (typeof reports)[number]) => {
    const severity = String(report.severity).toLowerCase();
    return severity === "open_for_improvement" || severity === "ofi";
  };
  const ncReports = reports.filter(isNC);
  const ofiReports = reports.filter(isOFI);

  const ncOpen = ncReports.filter((r) => r.status === "open");
  const ncClosed = ncReports.filter((r) => r.status === "closed");

  const overdueNCs = ncOpen.filter(isOverdueNC);
  const overdueSet = new Set(overdueNCs);

  const scope = data.scope?.status === "published" ? data.scope : null;
  const scopeEntries = scope?.entries || [];
  const scopeByLocation = new Map(scopeEntries.map(entry => [locationKey(entry), entry]));
  const completedAudits = scheduledAudits.filter(audit => audit.status === "completed");
  const matchedAudits = completedAudits.filter(audit => scopeByLocation.has(locationKey(audit)));
  const auditedLocations = new Set(matchedAudits.map(locationKey));
  const auditedPrakalpas = new Set(matchedAudits.map(audit => identity(audit.prakalpa)));
  const scopedPrakalpas = new Set(scopeEntries.map(entry => identity(entry.prakalpa))).size;
  const applicable = new Set(scopeEntries.flatMap(entry =>
    entry.auditAreas.map(area => JSON.stringify([locationKey(entry), areaKey(area)]))));
  const covered = new Set(matchedAudits.flatMap(audit => (audit.actualAuditAreas || [])
    .map(area => JSON.stringify([locationKey(audit), areaKey(area)]))
    .filter(requirement => applicable.has(requirement))));
  const percent = (numerator: number, denominator: number) => denominator
    ? `${Math.round(numerator * 100 / denominator)}%` : "—";
  const locationsAuditedPct = percent(auditedLocations.size, scopeByLocation.size);
  const areaCoveragePct = percent(covered.size, applicable.size);
  const areaCoverageRatio = applicable.size ? covered.size / applicable.size : 0;
  const coverageBarColor = areaCoverageRatio <= 0.4 ? "bg-rose-600"
    : areaCoverageRatio <= 0.75 ? "bg-amber-600" : "bg-emerald-600";
  const scheduledKeys = new Set(scheduledAudits.map(auditKey));
  const pendingPlans = auditPlans.filter(plan => plan.status === "pending" && !scheduledKeys.has(auditKey(plan)));
  const followUpPlans = auditPlans.filter(plan =>
    (plan.status === "pending" || plan.status === "scheduled") &&
    !scheduledKeys.has(auditKey(plan)));
  const remainingAreas = new Set([...applicable].filter(requirement => !covered.has(requirement)));
  const reviewRows: Array<{
    record: ScopeEntry & { id: string; iqaNumber: string };
    route: string;
    result: string;
    areas: string[];
    recordedAreas: string[];
    review: boolean;
  }> = [];
  const requirementsFor = (record: ScopeEntry) => {
    const key = locationKey(record);
    return new Map((record.auditAreas || []).map(area => [JSON.stringify([key, areaKey(area)]), area]));
  };
  const available = new Set(remainingAreas);
  const scheduledAreas = new Set<string>();
  const plannedAreas = new Set<string>();
  let coveragePlanCount = 0;

  if (scope) {
    const openSchedules = scheduledAudits.filter(audit =>
      audit.status === "upcoming" || audit.status === "ongoing");
    const candidates = [
      ...sortAuditRecords(openSchedules).map(record => ({ record, route: "/scheduled-audits" })),
      ...sortAuditRecords(followUpPlans).map(record => ({ record, route: "/audit-plan" })),
    ];
    for (const { record, route } of candidates) {
      const requirements = requirementsFor(record);
      const scheduled = route === "/scheduled-audits";
      const areaNames = [...requirements.values()];
      const outstanding = [...requirements.keys()].filter(requirement => remainingAreas.has(requirement));
      const assigned = outstanding.filter(requirement => available.has(requirement));
      const missingSchedule = !scheduled && record.status === "scheduled";
      let result: string;
      if (!areaNames.length) result = "No audit areas recorded";
      else if (!scopeByLocation.has(locationKey(record))) result = "Location outside scope or unmatched";
      else if (!outstanding.length) result = "Areas already covered or outside scope";
      else if (!assigned.length) result = "Overlaps a retained plan or schedule";
      else result = scheduled ? "Scheduled for annual coverage" : "Retain for annual coverage";
      if (missingSchedule) result += " · Schedule record missing";
      for (const requirement of assigned) {
        available.delete(requirement);
        (scheduled ? scheduledAreas : plannedAreas).add(requirement);
      }
      reviewRows.push({ record, route, result, recordedAreas: areaNames, areas: assigned.map(requirement => requirements.get(requirement)!),
        review: !assigned.length || missingSchedule });
      if (!scheduled && assigned.length) coveragePlanCount += 1;
    }
  }
  const locationCoverage = scopeEntries.map(entry => {
    const key = locationKey(entry);
    const visits = scheduledAudits.filter(audit => locationKey(audit) === key);
    const plans = followUpPlans.filter(plan => locationKey(plan) === key);
    const areas = entry.auditAreas.map(area => {
      const normalizedArea = areaKey(area);
      const matches = (record: ScopeEntry) => (record.auditAreas || []).some(item => areaKey(item) === normalizedArea);
      if (covered.has(JSON.stringify([key, normalizedArea]))) return { area, status: "Covered" };
      const scheduled = visits.find(audit => (audit.status === "upcoming" || audit.status === "ongoing") && matches(audit));
      if (scheduled) return { area, status: "Scheduled", href: `/scheduled-audits?search=${encodeURIComponent(scheduled.iqaNumber)}` };
      const unconfirmed = visits.find(audit => audit.status === "completed" && !audit.actualAuditAreas?.length && matches(audit));
      if (unconfirmed) return { area, status: "Needs confirmation", href: `/scheduled-audits?search=${encodeURIComponent(unconfirmed.iqaNumber)}` };
      const plan = plans.find(matches);
      if (plan) return { area, status: plan.status === "scheduled" ? "Schedule missing" : "Planned", href: `/audit-plan?search=${encodeURIComponent(plan.iqaNumber)}` };
      return { area, status: "Unplanned" };
    });
    const onlyCovered = (record: ScopeEntry) => Boolean(record.auditAreas?.length) && record.auditAreas.every(area =>
      covered.has(JSON.stringify([key, areaKey(area)])));
    const redundant = [
      ...plans.filter(onlyCovered).map(plan => ({ id: plan.iqaNumber, route: "/audit-plan" })),
      ...visits.filter(audit => audit.status !== "completed" && onlyCovered(audit))
        .map(audit => ({ id: audit.iqaNumber, route: "/scheduled-audits" })),
    ];
    const planQuery = new URLSearchParams({
      year: String(assessmentYear), prakalpa: entry.prakalpa, location: entry.location,
      sublocation: entry.sublocation || "",
    });
    for (const item of areas.filter(item => item.status === "Unplanned")) planQuery.append("area", item.area);
    return { key, entry, areas, redundant, planQuery };
  });
  const auditsPlanned = new Set([...auditPlans, ...scheduledAudits].map(auditKey)).size;
  const auditsCompleted = new Set(completedAudits.map(auditKey)).size;
  const undatedNCs = ncOpen.filter(report => !dateKey(report.reportCreatedOn)).length;

  const ncClosedPct = ncReports.length > 0 ? Math.round((ncClosed.length / ncReports.length) * 100) : 0;
  const overdueNCPct = ncReports.length ? percent(overdueNCs.length, ncReports.length) : "0%";
  const closureRate = reports.length > 0 ? Math.round((closedReports.length / reports.length) * 100) : 0;

  const myAssignedAudits =
    currentUser.role === "auditor"
      ? sortAuditRecords(scheduledAudits).filter((audit) =>
          (audit.auditors || []).includes(currentUser.name)
        )
      : [];

  const myLeadAudits = myAssignedAudits.filter(
    (audit) => audit.leadAuditor === currentUser.name
  );

  const activeScheduled = scheduledAudits.filter(audit => audit.status !== "completed"
    && dateKey(audit.startDate) && dateKey(audit.endDate)
    && dateKey(audit.startDate) <= today && dateKey(audit.endDate) >= today);


  return (
    <div className="min-h-screen min-w-0 space-y-6 bg-slate-50 p-4 text-slate-900 sm:space-y-8 sm:p-6 lg:p-8">
      <header className="space-y-4">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">IQA Dashboard</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <label className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700">
            Assessment year
            <select className="rounded-md border border-slate-300 bg-white px-3 py-2 text-slate-900"
              value={assessmentYear} disabled={isRefreshing} onChange={event => setAssessmentYear(Number(event.target.value))}>
              {years.map(year => <option key={year} value={year}>{yearLabel(year)}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-slate-600">Last refreshed {lastRefreshed || "—"}</span>
            <button type="button" onClick={() => void handleRefresh()} disabled={isRefreshing}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-60"
            >
              <span aria-hidden="true" className={`material-symbols-outlined text-[18px] ${isRefreshing ? "animate-spin" : ""}`}>refresh</span>
              {isRefreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>
      </header>

      {currentUser.role === "auditor" && (
        <section className="bg-white rounded-xl border border-outline-variant/20 shadow-soft p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-headline-sm text-on-surface">
                My Audit Responsibilities
              </h3>
              <p className="font-body-md text-on-surface-variant mt-1">
                You are Lead Auditor for {myLeadAudits.length} audit(s)
                and Team Auditor for {myAssignedAudits.length - myLeadAudits.length} audit(s).
              </p>
            </div>
            <Link
              href="/scheduled-audits"
              className="px-4 py-2 bg-primary text-on-primary rounded-lg font-label-md font-bold"
            >
              View My Audits
            </Link>
          </div>

          {myLeadAudits.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {myLeadAudits.map((audit) => (
                <span
                  key={audit.id || audit._id || audit.iqaNumber}
                  className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold"
                >
                  {audit.iqaNumber} · Lead Auditor
                </span>
              ))}
            </div>
          )}

          {myLeadAudits.length > 0 && (
            <Link
              href="/lead-findings"
              className="inline-block mt-4 text-primary font-label-md font-bold hover:underline"
            >
              Review Findings →
            </Link>
          )}
        </section>
      )}

      {canSeeScope && (
        <section className="space-y-4">
          <h3 className="font-headline-sm">Annual Audit Coverage</h3>
          {scope ? (
            <>
              {role === "audit_coordinator" && <p className="text-sm">Coverage for your assigned locations.</p>}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <h4 className="text-sm font-semibold text-slate-700">Annual audit scope</h4>
                  <p className="mt-2 text-3xl font-bold tabular-nums text-blue-950">{scopedPrakalpas}</p>
                  <p className="mt-1 text-sm text-slate-600">Quality audit Prakalpas</p>
                  <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-700">{scopeByLocation.size} locations in plan</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <h4 className="text-sm font-semibold text-slate-700">Locations audited</h4>
                  <p className="mt-2 text-3xl font-bold tabular-nums text-blue-950">
                    {auditedLocations.size} <span className="text-xl font-semibold text-slate-500">of {scopeByLocation.size}</span>
                  </p>
                  <p className="mt-1 text-sm text-slate-600">{locationsAuditedPct} of planned locations</p>
                  <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-700">{auditedPrakalpas.size} Prakalpas audited</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <h4 className="text-sm font-semibold text-slate-700">Audit area coverage</h4>
                  <p className="mt-2 text-3xl font-bold tabular-nums text-blue-950">{areaCoveragePct}</p>
                  <p className="mt-1 text-sm text-slate-600">{covered.size} of {applicable.size} applicable areas covered</p>
                  {applicable.size > 0 && (
                    <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-200"
                      role="progressbar" aria-label="Audit areas covered" aria-valuemin={0} aria-valuemax={applicable.size}
                      aria-valuenow={covered.size} aria-valuetext={`${covered.size} of ${applicable.size} areas covered`}>
                      <div className={`h-full ${coverageBarColor}`} style={{ width: `${areaCoverageRatio * 100}%` }} />
                    </div>
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
                <h4 className="font-semibold text-slate-900">{remainingAreas.size} pending audit areas</h4>
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {[
                    { label: "Scheduled", count: scheduledAreas.size },
                    { label: "In existing plans", count: plannedAreas.size },
                    { label: "Need a plan", count: available.size },
                  ].map(({ label, count }) => (
                    <div key={label} className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg px-3 py-2 ${
                      label === "Need a plan" && count > 0 ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-700"
                    }`}>
                      <dt className="text-sm font-medium">{label}</dt>
                      <dd className="ml-auto text-xl font-bold tabular-nums">{count}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <p className="text-sm text-on-surface-variant">Area coverage uses Actual Areas Covered on completed audits. {matchedAudits.filter(audit => !audit.actualAuditAreas?.length).length} in-scope completed audits still need area confirmation.</p>
              {(role === "admin" || role === "super_admin") && (
                <details className="rounded-xl border border-slate-200 bg-white p-5">
                  <summary className="cursor-pointer font-semibold">Audit Coverage by Prakalpa and Location</summary>
                  <div className="mt-3 divide-y divide-outline-variant/20">
                    {locationCoverage.map(({ key, entry, areas, redundant, planQuery }) => {
                      const coveredCount = areas.filter(item => item.status === "Covered").length;
                      const fullyCovered = areas.length > 0 && coveredCount === areas.length;
                      const statusColor = areas.length === 0 ? "text-on-surface-variant"
                        : fullyCovered ? "text-emerald-800"
                        : coveredCount * 2 < areas.length ? "text-rose-800" : "text-amber-800";
                      return (
                        <article key={key} className="grid gap-3 py-4 md:grid-cols-[minmax(12rem,1fr)_2fr]">
                          <div>
                            <div className={statusColor}>
                              <h4 className="text-base font-bold">{entry.prakalpa}</h4>
                              <p>{[entry.location, entry.sublocation].filter(Boolean).join(" / ")}</p>
                              <p className="mt-1 text-sm font-semibold tabular-nums">
                                {areas.length > 0 ? `${coveredCount} of ${areas.length} covered` : "No applicable areas"}
                                {fullyCovered && " · Fully covered"}
                              </p>
                            </div>
                            {planQuery.has("area") && (
                              <Link className="mt-2 inline-block font-medium text-primary underline"
                                href={`/audit-plan?${planQuery}`}>Create Audit Plan</Link>
                            )}
                          </div>
                          <div>
                            <ul className="flex flex-wrap gap-2">
                              {areas.map(item => (
                                <li key={item.area} className={`rounded-lg px-2 py-1 text-sm ${item.status === "Covered" ? "bg-green-100 text-green-800" : "bg-surface-container-low"}`}>
                                  {item.href ? <Link href={item.href} className="underline">{item.area} · {item.status}</Link>
                                    : <>{item.area} · {item.status}</>}
                                </li>
                              ))}
                            </ul>
                            {redundant.length > 0 && (
                              <p className="mt-2 text-sm">Review plans or schedules for already covered areas: {redundant.map(record => (
                                <Link key={`${record.route}/${record.id}`} className="mr-2 text-primary underline"
                                  href={`${record.route}?search=${encodeURIComponent(record.id)}`}>{record.id}</Link>
                              ))}</p>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </details>
              )}
            </>
          ) : <p>No published annual audit scope for this financial year. <Link href="/annual-audit-scope" className="underline">View Annual Audit Scope</Link></p>}
        </section>
      )}

      {/* Audit Activity */}
      <section>
        <h3 className="font-headline-sm text-on-surface mb-4">Audit Activity</h3>
        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: "Total Audit IDs", value: auditsPlanned, icon: "event_note", colors: "border-slate-200 bg-white text-blue-950" },
            { label: "Audits Completed", value: auditsCompleted, icon: "task_alt", colors: "border-slate-200 bg-white text-emerald-800" },
            { label: "Active Audits", value: new Set(activeScheduled.map(auditKey)).size, icon: "pending_actions", colors: "border-slate-200 bg-white text-blue-950" },
            { label: scope ? "Plans for Annual Coverage" : "Pending Plans", value: scope ? coveragePlanCount : pendingPlans.length, icon: "schedule", colors: "border-slate-200 bg-white text-amber-900" },
          ].map((stat) => (
            <div key={stat.label} className={`rounded-xl border p-4 ${stat.colors}`}>
              <div className="flex justify-between items-start">
                <p className="text-sm font-semibold leading-tight">{stat.label}</p>
                <span aria-hidden="true" className="material-symbols-outlined text-[22px]">{stat.icon}</span>
              </div>
              <p className={"mt-2 text-3xl font-bold tabular-nums"}>{stat.value}</p>
            </div>
          ))}
        </div>
        {scope && (
          <details className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <summary className="cursor-pointer font-semibold">Audit Planning Review</summary>
            <p className="mt-1 text-sm">
              {pendingPlans.length} pending plan records in the workflow. Review rows may include follow-ups or audits outside the annual scope.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Audit plans and schedules reviewed against annual coverage</caption>
                <thead><tr className="border-b">
                  <th className="p-2" scope="col">Audit</th>
                  <th className="p-2" scope="col">Prakalpa and location</th>
                  <th className="p-2" scope="col">Areas on record</th>
                  <th className="p-2" scope="col">Review result</th>
                  <th className="p-2" scope="col">Pending areas assigned</th>
                </tr></thead>
                <tbody>
                  {[...reviewRows].sort((a, b) => Number(b.review) - Number(a.review)).map(({ record, route, result, areas, recordedAreas, review }) => (
                    <tr key={`${route}/${record.id || record.iqaNumber}`} className="border-b align-top">
                      <td className="p-2"><Link className="text-primary underline" href={`${route}?search=${encodeURIComponent(record.iqaNumber)}`}>{record.iqaNumber}</Link></td>
                      <td className="p-2">{[record.prakalpa, record.location, record.sublocation].filter(Boolean).join(" / ")}</td>
                      <td className="p-2">{recordedAreas.join(", ") || "—"}</td>
                      <td className="p-2">{review && <strong>Review · </strong>}{result}</td>
                      <td className="p-2">{areas.join(", ") || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {available.size > 0 && (
              <div className="mt-4">
                <h4 className="font-semibold">Areas that still need a plan</h4>
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {locationCoverage.map(({ key, entry, areas }) => {
                    const gaps = areas.filter(({ area }) => available.has(JSON.stringify([key, areaKey(area)])));
                    return gaps.length > 0 && <li key={key}>
                      {[entry.prakalpa, entry.location, entry.sublocation].filter(Boolean).join(" / ")} · {gaps.map(({ area }) => area).join(", ")}
                    </li>;
                  })}
                </ul>
              </div>
            )}
          </details>
        )}
      </section>

      {/* NC / OFI Stats */}
      <section>
        <h3 className="font-headline-sm text-on-surface mb-4">NC & OFI Findings</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-8">
          {[
            { label: "Total NCs", value: ncReports.length, icon: "error_outline", color: "text-error" },
            { label: "Total OFIs", value: ofiReports.length, icon: "info", color: "text-primary" },
            { label: "NCs Open", value: ncOpen.length, icon: "radio_button_unchecked", color: "text-error" },
            { label: "NCs Closed", value: ncClosed.length, icon: "check_circle", color: "text-secondary" },
            { label: "% NCs Closed", value: `${ncClosedPct}%`, icon: "percent", color: "text-secondary" },
            { label: "Overdue NCs (>30 days)", value: ncOpen.length && undatedNCs === ncOpen.length ? "—" : overdueNCs.length, icon: "alarm_off", color: "text-error font-black", emphasis: true },
            { label: "Overdue NCs % of Total", value: ncOpen.length > 0 && undatedNCs === ncOpen.length ? "—" : overdueNCPct, icon: "warning", color: "text-error" },
            { label: "Closure Rate", value: `${closureRate}%`, icon: "donut_large", color: closureRate >= 70 ? "text-secondary" : closureRate >= 40 ? "text-primary" : "text-error" },
          ].map((stat) => (
            <div key={stat.label} className={`rounded-xl border p-4 ${stat.emphasis ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-white"}`}>
              <div className="flex justify-between items-start">
                <p className="font-label-md text-slate-700 leading-tight text-xs">{stat.label}</p>
                <span className={`material-symbols-outlined text-[16px] opacity-40 ${stat.color}`}>{stat.icon}</span>
              </div>
              <p className={`font-display-lg mt-1 text-[22px] ${stat.color}`}>{stat.value}</p>
            </div>
          ))}
        </div>
        {undatedNCs > 0 && <p className="mt-3 text-sm text-on-surface-variant">{undatedNCs} open {undatedNCs === 1 ? "NC has" : "NCs have"} no original report date. The overdue count uses dated open NCs, and the percentage uses all NCs.</p>}
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Closure Rate Ring */}
        <div className="bg-white p-6 rounded-xl shadow-soft border border-outline-variant/10 flex flex-col items-center justify-center gap-4">
          <h3 className="font-headline-sm w-full">Open and Closed NCs</h3>
          <div className="relative w-36 h-36">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
              <circle cx="18" cy="18" r="14" fill="transparent" stroke="currentColor" strokeWidth="4" className="text-surface-container-high" />
              <circle cx="18" cy="18" r="14" fill="transparent" stroke="currentColor" strokeWidth="4"
                strokeDasharray={`${ncClosedPct * 87.96 / 100} 87.96`} strokeLinecap="round"
                className="text-secondary" />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display-lg text-[28px] text-on-surface">{ncClosedPct}%</span>
              <span className="font-label-md text-on-surface-variant/60 text-[10px]">CLOSED</span>
            </div>
          </div>
          <div className="w-full grid grid-cols-2 gap-3 text-center">
            <div className="bg-surface-container-lowest rounded-lg p-2">
              <p className="font-display-lg text-[22px] text-secondary">{ncClosed.length}</p>
              <p className="font-label-md text-on-surface-variant/70">Closed</p>
            </div>
            <div className="bg-surface-container-lowest rounded-lg p-2">
              <p className="font-display-lg text-[22px] text-primary">{ncOpen.length}</p>
              <p className="font-label-md text-on-surface-variant/70">Open</p>
            </div>
          </div>
        </div>

        {/* Severity Breakdown */}
        <div className="bg-white p-6 rounded-xl shadow-soft border border-outline-variant/10">
          <h3 className="font-headline-sm mb-5">Severity Breakdown</h3>
          <div className="space-y-4">
            <div>
              <div className="flex justify-between font-label-md mb-1">
                <span className="text-error font-bold">Non-Conformance (NC)</span>
                <span>{ncReports.length} ({reports.length ? Math.round(ncReports.length / reports.length * 100) : 0}%)</span>
              </div>
              <div className="h-3 bg-surface-container rounded-full overflow-hidden">
                <div className="bg-error h-full rounded-full" style={{ width: `${reports.length ? ncReports.length / reports.length * 100 : 0}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between font-label-md mb-1">
                <span className="text-primary font-bold">Open for Improvement (OFI)</span>
                <span>{ofiReports.length} ({reports.length ? Math.round(ofiReports.length / reports.length * 100) : 0}%)</span>
              </div>
              <div className="h-3 bg-surface-container rounded-full overflow-hidden">
                <div className="bg-primary h-full rounded-full" style={{ width: `${reports.length ? ofiReports.length / reports.length * 100 : 0}%` }} />
              </div>
            </div>
          </div>
          <div className="mt-6 space-y-3">
            {overdueNCs.length > 0 && (
              <div className="p-3 bg-error/5 rounded-lg border border-error/20 flex items-center gap-3">
                <span className="material-symbols-outlined text-error text-[18px]">alarm_off</span>
                <p className="font-label-md font-bold text-error">{overdueNCs.length} Overdue NCs</p>
              </div>
            )}
          </div>
        </div>

        {/* Recent Reports */}
        <div className="bg-white p-6 rounded-xl shadow-soft border border-outline-variant/10">
          <div className="flex justify-between items-center mb-5">
            <h3 className="font-headline-sm">Recent Reports</h3>
            <Link href="/all-reports" className="font-label-md text-primary hover:underline">View All</Link>
          </div>
          <div className="space-y-3">
            {[...reports].sort((a, b) => (reportDate(b) || "").localeCompare(reportDate(a) || "")).slice(0, 4).map((report, idx) => (
              <div key={report._id || report.id || `rep-${idx}`} className={`flex items-start gap-3 p-3 rounded-lg border ${overdueSet.has(report) ? "border-error/40 bg-error/5" : "border-outline-variant/20"}`}>
                <span className={`material-symbols-outlined text-[16px] mt-0.5 ${report.severity === "non_conformance" ? "text-error" : "text-primary"}`}>
                  {report.severity === "non_conformance" ? "error_outline" : "info"}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="font-data-mono text-[11px] font-bold text-on-surface">{report.iqrNumber || report.iarNumber}</p>
                  <p className="font-label-md text-on-surface-variant/70 truncate">{report.prakalpa} — {report.location}</p>
                  {report.observations?.length > 0 && (
                    <p className="font-label-md text-on-surface-variant/50 text-[10px]">{report.observations.length} observation{report.observations.length > 1 ? "s" : ""}</p>
                  )}
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${report.status === "open" ? "bg-primary/10 text-primary" : "bg-secondary/10 text-secondary"}`}>
                  {report.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Audit Plans & Scheduled */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-soft border border-outline-variant/10 overflow-hidden">
          <div className="p-5 border-b border-outline-variant/10 flex justify-between items-center">
            <h3 className="font-headline-sm">Pending Audit Plans</h3>
            <Link href="/audit-plan" className="font-label-md text-primary hover:underline">View All ({pendingPlans.length})</Link>
          </div>
          {pendingPlans.length === 0 ? (
            <div className="p-4 sm:p-8 text-center text-on-surface-variant/50 font-body-md">No audit plans pending</div>
          ) : (
            <div className="divide-y divide-outline-variant/10">
              {sortAuditRecords(pendingPlans).slice(0, 3).map((plan, idx) => (
                <div key={plan.id || `plan-${idx}`} className="p-4 flex items-center gap-4">
                  <div className="w-8 h-8 rounded-lg bg-secondary/10 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-secondary text-[16px]">event_note</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-data-mono text-[11px] text-primary font-bold">{plan.iqaNumber}</p>
                    <p className="font-body-md font-medium text-on-surface truncate">{plan.prakalpa} — {plan.location}</p>
                    <p className="font-label-md text-on-surface-variant/70 truncate">{plan.auditCoordinator}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-data-mono text-[11px] text-on-surface-variant/60">Planned</p>
                    <p className="font-label-md font-bold text-on-surface">{plan.auditPlannedDate ? new Date(plan.auditPlannedDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : "—"}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl shadow-soft border border-outline-variant/10 overflow-hidden">
          <div className="p-5 border-b border-outline-variant/10 flex justify-between items-center">
            <h3 className="font-headline-sm">Scheduled Audits</h3>
            <Link href="/scheduled-audits" className="font-label-md text-primary hover:underline">View All ({scheduledAudits.length})</Link>
          </div>
          {scheduledAudits.length === 0 ? (
            <div className="p-4 sm:p-8 text-center text-on-surface-variant/50 font-body-md">No scheduled audits</div>
          ) : (
            <div className="divide-y divide-outline-variant/10">
              {sortAuditRecords(scheduledAudits).slice(0, 3).map((audit, idx) => {
                const isUpcoming = audit.status !== "completed" && dateKey(audit.startDate) > today;
                const isOngoing = activeScheduled.includes(audit);
                const isMyLeadAssignment =
                  currentUser.role === "auditor" &&
                  audit.leadAuditor === currentUser.name &&
                  (audit.auditors || []).includes(currentUser.name);
                const isMyTeamAssignment =
                  currentUser.role === "auditor" &&
                  !isMyLeadAssignment &&
                  (audit.auditors || []).includes(currentUser.name);
                const auditReports = reports.filter((r) => r.iqaNumber === audit.iqaNumber);
                const ncCount = auditReports.filter((r) => isNC(r)).length;
                const ofiCount = auditReports.filter((r) => isOFI(r)).length;
                return (
                  <div key={audit.id || `sched-${idx}`} className="p-4 flex items-center gap-4">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isOngoing ? "bg-primary/10" : "bg-surface-container"}`}>
                      <span className={`material-symbols-outlined text-[16px] ${isOngoing ? "text-primary" : "text-on-surface-variant"}`}>calendar_month</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-data-mono text-[11px] text-primary font-bold">{audit.iqaNumber}</p>
                      <p className="font-body-md font-medium text-on-surface truncate">{audit.prakalpa} — {audit.location}</p>
                      {isMyLeadAssignment && (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                          Lead Auditor
                        </span>
                      )}
                      {isMyTeamAssignment && (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-secondary/10 text-secondary text-[10px] font-bold">
                          Team Auditor
                        </span>
                      )}
                      <div className="flex gap-2 mt-0.5">
                        {ncCount > 0 && <span className="font-label-md text-[10px] text-error">NC:{ncCount}</span>}
                        {ofiCount > 0 && <span className="font-label-md text-[10px] text-primary">OFI:{ofiCount}</span>}
                        {audit.mailSent && <span className="flex items-center gap-0.5 font-label-md text-[10px] text-secondary"><span className="material-symbols-outlined text-[12px]">mark_email_read</span>Mail sent</span>}
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${isOngoing ? "bg-primary/10 text-primary" : isUpcoming ? "bg-secondary/10 text-secondary" : "bg-surface-container text-on-surface-variant"}`}>
                      {audit.status === "completed" ? "Completed" : isUpcoming ? "Upcoming" : dateKey(audit.endDate) < today ? "Awaiting approval" : "Ongoing"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {openReports.length > 0 && (
        <section className="bg-gradient-to-r from-primary/10 to-secondary/10 rounded-xl p-5 border border-primary/20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-primary/20 rounded-full flex items-center justify-center">
              <span className="material-symbols-outlined text-primary text-[20px]">inbox</span>
            </div>
            <div>
              <p className="font-headline-sm text-on-surface">{openReports.length} Open Reports</p>
              <p className="font-body-md text-on-surface-variant/70">
                {ncOpen.length} NC · {openReports.filter(r => isOFI(r)).length} OFI
                {overdueNCs.length > 0 ? ` · ${overdueNCs.length} overdue` : ""}
              </p>
            </div>
          </div>
          <Link href="/open-reports" className="px-5 py-2.5 bg-primary text-on-primary rounded-lg font-label-md font-bold hover:brightness-110 transition-all shadow-sm whitespace-nowrap">
            View Open Reports
          </Link>
        </section>
      )}
    </div>
  );
}
