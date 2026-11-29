import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";
import { VenueForm } from "../venue-form";

export const metadata = { title: "Add venue" };

export default async function NewVenuePage() {
  await requireUser(["admin", "organizer"]);
  return (
    <>
      <Link href="/venues" className="text-sm text-muted hover:text-text">← Venues</Link>
      <PageHeader title="Add a venue" description="Only enter what you know. Leave anything unknown empty; it will show as “Ask supplier”." />
      <Card>
        <VenueForm canEdit />
      </Card>
    </>
  );
}
