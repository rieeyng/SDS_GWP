import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { venueOptions } from "@/lib/queries";
import { Card, PageHeader } from "@/components/ui";
import { EventForm } from "../event-form";

export const metadata = { title: "Record a past event" };

export default async function NewEventPage() {
  await requireUser(["admin", "organizer"]);
  const [opts, s] = await Promise.all([venueOptions(), getSettings()]);
  return (
    <>
      <Link href="/events" className="text-sm text-muted hover:text-text">← Events</Link>
      <PageHeader
        title="Record a past event"
        description="Add an event that already happened. You can add its costs, team feedback and reasons for the choice on the next page."
      />
      <Card>
        <EventForm venueOptions={opts} excludeDefault={s.excludeVisitedByDefault} canEdit />
      </Card>
    </>
  );
}
