import type { ReactNode } from "react";

import styles from "./dalpha-loading-eye.module.css";

const contourPaths = [
  "M-42 8C175 4 393 36 642 103C391 172 173 205-44 205",
  "M-46 24C164 20 373 47 624 104C372 162 160 188-48 188",
  "M-49 40C151 37 353 58 608 104C351 152 147 174-50 172",
  "M-52 57C137 54 334 70 592 104C331 141 134 158-53 155",
  "M-55 74C124 72 316 82 577 104C312 129 121 142-55 138",
  "M-57 91C112 90 299 94 562 104C295 117 109 125-57 121",
  "M1000 12C945 24 908 50 830 104C909 158 947 187 1000 199",
  "M1000 31C952 42 919 64 845 104C919 145 953 168 1000 181",
  "M1000 51C960 60 931 77 860 104C932 133 960 150 1000 161",
  "M1000 72C968 78 944 89 875 104C944 121 969 132 1000 140",
  "M1000 92C975 95 956 99 890 104C957 110 976 117 1000 120",
] as const;

type CaseuiLoadingEyeProps = {
  children?: ReactNode;
  className?: string;
  detail?: string;
  label?: string;
};

function cx(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

export function CaseuiLoadingEye({
  children,
  className,
  detail = "Resolving identity, sources, and market evidence",
  label = "Reading the evidence field",
}: CaseuiLoadingEyeProps) {
  return (
    <section
      className={cx(styles.stage, className)}
      data-motion-preference="on"
      role="status"
      aria-live="polite"
    >
      <svg
        aria-hidden="true"
        className={styles.field}
        preserveAspectRatio="xMidYMid meet"
        viewBox="0 0 1000 220"
      >
        <g className={styles.contours} fill="none" vectorEffect="non-scaling-stroke">
          {contourPaths.map((path) => <path d={path} key={path} />)}
        </g>
        <g className={`${styles.flowContours} ${styles.flowContoursLeft}`} fill="none" vectorEffect="non-scaling-stroke">
          {contourPaths.slice(0, 6).map((path) => <path d={path} key={path} pathLength="1" />)}
        </g>
        <g className={`${styles.flowContours} ${styles.flowContoursRight}`} fill="none" vectorEffect="non-scaling-stroke">
          {contourPaths.slice(6).map((path) => <path d={path} key={path} pathLength="1" />)}
        </g>

        <g className={styles.eye}>
          <path
            className={styles.eyeShell}
            d="M634 104C659 56 800 55 832 104C801 153 659 152 634 104Z"
            vectorEffect="non-scaling-stroke"
          />
          <g className={styles.iris} fill="none" vectorEffect="non-scaling-stroke">
            <g className={styles.orbitOuter}>
              <circle className={styles.ringOuter} cx="733" cy="104" r="27" />
              <circle className={styles.orbitMarker} cx="733" cy="77" r="2.2" />
            </g>
            <g className={styles.orbitMiddle}>
              <circle className={styles.ringMiddle} cx="733" cy="104" r="18" />
              <circle className={styles.orbitMarker} cx="751" cy="104" r="1.8" />
            </g>
            <g className={styles.orbitInner}>
              <circle className={styles.ringInner} cx="733" cy="104" r="10" />
              <circle className={styles.orbitMarker} cx="733" cy="94" r="1.5" />
            </g>
            <circle className={styles.pupil} cx="733" cy="104" r="3" />
          </g>
        </g>
      </svg>

      <div className={styles.content} aria-hidden="true">{children}</div>
      <div className={styles.caption} aria-hidden="true">
        <span>{label}</span>
        <small>{detail}</small>
      </div>
      <span className={styles.srOnly}>{label}. {detail}.</span>
    </section>
  );
}
