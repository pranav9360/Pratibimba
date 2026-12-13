import { useEffect, useState } from "react";
import type { ScheduledAudit } from "../context/app-context";
import { getScheduledAuditAreaOptions } from "../services/scheduledAuditService";

export function AuditAreaChecklist({ label, options, selected, onChange, disabled }: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (areas: string[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="rounded-xl border border-outline-variant/40 p-4" disabled={disabled}>
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {options.map(area => (
          <label className="inline-flex items-center gap-2 text-sm" key={area}>
            <input type="checkbox" checked={selected.includes(area)} onChange={event =>
              onChange(event.target.checked ? [...selected, area] : selected.filter(item => item !== area))
            } />
            {area}
          </label>
        ))}
        {!options.length && <p className="text-sm">No audit areas available for this visit.</p>}
      </div>
    </fieldset>
  );
}

export function ScheduledAuditAreaFields({ audit, startDate, selected, onChange, disabled, label = "Audit Areas for This Visit" }: {
  audit: ScheduledAudit;
  startDate: string;
  selected: string[];
  onChange: (areas: string[]) => void;
  disabled?: boolean;
  label?: string;
}) {
  const id = audit.id || audit._id;
  const [options, setOptions] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const request = new AbortController();
    setOptions([]);
    setMessage("Loading available audit areas…");
    if (!id || !startDate) {
      setMessage("Choose a valid start date to load applicable areas.");
    } else {
      void getScheduledAuditAreaOptions(id, startDate, request.signal)
        .then(areas => {
          if (request.signal.aborted) return;
          setOptions(areas);
          setMessage("");
        })
        .catch(() => {
          if (!request.signal.aborted) setMessage("Unable to load applicable areas for this visit.");
        });
    }
    return () => request.abort();
  }, [id, startDate]);

  return (
    <div className="space-y-1">
      <AuditAreaChecklist label={label} options={[...new Set([...(audit.auditAreas || []), ...selected, ...options])]}
        selected={selected} onChange={onChange} disabled={disabled} />
      {message && <p role="status" className="text-xs">{message}</p>}
    </div>
  );
}
