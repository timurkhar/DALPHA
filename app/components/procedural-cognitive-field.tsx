"use client";

import { useEffect, useRef } from "react";

export type BrainStatistics = {
  entities: number | null;
  relations: number | null;
  episodes: number | null;
  narratives: number | null;
};

type CognitiveFieldVariant = "specimen" | "chart-backdrop";
export type CognitiveMotionPreference = "system" | "on";

type FieldNode = {
  x: number;
  y: number;
  weight: number;
};

type FieldEdge = {
  from: number;
  to: number;
  controlX: number;
  controlY: number;
  offset: number;
};

const FIELD_NODES: readonly FieldNode[] = [
  { x: 0.19, y: 0.53, weight: 0.72 },
  { x: 0.31, y: 0.37, weight: 0.90 },
  { x: 0.43, y: 0.58, weight: 0.82 },
  { x: 0.54, y: 0.30, weight: 0.94 },
  { x: 0.67, y: 0.43, weight: 0.78 },
  { x: 0.78, y: 0.57, weight: 0.88 },
  { x: 0.61, y: 0.67, weight: 0.69 },
  { x: 0.36, y: 0.70, weight: 0.74 },
];

const FIELD_EDGES: readonly FieldEdge[] = [
  { from: 0, to: 1, controlX: 0.23, controlY: 0.39, offset: 0.06 },
  { from: 1, to: 2, controlX: 0.40, controlY: 0.40, offset: 0.23 },
  { from: 1, to: 3, controlX: 0.42, controlY: 0.25, offset: 0.51 },
  { from: 2, to: 4, controlX: 0.56, controlY: 0.55, offset: 0.37 },
  { from: 3, to: 4, controlX: 0.64, controlY: 0.29, offset: 0.68 },
  { from: 4, to: 5, controlX: 0.75, controlY: 0.43, offset: 0.79 },
  { from: 2, to: 7, controlX: 0.37, controlY: 0.63, offset: 0.92 },
  { from: 7, to: 6, controlX: 0.49, controlY: 0.76, offset: 0.14 },
  { from: 6, to: 5, controlX: 0.72, controlY: 0.67, offset: 0.44 },
];

const BAYER_4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
] as const;

const BRAIN_LOBES = [
  [0.22, 0.49, 0.14, 0.18],
  [0.31, 0.37, 0.20, 0.23],
  [0.48, 0.30, 0.22, 0.22],
  [0.65, 0.34, 0.23, 0.22],
  [0.77, 0.47, 0.19, 0.24],
  [0.68, 0.59, 0.20, 0.21],
  [0.51, 0.65, 0.22, 0.20],
  [0.33, 0.62, 0.19, 0.20],
  [0.74, 0.70, 0.13, 0.12],
] as const;

export function ProceduralCognitiveField({
  statistics,
}: {
  statistics: BrainStatistics;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return mountCognitiveField(canvas, statistics);
  }, [statistics]);

  return (
    <section className="cognitive-specimen" aria-labelledby="cognitive-specimen-title">
      <div className="cognitive-specimen-rail">
        <span>V01 / COGNITIVE FIELD</span>
        <span>BRN-0001</span>
      </div>
      <div className="cognitive-specimen-band">
        <span>BRN-0001</span>
        <strong>△ DALPHA MEMORY</strong>
        <b>{hasMeasurements(statistics) ? "OBSERVED" : "FORMING"}</b>
      </div>
      <figure className="cognitive-specimen-viewport">
        <canvas
          ref={canvasRef}
          className="cognitive-signal-canvas"
          aria-label="Procedural DALPHA cognitive relation field"
        />
        <span className="cognitive-rec">◎ REC / LIVE RELATION FIELD</span>
        <span className="cognitive-serial">S/N 08-463M</span>
        <span className="cognitive-figure">FIG.01 / GENERATED IN BROWSER</span>
      </figure>
      <div className="cognitive-specimen-readout" aria-label="Cognitive field statistics">
        <Readout label="Entity field" value={statistics.entities} />
        <Readout label="Verified paths" value={statistics.relations} />
        <Readout label="Memory episodes" value={statistics.episodes} />
        <Readout label="Narrative states" value={statistics.narratives} />
      </div>
      <div className="cognitive-specimen-copy">
        <div>
          <span>COGNITIVE BRAIN / PUBLIC PROOF</span>
          <h2 id="cognitive-specimen-title">Memory leaves a shape.</h2>
        </div>
        <p>
          Entities connect, narratives mutate, and earlier states remain
          available for comparison.
        </p>
      </div>
    </section>
  );
}

export function CognitiveChartBackdrop({
  className,
  motionPreference = "system",
  statistics,
}: {
  className?: string;
  motionPreference?: CognitiveMotionPreference;
  statistics: BrainStatistics;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return mountCognitiveField(canvas, statistics, "chart-backdrop", motionPreference);
  }, [motionPreference, statistics]);

  return (
    <canvas
      aria-hidden="true"
      className={className}
      data-cognitive-layer="corpus-growth"
      ref={canvasRef}
    />
  );
}

function Readout({ label, value }: { label: string; value: number | null }) {
  return (
    <span>
      <i>{label}</i>
      <strong>{value === null ? "—" : value.toLocaleString("en-US")}</strong>
    </span>
  );
}

function mountCognitiveField(
  canvas: HTMLCanvasElement,
  statistics: BrainStatistics,
  variant: CognitiveFieldVariant = "specimen",
  motionPreference: CognitiveMotionPreference = "system",
): () => void {
  const transparent = variant === "chart-backdrop";
  const context = canvas.getContext("2d", { alpha: transparent });
  if (!context) return () => {};

  const mobile = window.matchMedia("(max-width: 768px)").matches;
  const reduceMotion = motionPreference !== "on"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  canvas.dataset.motion = reduceMotion ? "static" : "active";
  canvas.dataset.motionPreference = motionPreference;
  const dpr = mobile ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
  const frameInterval = 1000 / (mobile ? 20 : 24);
  const measuredDensity = normalizedMetric(statistics.entities, 0.38);
  const measuredVelocity = normalizedMetric(statistics.relations, 0.46);
  const measuredMemory = normalizedMetric(statistics.episodes, 0.42);
  let frame = 0;
  let previous = 0;
  let visible = true;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      context.imageSmoothingEnabled = false;
    }
  };

  const draw = (now: number) => {
    resize();
    const seconds = (reduceMotion ? 0 : now * 0.001);
    const fieldSeconds = transparent ? seconds * 2.4 : seconds;
    const width = canvas.width;
    const height = canvas.height;
    if (transparent) {
      context.clearRect(0, 0, width, height);
    } else {
      context.fillStyle = "#0b0b0d";
      context.fillRect(0, 0, width, height);
    }

    drawHalftoneBrain(context, fieldSeconds, width, height, dpr, measuredDensity, measuredMemory);
    drawRelationGraph(context, fieldSeconds, width, height, dpr, measuredVelocity);
    drawObservationAperture(context, fieldSeconds, width, height, dpr);
    drawMemoryScan(context, fieldSeconds, width, height, dpr, measuredMemory);
    canvas.dataset.ready = "true";
  };

  const render = (now: number) => {
    if (!reduceMotion) frame = window.requestAnimationFrame(render);
    if (!visible || document.hidden || now - previous < frameInterval) return;
    previous = now;
    draw(now);
  };

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? false;
    if (visible && reduceMotion) draw(0);
  }, { rootMargin: "120px" });
  observer.observe(canvas);
  frame = window.requestAnimationFrame(render);

  return () => {
    observer.disconnect();
    window.cancelAnimationFrame(frame);
    delete canvas.dataset.ready;
    delete canvas.dataset.motion;
    delete canvas.dataset.motionPreference;
  };
}

function drawHalftoneBrain(
  context: CanvasRenderingContext2D,
  seconds: number,
  width: number,
  height: number,
  dpr: number,
  density: number,
  memory: number,
) {
  const step = Math.max(6, Math.round((8.2 - density * 1.7) * dpr));
  const timeX = Math.sin(seconds * 0.23) * 0.007;
  const timeY = Math.cos(seconds * 0.19) * 0.006;

  for (let y = step; y < height - step; y += step) {
    const normalizedY = y / height;
    for (let x = step; x < width - step; x += step) {
      const normalizedX = x / width;
      const displacedX = normalizedX + Math.sin(normalizedY * 18 + seconds * 0.37) * 0.004 + timeX;
      const displacedY = normalizedY + Math.cos(normalizedX * 15 - seconds * 0.31) * 0.003 + timeY;
      const field = brainField(displacedX, displacedY);
      if (field <= 0) continue;

      const column = Math.floor(x / step);
      const row = Math.floor(y / step);
      const bayer = (BAYER_4[(row % 4) * 4 + (column % 4)] ?? 0) / 16;
      const noise = hash2(column, row);
      const fold = Math.abs(Math.sin(
        displacedX * 28
        + Math.sin(displacedY * 18) * 1.6
        + displacedY * 11
        + seconds * 0.12,
      ));
      const foldCut = fold > 0.91 ? 0.25 : 0;
      const luma = field * 0.72 + noise * 0.20 + density * 0.10 - foldCut + memory * 0.05;
      if (luma < bayer * 0.86 + 0.15) continue;

      const tone = luma > 0.82 ? "#d4cbb7" : luma > 0.60 ? "#827b6b" : "#4b473f";
      const size = luma > 0.78 ? 2.1 * dpr : luma > 0.60 ? 1.45 * dpr : dpr;
      context.fillStyle = tone;
      if ((column + row) % 9 === 0 && luma > 0.68) {
        context.fillRect(x - size * 1.4, y - dpr * 0.5, size * 2.8, dpr);
        context.fillRect(x - dpr * 0.5, y - size * 1.4, dpr, size * 2.8);
      } else {
        context.fillRect(x - size / 2, y - size / 2, size, size);
      }
    }
  }
}

function drawRelationGraph(
  context: CanvasRenderingContext2D,
  seconds: number,
  width: number,
  height: number,
  dpr: number,
  velocity: number,
) {
  context.save();
  context.lineCap = "square";
  context.setLineDash([2 * dpr, 8 * dpr]);
  context.strokeStyle = "rgba(207, 198, 177, .28)";
  context.lineWidth = Math.max(1, dpr);

  for (const edge of FIELD_EDGES) {
    const from = FIELD_NODES[edge.from];
    const to = FIELD_NODES[edge.to];
    if (!from || !to) continue;
    context.beginPath();
    context.moveTo(from.x * width, from.y * height);
    context.quadraticCurveTo(
      edge.controlX * width,
      edge.controlY * height,
      to.x * width,
      to.y * height,
    );
    context.stroke();

    const phase = (seconds * (0.035 + velocity * 0.045) + edge.offset) % 1;
    const point = quadraticPoint(from, edge, to, phase, width, height);
    const radius = (2.2 + from.weight * 1.6) * dpr;
    context.shadowColor = "rgba(141, 164, 219, .62)";
    context.shadowBlur = 3.5 * dpr;
    context.fillStyle = "rgba(239, 232, 214, .92)";
    context.fillRect(point[0] - radius / 2, point[1] - radius / 2, radius, radius);
    context.shadowBlur = 0;
  }

  context.setLineDash([]);
  for (const [index, node] of FIELD_NODES.entries()) {
    const pulse = 0.65 + Math.sin(seconds * 1.2 + index * 0.9) * 0.25;
    const radius = (3.2 + node.weight * 2.5) * dpr;
    context.beginPath();
    context.arc(node.x * width, node.y * height, radius, 0, Math.PI * 2);
    context.fillStyle = `rgba(222, 213, 191, ${pulse})`;
    context.fill();
    context.beginPath();
    context.arc(node.x * width, node.y * height, radius * 2.1, 0, Math.PI * 2);
    context.strokeStyle = "rgba(196, 187, 166, .36)";
    context.stroke();
  }
  context.restore();
}

function drawObservationAperture(
  context: CanvasRenderingContext2D,
  seconds: number,
  width: number,
  height: number,
  dpr: number,
) {
  const centerX = width * 0.405;
  const centerY = height * 0.455;
  const radiusX = width * 0.105;
  const radiusY = height * 0.055;
  const focusX = centerX + Math.sin(seconds * 0.52) * width * 0.012;

  context.save();
  context.beginPath();
  context.moveTo(centerX - radiusX, centerY);
  context.quadraticCurveTo(centerX, centerY - radiusY * 1.9, centerX + radiusX, centerY);
  context.quadraticCurveTo(centerX, centerY + radiusY * 1.9, centerX - radiusX, centerY);
  context.fillStyle = "#0b0b0d";
  context.fill();
  context.strokeStyle = "rgba(225, 216, 195, .78)";
  context.lineWidth = Math.max(1, 1.2 * dpr);
  context.stroke();

  context.beginPath();
  context.arc(focusX, centerY, radiusY * 0.68, 0, Math.PI * 2);
  context.setLineDash([3 * dpr, 6 * dpr]);
  context.lineDashOffset = -seconds * 7;
  context.strokeStyle = "rgba(207, 198, 177, .66)";
  context.stroke();
  context.setLineDash([]);

  const pupil = Math.max(3, radiusY * 0.18);
  context.fillStyle = "#ded5c1";
  context.fillRect(focusX - pupil / 2, centerY - pupil / 2, pupil, pupil);

  drawFragmentedLens(context, width * 0.225, height * 0.665, 18 * dpr, seconds * 0.8);
  drawFragmentedLens(context, width * 0.735, height * 0.555, 13 * dpr, -seconds * 0.65);
  context.restore();
}

function drawFragmentedLens(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rotation: number,
) {
  context.save();
  context.translate(x, y);
  context.rotate(rotation * 0.08);
  context.beginPath();
  context.arc(0, 0, radius, -0.35, 1.55);
  context.arc(0, 0, radius, 2.75, 4.55);
  context.strokeStyle = "rgba(214, 205, 184, .58)";
  context.stroke();
  context.fillStyle = "rgba(229, 220, 199, .74)";
  context.fillRect(-1.5, -1.5, 3, 3);
  context.restore();
}

function drawMemoryScan(
  context: CanvasRenderingContext2D,
  seconds: number,
  width: number,
  height: number,
  dpr: number,
  memory: number,
) {
  const scanX = width * (0.12 + ((seconds * (0.022 + memory * 0.02)) % 1) * 0.76);
  context.fillStyle = "rgba(226, 216, 194, .20)";
  for (let index = 0; index < 56; index += 1) {
    const y = height * (0.14 + (((index * 37) % 100) / 100) * 0.68);
    const normalizedX = scanX / width;
    const normalizedY = y / height;
    if (brainField(normalizedX, normalizedY) <= 0) continue;
    const jitter = (((index * 53) % 19) - 9) * dpr;
    const size = index % 6 === 0 ? 2.2 * dpr : dpr;
    context.fillRect(scanX + jitter, y, size, size);
  }
}

function brainField(x: number, y: number): number {
  let field = -1;
  for (const [centerX, centerY, radiusX, radiusY] of BRAIN_LOBES) {
    const distance = Math.sqrt(
      ((x - centerX) / radiusX) ** 2
      + ((y - centerY) / radiusY) ** 2,
    );
    field = Math.max(field, 1 - distance);
  }

  const lowerNotch = ellipseDistance(x, y, 0.18, 0.76, 0.18, 0.13);
  if (lowerNotch < 1) field -= (1 - lowerNotch) * 0.9;
  return field > 0 ? Math.min(1, field * 2.2) : 0;
}

function ellipseDistance(
  x: number,
  y: number,
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
) {
  return Math.sqrt(
    ((x - centerX) / radiusX) ** 2
    + ((y - centerY) / radiusY) ** 2,
  );
}

function quadraticPoint(
  from: FieldNode,
  edge: FieldEdge,
  to: FieldNode,
  phase: number,
  width: number,
  height: number,
): [number, number] {
  const inverse = 1 - phase;
  return [
    (
      inverse * inverse * from.x
      + 2 * inverse * phase * edge.controlX
      + phase * phase * to.x
    ) * width,
    (
      inverse * inverse * from.y
      + 2 * inverse * phase * edge.controlY
      + phase * phase * to.y
    ) * height,
  ];
}

function hash2(x: number, y: number) {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

function normalizedMetric(value: number | null, fallback: number) {
  if (value === null || value <= 0) return fallback;
  return Math.min(1, Math.log10(value + 1) / 5);
}

function hasMeasurements(statistics: BrainStatistics) {
  return Object.values(statistics).some((value) => value !== null);
}
