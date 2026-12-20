import { BookOpenTextIcon, TrendUpIcon } from "@phosphor-icons/react/ssr";

import { SurfaceModeTabLink, SurfaceModeTabs } from "@/components/surface-mode-tabs";

export function ResearchTabs({ active, className }: { active: "threads" | "journal"; className?: string }) {
  return (
    <SurfaceModeTabs ariaLabel="Research views" className={className}>
      <SurfaceModeTabLink
        active={active === "threads"}
        href="/alpha-threads"
        icon={<TrendUpIcon aria-hidden="true" size={17} weight="light" />}
        label="Threads"
        note="Stories around a coin"
      />
      <SurfaceModeTabLink
        active={active === "journal"}
        href="/alpha-threads?view=journal"
        icon={<BookOpenTextIcon aria-hidden="true" size={17} weight="light" />}
        label="Journal Brain"
        note="Analysis timeline"
      />
    </SurfaceModeTabs>
  );
}
