import { requireUser } from "@/lib/auth";
import { ComingInPhase, PageHeader } from "@/components/ui";

export const metadata = { title: "Polls" };

export default async function PollsPage() {
  await requireUser();
  return (
    <>
      <PageHeader title="Team polls" description="Let the team vote on the shortlist through a link in the group chat." />
      <ComingInPhase
        phase="Phase 5"
        title="Shareable team poll"
        points={[
          "Mobile-friendly voting page, no account needed",
          "Single-choice or ranked-choice voting with a deadline",
          "Live results and the most preferred option",
          "Export or share the results",
        ]}
      />
    </>
  );
}
