import { canEdit, requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { recentAudit } from "@/lib/queries";
import { Card, PageHeader } from "@/components/ui";
import { SettingsForm } from "./settings-form";
import { autoResearchConfig } from "@/lib/anthropic";
import { TestConnectionButton } from "./test-connection";
import { Badge } from "@/components/ui";

export const metadata = { title: "Settings" };

const ACTION_LABEL: Record<string, string> = {
  login: "Logged in",
  logout: "Logged out",
  login_failed: "Failed login attempt",
  first_admin_created: "Created the first Admin account",
  settings_updated: "Changed settings",
  user_invited: "Added a user",
  user_updated: "Changed a user's role or access",
  password_reset: "Reset a password",
  venue_created: "Added a venue",
  venue_updated: "Edited a venue",
  venue_excluded: "Excluded a venue from recommendations",
  venue_allowed: "Allowed a venue in recommendations",
  event_created: "Recorded an event",
  event_updated: "Edited an event",
  events_imported: "Imported past events",
  expense_added: "Added a cost",
  expense_removed: "Removed a cost",
  feedback_added: "Added feedback",
  feedback_removed: "Removed feedback",
  decision_recorded: "Recorded a decision",
  decision_removed: "Removed a decision",
  event_planned: "Started planning an event",
  requirements_updated: "Changed event requirements",
  options_added: "Added options to a comparison",
  option_updated: "Edited an option's details",
  option_shortlisted: "Shortlisted an option",
  option_unshortlisted: "Removed an option from the shortlist",
  option_rejected: "Rejected an option",
  option_restored: "Restored a rejected option",
  option_removed: "Removed an option",
  event_cancelled: "Cancelled an event",
  priorities_updated: "Changed an event's priorities",
  taste_liked: "Marked a suggestion “More like this”",
  taste_disliked: "Marked a suggestion “Not for us”",
  taste_removed: "Removed a like/dislike",
  more_like_requested: "Asked for more like an option",
  taste_notes_updated: "Updated what we're looking for",
  auto_research_run: "Ran automatic research",
  integration_tested: "Tested the Claude API connection",
};

export default async function SettingsPage() {
  const user = await requireUser();
  const ai = autoResearchConfig();
  const [s, audit] = await Promise.all([getSettings(), user.role === "admin" ? recentAudit(25) : Promise.resolve([])]);
  return (
    <>
      <PageHeader
        title="Settings"
        description="Company defaults used for every new event. Each event can still override them."
      />
      <SettingsForm s={s} canEdit={canEdit(user)} />
      <Card title="Integrations" className="mt-8">
        <ul className="space-y-3 text-sm">
          <li className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="font-medium">Automatic research (Claude API with web search)</span>
              <span className="block text-muted">
                {ai.configured ? `Model: ${ai.model}. The key is stored only in Netlify's environment variables.` : "Add ANTHROPIC_API_KEY in Netlify → Environment variables, then redeploy."}
              </span>
              {ai.configured && (
                <span className="mt-1 block text-xs text-muted">
                  Key in use: <code>{ai.fingerprint}</code>
                  {!ai.looksValid && <span className="text-bad"> — Claude API keys start with “sk-ant-”. Check the value in Netlify.</span>}
                </span>
              )}
              {ai.configured && user.role === "admin" && <span className="mt-2 block"><TestConnectionButton /></span>}
            </span>
            {ai.configured ? <Badge tone={ai.looksValid ? "good" : "warn"}>{ai.looksValid ? "Key added" : "Check key"}</Badge> : <Badge>Not connected</Badge>}
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="font-medium">Knox email sending</span>
              <span className="block text-muted">Planned for later; email drafts are copied into Knox for now.</span>
            </span>
            <Badge>Not connected</Badge>
          </li>
        </ul>
      </Card>
      {user.role === "admin" && (
        <Card title="Audit log (latest 25)" className="mt-8">
          {audit.length === 0 ? (
            <p className="text-sm text-muted">Nothing recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {audit.map((a) => (
                <li key={a.id} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:justify-between">
                  <span>
                    <span className="font-medium">{a.userName ?? "Unknown user"}</span> · {ACTION_LABEL[a.action] ?? a.action}
                    {a.action === "settings_updated" && a.details ? (
                      <span className="text-muted"> ({Object.keys(a.details).join(", ")})</span>
                    ) : null}
                  </span>
                  <time className="text-xs text-muted" dateTime={a.createdAt.toISOString()}>
                    {a.createdAt.toLocaleString("en-GB", { timeZone: "Asia/Dubai", dateStyle: "medium", timeStyle: "short" })}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
