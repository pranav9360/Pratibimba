import { useEffect, useState, type FormEvent } from "react";
import type { AppUser } from "../../context/app-context";
import api from "../../services/api";
import { getLocations, type Location } from "../../services/locationService";
import { getPrakalpas, type Prakalpa } from "../../services/prakalpaService";
import { getRequestErrorMessage } from "../../services/request-errors";

type Assignment = {
  _id: string;
  locationId: (Location & { _id: string }) | null;
  sublocation: string;
  auditArea: string;
  auditeeId: { _id: string; name: string; email: string; active: boolean } | null;
  updatedAt: string;
};

type ScopeEntry = { prakalpa: string; location: string; sublocation?: string; auditAreas: string[] };
type AnnualScope = { status: string; entries: ScopeEntry[] };

const localDay = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const currentYear = Number(localDay.slice(0, 4)) - Number(localDay.slice(5, 7) < "04");
const assignmentKey = (...parts: string[]) => JSON.stringify(parts.map(part => part.trim().normalize("NFC").toLowerCase()));

const control = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const userId = (user: AppUser) => user.id;

export function AuditeeAssignments({ users }: { users: AppUser[] }) {
  const [expanded, setExpanded] = useState(false);
  const [records, setRecords] = useState<Assignment[]>([]);
  const [projects, setProjects] = useState<Prakalpa[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [project, setProject] = useState("");
  const [locationId, setLocationId] = useState("");
  const [sublocation, setSublocation] = useState("");
  const [auditArea, setAuditArea] = useState("");
  const [auditeeId, setAuditeeId] = useState("");
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [reload, setReload] = useState(0);
  const [scope, setScope] = useState<AnnualScope | null>();
  const [scopeError, setScopeError] = useState(false);
  const [year, setYear] = useState(currentYear);

  useEffect(() => {
    if (!expanded) return;
    const abort = new AbortController();
    setLoaded(false);
    setError("");
    void Promise.all([
      api.get<{ data: Assignment[] }>("/users/auditee-assignments", { signal: abort.signal }),
      getPrakalpas(),
      getLocations(),
    ]).then(([response, masterProjects, masterLocations]) => {
      if (abort.signal.aborted) return;
      setRecords(response.data.data);
      setProjects(masterProjects.filter(row => row.active !== false));
      setLocations(masterLocations.filter(row => row.active !== false));
      setLoaded(true);
    }).catch(reason => {
      if (!abort.signal.aborted) setError(getRequestErrorMessage(reason, "Unable to load Auditee assignments."));
    });
    return () => abort.abort();
  }, [expanded, reload]);

  useEffect(() => {
    if (!expanded) return;
    const abort = new AbortController();
    setScope(undefined);
    setScopeError(false);
    void api.get<{ data: AnnualScope | null }>(`/annual-audit-scopes/${year}`, { signal: abort.signal })
      .then(response => {
        if (!abort.signal.aborted) setScope(response.data.data);
      }).catch(() => {
        if (!abort.signal.aborted) setScopeError(true);
      });
    return () => abort.abort();
  }, [expanded, year, reload]);

  const projectLocations = locations.filter(location => location.prakalpa === project);
  const selectedLocation = projectLocations.find(location => (location._id || location.id) === locationId);
  const areas = projects.find(row => row.name === project)?.auditAreas || [];
  const activeUsers = users.filter(user => user.active && userId(user));
  const shown = records.filter(row => [
    row.locationId?.prakalpa, row.locationId?.name, row.sublocation,
    row.auditArea, row.auditeeId?.name, row.auditeeId?.email,
  ].some(value => value?.toLowerCase().includes(search.trim().toLowerCase())));
  const selectedOwner = records.find(row => row.locationId?._id === locationId &&
    row.sublocation === sublocation && row.auditArea === auditArea);

  const assignedKeys = new Set(records.flatMap(row => row.locationId && row.auditeeId?.active && row.locationId.active !== false
    ? [assignmentKey(row.locationId.prakalpa, row.locationId.name, row.sublocation, row.auditArea)] : []));
  const gaps = scope?.status === "published" ? scope.entries.flatMap(row => row.auditAreas
    .filter(area => !assignedKeys.has(assignmentKey(row.prakalpa, row.location, row.sublocation || "", area)))
    .map(area => ({ row, area }))) : [];

  function changeOwner(row: Assignment) {
    if (!row.locationId) return;
    setProject(row.locationId.prakalpa);
    setLocationId(row.locationId._id);
    setSublocation(row.sublocation);
    setAuditArea(row.auditArea);
    setAuditeeId(row.auditeeId?.active ? row.auditeeId._id : "");
    setNotice("");
    setError("");
    setEditing(row);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loaded || !locationId || !auditArea || !auditeeId || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.put("/users/auditee-assignments", {
        locationId, sublocation, auditArea, auditeeId, expectedRevision: editing?.updatedAt,
      });
      setEditing(null);
      setAuditArea("");
      setNotice("Auditee assignment saved.");
      setReload(value => value + 1);
    } catch (reason) {
      setError(getRequestErrorMessage(reason, "Unable to save the Auditee assignment."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: Assignment) {
    if (busy || !window.confirm(`Remove the Auditee assignment for ${row.auditArea}?`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.delete(`/users/auditee-assignments/${row._id}`, { params: { revision: row.updatedAt } });
      if (editing?._id === row._id) setEditing(null);
      setNotice("Auditee assignment removed.");
      setReload(value => value + 1);
    } catch (reason) {
      setError(getRequestErrorMessage(reason, "Unable to remove the Auditee assignment."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details onToggle={event => setExpanded(event.currentTarget.open)}
      className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
      <summary className="cursor-pointer font-semibold">Auditee assignments</summary>
      <p className="mb-4 mt-2 text-sm text-slate-600">
        Assign one corrective-action owner per location and audit area. A user can own several areas and retain their auditor role.
      </p>
      {error && <p className="mb-3 text-sm text-error" role="alert">{error}</p>}
      {notice && <p className="mb-3 text-sm text-green-800" role="status">{notice}</p>}
      {expanded && !loaded && (!error
        ? <p role="status" className="text-sm">Loading assignments…</p>
        : <button type="button" className="text-sm text-primary underline" onClick={() => setReload(value => value + 1)}>Retry</button>)}
      {loaded && (
        <>
          <form onSubmit={save} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 md:grid-cols-2 xl:grid-cols-3">
            <label className="space-y-1 text-sm font-medium">Prakalpa
              <select className={control} value={project} disabled={busy || !!editing}
                onChange={event => { setProject(event.target.value); setLocationId(""); setSublocation(""); setAuditArea(""); }}>
                <option value="">Select Prakalpa</option>
                {projects.map(row => <option key={row.name}>{row.name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">Location
              <select className={control} value={locationId} disabled={!project || busy || !!editing}
                onChange={event => { setLocationId(event.target.value); setSublocation(""); }}>
                <option value="">Select location</option>
                {projectLocations.map(row => <option key={row._id || row.id} value={row._id || row.id}>{row.name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">Sublocation
              <select className={control} value={sublocation} disabled={!selectedLocation || busy || !!editing}
                onChange={event => setSublocation(event.target.value)}>
                <option value="">Location level</option>
                {selectedLocation?.sublocations?.map(name => <option key={name}>{name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">Audit area
              <select className={control} value={auditArea} disabled={!project || busy || !!editing} onChange={event => setAuditArea(event.target.value)}>
                <option value="">Select audit area</option>
                {areas.map(area => <option key={area}>{area}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">Responsible Auditee
              <select className={control} value={auditeeId} disabled={busy} onChange={event => setAuditeeId(event.target.value)}>
                <option value="">Select active user</option>
                {activeUsers.map(user => <option key={userId(user)} value={userId(user)}>{user.name} · {user.email}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <button type="submit" disabled={!locationId || !auditArea || !auditeeId || busy || (!!selectedOwner && !editing)}
                className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-on-primary disabled:opacity-50">
                {editing ? "Save new Auditee" : "Assign Auditee"}
              </button>
              {editing && <button type="button" disabled={busy} onClick={() => setEditing(null)} className="px-2 py-2 text-sm underline">Cancel change</button>}
            </div>
            {selectedOwner && !editing && <p className="text-sm text-slate-700 md:col-span-2">
              This area already has an assignment. <button type="button" disabled={busy} className="text-primary underline" onClick={() => changeOwner(selectedOwner)}>Change Auditee</button>
            </p>}
          </form>
          <div className="my-4 rounded-lg border border-slate-200 p-3 text-sm">
            <label className="flex flex-wrap items-center gap-2 font-medium">Annual scope coverage
              <select value={year} onChange={event => setYear(Number(event.target.value))}
                className="rounded-md border border-slate-300 px-2 py-1">
                {Array.from({ length: 18 }, (_, index) => index + 2023).map(start =>
                  <option key={start} value={start}>{start}–{String(start + 1).slice(2)}</option>)}
              </select>
            </label>
            {scopeError ? <p className="mt-2 text-slate-600">Unable to load the annual scope.</p>
              : scope === undefined ? <p className="mt-2 text-slate-600">Loading annual scope…</p>
              : scope?.status !== "published" ? <p className="mt-2 text-slate-600">No published scope for this year.</p>
              : gaps.length ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-amber-900">{gaps.length} scoped area assignments need an active Auditee</summary>
                  <ul className="mt-2 max-h-60 list-disc space-y-1 overflow-y-auto pl-5">
                    {gaps.map(({ row, area }) => <li key={assignmentKey(row.prakalpa, row.location, row.sublocation || "", area)}>
                      {[row.prakalpa, row.location, row.sublocation, area].filter(Boolean).join(" / ")}
                    </li>)}
                  </ul>
                </details>
              ) : <p className="mt-2 text-emerald-800">All scoped areas have an active Auditee.</p>}
          </div>
          <label className="my-4 block max-w-sm space-y-1 text-sm font-medium">Find assignments
            <input className={control} value={search} onChange={event => setSearch(event.target.value)}
              placeholder="Prakalpa, location, area or person" />
          </label>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="bg-slate-50"><tr>
                {["Prakalpa and location", "Audit area", "Auditee", "Actions"].map(label => <th key={label} scope="col" className="p-2">{label}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-200">
                {shown.map(row => <tr key={row._id}>
                  <td className="p-2">{row.locationId ? [row.locationId.prakalpa, row.locationId.name, row.sublocation].filter(Boolean).join(" / ") : "Location unavailable"}</td>
                  <td className="p-2">{row.auditArea}</td>
                  <td className="p-2">{row.auditeeId?.name || "User unavailable"}{row.auditeeId && !row.auditeeId.active && " · Inactive"}</td>
                  <td className="space-x-3 p-2">
                    <button type="button" disabled={busy || !row.locationId} className="text-primary underline" onClick={() => changeOwner(row)}>Change Auditee</button>
                    <button type="button" disabled={busy} className="text-error underline" onClick={() => void remove(row)}>Remove</button>
                  </td>
                </tr>)}
              </tbody>
            </table>
            {!shown.length && <p className="p-2 text-sm text-slate-600">{records.length ? "No matching assignments." : "No Auditee assignments have been added."}</p>}
          </div>
        </>
      )}
    </details>
  );
}
