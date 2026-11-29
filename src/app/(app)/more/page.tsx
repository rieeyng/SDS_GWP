import Link from "next/link";
import { ChevronRight, LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { logout } from "@/app/actions/auth";
import { NAV_ITEMS } from "@/components/nav-items";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "More" };

export default async function MorePage() {
  const user = await requireUser();
  const items = NAV_ITEMS.filter((i) => !i.adminOnly || user.role === "admin");
  return (
    <>
      <PageHeader title="More" description={`Signed in as ${user.name}`} />
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {items.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
              <Icon size={18} className="text-muted" aria-hidden />
              <span className="flex-1">{label}</span>
              <ChevronRight size={16} className="text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <form action={logout} className="mt-4">
        <button className="btn-secondary w-full"><LogOut size={16} aria-hidden /> Log out</button>
      </form>
    </>
  );
}
