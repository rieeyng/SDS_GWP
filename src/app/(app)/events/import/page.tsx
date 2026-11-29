import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { Importer } from "./importer";

export const metadata = { title: "Import past events" };

export default async function ImportPage() {
  await requireUser(["admin", "organizer"]);
  return (
    <>
      <Link href="/events" className="text-sm text-muted hover:text-text">← Events</Link>
      <PageHeader
        title="Import past events from Excel"
        description="Bring older quarterly events into company memory in one go. Their venues are excluded from future recommendations unless you mark them “No”."
      />
      <Importer />
    </>
  );
}
