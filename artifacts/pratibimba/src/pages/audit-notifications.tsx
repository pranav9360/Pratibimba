import { useCallback, useEffect, useState, type FormEvent } from "react";
import api from "../services/api";

type Settings = {
  enabled: boolean;
  ncDays: number;
  ofiDays: number;
  reminderDays: number;
  disabledEvents: string[];
  templates: Record<string, string>;
};
type Entry = {
  _id: string; event: string; reference?: string; recipient?: string; name?: string;
  status: string; createdAt: string; sentAt?: string; error?: string; testRecipient?: string;
};
type Data = { settings: Settings; events: Record<string, string>; records: Entry[] };

export default function AuditNotifications() {
  const [data, setData] = useState<Data>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await api.get("/audit-notifications");
    setData(response.data.data);
  }, []);

  useEffect(() => {
    void load().catch(() => setMessage("Unable to load notification settings."));
  }, [load]);

  function change(fields: Partial<Settings>) {
    setData(current => current && { ...current, settings: { ...current.settings, ...fields } });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!data) return;
    setBusy(true);
    try {
      await api.put("/audit-notifications", data.settings);
      setMessage("Notification settings saved.");
    } catch (error: any) {
      setMessage(error?.response?.data?.message || "Unable to save notification settings.");
    } finally { setBusy(false); }
  }

  async function retry(id: string) {
    setBusy(true);
    try {
      await api.post("/audit-notifications/" + id + "/retry");
      await load();
      setMessage("Notification queued for retry.");
    } catch { setMessage("Unable to queue this notification for retry."); }
    finally { setBusy(false); }
  }

  if (!data) return <p className="p-6" role="status">{message || "Loading notification settings…"}</p>;
  const { settings, events, records } = data;

  return <main className="min-w-0 space-y-6 p-6">
    <h1 className="text-2xl font-semibold">Notification Rules</h1>
    {message && <p role="status" className="text-sm">{message}</p>}
    <form onSubmit={save} className="space-y-5 rounded-xl border border-outline-variant/30 bg-white p-5">
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={settings.enabled} onChange={event => change({ enabled: event.target.checked })} />
        Enable automatic audit emails
      </label>
      <p className="text-sm text-on-surface-variant">Enabling this sends mail to the email addresses on active assigned accounts.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {([["ncDays", "NC closure days"], ["ofiDays", "OFI closure days"], ["reminderDays", "Remind this many days before due"]] as const)
          .map(([key, label]) => <label key={key} className="grid gap-1 text-sm">{label}
            <input type="number" required min={1} max={key === "reminderDays" ? 729 : 730} value={settings[key] || ""}
              className="rounded-md border border-outline-variant/40 px-2 py-1"
              onChange={event => change({ [key]: Number(event.target.value) })} />
          </label>)}
      </div>
      <div className="divide-y divide-outline-variant/20">
        {Object.entries(events).map(([key, label]) => <details key={key} className="py-2">
          <summary className="cursor-pointer text-sm font-medium">{label}</summary>
          <label className="my-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!settings.disabledEvents.includes(key)} onChange={event => change({
              disabledEvents: event.target.checked ? settings.disabledEvents.filter(value => value !== key) : [...settings.disabledEvents, key],
            })} /> Send this notification
          </label>
          <label className="grid gap-1 text-sm">Custom message body
            <textarea value={settings.templates[key] || ""} maxLength={3000} rows={2}
              placeholder="Leave blank to use the standard message"
              className="rounded-md border border-outline-variant/40 px-2 py-1"
              onChange={event => change({ templates: { ...settings.templates, [key]: event.target.value } })} />
          </label>
        </details>)}
      </div>
      <button disabled={busy} className="rounded-lg bg-secondary px-4 py-2 text-sm font-semibold text-on-secondary">Save settings</button>
    </form>
    <section className="space-y-3 rounded-xl border border-outline-variant/30 bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Delivery log</h2>
        <button type="button" onClick={() => void load().catch(() => setMessage("Unable to refresh the delivery log."))}
          className="rounded border px-3 py-1.5 text-sm">Refresh</button>
      </div>
      {records.length ? <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr>{["Event", "Recipient", "Status", "Time (IST)", "Details"].map(label =>
            <th className="px-2 py-2" key={label}>{label}</th>)}</tr></thead>
          <tbody>{records.map(row => <tr key={row._id} className="border-t border-outline-variant/20">
            <td className="px-2 py-2">{events[row.event]} {row.reference}</td>
            <td className="px-2 py-2">{row.recipient || row.name || "Missing recipient"}</td>
            <td className="px-2 py-2 capitalize">{row.status}</td>
            <td className="px-2 py-2">{new Date(row.sentAt || row.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
            <td className="px-2 py-2">{row.error}{row.testRecipient && "Test inbox: " + row.testRecipient}{row.status === "failed" && <button type="button" disabled={busy}
              className="ml-2 underline" onClick={() => void retry(row._id)}>Retry</button>}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p className="text-sm">No notifications recorded.</p>}
    </section>
  </main>;
}
