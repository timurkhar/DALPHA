import type { ComponentType, SVGProps } from "react";

export type CaseuiIconWeight = "thin" | "light" | "regular" | "bold" | "fill" | "duotone";

export type CaseuiIconProps = Omit<SVGProps<SVGSVGElement>, "height" | "width"> & {
  size?: number | string;
  weight?: CaseuiIconWeight;
};

export type CaseuiIcon = ComponentType<CaseuiIconProps>;

function strokeWidth(weight: CaseuiIconWeight) {
  if (weight === "thin") return 1;
  if (weight === "regular" || weight === "duotone") return 1.65;
  if (weight === "bold" || weight === "fill") return 2;
  return 1.35;
}

function glyphProps({
  size = 24,
  weight = "light",
  ...props
}: CaseuiIconProps) {
  return {
    ...props,
    fill: "none",
    height: size,
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: strokeWidth(weight),
    viewBox: "0 0 24 24",
    width: size,
  };
}

export function CaseuiSignalIcon({ weight = "light", ...props }: CaseuiIconProps) {
  return (
    <svg {...glyphProps({ ...props, weight })}>
      {weight === "duotone" ? <path d="M4 13.25h3l2.15-6 3.3 10.25 2.85-7.1 2.05 2.85H20" opacity=".18" strokeWidth="4" /> : null}
      <path d="M2.75 13.25H7l2.15-6 3.3 10.25 2.85-7.1 2.05 2.85h3.9" />
      <circle cx="2.75" cy="13.25" fill="currentColor" r=".75" stroke="none" />
      <circle cx="21.25" cy="13.25" fill="currentColor" r=".75" stroke="none" />
    </svg>
  );
}

export function CaseuiNarrativeIcon({ weight = "light", ...props }: CaseuiIconProps) {
  return (
    <svg {...glyphProps({ ...props, weight })}>
      {weight === "duotone" ? <path d="M5 4v3.2A4.8 4.8 0 0 0 9.8 12H19M5 20v-3.2A4.8 4.8 0 0 1 9.8 12" opacity=".18" strokeWidth="4" /> : null}
      <path d="M5 4v3.2A4.8 4.8 0 0 0 9.8 12H19" />
      <path d="M5 20v-3.2A4.8 4.8 0 0 1 9.8 12" />
      <circle cx="5" cy="4" r="1.45" />
      <circle cx="5" cy="20" r="1.45" />
      <circle cx="19" cy="12" fill="currentColor" r="1.45" stroke="none" />
    </svg>
  );
}

export function CaseuiSocialOrbitIcon({ weight = "light", ...props }: CaseuiIconProps) {
  return (
    <svg {...glyphProps({ ...props, weight })}>
      {weight === "duotone" ? <circle cx="12" cy="12" fill="currentColor" opacity=".14" r="4.25" stroke="none" /> : null}
      <circle cx="12" cy="12" r="2.1" />
      <path d="M4.15 9.25c1.45-3.4 4.35-5.5 7.85-5.5 3.55 0 6.45 2.1 7.9 5.55" />
      <path d="M4.1 14.7c1.45 3.4 4.35 5.55 7.9 5.55 3.5 0 6.4-2.1 7.85-5.5" />
      <circle cx="4.15" cy="9.25" fill="currentColor" r="1.15" stroke="none" />
      <circle cx="19.85" cy="14.75" fill="currentColor" r="1.15" stroke="none" />
    </svg>
  );
}

export function CaseuiTokenOrbitIcon({ weight = "light", ...props }: CaseuiIconProps) {
  return (
    <svg {...glyphProps({ ...props, weight })}>
      {weight === "duotone" ? <path d="m12 4 6.9 4v8L12 20l-6.9-4V8Z" fill="currentColor" opacity=".12" stroke="none" /> : null}
      <path d="m12 3.75 7.15 4.15v8.2L12 20.25 4.85 16.1V7.9Z" />
      <circle cx="12" cy="12" r="3.15" />
      <path d="M12 8.85v6.3M8.85 12h6.3" opacity=".55" />
    </svg>
  );
}

export function CaseuiThreadStackIcon({ weight = "light", ...props }: CaseuiIconProps) {
  return (
    <svg {...glyphProps({ ...props, weight })}>
      {weight === "duotone" ? <rect fill="currentColor" height="7.5" opacity=".16" rx="2" stroke="none" width="14" x="5" y="12.5" /> : null}
      <path d="M7 4.5h10a1.5 1.5 0 0 1 1.5 1.5v2.4" opacity=".45" />
      <path d="M5.5 8.5h11.75a1.5 1.5 0 0 1 1.5 1.5v1.1" opacity=".7" />
      <rect height="7.5" rx="2" width="14" x="5" y="12.5" />
      <path d="M8.25 16.25h7.5" opacity=".6" />
    </svg>
  );
}

export function CaseuiCoinTrailIcon({ weight = "light", ...props }: CaseuiIconProps) {
  return (
    <svg {...glyphProps({ ...props, weight })}>
      {weight === "duotone" ? <circle cx="16.5" cy="8" fill="currentColor" opacity=".16" r="5" stroke="none" /> : null}
      <circle cx="16.5" cy="8" r="4.25" />
      <path d="M16.5 5.6v4.8M14.6 8h3.8" opacity=".6" />
      <path d="M4 20c2.4-.3 3.9-1.2 5.2-2.8 1.4-1.7 2-3.6 2.4-5.7" opacity=".7" />
      <circle cx="4" cy="20" fill="currentColor" r="1" stroke="none" />
    </svg>
  );
}

export function CaseuiDayArcIcon({ weight = "light", ...props }: CaseuiIconProps) {
  return (
    <svg {...glyphProps({ ...props, weight })}>
      {weight === "duotone" ? <path d="M4 15.5a8 8 0 0 1 16 0" opacity=".16" strokeWidth="4" /> : null}
      <path d="M4 15.5a8 8 0 0 1 16 0" />
      <path d="M2.5 15.5h19" opacity=".55" />
      <circle cx="15.2" cy="9.3" fill="currentColor" r="1.5" stroke="none" />
    </svg>
  );
}

export function CaseuiFieldOpenIcon({ weight = "light", ...props }: CaseuiIconProps) {
  return (
    <svg {...glyphProps({ ...props, weight })}>
      {weight === "duotone" ? <rect fill="currentColor" height="16" opacity=".1" rx="1.5" stroke="none" width="16" x="4" y="4" /> : null}
      <path d="M3.5 8.25V5A1.5 1.5 0 0 1 5 3.5h3.25M15.75 3.5H19A1.5 1.5 0 0 1 20.5 5v3.25M20.5 15.75V19a1.5 1.5 0 0 1-1.5 1.5h-3.25M8.25 20.5H5A1.5 1.5 0 0 1 3.5 19v-3.25" />
      <path d="m9.1 14.4 2.9-4.6 3 3.35" opacity=".55" />
      <circle cx="9.1" cy="14.4" fill="currentColor" r="1.2" stroke="none" />
      <circle cx="12" cy="9.8" r="1.35" />
      <circle cx="15" cy="13.15" fill="currentColor" r="1.2" stroke="none" />
    </svg>
  );
}

export function CaseuiFieldCloseIcon({ weight = "light", ...props }: CaseuiIconProps) {
  return (
    <svg {...glyphProps({ ...props, weight })}>
      <path d="M8.5 3.5v3.5A1.5 1.5 0 0 1 7 8.5H3.5M20.5 8.5H17A1.5 1.5 0 0 1 15.5 7V3.5M15.5 20.5V17a1.5 1.5 0 0 1 1.5-1.5h3.5M3.5 15.5H7A1.5 1.5 0 0 1 8.5 17v3.5" />
      <circle cx="12" cy="12" fill="currentColor" r="1.35" stroke="none" />
    </svg>
  );
}
