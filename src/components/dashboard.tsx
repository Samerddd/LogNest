"use client";

import { Activity, ChevronDown, FlaskConical, KeyRound, Layers3, LayoutDashboard, List, LogOut, Plus, Radio } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { demoProjectId } from "@/lib/workspaces";
import { api, json, message } from "./api";
import { Drawer, type DrawerKind } from "./drawer";
import { Explorer, Severity, type LogRow } from "./explorer";
import { Overview, type OverviewData } from "./overview";

type Project = OverviewData["projects"][number];
type Key = { id: string; name: string; prefix: string; revokedAt: string | null };
const titles: Record<DrawerKind, string> = {
  log: "Log details", simulate: "Test ingestion", project: "New project", keys: "API keys", "sign-in": "Operator sign in",
};

export function Dashboard({ operator }: { operator: boolean }) {
  const router = useRouter();
  const [page, setPage] = useState<"overview" | "logs">("overview");
  const [selected, setSelected] = useState("");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [live, setLive] = useState(true);
  const [drawer, setDrawer] = useState<DrawerKind | null>(null);
  const [log, setLog] = useState<LogRow | null>(null);
  const projects = overview?.projects ?? [];
  const project = selected || projects[0]?.id || "";

  useEffect(() => {
    let controller = new AbortController();
    const refresh = (fresh = false) => {
      controller.abort();
      controller = new AbortController();
      const { signal } = controller;
      const query = new URLSearchParams();
      if (selected) query.set("projectId", selected);
      if (fresh) query.set("refresh", "1");
      void api<OverviewData>(`/api/v1/overview?${query}`, { signal }).then((data) => {
        if (signal.aborted) return;
        setOverview(data);
        setError("");
      }).catch((error: unknown) => { if (!signal.aborted) setError(message(error)); });
    };
    refresh(true);
    const interval = live ? window.setInterval(() => { if (!document.hidden) refresh(); }, 5_000) : undefined;
    return () => { controller.abort(); window.clearInterval(interval); };
  }, [selected, live, revision, operator]);

  function afterWrite(projectId?: string) {
    if (projectId) setSelected(projectId);
    setRevision((value) => value + 1);
  }

  async function signOut() {
    try {
      await api("/api/v1/session", { method: "DELETE" });
      setSelected("");
      setOverview(null);
      router.refresh();
    } catch (error) {
      setError(message(error));
    }
  }

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-icon"><Layers3 size={19} /></span> LogNest</div>
      <div className="nav-label">Workspace</div>
      <nav aria-label="Workspace">
        <button className={page === "overview" ? "current" : ""} aria-current={page === "overview" ? "page" : undefined} onClick={() => setPage("overview")}><LayoutDashboard size={17} />Overview</button>
        <button className={page === "logs" ? "current" : ""} aria-current={page === "logs" ? "page" : undefined} onClick={() => setPage("logs")}><List size={17} />Log explorer</button>
      </nav>
      {operator && <>
        <div className="nav-label">Manage</div>
        <nav aria-label="Project management">
          <button onClick={() => setDrawer("project")}><Plus size={17} />New project</button>
          <button disabled={!project || project === demoProjectId} onClick={() => setDrawer("keys")}><KeyRound size={17} />API keys</button>
        </nav>
      </>}
      <div className="sidebar-footer">
        {operator ? <button onClick={signOut}><LogOut size={16} />Sign out</button>
          : <button onClick={() => setDrawer("sign-in")}><KeyRound size={16} />Operator sign in</button>}
      </div>
    </aside>
    <div className="main-shell">
      <header className="topbar">
        <div className="breadcrumb"><Activity size={16} /><span>Workspace</span><span className="slash">/</span><strong>{page === "overview" ? "Overview" : "Log explorer"}</strong></div>
        <button className="primary" disabled={!project} onClick={() => setDrawer("simulate")}><FlaskConical size={16} />Test ingestion</button>
      </header>
      <main className="content">
        <div className="page-heading">
          <div><h1>{page === "overview" ? "Overview" : "Log explorer"}</h1>
            <p className="muted">{page === "overview" ? "Monitor ingestion and errors across your services." : "Search, filter, and inspect incoming logs."}</p></div>
          <div className="toolbar">
            <button className={`live ${live ? "enabled" : ""}`} aria-pressed={live} onClick={() => setLive(!live)}><Radio size={15} />{live ? "Live" : "Paused"}</button>
            <div className="project-select"><select aria-label="Project scope" value={selected} onChange={(event) => setSelected(event.target.value)}>
              <option value="">{page === "overview" ? "All projects" : "Default project"}</option>
              {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select><ChevronDown size={14} aria-hidden /></div>
          </div>
        </div>
        {error && <p className="failure notice" role="alert">{error}</p>}
        {page === "overview" && <>
          <Overview data={overview} />
          <div className="section-heading"><h2>Recent logs</h2><button onClick={() => setPage("logs")}>Open explorer</button></div>
        </>}
        <Explorer project={project} revision={revision} live={live} open={(row) => { setLog(row); setDrawer("log"); }} />
      </main>
    </div>
    {drawer && <Drawer title={titles[drawer]} close={() => setDrawer(null)}>
      {drawer === "log" && log && <LogDetails log={log} />}
      {drawer !== "log" && <DashboardAction key={`${drawer}:${project}`} kind={drawer} project={project} afterWrite={afterWrite} close={() => setDrawer(null)} />}
    </Drawer>}
  </div>;
}

function LogDetails({ log }: { log: LogRow }) {
  return <>
    <Severity level={log.level} />
    <h3>{log.message}</h3>
    <dl className="details">
      <dt>Service</dt><dd>{log.service}</dd>
      <dt>Event time</dt><dd>{log.timestamp}</dd>
      <dt>Received</dt><dd>{log.createdAt}</dd>
      <dt>Ingestion latency</dt><dd>{log.ingestionLatencyMs == null ? "—" : `${log.ingestionLatencyMs} ms`}</dd>
    </dl>
    <h3>Metadata</h3><pre>{JSON.stringify(log.metadata, null, 2)}</pre>
    <h3>Stack trace</h3><pre>{log.stackTrace ?? "No stack trace."}</pre>
    <h3>Headers</h3><pre>{JSON.stringify(log.headers ?? {}, null, 2)}</pre>
  </>;
}

function DashboardAction({ kind, project, afterWrite, close }: {
  kind: Exclude<DrawerKind, "log">; project: string; afterWrite: (id?: string) => void; close: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [secret, setSecret] = useState("");
  const [keys, setKeys] = useState<Key[]>([]);
  const keyPath = `/api/v1/projects/${project}/keys`;

  useEffect(() => {
    if (kind !== "keys") return;
    const controller = new AbortController();
    void api<{ keys: Key[] }>(keyPath, { signal: controller.signal }).then(({ keys }) => {
      if (!controller.signal.aborted) setKeys(keys);
    }).catch((error: unknown) => { if (!controller.signal.aborted) setError(message(error)); });
    return () => controller.abort();
  }, [keyPath, kind]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await task();
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void run(async () => {
      if (kind === "project") {
        const created = await api<Project>("/api/v1/projects", json({ name: data.get("name") }));
        afterWrite(created.id);
        close();
      } else if (kind === "keys") {
        const created = await api<Key & { secret: string }>(keyPath, json({ name: data.get("name") }));
        setSecret(created.secret);
        setKeys((previous) => [{ id: created.id, name: created.name, prefix: created.prefix, revokedAt: null }, ...previous]);
        form.reset();
      } else if (kind === "sign-in") {
        await api("/api/v1/session", json({ password: data.get("password") }));
        close();
        router.refresh();
      }
    });
  }

  return <>
    {kind === "simulate" ? <>
      <p className="muted">Send a sample event to the selected project.</p>
      <div className="actions">{(["INFO", "ERROR"] as const).map((level) => <button key={level} className={level === "INFO" ? "primary" : ""}
        disabled={busy} onClick={() => void run(async () => {
          await api("/api/v1/simulator", json({ projectId: project, level }));
          afterWrite(project);
          setStatus(`${level} log received.`);
        })}>Send {level} log</button>)}</div>
    </> : <form onSubmit={submit}>
      {kind === "sign-in" ? <><label htmlFor="operator-password">Password</label><input id="operator-password" name="password" type="password" autoComplete="current-password" required /></>
        : <><label htmlFor="item-name">{kind === "keys" ? "Key name" : "Project name"}</label><input id="item-name" name="name" maxLength={100} required /></>}
      <button className="primary" disabled={busy}>{kind === "keys" ? "Generate key" : kind === "project" ? "Create project" : "Sign in"}</button>
    </form>}
    {error && <p className="failure" role="alert">{error}</p>}
    {status && <p className="success" role="status">{status}</p>}
    {kind === "keys" && <>
      {secret && <div className="secret"><strong>Copy this key now. It is shown once.</strong><pre>{secret}</pre>
        <button onClick={() => void navigator.clipboard.writeText(secret).then(() => setStatus("API key copied.")).catch(() => setError("Copy the key manually."))}>Copy API key</button></div>}
      <ul className="keys">{keys.map((key) => <li key={key.id}><div><strong>{key.name}</strong><span className="mono">{key.prefix}…</span></div>
        {key.revokedAt ? <span className="muted">Revoked</span> : <button disabled={busy} onClick={() => {
          if (!window.confirm(`Revoke ${key.name}?`)) return;
          void run(async () => {
            await api(`${keyPath}?id=${key.id}`, { method: "DELETE" });
            setKeys((previous) => previous.map((entry) => entry.id === key.id ? { ...entry, revokedAt: new Date().toISOString() } : entry));
          });
        }}>Revoke</button>}</li>)}</ul>
    </>}
  </>;
}
