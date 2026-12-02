import { Activity, AlertTriangle, Clock3, FolderOpen } from "lucide-react";
import type { Level } from "@/lib/validators";

export type Hour = Record<Level, number> & { hour: string };
export type OverviewData = {
  projects: { id: string; name: string }[];
  totals: { total: number; errors: number; p95: number | null; activeProjects: number };
  series: Hour[];
};

const stack = [
  { level: "INFO", color: "#7c6dff" },
  { level: "WARN", color: "#e6a84b" },
  { level: "ERROR", color: "#ec687d" },
  { level: "FATAL", color: "#aa4079" },
] as const;
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const number = new Intl.NumberFormat("en-US");

export function Overview({ data }: { data: OverviewData | null }) {
  const totals = data?.totals;
  const metrics = [
    { title: "Total logs", value: totals ? number.format(totals.total) : "—", icon: Activity },
    { title: "Error rate", value: totals ? totals.total ? `${(totals.errors / totals.total * 100).toFixed(1)}%` : "0%" : "—", icon: AlertTriangle },
    { title: "P95 ingestion latency", value: totals?.p95 != null ? `${number.format(totals.p95)} ms` : "—", icon: Clock3 },
    { title: "Active projects", value: totals ? number.format(totals.activeProjects) : "—", icon: FolderOpen },
  ];
  const series = data?.series ?? [];
  const peak = Math.max(4, ...series.map((hour) => stack.reduce((total, { level }) => total + hour[level], 0)));
  const max = Math.ceil(peak / 4) * 4;

  return <>
    <section aria-label="Metrics for the last 24 hours" className="metrics">
      {metrics.map(({ title, value, icon: Icon }) => <article className="panel metric" key={title}>
        <div><span>{title}</span><Icon size={16} aria-hidden /></div>
        <strong>{value}</strong>
      </article>)}
    </section>
    <section className="panel chart-panel" aria-labelledby="chart-title">
      <div className="chart-header">
        <div><h2 id="chart-title">Ingestion volume</h2><p className="muted">Logs by severity over the last 24 hours</p></div>
        <div className="legend">{stack.map(({ level, color }) => <span key={level}><i style={{ background: color }} />{level}</span>)}</div>
      </div>
      <svg viewBox="0 0 720 184" role="img" aria-label="Stacked log counts by severity for each hour in UTC">
        {[0, 1, 2, 3, 4].map((step) => {
          const y = 12 + step * 35;
          return <g key={step}><line x1="34" x2="710" y1={y} y2={y} stroke="#282932" strokeDasharray="4 4" />
            <text x="26" y={y + 4} textAnchor="end">{max - step * max / 4}</text></g>;
        })}
        {series.map((hour, index) => {
          const x = 39 + index * 27;
          let bottom = 152;
          return <g key={hour.hour}>
            <title>{`${time.format(new Date(hour.hour))} UTC · ${stack.map(({ level }) => `${level} ${hour[level]}`).join(", ")}`}</title>
            <rect x={x} y="12" width="16" height="140" fill="transparent" />
            {stack.map(({ level, color }) => {
              const height = hour[level] * 140 / max;
              bottom -= height;
              return height > 0 && <rect key={level} x={x} y={bottom} width="16" height={height} fill={color} rx="1.5" />;
            })}
            {index % 6 === 0 && <text x={x + 8} y="175" textAnchor="middle">{time.format(new Date(hour.hour))}</text>}
          </g>;
        })}
      </svg>
    </section>
  </>;
}
