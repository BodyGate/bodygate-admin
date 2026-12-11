import { BGPageShell } from "@/components/bodygate-ui";
import TrainingPremiumClient from "@/app/components/training/TrainingPremiumClient";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

// ?owner=<id> mostra solo lo storico delle schede di un cliente (iscritto o PT).
export default async function TrainingProgramsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = await searchParams;
  return <BGPageShell><TrainingPremiumClient view="programs" ownerId={first(query.owner)} /></BGPageShell>;
}
