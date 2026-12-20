import type { Metadata } from "next";

import { ResearchStream } from "@/components/research-stream";

export const revalidate = 15;
export const metadata: Metadata = { title: "Alpha Threads" };

export default async function AlphaThreadsPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string; view?: string; asOf?: string }>;
}) {
  const query = await searchParams;
  return <ResearchStream view={query?.view === "journal" ? "journal" : "threads"} page={query?.page} asOf={query?.asOf} />;
}
