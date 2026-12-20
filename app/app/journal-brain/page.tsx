import type { Metadata } from "next";

import ReportsPage from "../reports/page";

export const revalidate = 30;
export const metadata: Metadata = { title: "Journal Brain" };

export default function JournalBrainCompatibilityPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string }>;
}) {
  return <ReportsPage embedded searchParams={searchParams} />;
}
