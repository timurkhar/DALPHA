import { GitBranch, History, Radar } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { EmptyState, PublishedSignals, StateStrip } from "@/components/public-views";
import { WorkspaceCalibrationRail } from "@/components/workspace-calibration-rail";
import { publicApiFetchResult } from "@/lib/api";
import {
  arrayValue,
  entityHref,
  numberValue,
  objectValue,
  textValue,
  type JsonObject,
} from "@/lib/contracts";

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<Metadata> {
  const label = decodeURIComponent((await params).key).replaceAll("-", " ").slice(0, 100);
  return { title: label || "Narrative research" };
}

export default async function NarrativePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const result = await publicApiFetchResult<JsonObject>(
    `/api/public/v1/narratives/${encodeURIComponent(key)}`,
  );
  if (result.state === "not-found") notFound();
  if (result.state === "unavailable") return <NarrativeUnavailable narrativeKey={key} />;
  const payload = result.data;
  const entity = objectValue(payload.entity);
  const narrativeState = objectValue(payload.narrativeState);
  const members = arrayValue(payload.members);
  const timeline = arrayValue(payload.timeline);
  const label = textValue(entity.label, key);
  const status = textValue(narrativeState.status, "observed");
  const latest = timeline.at(-1) ?? {};

  return (
    <main className="page-content narrative-page">
      <Link className="link-pill back-link" href="/social-radar">Back to Social Radar</Link>

      <header className="narrative-hero panel">
        <div>
          <span className="eyebrow"><Radar size={14} /> Global narrative</span>
          <h1>{label}</h1>
          <p>Participants, tokens and story updates.</p>
        </div>
        <div className={`narrative-state state-${status}`}>
          <small>Current phase</small>
          <strong>{stateLabel(status)}</strong>
          <span>public projection</span>
        </div>
      </header>

      <section className="narrative-kpis">
        <Kpi label="Maturity" value={scoreValue(narrativeState.maturity)} />
        <Kpi label="Members" value={formatNumber(numberValue(narrativeState.memberCount) ?? members.length)} />
        <Kpi label="Attention" value={formatNumber(numberValue(latest.attention) ?? 0)} />
        <Kpi label="Momentum" value={signed(numberValue(latest.momentum) ?? 0)} />
        <Kpi label="Timeline points" value={formatNumber(timeline.length)} />
      </section>

      <section className="panel narrative-section">
        <div className="section-heading">
          <div>
            <h2><GitBranch size={18} /> Participants and connections</h2>
          </div>
        </div>
        {members.length ? (
          <div className="narrative-member-grid">
            {members.map((member, index) => {
              const memberEntity = {
                kind: memberKind(member.entityType),
                key: textValue(member.entityKey),
              };
              const href = entityHref(memberEntity);
              return (
                <article className="narrative-member approved" key={`${textValue(member.entityType)}:${textValue(member.entityKey)}:${index}`}>
                  <div className="narrative-member-main">
                    <span>{textValue(member.entityType, "entity")}</span>
                    {href
                      ? <Link href={href}>{textValue(member.entityKey, "Unknown")}</Link>
                      : <strong>{textValue(member.entityKey, "Unknown")}</strong>}
                    <b>{textValue(member.relationType, "related").replaceAll("_", " ")}</b>
                    <small>approved · {formatConfidence(member.confidence)}</small>
                  </div>
                </article>
              );
            })}
          </div>
        ) : <EmptyState>No reviewed member is public for this narrative.</EmptyState>}
      </section>

      <section className="panel narrative-section">
        <div className="section-heading">
          <div>
            <h2><History size={18} /> Maturity over time</h2>
            <p>Story timeline</p>
          </div>
        </div>
        {timeline.length ? (
          <div className="narrative-timeline">
            {timeline.map((point, index) => (
              <article key={`${textValue(point.eventAt)}:${index}`}>
                <time>{formatTime(point.eventAt)}</time>
                <span className={`timeline-dot state-${textValue(point.state, "observed")}`} />
                <div>
                  <strong>{stateLabel(textValue(point.state, "observed"))}</strong>
                  <p>attention {formatNumber(numberValue(point.attention) ?? 0)} · momentum {signed(numberValue(point.momentum) ?? 0)}</p>
                </div>
              </article>
            ))}
          </div>
        ) : <EmptyState>No public narrative timeline is available yet.</EmptyState>}
      </section>

      <section className="panel narrative-section">
        <div className="section-heading"><div><h2>Published signals</h2><p>Reviewed evidence releases connected to this narrative.</p></div></div>
        <PublishedSignals value={payload.publishedSignals} />
      </section>

      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / NARRATIVE FIELD" />
    </main>
  );
}

function NarrativeUnavailable({ narrativeKey }: { narrativeKey: string }) {
  return (
    <main className="page-content narrative-page">
      <Link className="link-pill back-link" href="/social-radar">Back to Social Radar</Link>
      <header className="narrative-hero panel">
        <div>
          <span className="eyebrow"><Radar size={14} /> Global narrative</span>
          <h1>{narrativeKey.replaceAll("-", " ")}</h1>
          <p>The narrative exists as a route, but its public evidence projection cannot be reached right now.</p>
        </div>
        <div className="narrative-state state-unavailable">
          <small>Current phase</small>
          <strong>Unavailable</strong>
          <span>gateway offline</span>
        </div>
      </header>
      <StateStrip
        availability="unavailable"
        coverage="unavailable"
        freshness="unknown"
        dataAsOf={null}
      />
      <section className="panel narrative-section">
        <EmptyState>Public narrative data is temporarily unavailable. This is not interpreted as an unpublished narrative.</EmptyState>
      </section>
      <WorkspaceCalibrationRail label="DALPHA | WHERE ALPHA? / NARRATIVE DOSSIER" />
    </main>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return <div className="panel narrative-kpi"><span>{label}</span><strong>{value}</strong></div>;
}

function memberKind(value: unknown) {
  const type = textValue(value);
  if (type === "mint") return "asset";
  if (type === "handle") return "account";
  return type;
}

function stateLabel(value: string) {
  return ({
    seed: "Early signal",
    forming: "Forming",
    accelerating: "Accelerating",
    confirmed: "Confirmed",
    contested: "Contested",
    rotating: "Attention rotating",
    cooling: "Cooling",
    faded: "Faded",
    resumed: "Resumed",
    observed: "Observed",
  } as Record<string, string>)[value] ?? value.replaceAll("_", " ");
}

function scoreValue(value: unknown) {
  const number = numberValue(value);
  if (number === null) return "—";
  const normalized = number <= 1 ? number * 100 : number;
  return `${Math.round(normalized)}/100`;
}

function formatConfidence(value: unknown) {
  const number = numberValue(value);
  return number === null ? "—" : `${Math.round(number * 100)}%`;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

function signed(value: number) {
  return `${value >= 0 ? "+" : ""}${formatNumber(value)}`;
}

function formatTime(value: unknown) {
  const parsed = new Date(textValue(value));
  return Number.isNaN(parsed.getTime())
    ? "Unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        timeZone: "UTC",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(parsed);
}
