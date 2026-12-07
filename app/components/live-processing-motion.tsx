export const LIVE_PROCESSING_MOTION_VARIANTS = [
  "packet",
  "wave",
  "merge",
  "scan",
] as const;

export type LiveProcessingMotionVariant =
  (typeof LIVE_PROCESSING_MOTION_VARIANTS)[number];

export function LiveProcessingMotion({
  className = "live-processing-motion",
  motionPreference = "system",
  variant = "packet",
}: {
  className?: string;
  motionPreference?: "system" | "on";
  variant?: LiveProcessingMotionVariant;
}) {
  return (
    <span
      aria-hidden="true"
      className={className}
      data-motion-preference={motionPreference}
      data-motion-variant={variant}
    >
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
