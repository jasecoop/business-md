import { useState } from "react";
import {
  ArrowRight,
  ChartNoAxesCombined,
  CircleCheck,
  Crosshair,
  UsersRound,
  Zap,
} from "lucide-react";
import brain, { companyName } from "@/lib/brain";
import "./overview.css";

export function OverviewEmpty({ title }: { title: string }) {
  return (
    <section className="overview-page">
      <h1>{title}</h1>
      <div className="overview-empty">
        <ChartNoAxesCombined size={28} />
        <h2>No {title.toLowerCase()} data yet</h2>
        <p>This company does not have an overview dataset.</p>
        <a href="#/processes/workflows">
          Explore workflows <ArrowRight size={14} />
        </a>
      </div>
    </section>
  );
}
export const snapshotDate = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

export function Dashboard() {
  const [period, setPeriod] = useState(6);
  const [selectedWeek, setSelectedWeek] = useState("");
  const data = brain.overview;
  if (!data) return <OverviewEmpty title="Dashboard" />;
  const weeks = data.sales_weeks.slice(-period);
  const leads = weeks.reduce((sum, w) => sum + w.leads, 0);
  const won = weeks.reduce((sum, w) => sum + w.won, 0);
  const lost = weeks.reduce((sum, w) => sum + w.lost, 0);
  const current = data.opportunity_stages.reduce((sum, s) => sum + s.count, 0);
  const highlighted =
    weeks.find((w) => w.start === selectedWeek) ?? weeks[weeks.length - 1];
  const maximum = Math.max(
    5,
    Math.ceil(
      Math.max(...weeks.map((w) => Math.max(w.leads, w.won + w.lost))) / 5,
    ) * 5,
  );
  const automated = brain.processes.filter((p) =>
    p.steps.some(
      (s) => s.step_type === "automation" && s.automation?.mode === "demo",
    ),
  );
  const taskCount = automated.reduce(
    (sum, p) =>
      sum + p.steps.filter((s) => s.step_type === "automation").length,
    0,
  );
  const total = brain.processes.length;
  const score = total ? Math.round((automated.length / total) * 100) : 0;
  const attention = data.tasks.filter((t) => t.status === "needs-input");
  return (
    <section className="overview-page">
      <div className="overview-heading">
        <div>
          <h1>Dashboard</h1>
          <p>{companyName} at a glance.</p>
        </div>
        <a className="overview-link-button" href="#/activity">
          View activity <ArrowRight size={14} />
        </a>
      </div>
      <div className="overview-context">
        <span>
          <span className="overview-demo-dot" />
          Illustrative data · {snapshotDate(data.as_of)}
        </span>
        <label>
          Sales period{" "}
          <select
            aria-label="Sales period"
            value={period}
            onChange={(e) => setPeriod(Number(e.target.value))}
          >
            <option value={6}>Last 6 weeks</option>
            <option value={3}>Last 3 weeks</option>
          </select>
        </label>
      </div>
      <div className="overview-kpis">
        {[
          {
            title: "Leads generated",
            value: leads,
            note: `Across the selected ${weeks.length} weeks`,
            Icon: UsersRound,
          },
          {
            title: "Current opportunities",
            value: current,
            note: `Open pipeline as of ${snapshotDate(data.as_of)}`,
            Icon: Crosshair,
          },
          {
            title: "Opportunities closed",
            value: won + lost,
            note: `${won} won · ${lost} lost in the selected period`,
            Icon: CircleCheck,
          },
        ].map(({ title, value, note, Icon }) => (
          <article className="overview-kpi" key={title}>
            <div>
              <span>{title}</span>
              <Icon size={17} />
            </div>
            <strong>{value}</strong>
            <p>{note}</p>
          </article>
        ))}
      </div>
      <div className="overview-main-grid">
        <section
          className="overview-panel sales-panel"
          aria-labelledby="sales-chart-title"
        >
          <div className="overview-panel-heading">
            <div>
              <h2 id="sales-chart-title">Sales momentum</h2>
              <p>New leads and closed opportunities, week by week.</p>
            </div>
            <span className="overview-small-label">Weekly</span>
          </div>
          <div className="sales-legend">
            <span>
              <i />
              Leads generated
            </span>
            <span>
              <i />
              Opportunities closed
            </span>
          </div>
          <div className="sales-chart">
            <div className="sales-axis" aria-hidden="true">
              {[1, 0.75, 0.5, 0.25, 0].map((n) => (
                <span key={n}>{Math.round(n * maximum)}</span>
              ))}
            </div>
            <div
              className="sales-week-list"
              style={{
                gridTemplateColumns: `repeat(${weeks.length}, minmax(0,1fr))`,
              }}
            >
              {weeks.map((week) => (
                <button
                  key={week.start}
                  className={`sales-week ${week.start === highlighted.start ? "is-selected" : ""}`}
                  onClick={() => setSelectedWeek(week.start)}
                  onMouseEnter={() => setSelectedWeek(week.start)}
                  onFocus={() => setSelectedWeek(week.start)}
                  aria-label={`Week of ${week.label}: ${week.leads} leads, ${week.won} won and ${week.lost} lost opportunities`}
                  aria-pressed={week.start === highlighted.start}
                >
                  <span className="sales-bar-pair">
                    <span
                      className="sales-bar sales-leads"
                      style={{ height: `${(week.leads / maximum) * 100}%` }}
                    />
                    <span
                      className="sales-bar sales-closed"
                      style={{
                        height: `${((week.won + week.lost) / maximum) * 100}%`,
                      }}
                    />
                  </span>
                  <span className="sales-week-label">{week.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="sales-chart-detail" aria-live="polite">
            <strong>Week of {highlighted.label}</strong>
            <span>{highlighted.leads} leads</span>
            <span>
              {highlighted.won + highlighted.lost} closed{" "}
              <small>
                ({highlighted.won} won, {highlighted.lost} lost)
              </small>
            </span>
          </div>
          <p className="overview-footnote">
            Final week is partial. Closed includes both won and lost
            opportunities.
          </p>
        </section>
        <section
          className="overview-panel automation-score-panel"
          aria-labelledby="automation-score-title"
        >
          <div className="overview-panel-heading">
            <div>
              <h2 id="automation-score-title">Automation score</h2>
              <p>Coverage across documented SOPs.</p>
            </div>
            <Zap size={17} />
          </div>
          <div className="automation-score-ring">
            <svg viewBox="0 0 140 140" aria-hidden="true">
              <circle cx="70" cy="70" r="59" className="score-track" />
              <circle
                cx="70"
                cy="70"
                r="59"
                className="score-value"
                strokeDasharray={`${(score / 100) * 370.71} 370.71`}
                transform="rotate(-90 70 70)"
              />
            </svg>
            <div>
              <strong>{score}%</strong>
              <span>demo coverage</span>
            </div>
          </div>
          <p className="automation-score-summary">
            <strong>
              {automated.length} of {total} workflows
            </strong>{" "}
            contain an automated demo task.
          </p>
          <div className="automation-score-breakdown">
            <span>
              <i />
              {automated.length} with demo automation
            </span>
            <span>
              <i />
              {total - automated.length} without automated steps
            </span>
          </div>
          <p className="overview-footnote">
            {taskCount} demo tasks · 0 live connections. This measures partial
            workflow coverage, not end-to-end automation.
          </p>
          <a className="overview-text-link" href="#/processes/automations">
            Explore automations <ArrowRight size={14} />
          </a>
        </section>
      </div>
      <div className="overview-bottom-grid">
        <section className="overview-panel">
          <div className="overview-panel-heading">
            <div>
              <h2>Open pipeline</h2>
              <p>{current} opportunities, by current stage.</p>
            </div>
            <span className="overview-small-label">Snapshot</span>
          </div>
          <div className="pipeline-stages">
            {data.opportunity_stages.map((stage) => (
              <div key={stage.title}>
                <div>
                  <span>{stage.title}</span>
                  <strong>{stage.count}</strong>
                </div>
                <div className="pipeline-track">
                  <span
                    style={{
                      width: `${current ? (stage.count / current) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="overview-panel">
          <div className="overview-panel-heading">
            <div>
              <h2>
                Needs attention{" "}
                <span className="overview-count">{attention.length}</span>
              </h2>
              <p>Human checks in the sample activity feed.</p>
            </div>
            <a className="overview-text-link" href="#/activity">
              View all <ArrowRight size={13} />
            </a>
          </div>
          <div className="dashboard-attention">
            {attention.slice(0, 2).map((task) => (
              <a href="#/activity" key={task.id}>
                <span className="attention-dot" />
                <div>
                  <strong>{task.title}</strong>
                  <span>
                    {task.assigned_to
                      .map((id) => brain.people.find((p) => p.id === id)?.title)
                      .join(", ")}
                  </span>
                </div>
                <ArrowRight size={14} />
              </a>
            ))}
          </div>
        </section>
      </div>
      <p className="overview-footer-note">
        Sample figures and events for design review. No live sales or task
        systems are connected.
      </p>
    </section>
  );
}
