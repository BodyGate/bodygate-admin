import { BGPageShell } from "@/components/bodygate-ui";
import ProgramPrintView from "@/app/components/training/ProgramPrintView";

export default async function TrainingProgramPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <BGPageShell>
      <ProgramPrintView programId={id} />
    </BGPageShell>
  );
}
