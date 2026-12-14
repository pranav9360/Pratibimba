import { useCallback, useEffect, useState, type FormEvent } from "react";
import api from "../services/api";

type Person = { _id: string; name: string };
type Entry = {
  _id: string; year: number; prakalpa: string; location: string; sublocation: string; area: string;
  coordinator: Person; sme: Person; decision: string; quarter: number | null; remarks: string;
};
type ScopeEntry = { prakalpa: string; location: string; sublocation: string; auditAreas: string[] };
const input = "rounded-md border border-outline-variant/40 bg-white px-2 py-1.5";
const button = "rounded-md bg-secondary px-3 py-2 text-sm font-semibold text-on-secondary";

function AvailabilityResponse({ id, respond }: { id: string; respond: (id: string, decision: string, quarter: number, remarks: string) => Promise<void> }) {
  const [choice, setChoice] = useState("1");
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  return <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={async event => {
    event.preventDefault();
    setBusy(true);
    try { await respond(id, choice === "unavailable" ? choice : "available", Number(choice), remarks); }
    finally { setBusy(false); }
  }}>
    <label className="grid gap-1 text-sm">Availability
      <select className={input} value={choice} onChange={event => setChoice(event.target.value)}>
        {[1, 2, 3, 4].map(quarter => <option key={quarter} value={quarter}>Q{quarter}</option>)}
        <option value="unavailable">Unavailable</option>
      </select>
    </label>
    <label className="grid gap-1 text-sm">Remarks
      <input className={input} value={remarks} maxLength={500} onChange={event => setRemarks(event.target.value)} />
    </label>
    <button className={button} disabled={busy}>Send response</button>
  </form>;
}

export default function AuditAvailability() {
  const [state, setState] = useState<{ records: Entry[]; userId: string; canRequest: boolean }>();
  const [message, setMessage] = useState("");
  const [year, setYear] = useState(() => {
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
    return Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 4 ? 1 : 0);
  });
  const [scope, setScope] = useState<ScopeEntry[]>([]);
  const [row, setRow] = useState("");
  const [area, setArea] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => setState((await api.get("/audit-availability")).data.data), []);
  useEffect(() => { void load().catch(() => setMessage("Unable to load availability requests.")); }, [load]);
  useEffect(() => {
    if (!state?.canRequest || year < 2000 || year > 2099) return;
    const controller = new AbortController();
    setScope([]);
    setRow("");
    setArea("");
    void api.get("/annual-audit-scopes/" + year, { signal: controller.signal }).then(response => {
      if (!controller.signal.aborted) setScope(response.data.data?.entries || []);
    }).catch(() => { if (!controller.signal.aborted) setMessage("Unable to load annual scope."); });
    return () => controller.abort();
  }, [state?.canRequest, year]);

  async function request(event: FormEvent) {
    event.preventDefault();
    if (!row || !area || !scope[Number(row)]) return;
    setBusy(true);
    try {
      await api.post("/audit-availability", { year, ...scope[Number(row)], area, email });
      setEmail("");
      await load();
      setMessage("Availability requested.");
    } catch (error: any) { setMessage(error?.response?.data?.message || "Unable to request availability."); }
    finally { setBusy(false); }
  }

  async function respond(id: string, decision: string, quarter: number, remarks: string) {
    try {
      await api.patch("/audit-availability/" + id, { decision, quarter: decision === "available" ? quarter : null, remarks });
      await load();
      setMessage("Availability response recorded.");
    } catch (error: any) { setMessage(error?.response?.data?.message || "Unable to record your response."); }
  }

  return <main className="space-y-5 p-6">
    <h1 className="text-2xl font-semibold">Audit Availability</h1>
    {message && <p role="status" className="text-sm">{message}</p>}
    {state?.canRequest && <form onSubmit={request} className="space-y-3 rounded-xl border border-outline-variant/30 bg-white p-5">
      <h2 className="font-semibold">Request SME availability</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Financial year starting in
          <input className={input} type="number" value={year || ""} min={2000} max={2099} required onChange={event => setYear(Number(event.target.value))} />
        </label>
        <label className="grid gap-1 text-sm">Location in published scope
          <select className={input} value={row} required onChange={event => { setRow(event.target.value); setArea(""); }}>
            <option value="">Choose a location</option>
            {scope.map((entry, index) => <option key={index} value={index}>{[entry.prakalpa, entry.location, entry.sublocation].filter(Boolean).join(" · ")}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">Audit area
          <select className={input} value={area} required onChange={event => setArea(event.target.value)}>
            <option value="">Choose an audit area</option>
            {row && scope[Number(row)]?.auditAreas.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">SME account email
          <input className={input} type="email" value={email} required onChange={event => setEmail(event.target.value)} />
        </label>
      </div>
      <button disabled={busy} className={button}>Request availability</button>
    </form>}
    {!state && !message && <p role="status">Loading requests…</p>}
    {state?.records.length === 0 && <p>No availability requests.</p>}
    {state?.records.map(entry => <article key={entry._id} className="rounded-xl border border-outline-variant/30 bg-white p-4">
      <h2 className="font-semibold">{entry.prakalpa} · {entry.area}</h2>
      <p className="text-sm">{[entry.location, entry.sublocation, entry.year + "–" + (entry.year + 1)].filter(Boolean).join(" · ")}</p>
      <p className="mt-2 text-sm">{entry.coordinator?.name} → {entry.sme?.name} · {entry.decision}{entry.quarter ? " · Q" + entry.quarter : ""}</p>
      {entry.remarks && <p className="text-sm">{entry.remarks}</p>}
      {entry.decision === "pending" && entry.sme?._id === state.userId && <AvailabilityResponse id={entry._id} respond={respond} />}
    </article>)}
  </main>;
}
