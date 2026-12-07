export function WorkspaceCalibrationRail({ label }: { label: string }) {
  return (
    <div aria-hidden="true" className="workspace-calibration-rail">
      <span>{label}</span>
      <span className="workspace-calibration-bars">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}
