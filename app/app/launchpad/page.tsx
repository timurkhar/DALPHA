import type { Metadata } from "next";

import { LaunchpadPreview } from "./launchpad-preview";

export const metadata: Metadata = { title: "DALPHA Launchpad" };

export default function LaunchpadPage() {
  return <LaunchpadPreview />;
}
