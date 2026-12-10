import { BGPageShell } from "@/components/bodygate-ui";
import TrainingPremiumClient from "@/app/components/training/TrainingPremiumClient";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function TrainingProgramPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const query = await searchParams;
  return (
    <BGPageShell>
      <TrainingPremiumClient
        view="builder"
        programId={id}
        customerId={first(query.customer)}
        customerName={first(query.name)?.slice(0, 80)}
        ptClientId={first(query.pt)}
        fromId={first(query.from)}
        openShare={first(query.share) === "1"}
      />
    </BGPageShell>
  );
}
