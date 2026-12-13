import { useEffect, useState } from "react";
import api from "../services/api";

type Auditee = { auditArea: string; name: string };
type PreviewState = { endpoint: string; assignments?: Auditee[]; error?: boolean };
const areaKey = (area: string) => area.trim().normalize("NFC").toLowerCase();

export function SchedulingAuditeePreview({
  source, id, auditAreas,
}: {
  source: "audit-plans" | "scheduled-audits";
  id: string;
  auditAreas: string[];
}) {
  const endpoint = id ? `/${source}/${encodeURIComponent(id)}/auditees` : "";
  const [state, setState] = useState<PreviewState>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!endpoint) return;
    const abort = new AbortController();
    void api.get<{ data: Auditee[] }>(endpoint, { signal: abort.signal })
      .then(response => {
        if (!abort.signal.aborted) setState({ endpoint, assignments: response.data.data });
      })
      .catch(() => {
        if (!abort.signal.aborted) setState({ endpoint, error: true });
      });
    return () => abort.abort();
  }, [endpoint, retry]);

  const current = state?.endpoint === endpoint ? state : undefined;
  const names = new Map(current?.assignments?.map(row => [areaKey(row.auditArea), row.name]));
  if (!auditAreas.length) return null;

  return (
    <section className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <h4 className="text-sm font-semibold text-slate-900">Responsible Auditees</h4>
      {current?.error ? (
        <p role="status" className="mt-2 text-sm text-slate-700">
          Unable to load Auditee assignments.{" "}
          <button type="button" className="text-primary underline" onClick={() => { setState(undefined); setRetry(value => value + 1); }}>Retry</button>
        </p>
      ) : !endpoint ? <p className="mt-2 text-sm text-slate-600">Audit record unavailable.</p>
        : !current?.assignments ? <p role="status" className="mt-2 text-sm text-slate-600">Loading assignments…</p>
        : (
          <dl className="mt-2 space-y-1.5 text-sm">
            {[...new Set(auditAreas)].map(area => {
              const name = names.get(areaKey(area));
              return (
                <div key={area} className="flex flex-wrap justify-between gap-x-3">
                  <dt className="text-slate-700">{area}</dt>
                  <dd className={name ? "font-medium text-slate-900" : "font-medium text-amber-900"}>
                    {name || "No Auditee assigned"}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
    </section>
  );
}
