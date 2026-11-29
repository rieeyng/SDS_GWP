import { redirect } from "next/navigation";
import { countUsers } from "@/lib/auth";
import { SetupForm } from "./setup-form";

export const metadata = { title: "First-time setup" };

export default async function SetupPage() {
  if ((await countUsers()) > 0) redirect("/login");
  return (
    <>
      <p className="mb-4 text-center text-sm text-muted">
        Create the first Admin account. You&apos;ll need the setup code you added in Netlify.
      </p>
      <SetupForm />
    </>
  );
}
