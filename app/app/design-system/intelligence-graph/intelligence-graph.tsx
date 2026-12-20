"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType, MutableRefObject } from "react";
import type { ForceGraphMethods, ForceGraphProps, GraphData, LinkObject, NodeObject } from "react-force-graph-3d";
import { CanvasTexture, Group, Sprite, SpriteMaterial, TextureLoader } from "three";
import type { Object3D } from "three";

import {
  INTELLIGENCE_GRAPH_LINKS,
  INTELLIGENCE_GRAPH_NODES,
  type IntelligenceGraphLink,
  type IntelligenceGraphNode,
  type IntelligenceNodeType,
} from "./intelligence-graph-fixtures";
import { CaseuiFieldCloseIcon, CaseuiFieldOpenIcon } from "@/components/dalpha-icons";
import styles from "./intelligence-graph.module.css";

type Layer = "all" | IntelligenceNodeType;
type Palette = Record<"account" | "accent" | "canvas" | "movement" | "muted" | "narrative" | "structure" | "text" | "ticker" | "token" | "wallet", string>;
type PositionedNode = IntelligenceGraphNode & { fx: number; fy: number; fz: number };
type AtlasLayout = { groupCount: number; links: IntelligenceGraphLink[]; nodes: PositionedNode[] };
type IntelligenceGraphComponentProps = ForceGraphProps<IntelligenceGraphNode, IntelligenceGraphLink> & {
  ref?: MutableRefObject<ForceGraphMethods<IntelligenceGraphNode, IntelligenceGraphLink> | undefined>;
};

const ForceGraph3D = dynamic<IntelligenceGraphComponentProps>(
  () => import("react-force-graph-3d").then((module) => module.default as ComponentType<IntelligenceGraphComponentProps>),
  { ssr: false, loading: () => <GraphLoading label="Loading connections…" /> },
);

const LAYERS: { id: Layer; label: string }[] = [
  { id: "all", label: "All" }, { id: "narrative", label: "Narratives" },
  { id: "ticker", label: "Tickers" }, { id: "token", label: "Tokens" }, { id: "account", label: "Accounts" },
  { id: "wallet", label: "Wallets" }, { id: "movement", label: "Movement" },
];
const NODE_TYPES: IntelligenceNodeType[] = ["narrative", "ticker", "token", "account", "wallet", "movement"];
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const AVATAR_TEXTURE_LIMIT = 160;
const AVATAR_TEXTURE_LIMIT_NARROW = 48;
const TICKER_LABEL_LIMIT = 32;
const TICKER_LABEL_LIMIT_EXPANDED = 80;

export type IntelligenceGraphSnapshot = {
  availability?: string;
  dataAsOf?: string | null;
  links: IntelligenceGraphLink[];
  metrics?: {
    accountsAvailable?: number;
    accountsIncluded?: number;
    accountsTruncated?: boolean;
    nodes?: number;
    relations?: number;
  };
  nodes: IntelligenceGraphNode[];
  state?: { coverage?: string; freshness?: string };
  window?: string;
};

export function IntelligenceGraph({
  refreshSeconds,
  snapshot,
  study = false,
}: {
  refreshSeconds?: number;
  snapshot?: IntelligenceGraphSnapshot;
  study?: boolean;
}) {
  const sourceNodes = snapshot?.nodes ?? INTELLIGENCE_GRAPH_NODES;
  const sourceLinks = snapshot?.links ?? INTELLIGENCE_GRAPH_LINKS;
  const graphRef = useRef<ForceGraphMethods<IntelligenceGraphNode, IntelligenceGraphLink> | undefined>(undefined);
  const shellRef = useRef<HTMLDivElement>(null);
  const graphFieldRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(900);
  const [layer, setLayer] = useState<Layer>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [motion, setMotion] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  const [palette, setPalette] = useState<Palette | null>(null);
  const [avatarTexturesReady, setAvatarTexturesReady] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [viewport, setViewport] = useState({ height: 900, width: 1440 });

  useEffect(() => {
    const graphField = graphFieldRef.current;
    if (!graphField) return;
    const measure = () => setWidth(Math.max(320, Math.floor(graphField.getBoundingClientRect().width)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(graphField);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!palette || !pageVisible) return;
    const timer = window.setTimeout(() => setAvatarTexturesReady(true), 900);
    return () => window.clearTimeout(timer);
  }, [pageVisible, palette]);

  useEffect(() => {
    const source = shellRef.current;
    if (!source) return;
    const style = getComputedStyle(source);
    const read = (name: string) => style.getPropertyValue(name).trim();
    setPalette({
      account: read("--accent-soft"), accent: read("--accent"), canvas: read("--workspace"),
      movement: read("--green"), muted: read("--text-tertiary"), narrative: read("--product-accent"),
      structure: read("--line-strong"), text: read("--text"), ticker: read("--entity-ticker"), token: read("--amber"), wallet: read("--contract-accent"),
    });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setMotion(false);
  }, []);

  useEffect(() => {
    const syncVisibility = () => setPageVisible(document.visibilityState === "visible");
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => document.removeEventListener("visibilitychange", syncVisibility);
  }, []);

  useEffect(() => {
    const measure = () => setViewport({ height: window.innerHeight, width: window.innerWidth });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded]);

  const layerCounts = useMemo(() => countNodeTypes(sourceNodes), [sourceNodes]);
  const visible = useMemo(() => boundedLayer(layer, sourceNodes, sourceLinks), [layer, sourceLinks, sourceNodes]);
  const atlas = useMemo(() => buildDeterministicAtlas(visible.nodes, visible.links), [visible]);
  const graphData = useMemo<GraphData<IntelligenceGraphNode, IntelligenceGraphLink>>(() => ({
    nodes: atlas.nodes,
    links: atlas.links.map((link) => ({ ...link })),
  }), [atlas]);
  const selected = selectedId ? visible.nodes.find((node) => node.id === selectedId) : undefined;
  const selectedLinks = useMemo(() => visible.links.filter((link) => touches(link, selected?.id)), [selected?.id, visible.links]);
  const strongest = useMemo(() => selectedLinks.slice().sort((left, right) => right.strength - left.strength).slice(0, 5), [selectedLinks]);
  const activeId = hoveredId ?? (focused ? selected?.id ?? null : null);
  const neighborIds = useMemo(() => activeId ? connectedNodeIds(activeId, visible.links) : new Set<string>(), [activeId, visible.links]);
  const initialAvatarIds = useMemo(() => new Set(
    visible.nodes
      .filter((node) => (node.type === "account" || node.type === "token") && node.imageUrl)
      .sort((left, right) => (right.connectionCount ?? 0) - (left.connectionCount ?? 0) || right.val - left.val || left.id.localeCompare(right.id))
      .slice(0, width < 700 ? AVATAR_TEXTURE_LIMIT_NARROW : AVATAR_TEXTURE_LIMIT)
      .map((node) => node.id),
  ), [visible.nodes, width]);
  const ambientLinkIds = useMemo(() => new Set(
    visible.links.slice().sort((left, right) => relationWeight(right) - relationWeight(left)).slice(0, 8).map((link) => link.id),
  ), [visible.links]);
  const attentionHubs = useMemo(() => visible.nodes
    .filter((node) => node.type === "ticker" || node.type === "token" || node.type === "narrative")
    .map((node) => ({ node, sources: node.sourceCount ?? independentSourceCount(node.id, visible.nodes, visible.links) }))
    .sort((left, right) => right.sources - left.sources || right.node.val - left.node.val || left.node.label.localeCompare(right.node.label))
    .slice(0, 5), [visible.links, visible.nodes]);
  const selectedScope = selected ? nodeScope(selected, visible.nodes, visible.links) : null;
  // Accounts that point at each non-account node, so a token shows who is
  // behind it instead of only a count.
  const sourcesByNode = useMemo(() => {
    const nodeById = new Map(visible.nodes.map((node) => [node.id, node]));
    const result = new Map<string, IntelligenceGraphNode[]>();
    visible.links.forEach((link) => {
      const left = nodeById.get(endpointId(link.source));
      const right = nodeById.get(endpointId(link.target));
      if (!left || !right) return;
      ([[left, right], [right, left]] as const).forEach(([account, subject]) => {
        if (account.type !== "account" || subject.type === "account") return;
        const list = result.get(subject.id) ?? [];
        if (!list.some((item) => item.id === account.id)) list.push(account);
        result.set(subject.id, list);
      });
    });
    return result;
  }, [visible.links, visible.nodes]);
  const tickerLabelIds = useMemo(() => new Set(
    visible.nodes
      .filter((node) => node.type === "token" && (sourcesByNode.get(node.id)?.length ?? 0) > 0)
      .sort((left, right) => (sourcesByNode.get(right.id)?.length ?? 0) - (sourcesByNode.get(left.id)?.length ?? 0) || right.val - left.val || left.id.localeCompare(right.id))
      .slice(0, expanded ? TICKER_LABEL_LIMIT_EXPANDED : TICKER_LABEL_LIMIT)
      .map((node) => node.id),
  ), [expanded, sourcesByNode, visible.nodes]);
  const selectedSources = selected ? sourcesByNode.get(selected.id) ?? [] : [];
  const graphHeight = expanded
    ? (viewport.width < 980 ? Math.round(viewport.height * 0.62) : viewport.height)
    : width < 700 ? 440 : width < 1100 ? 560 : 700;

  useEffect(() => {
    if (selectedId && !visible.nodes.some((node) => node.id === selectedId)) {
      setSelectedId(null);
      setFocused(false);
    }
  }, [selectedId, visible.nodes]);

  useEffect(() => {
    const timer = window.setTimeout(() => graphRef.current?.zoomToFit(motion ? 450 : 0, 72), 260);
    return () => window.clearTimeout(timer);
  }, [atlas, motion]);

  function focusNode(node: NodeObject<IntelligenceGraphNode>) {
    setSelectedId(String(node.id));
    setFocused(true);
    const x = node.x ?? node.fx ?? 0;
    const y = node.y ?? node.fy ?? 0;
    const z = node.z ?? node.fz ?? 0;
    const length = Math.hypot(x, y, z);
    const direction = length > 1 ? { x: x / length, y: y / length, z: z / length } : { x: 0, y: 0, z: 1 };
    const focusDistance = width < 700 ? 230 : 310;
    graphRef.current?.cameraPosition(
      { x: x + direction.x * focusDistance, y: y + direction.y * focusDistance, z: z + direction.z * focusDistance },
      { x, y, z },
      motion ? 650 : 0,
    );
  }

  function focusNodeById(id: string) {
    const node = graphData.nodes.find((candidate) => String(candidate.id) === id);
    if (node) focusNode(node);
  }

  function showFullAtlas() {
    setSelectedId(null);
    setFocused(false);
    setHoveredId(null);
    graphRef.current?.zoomToFit(motion ? 450 : 0, 72);
  }

  return (
    <div className={styles.experience} ref={shellRef}>
      <header className={styles.header}>
        <div>
          <span>{study ? "STUDY · FIXTURE SNAPSHOT · NO LIVE READS" : "Relations"}</span>
          <h1>Intelligence graph</h1>
          <p>See how accounts, tokens and topics connect.</p>
        </div>
        <dl>
          <div><dt>Snapshot</dt><dd>{study ? "FIXTURE" : formatSnapshotTime(snapshot?.dataAsOf)}</dd></div>
          <div><dt>Window</dt><dd>{snapshot?.window?.toUpperCase() ?? "24H"}</dd></div>
          <div><dt>Relations</dt><dd>{visible.links.length}</dd></div>
        </dl>
      </header>

      <div className={styles.commandBar}>
        <div aria-label="Graph layers" className={styles.layers} role="group">
          {LAYERS.map((item) => {
            const count = item.id === "all" ? sourceNodes.length : layerCounts[item.id];
            return <button aria-pressed={layer === item.id} disabled={!count} key={item.id} onClick={() => { setLayer(item.id); setSelectedId(null); setFocused(false); setHoveredId(null); }} type="button"><span>{item.label}</span><small>{count}</small></button>;
          })}
        </div>
        <div className={styles.viewActions}>
          <button aria-pressed={!selected} onClick={showFullAtlas} type="button">Full atlas</button>
          <button aria-pressed={motion} onClick={() => setMotion((value) => !value)} type="button">Signal flow</button>
          <button onClick={() => graphRef.current?.zoomToFit(motion ? 450 : 0, 72)} type="button">Fit field</button>
          <button aria-pressed={expanded} className={styles.fullScreenAction} onClick={() => setExpanded(true)} type="button"><CaseuiFieldOpenIcon aria-hidden="true" size={13} weight="regular" />Full screen</button>
        </div>
      </div>

      {sourceNodes.length ? <div className={styles.workspace} data-expanded={expanded ? "true" : undefined}>
        <section aria-label="Interactive three-dimensional intelligence graph" className={styles.graphField} ref={graphFieldRef}>
          {palette ? <ForceGraph3D
            backgroundColor={palette.canvas} cooldownTicks={0} enableNodeDrag={false} graphData={graphData} height={graphHeight}
            linkColor={(link) => linkColor(link, activeId, palette)} linkDirectionalArrowLength={2.4} linkDirectionalArrowRelPos={0.82}
            linkDirectionalParticleColor={() => palette.text} linkDirectionalParticles={(link) => {
              if (!motion || !pageVisible) return 0;
              if (focused && touches(link, selected?.id) && link.strength >= 0.7) return 1;
              return ambientLinkIds.has(String(link.id)) ? 1 : 0;
            }}
            linkDirectionalParticleSpeed={(link) => touches(link, selected?.id) ? 0.0025 : 0.0011} linkDirectionalParticleWidth={1.2} linkLabel={(link) => `${link.relation} · ${Math.round(link.strength * 100)}% strength`}
            linkOpacity={0.68} linkWidth={(link) => touches(link, activeId) ? 1.8 : relationLineWidth(link)}
            nodeColor={(node) => nodeColor(node, activeId, neighborIds, palette)} nodeLabel={(node) => nodeHoverLabel(node, sourcesByNode.get(String(node.id)) ?? [])}
            nodeThreeObject={(node) => entityImageObject(
              node,
              String(node.id) === activeId || (avatarTexturesReady && initialAvatarIds.has(String(node.id))),
              node.type === "token" && (tickerLabelIds.has(String(node.id)) || String(node.id) === activeId) ? nodeDisplayLabel(node) : null,
              palette.text,
            )} nodeThreeObjectExtend={() => true}
            nodeOpacity={0.96} nodeRelSize={3.9} nodeResolution={10} nodeVal={(node) => String(node.id) === activeId ? node.val * 1.12 : node.val}
            onNodeClick={focusNode} onNodeHover={(node) => setHoveredId(node ? String(node.id) : null)}
            ref={graphRef} showNavInfo={false} warmupTicks={0} width={width}
          /> : <GraphLoading label="Loading connections…" />}
          <div className={styles.fieldStatus}><span>Shared atlas</span><strong>{visible.nodes.length} entities · {atlas.groupCount} connected {atlas.groupCount === 1 ? "group" : "groups"}</strong></div>
          <div className={styles.graphGuide}>DRAG TO ORBIT · SCROLL TO ZOOM · SELECT A NODE</div>
          {expanded
            ? <button className={styles.fieldExpand} data-state="exit" onClick={() => setExpanded(false)} type="button"><CaseuiFieldCloseIcon aria-hidden="true" size={16} weight="regular" /><span>Exit full screen</span><kbd>Esc</kbd></button>
            : <button className={styles.fieldExpand} onClick={() => setExpanded(true)} type="button"><CaseuiFieldOpenIcon aria-hidden="true" size={16} weight="regular" /><span>Full screen</span></button>}
        </section>

        <aside className={styles.inspector}>
          {selected ? <>
            <header className={styles.inspectorHeader}>
              <EntityAvatar node={selected} />
              <div>
                <span data-type={selected.type}>{selected.type}</span>
                <h2>{nodeDisplayLabel(selected)}</h2>
                {selected.displayName && selected.displayName !== nodeDisplayLabel(selected) ? <strong>{selected.displayName}</strong> : null}
                <p>{selected.detail}</p>
                <InternalNodeLink node={selected} />
              </div>
            </header>
            <div className={styles.readout}>
              <div><span>Peak relation</span><strong>{selected.confidence > 0 ? `${Math.round(selected.confidence * 100)}%` : "none yet"}</strong></div>
              <div><span>Evidence window</span><strong>{selected.window}</strong></div>
              <div><span>{selectedScope?.label}</span><strong>{selectedScope?.value}</strong></div>
            </div>
            {selectedSources.length ? <section className={styles.sources}>
              <div><span>Accounts pointing here</span><small>{selectedSources.length}</small></div>
              <div className={styles.sourceGrid}>
                {selectedSources.slice(0, 12).map((source) => (
                  <button key={source.id} onClick={() => focusNodeById(source.id)} title={source.label} type="button">
                    <EntityAvatar compact node={source} />
                    <span>{source.label}</span>
                  </button>
                ))}
              </div>
              {selectedSources.length > 12 ? <small className={styles.sourceMore}>and {selectedSources.length - 12} more</small> : null}
            </section> : null}
            <section className={styles.relations}>
              <div><span>Strongest relations</span><small>selected node</small></div>
              {strongest.length ? strongest.map((link) => {
                const otherId = endpointId(link.source) === selected.id ? endpointId(link.target) : endpointId(link.source);
                const other = visible.nodes.find((node) => node.id === otherId);
                const episodeLabel = link.episodes ? ` · ${link.episodes} ep` : "";
                 return <RelationRow
                   key={link.id}
                   meta={`${link.relation} · ${Math.round(link.strength * 100)}${episodeLabel}`}
                   node={other}
                   onFocus={() => focusNodeById(otherId)}
                   width={Math.round(link.strength * 100)}
                 />;
              }) : <p className={styles.noRelations}>No direct reviewed relation is visible in this layer.</p>}
            </section>
            {study ? <footer>Prepared fixture · no live reads</footer> : null}
          </> : <>
            <header><span>Atlas</span><h2>Source → ticker → contract</h2><p>Tokens with the same ticker stay separate.</p></header>
            <div className={styles.readout}>
              <div><span>Sources</span><strong>{layerCounts.account}</strong></div>
              <div><span>Attention hubs</span><strong>{layerCounts.ticker + layerCounts.token + layerCounts.narrative}</strong></div>
              <div><span>Connected groups</span><strong>{atlas.groupCount}</strong></div>
            </div>
            <section className={styles.relations}>
              <div><span>Strongest convergence</span><small>independent sources</small></div>
              {attentionHubs.map(({ node, sources }) => <RelationRow
                key={node.id}
                meta={`${sources} ${sources === 1 ? "source" : "sources"}`}
                node={node}
                sources={sourcesByNode.get(node.id)}
                onFocus={() => focusNodeById(node.id)}
                width={Math.max(8, Math.min(100, sources * 12))}
              />)}
            </section>
            <footer>Select a node to see its connections.</footer>
          </>}
        </aside>
      </div> : <div className={styles.empty}><strong>No reviewed relationships in this window.</strong><span>The graph will populate after relationship evidence reaches confirmed status.</span></div>}

      <footer className={styles.legend}>
        {NODE_TYPES.filter((type) => layerCounts[type] > 0).map((type) => <span data-type={type} key={type}><i />{type}<b>{layerCounts[type]}</b></span>)}
        <small>{snapshot?.metrics?.accountsTruncated
          ? `${snapshot.metrics.accountsIncluded ?? layerCounts.account} of ${snapshot.metrics.accountsAvailable ?? "available"} monitored accounts · limited set.`
          : `All ${snapshot?.metrics?.accountsIncluded ?? layerCounts.account} monitored accounts · ${study ? "fixture snapshot" : liveSnapshotPhrase(snapshot?.dataAsOf, refreshSeconds)}.`}</small>
      </footer>
    </div>
  );
}

function countNodeTypes(nodes: IntelligenceGraphNode[]): Record<IntelligenceNodeType, number> {
  const counts: Record<IntelligenceNodeType, number> = { narrative: 0, ticker: 0, token: 0, account: 0, wallet: 0, movement: 0 };
  nodes.forEach((node) => { counts[node.type] += 1; });
  return counts;
}

function boundedLayer(layer: Layer, nodes: IntelligenceGraphNode[], sourceLinks: IntelligenceGraphLink[]) {
  if (layer === "all") return { nodes, links: sourceLinks };
  const seedIds = new Set(nodes.filter((node) => node.type === layer).map((node) => node.id));
  const links = sourceLinks.filter((link) => seedIds.has(endpointId(link.source)) || seedIds.has(endpointId(link.target)));
  const nodeIds = new Set<string>(seedIds);
  links.forEach((link) => { nodeIds.add(endpointId(link.source)); nodeIds.add(endpointId(link.target)); });
  return { nodes: nodes.filter((node) => nodeIds.has(node.id)), links };
}

function buildDeterministicAtlas(nodes: IntelligenceGraphNode[], links: IntelligenceGraphLink[]): AtlasLayout {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const adjacency = new Map(nodes.map((node) => [node.id, new Set<string>()]));
  links.forEach((link) => {
    const source = endpointId(link.source);
    const target = endpointId(link.target);
    if (!nodeById.has(source) || !nodeById.has(target)) return;
    adjacency.get(source)?.add(target);
    adjacency.get(target)?.add(source);
  });

  const unseen = new Set(nodes.map((node) => node.id));
  const components: string[][] = [];
  while (unseen.size) {
    const start = [...unseen].sort()[0];
    const queue = [start];
    const component: string[] = [];
    unseen.delete(start);
    while (queue.length) {
      const id = queue.shift();
      if (!id) continue;
      component.push(id);
      [...(adjacency.get(id) ?? [])].sort().forEach((neighbor) => {
        if (!unseen.delete(neighbor)) return;
        queue.push(neighbor);
      });
    }
    components.push(component);
  }
  components.sort((left, right) => right.length - left.length || left[0].localeCompare(right[0]));

  const positions = new Map<string, { fx: number; fy: number; fz: number }>();
  components.forEach((component, componentIndex) => {
    const componentSet = new Set(component);
    const hub = component.slice().sort((left, right) => {
      const degreeDelta = (adjacency.get(right)?.size ?? 0) - (adjacency.get(left)?.size ?? 0);
      if (degreeDelta) return degreeDelta;
      const valueDelta = (nodeById.get(right)?.val ?? 0) - (nodeById.get(left)?.val ?? 0);
      return valueDelta || left.localeCompare(right);
    })[0];
    const anchorRadius = componentIndex === 0 ? 0 : 182 + 34 * Math.sqrt(componentIndex);
    const anchorDirection = sphericalDirection(componentIndex - 1, Math.max(1, components.length - 1), componentIndex * 0.41);
    const anchor = componentIndex === 0 ? { x: 0, y: 0, z: 0 } : {
      x: anchorDirection.x * anchorRadius,
      y: anchorDirection.y * anchorRadius,
      z: anchorDirection.z * anchorRadius,
    };

    const depth = new Map<string, number>([[hub, 0]]);
    const queue = [hub];
    while (queue.length) {
      const id = queue.shift();
      if (!id) continue;
      [...(adjacency.get(id) ?? [])].filter((neighbor) => componentSet.has(neighbor)).sort().forEach((neighbor) => {
        if (depth.has(neighbor)) return;
        depth.set(neighbor, (depth.get(id) ?? 0) + 1);
        queue.push(neighbor);
      });
    }

    positions.set(hub, { fx: anchor.x, fy: anchor.y, fz: anchor.z });
    const members = component.filter((id) => id !== hub).sort((left, right) => (depth.get(left) ?? 1) - (depth.get(right) ?? 1) || left.localeCompare(right));
    members.forEach((id, index) => {
      const level = Math.max(1, depth.get(id) ?? 1);
      const direction = sphericalDirection(index, Math.max(1, members.length), componentIndex * 0.61 + hashUnit(id) * 0.72);
      const radius = 48 + level * 36 + Math.min(24, Math.sqrt(component.length) * 2.4);
      positions.set(id, {
        fx: anchor.x + direction.x * radius,
        fy: anchor.y + direction.y * radius,
        fz: anchor.z + direction.z * radius,
      });
    });
  });

  return {
    groupCount: components.length,
    links,
    nodes: nodes.map((node) => ({ ...node, ...(positions.get(node.id) ?? { fx: 0, fy: 0, fz: 0 }) })),
  };
}

function sphericalDirection(index: number, count: number, phase = 0): { x: number; y: number; z: number } {
  const normalized = (index + 0.5) / Math.max(1, count);
  const z = 1 - 2 * normalized;
  const ring = Math.sqrt(Math.max(0, 1 - z * z));
  const angle = index * GOLDEN_ANGLE + phase;
  return { x: Math.cos(angle) * ring, y: Math.sin(angle) * ring, z };
}

function hashUnit(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

function formatSnapshotTime(value?: string | null): string {
  if (!value) return "AWAITING DATA";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "AWAITING DATA";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }).format(date);
}

function endpointId(value: string | number | NodeObject<IntelligenceGraphNode> | undefined): string {
  return typeof value === "object" && value ? String(value.id) : String(value);
}
function touches(link: LinkObject<IntelligenceGraphNode, IntelligenceGraphLink>, id: string | null | undefined): boolean { return Boolean(id && (endpointId(link.source) === id || endpointId(link.target) === id)); }
function connectedNodeIds(selectedId: string, links: IntelligenceGraphLink[]): Set<string> { const result = new Set<string>([selectedId]); links.forEach((link) => { const source = endpointId(link.source); const target = endpointId(link.target); if (source === selectedId) result.add(target); if (target === selectedId) result.add(source); }); return result; }
function relationWeight(link: IntelligenceGraphLink): number { return link.strength * (1 + Math.log1p(link.episodes ?? 1) * 0.18); }
function relationLineWidth(link: IntelligenceGraphLink): number { return Math.max(0.28, link.strength * 0.58 + Math.min(0.34, Math.log1p(link.episodes ?? 1) * 0.08)); }
function independentSourceCount(nodeId: string, nodes: IntelligenceGraphNode[], links: IntelligenceGraphLink[]): number { const nodeById = new Map(nodes.map((node) => [node.id, node])); const sources = new Set<string>(); links.forEach((link) => { const source = endpointId(link.source); const target = endpointId(link.target); if (source === nodeId && nodeById.get(target)?.type === "account") sources.add(target); if (target === nodeId && nodeById.get(source)?.type === "account") sources.add(source); }); return sources.size; }
function nodeScope(node: IntelligenceGraphNode, nodes: IntelligenceGraphNode[], links: IntelligenceGraphLink[]): { label: string; value: number } { if (node.type === "ticker" || node.type === "token" || node.type === "narrative") return { label: "Independent sources", value: node.sourceCount ?? independentSourceCount(node.id, nodes, links) }; if (node.type === "account") return { label: "Connected objects", value: node.subjectCount ?? links.filter((link) => touches(link, node.id)).map((link) => endpointId(link.source) === node.id ? endpointId(link.target) : endpointId(link.source)).filter((id, index, ids) => ids.indexOf(id) === index && ["ticker", "token", "narrative"].includes(nodes.find((candidate) => candidate.id === id)?.type ?? "")).length }; return { label: "Visible links", value: links.filter((link) => touches(link, node.id)).length }; }
function nodeColor(node: NodeObject<IntelligenceGraphNode>, activeId: string | null, neighbors: Set<string>, palette: Palette): string { const id = String(node.id); const base = palette[node.type]; if (id === activeId) return palette.text; if (activeId && !neighbors.has(id)) return mixHex(base, palette.structure, 0.62); return base; }
const entityTextureLoader = new TextureLoader();
entityTextureLoader.setCrossOrigin("anonymous");
const entityImageObjects = new Map<string, Object3D>();
function entityImageObject(node: IntelligenceGraphNode, imageEnabled: boolean, label: string | null, labelColor: string): Object3D {
  const cacheKey = `${node.id}:${imageEnabled ? "image" : "shape"}:${label ?? ""}:${labelColor}`;
  const cached = entityImageObjects.get(cacheKey);
  if (cached) return cached;
  const hasImage = imageEnabled && (["account", "token"] as IntelligenceNodeType[]).includes(node.type) && Boolean(node.imageUrl);
  const group = new Group();
  entityImageObjects.set(cacheKey, group);
  if (!hasImage && !label) return group;
  const size = Math.max(11, Math.cbrt(node.val) * 7.5);
  if (label) group.add(tickerLabelSprite(label, labelColor, size));
  if (!hasImage || !node.imageUrl) return group;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = "srgb";
  const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, alphaTest: 0.04, depthTest: false }));
  sprite.scale.set(size, size, 1);
  sprite.renderOrder = 1;
  group.add(sprite);
  entityTextureLoader.load(node.imageUrl, (sourceTexture) => {
    if (!context) return;
    const image = sourceTexture.image as CanvasImageSource & { height: number; width: number };
    const sourceSize = Math.min(image.width, image.height);
    const sourceX = (image.width - sourceSize) / 2;
    const sourceY = (image.height - sourceSize) / 2;
    context.clearRect(0, 0, 128, 128);
    context.save();
    context.beginPath();
    context.arc(64, 64, 62, 0, Math.PI * 2);
    context.clip();
    context.drawImage(image, sourceX, sourceY, sourceSize, sourceSize, 2, 2, 124, 124);
    context.restore();
    texture.needsUpdate = true;
    sourceTexture.dispose();
  });
  return group;
}

function tickerLabelSprite(text: string, color: string, nodeSize: number): Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context) {
    context.font = "600 30px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = color;
    context.fillText(text.slice(0, 14), 128, 32);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = "srgb";
  const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(24, 6, 1);
  sprite.position.set(0, -(nodeSize / 2 + 5), 0);
  sprite.renderOrder = 2;
  return sprite;
}

// A token whose key never resolved to a symbol is labelled by a chain-and-mint
// fragment such as "solana…UW2Y"; the resolved ticker already travels in
// displayName ("$MEMEMAN · MEMEMAN"), so prefer it for display.
function nodeDisplayLabel(node: IntelligenceGraphNode | undefined): string {
  if (!node) return "Unknown entity";
  if (node.type === "token" && node.label.includes("…")) {
    const ticker = node.displayName?.split(" · ")[0]?.trim();
    if (ticker && /^\$\S{1,24}$/.test(ticker)) return ticker;
  }
  return node.label;
}

function liveSnapshotPhrase(dataAsOf: string | null | undefined, refreshSeconds?: number): string {
  const updated = `updated ${formatSnapshotTime(dataAsOf)}`;
  if (!refreshSeconds) return updated;
  if (refreshSeconds % 60 === 0) return `${updated} · refreshes every ${refreshSeconds === 60 ? "minute" : `${refreshSeconds / 60} minutes`}`;
  return `${updated} · refreshes every ${refreshSeconds}s`;
}

function nodeHoverLabel(node: IntelligenceGraphNode, sources: IntelligenceGraphNode[]): string {
  const relation = node.confidence > 0 ? `${Math.round(node.confidence * 100)}% peak relation` : "no reviewed links yet";
  const parts = [nodeDisplayLabel(node), node.type, relation];
  if (sources.length) {
    const named = sources.slice(0, 3).map((source) => source.label).join(", ");
    parts.push(`sources: ${named}${sources.length > 3 ? ` +${sources.length - 3}` : ""}`);
  }
  return parts.join(" · ");
}

function GraphLoading({ label }: { label: string }) {
  return <div aria-live="polite" className={styles.loading} role="status">
    <span aria-hidden="true" className={styles.loadingAtlas}><i /><i /><i /><i /><b /></span>
    <span className={styles.loadingCopy}><strong>{label}</strong></span>
  </div>;
}

function internalHref(node: IntelligenceGraphNode | undefined): string | null {
  return node?.href?.startsWith("/") ? node.href : null;
}

function EntityAvatar({ compact = false, node }: { compact?: boolean; node: IntelligenceGraphNode | undefined }) {
  return <span className={compact ? styles.entityAvatarCompact : styles.entityAvatar} data-entity-image={Boolean(node?.imageUrl)} data-type={node?.type}>
    {node?.imageUrl ? <img alt="" loading="lazy" referrerPolicy="no-referrer" src={node.imageUrl} /> : <span>{nodeDisplayLabel(node).replace(/^[$@]/, "").slice(0, 1) || "·"}</span>}
  </span>;
}

function InternalNodeLink({ node }: { node: IntelligenceGraphNode }) {
  const href = internalHref(node);
  if (!href) return null;
  const label = node.type === "account" ? "Open account" : node.type === "ticker" ? "Compare ticker" : node.type === "token" ? "Open token" : "Open page";
  return <Link className={styles.openEntityLink} href={href}>{label}</Link>;
}

function RelationRow({ meta, node, onFocus, sources, width }: { meta: string; node: IntelligenceGraphNode | undefined; onFocus: () => void; sources?: IntelligenceGraphNode[]; width: number }) {
  const href = internalHref(node);
  return <div className={styles.relationRow}>
    <button onClick={onFocus} type="button">
      <span className={styles.relationMeter}><i style={{ width: `${width}%` }} /></span>
      <EntityAvatar compact node={node} />
      <span className={styles.relationCopy}>
        <strong>{nodeDisplayLabel(node)}</strong>
        <small>{meta}</small>
        {sources?.length ? <span aria-hidden="true" className={styles.sourceStrip}>
          {sources.slice(0, 6).map((source) => <EntityAvatar compact key={source.id} node={source} />)}
          {sources.length > 6 ? <small>+{sources.length - 6}</small> : null}
        </span> : null}
      </span>
    </button>
    {href ? <Link aria-label={`Open ${nodeDisplayLabel(node)}`} href={href}>Open</Link> : null}
  </div>;
}
function linkColor(link: LinkObject<IntelligenceGraphNode, IntelligenceGraphLink>, activeId: string | null, palette: Palette): string { return touches(link, activeId) ? withAlpha(palette.accent, 0.94) : withAlpha(palette.muted, activeId ? 0.13 : 0.27); }
function withAlpha(color: string, alpha: number): string { const value = color.replace("#", ""); if (value.length !== 6) return color; return `rgba(${Number.parseInt(value.slice(0, 2), 16)}, ${Number.parseInt(value.slice(2, 4), 16)}, ${Number.parseInt(value.slice(4, 6), 16)}, ${alpha})`; }
function mixHex(left: string, right: string, amount: number): string { const a = left.replace("#", ""); const b = right.replace("#", ""); if (a.length !== 6 || b.length !== 6) return left; const channel = (start: number) => Math.round(Number.parseInt(a.slice(start, start + 2), 16) * (1 - amount) + Number.parseInt(b.slice(start, start + 2), 16) * amount).toString(16).padStart(2, "0"); return `#${channel(0)}${channel(2)}${channel(4)}`; }
