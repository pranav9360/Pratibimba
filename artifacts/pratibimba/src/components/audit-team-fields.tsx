export type AuditTeamMember = { name: string; auditAreas: string[] };
export type ExternalAuditor = AuditTeamMember & { organisation: string };

export function AuditTeamFields({ areas, available, members, setMembers, external, setExternal, disabled }: {
  areas: string[];
  available: string[];
  members: AuditTeamMember[];
  setMembers: (value: AuditTeamMember[]) => void;
  external: ExternalAuditor[];
  setExternal: (value: ExternalAuditor[]) => void;
  disabled?: boolean;
}) {
  function areaOptions(title: string, selected: string[], onChange: (value: string[]) => void) {
    return <fieldset className="flex flex-wrap gap-x-3 gap-y-1">
      <legend className="sr-only">Audit areas for {title}</legend>
      {areas.map(area => <label key={area} className="flex items-center gap-1 text-xs">
        <input type="checkbox" checked={selected.includes(area)}
          onChange={event => onChange(event.target.checked ? [...selected, area] : selected.filter(value => value !== area))} />
        {area}
      </label>)}
    </fieldset>;
  }
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded-lg border border-outline-variant/40 p-3">
      <legend className="px-1 text-sm font-semibold">Audit team</legend>
      <label className="block text-sm">Additional internal auditor
        <select className="mt-1 w-full rounded-lg border border-outline-variant bg-white p-2" value=""
          onChange={event => { if (event.target.value) setMembers([...members, { name: event.target.value, auditAreas: areas.length === 1 ? areas : [] }]); }}>
          <option value="">Select an auditor if needed</option>
          {available.filter(name => !members.some(member => member.name === name)).map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      {members.map((member, index) => <div key={member.name} className="space-y-1 rounded border border-outline-variant/30 p-2">
        <div className="flex justify-between gap-2 text-sm"><strong>{member.name}</strong>
          <button type="button" className="text-error underline" onClick={() => setMembers(members.filter((_, position) => position !== index))}>Remove</button>
        </div>
        {areaOptions(member.name, member.auditAreas, auditAreas => setMembers(members.map((row, position) => position === index ? { ...row, auditAreas } : row)))}
      </div>)}
      {external.map((member, index) => <div key={index} className="space-y-2 rounded border border-outline-variant/30 p-2">
        <div className="flex justify-between gap-2 text-sm"><strong>External auditor {index + 1}</strong>
          <button type="button" className="text-error underline" onClick={() => setExternal(external.filter((_, position) => position !== index))}>Remove</button>
        </div>
        <label className="block text-sm">Name
          <input className="mt-1 w-full rounded border border-outline-variant bg-white p-2" value={member.name} maxLength={150}
            onChange={event => setExternal(external.map((row, position) => position === index ? { ...row, name: event.target.value } : row))} />
        </label>
        <label className="block text-sm">Organisation
          <input className="mt-1 w-full rounded border border-outline-variant bg-white p-2" value={member.organisation} maxLength={200}
            onChange={event => setExternal(external.map((row, position) => position === index ? { ...row, organisation: event.target.value } : row))} />
        </label>
        {areaOptions(member.name || `external auditor ${index + 1}`, member.auditAreas, auditAreas =>
          setExternal(external.map((row, position) => position === index ? { ...row, auditAreas } : row)))}
      </div>)}
      <button type="button" disabled={external.length >= 50} className="text-sm font-semibold text-primary underline"
        onClick={() => setExternal([...external, { name: "", organisation: "", auditAreas: areas.length === 1 ? areas : [] }])}>
        Add external auditor
      </button>
      {external.length > 0 && <p className="text-xs text-on-surface-variant">External auditors are recorded on this schedule. The Lead Auditor enters their findings.</p>}
    </fieldset>
  );
}

export function auditTeamReady(members: AuditTeamMember[], external: ExternalAuditor[], areas: string[]) {
  return members.every(member => member.auditAreas.length && member.auditAreas.every(area => areas.includes(area))) &&
    external.every(member => member.name.trim() && member.organisation.trim() &&
      member.auditAreas.length && member.auditAreas.every(area => areas.includes(area)));
}
