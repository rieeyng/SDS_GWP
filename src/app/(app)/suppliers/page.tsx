import { requireUser } from "@/lib/auth";
import { ComingInPhase, PageHeader } from "@/components/ui";

export const metadata = { title: "Suppliers & email" };

export default async function SuppliersPage() {
  await requireUser();
  return (
    <>
      <PageHeader title="Suppliers & email" description="Inquiry drafts, supplier statuses and quotations for the current event." />
      <div className="grid gap-4 lg:grid-cols-2">
        <ComingInPhase
          phase="Phase 4"
          title="Email drafts for Knox"
          points={[
            "Inquiry emails for many suppliers at once, filled with the event details",
            "Booking confirmation drafts from the accepted quote",
            "Edit, then copy subject and body in one click",
            "Reusable templates",
          ]}
        />
        <ComingInPhase
          phase="Phase 4"
          title="Supplier tracker and quotes"
          points={[
            "Status per supplier: Not contacted → Selected",
            "Enter quoted prices, dates, inclusions and terms",
            "Comparison switches from estimates to real quotes",
          ]}
        />
      </div>
    </>
  );
}
