import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { countUsers, getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { ROLE_LABEL } from "@/lib/labels";
import { logout } from "@/app/actions/auth";
import { SideNav, BottomNav } from "@/components/nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui";

// Every page here shows live company data for the logged-in user.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  if (!user) redirect((await countUsers()) === 0 ? "/setup" : "/login");
  const settings = await getSettings();

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-border bg-surface px-3 py-4 lg:flex">
        <Link href="/" className="mb-6 block px-3">
          <div className="text-xs font-semibold tracking-wider text-accent uppercase">{settings.companyName}</div>
          <div className="text-base font-semibold">AWP Event Planner</div>
        </Link>
        <SideNav isAdmin={user.role === "admin"} />
        <div className="mt-auto border-t border-border px-3 pt-4">
          <div className="text-sm font-medium">{user.name}</div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
            <Badge tone="accent">{ROLE_LABEL[user.role]}</Badge>
          </div>
          <div className="mt-3 flex items-center gap-1">
            <ThemeToggle />
            <form action={logout}>
              <button className="btn-ghost px-2" title="Log out">
                <LogOut size={18} aria-hidden /> <span className="text-sm">Log out</span>
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-surface/95 px-4 py-3 backdrop-blur lg:hidden">
          <Link href="/" className="leading-tight">
            <div className="text-[10px] font-semibold tracking-wider text-accent uppercase">{settings.companyName}</div>
            <div className="text-sm font-semibold">AWP Event Planner</div>
          </Link>
          <ThemeToggle />
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:px-10 lg:py-10 lg:pb-10">{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}
