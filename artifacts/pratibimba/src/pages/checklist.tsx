import { useState } from "react";
import { Link, useSearch } from "wouter";
import {
  auditChecklistDepartment,
  mugiluChecklistUrl,
  mugiluPrakalpa,
  mugiluPrakalpas,
  sharedChecklistAreas,
} from "../services/mugilu-checklists";

function MugiluLink({ department, label, primary = false }: { department?: string; label: string; primary?: boolean }) {
  return (
    <a
      href={mugiluChecklistUrl(department)}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold ${
        primary ? "bg-primary text-on-primary hover:opacity-90" : "border border-outline-variant text-primary hover:bg-primary/5"
      }`}
    >
      {label}
      <span aria-hidden="true" className="material-symbols-outlined text-[16px]">open_in_new</span>
    </a>
  );
}

export default function ChecklistPage() {
  const params = new URLSearchParams(useSearch());
  const auditId = params.get("audit");
  const prakalpa = params.get("prakalpa") || "";
  const areas = [...new Set(params.getAll("area").map(area => area.trim()).filter(Boolean))];
  const auditDepartment = mugiluPrakalpa(prakalpa);
  const [selectedDepartment, setSelectedDepartment] = useState("");

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="space-y-2">
        <h2 className="font-headline-md font-bold text-on-surface">Audit Checklists</h2>
        <p className="text-sm text-on-surface-variant">
          Open the current checklists in Mugilu using your work Google account.
          If sign-in opens the Documents page, reopen the checklist shortcut from Pratibimba.
        </p>
      </header>

      {auditId && (
        <section className="space-y-4 rounded-xl border border-outline-variant/30 bg-white p-5 shadow-soft">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold text-on-surface">Checklists for {auditId}</h3>
              {prakalpa && <p className="text-sm text-on-surface-variant">{prakalpa}</p>}
            </div>
            <Link href="/scheduled-audits" className="text-sm font-semibold text-primary hover:underline">Back to Scheduled Audits</Link>
          </div>
          {areas.length ? (
            <ul className="divide-y divide-outline-variant/20">
              {areas.map(area => {
                const department = auditChecklistDepartment(area, prakalpa);
                return (
                  <li key={area} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium text-on-surface">{area}</p>
                      <p className="text-sm text-on-surface-variant">
                        {department ? `Mugilu · ${department}` : "Browse the checklist list and select the relevant document."}
                      </p>
                    </div>
                    <MugiluLink department={department} label={department ? "Open in Mugilu" : "Browse in Mugilu"} />
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-sm text-on-surface-variant">This audit has no listed areas. Browse by Prakalpa or use the full checklist list.</p>}
          {auditDepartment && <MugiluLink department={auditDepartment} label={`Browse ${prakalpa} checklists`} />}
        </section>
      )}

      <section className="space-y-4 rounded-xl border border-outline-variant/30 bg-white p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-on-surface">Browse checklists</h3>
          <MugiluLink label="Browse all checklists in Mugilu" primary />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-48 flex-col gap-1 text-sm font-medium text-on-surface">
            Prakalpa in Mugilu
            <select
              value={selectedDepartment}
              onChange={event => setSelectedDepartment(event.target.value)}
              className="rounded-lg border border-outline-variant bg-white px-3 py-2.5"
            >
              <option value="">All Prakalpas</option>
              {mugiluPrakalpas.map(department => <option key={department} value={department}>{department}</option>)}
            </select>
          </label>
          {selectedDepartment && <MugiluLink department={selectedDepartment} label="Open Prakalpa checklists" />}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-outline-variant/20 pt-4">
          {sharedChecklistAreas.map(area => <MugiluLink key={area.department} department={area.department} label={area.label} />)}
        </div>
      </section>
    </div>
  );
}
