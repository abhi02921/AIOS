import { RunMonitor } from "@/components/runs/run-monitor";

export default async function RunDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <RunMonitor runId={id} />;
}
