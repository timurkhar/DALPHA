import { ResearchStream } from "@/components/research-stream";

export const revalidate = 30;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string; asOf?: string }>;
  journalRoute?: string;
  embedded?: boolean;
}) {
  const query = await searchParams;
  return <ResearchStream view="journal" page={query?.page} asOf={query?.asOf} />;
}
