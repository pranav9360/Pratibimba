import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useApp } from "../context/app-context";
import api from "../services/api";
import { getLocations, type Location } from "../services/locationService";
import { getPrakalpas, type Prakalpa } from "../services/prakalpaService";
import { getAuditPersonDirectory, type AuditPerson } from "../services/userService";
import { getRequestErrorMessage } from "../services/request-errors";

type Entry = {
  prakalpa: string;
  location: string;
  sublocation: string;
  auditAreas: string[];
  coordinatorId: string | null;
};

type Scope = { status: "draft" | "published"; revision: number; entries: Entry[] };
type Coordinator = { _id: string; name: string };
const firstFinancialYear = 2023;
const lastFinancialYear = 2040;
const financialYears = Array.from(
  { length: lastFinancialYear - firstFinancialYear + 1 },
  (_, index) => firstFinancialYear + index,
);
const entryKey = (entry: Entry) => JSON.stringify([entry.prakalpa, entry.location, entry.sublocation]);

export default function AnnualAuditScopePage() {
  const { currentUser } = useApp();
  const isAdmin = ["admin", "super_admin"].includes(currentUser.role);
  const today = new Date();
  const currentYear = today.getFullYear() - Number(today.getMonth() < 3);
  const [year, setYear] = useState(Math.min(lastFinancialYear, Math.max(firstFinancialYear, currentYear)));
  const [scope, setScope] = useState<Scope | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [options, setOptions] = useState<Entry[]>([]);
  const [coordinators, setCoordinators] = useState<Coordinator[]>([]);
  const [filter, setFilter] = useState("");
  const [bulkCoordinator, setBulkCoordinator] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadedYear, setLoadedYear] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setNotice("");
    setBulkCoordinator("");
    async function load() {
      try {
        const response = await api.get(`/annual-audit-scopes/${year}`);
        const data: Scope | null = response.data.data;
        const canEdit = isAdmin && data?.status !== "published";
        const [projects, locations, people] = await Promise.all([
          canEdit ? getPrakalpas() : ([] as Prakalpa[]),
          canEdit ? getLocations() : ([] as Location[]),
          isAdmin ? getAuditPersonDirectory().then(result => result.data) : ([] as AuditPerson[]),
        ] as const);
        if (cancelled) return;
        const master = new Map(projects.filter(project => project.active !== false).map(project => [project.name, project.auditAreas || []]));
        const choices = locations.filter(location => location.active !== false && master.has(location.prakalpa))
          .flatMap(location => ["", ...(location.sublocations || []).filter(Boolean)].map(sublocation => ({
            prakalpa: location.prakalpa, location: location.name, sublocation,
            auditAreas: master.get(location.prakalpa) || [], coordinatorId: "",
          }))).sort((a, b) => entryKey(a).localeCompare(entryKey(b)));
        const currentChoices = new Map(choices.map(entry => [entryKey(entry), entry]));
        setOptions(choices);
        setCoordinators(people.filter(person => person.role === "audit_coordinator"));
        setScope(data);
        setEntries((data?.entries || []).map(entry => canEdit
          ? { ...entry, auditAreas: currentChoices.get(entryKey(entry))?.auditAreas || [] } : entry));
        setLoadedYear(year);
      } catch (cause) {
        if (!cancelled) setError(getRequestErrorMessage(cause, "Unable to load annual audit scope."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [year, isAdmin, reload]);

  const editable = isAdmin && scope?.status !== "published";
  const selected = new Map(entries.map(entry => [entryKey(entry), entry]));
  const rows = editable ? [...options, ...entries.filter(entry => !options.some(option => entryKey(option) === entryKey(entry)))] : entries;
  const visible = rows.filter(entry => [entry.prakalpa, entry.location, entry.sublocation].join(" ").toLowerCase().includes(filter.trim().toLowerCase()));
  const ready = entries.length > 0 && entries.every(entry => entry.auditAreas.length &&
    options.some(option => entryKey(option) === entryKey(entry)) &&
    coordinators.some(person => person._id === entry.coordinatorId));

  async function save(status: Scope["status"]) {
    if (saving || (status === "published" && !window.confirm("Publish this scope for the financial year? Published selections are locked."))) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await api.put(`/annual-audit-scopes/${year}`, { revision: scope?.revision || 0, entries, status });
      setScope(result.data.data);
      setEntries(result.data.data.entries);
      setNotice(status === "published" ? "Annual scope published." : "Draft saved.");
    } catch (cause) {
      setError(getRequestErrorMessage(cause, "Unable to save annual audit scope."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-headline-md">Annual Audit Scope</h2>
        <label className="flex items-center gap-2">Financial year
          <select className="rounded border p-2" value={year} disabled={saving} onChange={event => {
            setLoadedYear(null);
            setYear(Number(event.target.value));
          }}>
            {financialYears.map(start => (
              <option key={start} value={start}>{start}–{String(start + 1).slice(-2)}</option>
            ))}
          </select>
        </label>
      </div>
      {error && <p role="alert" className="text-error">{error} <button className="underline" onClick={() => setReload(n => n + 1)}>Reload</button></p>}
      {notice && <p role="status">{notice}</p>}
      {loading ? <p role="status">Loading annual scope…</p> : loadedYear === year && (
        <>
          <p>{scope?.status === "published" ? "Published" : editable ? "Draft" : "No published scope"} · {new Set(entries.map(row => row.prakalpa)).size} Prakalpas · {entries.length} audit locations · {entries.reduce((total, row) => total + row.auditAreas.length, 0)} applicable area requirements</p>
          {editable && <p className="text-sm">Select locations and assign their audit coordinator. Applicable areas come from Prakalpa Management. Every selected location needs applicable areas and an active coordinator before publishing.</p>}
          <div className="flex flex-wrap gap-3">
            <input className="rounded border p-2" aria-label="Filter locations" placeholder="Search Prakalpa or location" value={filter} onChange={event => setFilter(event.target.value)} />
            {editable && <>
              <select className="rounded border p-2" aria-label="Coordinator for selected locations" value={bulkCoordinator} disabled={saving} onChange={event => setBulkCoordinator(event.target.value)}>
                <option value="">Choose coordinator</option>
                {coordinators.map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
              </select>
              <button className="rounded border p-2 disabled:opacity-50" disabled={saving || !bulkCoordinator || !entries.length} onClick={() => setEntries(rows => rows.map(row => ({ ...row, coordinatorId: bulkCoordinator })))}>
                Assign to all selected
              </button>
            </>}
          </div>
          <div className="overflow-x-auto rounded-xl bg-white">
            <table className="w-full text-left text-sm">
              <thead><tr>{[...(editable ? ["Include"] : []), "Prakalpa", "Location", "Applicable audit areas", ...(isAdmin ? ["Coordinator"] : [])].map(label => <th className="p-3" key={label}>{label}</th>)}</tr></thead>
              <tbody>
                {visible.map(row => {
                  const id = entryKey(row);
                  const choice = selected.get(id);
                  return (
                    <tr className="border-t" key={id}>
                      {editable && <td className="p-3"><input type="checkbox" checked={Boolean(choice)} disabled={saving} aria-label={`Include ${row.prakalpa}, ${row.location} ${row.sublocation}`} onChange={event => setEntries(previous => event.target.checked ? [...previous, { ...row, coordinatorId: bulkCoordinator }] : previous.filter(item => entryKey(item) !== id))} /></td>}
                      <td className="p-3">{row.prakalpa}</td>
                      <td className="p-3">{row.location}{row.sublocation && ` / ${row.sublocation}`}</td>
                      <td className="p-3">{row.auditAreas.join(", ") || "No applicable areas configured"}</td>
                      {isAdmin && <td className="p-3">{editable ? (
                        <select className="rounded border p-2" aria-label={`Coordinator for ${row.prakalpa} ${row.location} ${row.sublocation}`} value={choice?.coordinatorId || ""} disabled={saving || !choice} onChange={event => {
                          const coordinatorId = event.target.value;
                          setEntries(previous => previous.map(item => entryKey(item) === id ? { ...item, coordinatorId } : item));
                        }}>
                          <option value="">Choose coordinator</option>
                          {coordinators.map(person => <option key={person._id} value={person._id}>{person.name}</option>)}
                        </select>
                      ) : coordinators.find(person => person._id === row.coordinatorId)?.name || "Coordinator unavailable"}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!visible.length && <p className="p-3">No matching audit locations.</p>}
          </div>
          {editable ? (
            <div className="flex flex-wrap items-center gap-3">
              <button className="rounded border px-4 py-2 disabled:opacity-50" disabled={saving} onClick={() => void save("draft")}>Save draft</button>
              <button className="rounded bg-primary px-4 py-2 text-on-primary disabled:opacity-50" disabled={saving || !ready} onClick={() => void save("published")}>Publish scope</button>
            </div>
          ) : scope?.status === "published" && <Link href="/audit-plan" className="text-primary underline">Open Audit Plan</Link>}
        </>
      )}
    </div>
  );
}
