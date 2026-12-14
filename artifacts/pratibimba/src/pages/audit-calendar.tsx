import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { compareAuditRecords } from "../../../../shared/audit-order.mjs";
import { FilterToolbar } from "../components/filters/filter-toolbar";
import { FilterSelect } from "../components/filters/filter-select";
import { getAuditPlans } from "../services/auditPlanService";
import { getScheduledAudits } from "../services/scheduledAuditService";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const india = "Asia/Kolkata";
const dateKey = new Intl.DateTimeFormat("sv-SE", { timeZone: india, dateStyle: "short" });
const fullDate = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", dateStyle: "long" });
const monthLabel = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "long", year: "numeric" });
const statuses = {
  pending: { label: "Pending", badge: "bg-amber-100 text-amber-950", cell: "bg-amber-50 hover:bg-amber-100", dot: "bg-amber-500" },
  scheduled: { label: "Scheduled", badge: "bg-sky-100 text-sky-950", cell: "bg-sky-50 hover:bg-sky-100", dot: "bg-sky-600" },
  completed: { label: "Completed", badge: "bg-emerald-100 text-emerald-950", cell: "bg-emerald-50 hover:bg-emerald-100", dot: "bg-emerald-600" },
};
type Status = keyof typeof statuses;
type Plan = {
  id?: string; _id?: string; iqaNumber: string; prakalpa: string; location: string;
  sublocation?: string; status?: string; planningQuarter?: number; planningYear?: number;
  auditPlannedDate?: string; auditCoordinator?: string; auditors?: string[];
};
type Schedule = {
  auditPlan?: string; iqaNumber: string; startDate?: string; endDate?: string; status?: string;
  auditCoordinator?: string; auditors?: string[];
};
type CalendarAudit = Plan & { date: string; endDate: string; calendarStatus: Status };

function dayKey(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : dateKey.format(date);
}

function displayDate(key: string) {
  return fullDate.format(new Date(key + "T00:00:00Z"));
}

function auditPeriod(audit: CalendarAudit) {
  if (!audit.date) return audit.planningQuarter
    ? "Q" + audit.planningQuarter + (audit.planningYear ? " · " + audit.planningYear + "–" + (audit.planningYear + 1) : "")
    : "Date to be confirmed";
  return audit.endDate && audit.endDate !== audit.date
    ? displayDate(audit.date) + " – " + displayDate(audit.endDate)
    : displayDate(audit.date);
}

function AuditDetails({ audit }: { audit: CalendarAudit }) {
  const status = statuses[audit.calendarStatus];
  return <article className="space-y-1.5 px-4 py-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="font-semibold text-[#293b67]">{audit.iqaNumber}</span>
      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status.badge}`}>{status.label}</span>
    </div>
    <p className="font-semibold text-slate-900">{audit.prakalpa}</p>
    <p className="text-slate-600">{[audit.location, audit.sublocation].filter(Boolean).join(" · ")}</p>
    <p className="text-slate-700">{auditPeriod(audit)}</p>
    {audit.auditCoordinator && <p className="text-slate-600">Coordinator · {audit.auditCoordinator}</p>}
    {!!audit.auditors?.length && <p className="text-slate-600">Auditors · {audit.auditors.join(", ")}</p>}
  </article>;
}

export default function AuditCalendarPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "partial" | "error">("loading");
  const [reload, setReload] = useState(0);
  const today = dateKey.format(new Date());
  const [monthKey, setMonthKey] = useState(today.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(today);
  const [prakalpa, setPrakalpa] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [view, setView] = useState<"month" | "list">("month");

  useEffect(() => {
    let active = true;
    let request = 0;
    async function load() {
      const token = ++request;
      const [planResult, scheduleResult] = await Promise.allSettled([getAuditPlans(), getScheduledAudits()]);
      if (!active || token !== request) return;
      if (planResult.status === "rejected") {
        setLoadState("error");
        return;
      }
      const data = planResult.value;
      setPlans(Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : []);
      setSchedules(scheduleResult.status === "fulfilled" && Array.isArray(scheduleResult.value) ? scheduleResult.value : []);
      setLoadState(scheduleResult.status === "fulfilled" ? "ready" : "partial");
    }
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    void load();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload]);

  const byPlan = useMemo(() => new Map(schedules.filter(audit => audit.auditPlan).map(audit => [String(audit.auditPlan), audit])), [schedules]);
  const events = useMemo(() => plans.flatMap((plan): CalendarAudit[] => {
    const schedule = byPlan.get(String(plan.id || plan._id));
    const calendarStatus = schedule?.status === "completed" || plan.status === "completed" ? "completed"
      : schedule || plan.status === "scheduled" ? "scheduled" : "pending";
    if ((prakalpa !== "All" && plan.prakalpa !== prakalpa) ||
        (statusFilter !== "All" && calendarStatus !== statusFilter)) return [];
    const plannedDate = plan.planningQuarter ? "" : dayKey(plan.auditPlannedDate);
    return [{
      ...plan, date: dayKey(schedule?.startDate) || plannedDate,
      endDate: dayKey(schedule?.endDate), calendarStatus,
      auditCoordinator: schedule?.auditCoordinator || plan.auditCoordinator,
      auditors: schedule?.auditors ?? plan.auditors,
    }];
  }).sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || compareAuditRecords(a, b)),
  [plans, byPlan, prakalpa, statusFilter]);

  const [year, month] = monthKey.split("-").map(Number);
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const offset = monthStart.getUTCDay();
  const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cellCount = Math.ceil((offset + dayCount) / 7) * 7;
  const dayAudits = new Map<string, CalendarAudit[]>();
  for (let day = 1; day <= dayCount; day++) {
    const key = monthKey + "-" + String(day).padStart(2, "0");
    const audits = events.filter(audit => audit.date && audit.date <= key && (audit.endDate || audit.date) >= key);
    if (audits.length) dayAudits.set(key, audits);
  }
  const visibleCount = new Set([...dayAudits.values()].flat()).size;
  const selectedAudits = dayAudits.get(selectedDate) || [];
  const upcoming = events.filter(audit => audit.calendarStatus !== "completed" && audit.date && (audit.endDate || audit.date) >= today).slice(0, 8);
  const undated = events.filter(audit => !audit.date).length;

  function changeMonth(delta: number) {
    const next = new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7);
    setMonthKey(next);
    setSelectedDate(next === today.slice(0, 7) ? today : next + "-01");
  }

  function showToday() {
    setMonthKey(today.slice(0, 7));
    setSelectedDate(today);
  }

  const toolbarButton = "inline-flex min-h-10 items-center justify-center rounded-md border border-white/30 px-2.5 text-sm font-medium text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
  return (
    <main className="min-w-0 space-y-5 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-headline-md text-on-surface">Audit Calendar</h1>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/audit-plan" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#293b67] hover:bg-slate-50">Audit Plan</Link>
          <div className="flex overflow-hidden rounded-lg border border-slate-300 bg-white" aria-label="Calendar view" role="group">
            {(["month", "list"] as const).map(mode => <button key={mode} type="button" aria-pressed={view === mode}
              onClick={() => setView(mode)} className={`px-3 py-2 text-sm font-semibold capitalize ${view === mode ? "bg-[#39456f] text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              {mode}
            </button>)}
          </div>
        </div>
      </header>

      <FilterToolbar filters={[
        ...(prakalpa !== "All" ? [{ key: "prakalpa", label: "Prakalpa", value: prakalpa, onRemove: () => setPrakalpa("All") }] : []),
        ...(statusFilter !== "All" ? [{ key: "status", label: "Status", value: statuses[statusFilter as Status].label, onRemove: () => setStatusFilter("All") }] : []),
      ]} onClearAll={() => { setPrakalpa("All"); setStatusFilter("All"); }} resultCount={events.length} resultLabel="audits match">
        <FilterSelect label="Prakalpa" value={prakalpa} onChange={setPrakalpa}
          options={[...new Set(plans.map(plan => plan.prakalpa).filter(Boolean))].sort().map(value => ({ value, label: value }))}
          searchable allLabel="All Prakalpas" />
        <FilterSelect label="Status" value={statusFilter} onChange={setStatusFilter}
          options={Object.entries(statuses).map(([value, { label }]) => ({ value, label }))} allLabel="All statuses" />
      </FilterToolbar>

      {loadState === "loading" && <p role="status" className="text-sm text-slate-600">Loading audits…</p>}
      {(loadState === "error" || loadState === "partial") && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        {loadState === "error" ? "Unable to load audit plans." : "Scheduled dates are unavailable. Showing available plan dates."}{" "}
        <button type="button" className="font-semibold underline" onClick={() => setReload(value => value + 1)}>Retry</button>
      </p>}

      {view === "month" ? (
        <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
          <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="Audit calendar month">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#39456f] px-3 py-3 text-white sm:px-5">
              <button type="button" className={toolbarButton} onClick={showToday}>Today</button>
              <h2 className="text-lg font-semibold sm:text-xl" aria-live="polite">{monthLabel.format(monthStart)}</h2>
              <div className="flex gap-2">
                <button type="button" className={toolbarButton} onClick={() => changeMonth(-1)} aria-label="Previous month">
                  <span aria-hidden="true" className="material-symbols-outlined">chevron_left</span>
                </button>
                <button type="button" className={toolbarButton} onClick={() => changeMonth(1)} aria-label="Next month">
                  <span aria-hidden="true" className="material-symbols-outlined">chevron_right</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-7 bg-slate-100 text-center text-xs font-semibold text-slate-700 sm:text-sm">
              {weekdays.map(day => <div key={day} className="py-2.5">{day}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: cellCount }, (_, cell) => {
                const day = cell - offset + 1;
                if (day < 1 || day > dayCount) return <div key={cell} aria-hidden="true" className="border-b border-r border-slate-200 bg-slate-50" />;
                const key = monthKey + "-" + String(day).padStart(2, "0");
                const audits = dayAudits.get(key) || [];
                const dayStatuses = [...new Set(audits.map(audit => audit.calendarStatus))];
                const tone = dayStatuses.length === 1 ? statuses[dayStatuses[0]].cell : dayStatuses.length ? "bg-indigo-50 hover:bg-indigo-100" : "bg-white hover:bg-slate-50";
                return <button key={cell} type="button" onClick={() => setSelectedDate(key)}
                  aria-label={`${displayDate(key)}, ${audits.length} ${audits.length === 1 ? "audit" : "audits"}${dayStatuses.length ? ", " + dayStatuses.map(status => statuses[status].label).join(", ") : ""}`}
                  aria-current={key === today ? "date" : undefined} aria-pressed={key === selectedDate} aria-controls="audit-day-details"
                  className={`relative flex min-h-[62px] min-w-0 flex-col items-center gap-1 border-b border-r border-slate-200 px-1 py-2 text-slate-900 transition-colors focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-700 sm:min-h-[94px] sm:items-start sm:px-2 ${tone} ${key === selectedDate ? "ring-2 ring-inset ring-[#39456f]" : ""}`}>
                  <span className={`grid size-6 place-items-center rounded-full text-sm font-semibold ${key === today ? "bg-[#39456f] text-white" : ""}`}>{day}</span>
                  {audits.length > 0 && <>
                    <span className="text-xs font-semibold sm:hidden">{audits.length}</span>
                    <span className="hidden w-full space-y-1 text-left sm:block">
                      {audits.slice(0, 2).map(audit => <span key={audit.id || audit._id || audit.iqaNumber}
                        title={audit.prakalpa} className={`block truncate rounded px-1.5 py-0.5 text-[11px] font-semibold ${statuses[audit.calendarStatus].badge}`}>
                        {audit.iqaNumber}
                      </span>)}
                      {audits.length > 2 && <span className="block text-[11px] font-semibold text-slate-700">+{audits.length - 2} more</span>}
                    </span>
                  </>}
                </button>;
              })}
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-xs text-slate-700 sm:px-5">
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {Object.values(statuses).map(({ label, dot }) => <span key={label} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className={`size-2.5 rounded-full ${dot}`} />{label}
                </span>)}
              </div>
              <span>{visibleCount} {visibleCount === 1 ? "audit" : "audits"} this month</span>
            </footer>
          </section>

          <aside className="min-w-0 space-y-4">
            <section id="audit-day-details" aria-live="polite" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                <h2 className="font-semibold text-[#293b67]">{displayDate(selectedDate)}</h2>
              </div>
              <div className="divide-y divide-slate-200">
                {selectedAudits.length ? selectedAudits.map(audit => <AuditDetails key={audit.id || audit._id || audit.iqaNumber} audit={audit} />)
                  : <p className="p-4 text-sm text-slate-600">No matching audits on this date.</p>}
              </div>
            </section>
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-3 font-semibold text-[#293b67]">Upcoming audits</h2>
              <div className="max-h-72 divide-y divide-slate-200 overflow-y-auto">
                {upcoming.length ? upcoming.map(audit => <button key={audit.id || audit._id || audit.iqaNumber} type="button"
                  onClick={() => {
                    const key = audit.date < today ? today : audit.date;
                    setMonthKey(key.slice(0, 7));
                    setSelectedDate(key);
                  }} className="block w-full px-4 py-3 text-left text-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-700">
                  <span className="block font-semibold text-[#293b67]">{audit.iqaNumber} · {audit.prakalpa}</span>
                  <span className="block text-xs text-slate-600">{displayDate(audit.date)} · {statuses[audit.calendarStatus].label}</span>
                </button>) : <p className="p-4 text-sm text-slate-600">No upcoming audits with dates.</p>}
              </div>
              {undated > 0 && <button type="button" onClick={() => setView("list")} className="w-full border-t border-slate-200 px-4 py-3 text-left text-sm font-semibold text-[#293b67] underline">
                View {undated} {undated === 1 ? "audit without an exact date" : "audits without exact dates"}
              </button>}
            </section>
          </aside>
        </div>
      ) : (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="Audit list">
          <h2 className="bg-[#39456f] px-4 py-3 text-lg font-semibold text-white">Audit list</h2>
          {events.length ? <div className="grid divide-y divide-slate-200 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
            {events.map(audit => <div key={audit.id || audit._id || audit.iqaNumber} className="border-b border-r border-slate-200">
              <AuditDetails audit={audit} />
            </div>)}
          </div> : <p className="p-4 text-sm text-slate-600">No matching audits.</p>}
        </section>
      )}
    </main>
  );
}
