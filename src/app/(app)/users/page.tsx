import { asc } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { updateUser } from "@/app/actions/users";
import { Badge, Card, PageHeader } from "@/components/ui";
import { InviteForm, ResetPasswordForm } from "./forms";

export const metadata = { title: "Users" };

export default async function UsersPage() {
  const me = await requireUser(["admin"]);
  const db = await getDb();
  const list = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, active: users.active })
    .from(users)
    .orderBy(asc(users.name));

  return (
    <>
      <PageHeader
        title="Users"
        description="Admins manage everything. Organizers plan events and change settings. Viewers can look but not change. Team members voting in polls don't need an account."
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={`People with access (${list.length})`} className="lg:col-span-2">
          <ul className="divide-y divide-border">
            {list.map((u) => (
              <li key={u.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">
                      {u.name} {u.id === me.id && <span className="text-xs text-muted">(you)</span>}
                    </div>
                    <div className="text-sm text-muted">{u.email}</div>
                  </div>
                  {!u.active && <Badge tone="bad">Deactivated</Badge>}
                </div>
                <form action={updateUser} className="mt-2 flex flex-wrap items-center gap-3">
                  <input type="hidden" name="id" value={u.id} />
                  <label className="sr-only" htmlFor={`role-${u.id}`}>Role</label>
                  <select id={`role-${u.id}`} name="role" defaultValue={u.role} className="input w-auto py-1.5" disabled={u.id === me.id}>
                    <option value="admin">Admin</option>
                    <option value="organizer">Organizer</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="active" defaultChecked={u.active} disabled={u.id === me.id} /> Active
                  </label>
                  {u.id !== me.id && <button className="btn-secondary py-1.5">Save</button>}
                </form>
                {u.id !== me.id && <ResetPasswordForm id={u.id} />}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Add a person">
          <InviteForm />
        </Card>
      </div>
    </>
  );
}
