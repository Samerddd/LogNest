"use client";

import { ChevronRight, Inbox, Search } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { LogEntry } from "@/lib/logs";
import { levels, type Level } from "@/lib/validators";
import { api, message } from "./api";

export type LogRow = Omit<LogEntry, "createdAt" | "timestamp"> & { createdAt: string; timestamp: string };
type LogPage = { logs: LogRow[]; nextCursor: string | null };
const utc = new Intl.DateTimeFormat("en-GB", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC",
});

export function Severity({ level }: { level: Level }) {
  return <span className={`severity ${level.toLowerCase()}`}><i />{level}</span>;
}

function toQuery(project: string, level: string, service: string, q: string) {
  const query = new URLSearchParams({ projectId: project });
  if (level) query.set("level", level);
  if (service.trim()) query.set("service", service.trim());
  if (q.trim()) query.set("q", q.trim());
  return query.toString();
}

export function Explorer({ project, revision, live, open }: {
  project: string; revision: number; live: boolean; open: (log: LogRow) => void;
}) {
  const [level, setLevel] = useState("");
  const [filters, setFilters] = useState({ q: "", service: "" });

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setFilters({ q: String(data.get("q") ?? ""), service: String(data.get("service") ?? "") });
  }

  return <section className="panel explorer" aria-label="Log explorer">
    <form className="filters" onSubmit={apply}>
      <label className="search-field"><Search size={16} aria-hidden /><input name="q" type="search" maxLength={200} placeholder="Search log messages…" aria-label="Search log messages" /></label>
      <select value={level} onChange={(event) => setLevel(event.target.value)} aria-label="Severity">
        <option value="">All severities</option>{levels.map((value) => <option key={value}>{value}</option>)}
      </select>
      <input name="service" maxLength={100} placeholder="Service name" aria-label="Service name" />
      <button type="submit">Apply</button>
    </form>
    <LogResults key={toQuery(project, level, filters.service, filters.q)} query={toQuery(project, level, filters.service, filters.q)}
      active={Boolean(project)} revision={revision} live={live} open={open} />
  </section>;
}

function LogResults({ query, active, revision, live, open }: {
  query: string; active: boolean; revision: number; live: boolean; open: (log: LogRow) => void;
}) {
  const [page, setPage] = useState<LogPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [older, setOlder] = useState(false);

  useEffect(() => {
    if (!active || older) return;
    let controller = new AbortController();
    const refresh = () => {
      controller.abort();
      controller = new AbortController();
      const { signal } = controller;
      void api<LogPage>(`/api/v1/logs?${query}`, { signal }).then((result) => {
        if (signal.aborted) return;
        setPage(result);
        setError("");
      }).catch((error: unknown) => { if (!signal.aborted) setError(message(error)); });
    };
    refresh();
    const timer = live ? window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 5_000) : undefined;
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [query, active, live, older, revision]);

  async function loadOlder() {
    if (!page?.nextCursor || loading) return;
    setLoading(true);
    try {
      const next = await api<LogPage>(`/api/v1/logs?${query}&cursor=${encodeURIComponent(page.nextCursor)}`);
      setPage({ logs: [...page.logs, ...next.logs], nextCursor: next.nextCursor });
      setOlder(true);
      setError("");
    } catch (error) {
      setError(message(error));
    } finally {
      setLoading(false);
    }
  }

  return <>
    {error && <p className="failure notice" role="alert">{error}</p>}
    <div className="table-scroll">
      <table>
        <thead><tr><th>Time (UTC)</th><th>Level</th><th>Service</th><th>Message</th><th aria-label="View log" /></tr></thead>
        <tbody>
          {page?.logs.map((log) => <tr key={log.id} onClick={() => open(log)}>
            <td className="mono time">{utc.format(new Date(log.createdAt))}</td>
            <td><Severity level={log.level} /></td>
            <td className="mono service">{log.service}</td>
            <td className="log-message">{log.message}</td>
            <td><button className="icon-button" aria-label={`View log: ${log.message}`} onClick={(event) => { event.stopPropagation(); open(log); }}><ChevronRight size={16} /></button></td>
          </tr>)}
        </tbody>
      </table>
    </div>
    {!page?.logs.length && <div className="empty"><Inbox size={20} />{!active ? "Select or create a project." : !page && !error ? "Loading logs…" : "No matching logs."}</div>}
    {(page?.nextCursor || older) && <div className="table-footer">
      {older && <button onClick={() => setOlder(false)}>Back to latest</button>}
      {page?.nextCursor && <button onClick={loadOlder} disabled={loading}>{loading ? "Loading…" : "Load older logs"}</button>}
    </div>}
  </>;
}
