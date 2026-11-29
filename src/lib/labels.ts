export const EVENT_STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  researching: "Researching",
  shortlisting: "Shortlisting",
  contacting: "Contacting suppliers",
  comparing: "Comparing quotes",
  polling: "Team poll",
  selecting: "Selecting",
  booking_pending: "Booking pending",
  confirmed: "Confirmed",
  completed: "Completed",
  archived: "Archived",
  cancelled: "Cancelled",
};

export const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  organizer: "Organizer",
  viewer: "Viewer",
};

/** The event workspace's progress steps, and the build phase that delivers each. */
export const EVENT_STEPS = [
  { key: "requirements", label: "Requirements", phase: "Phase 2" },
  { key: "research", label: "Research", phase: "Phase 3" },
  { key: "shortlist", label: "Shortlist", phase: "Phase 2" },
  { key: "inquiries", label: "Inquiries", phase: "Phase 4" },
  { key: "quotes", label: "Quotes", phase: "Phase 4" },
  { key: "poll", label: "Poll", phase: "Phase 5" },
  { key: "booking", label: "Booking", phase: "Phase 6" },
  { key: "wrapup", label: "Wrap-up", phase: "Phase 6" },
] as const;

/** Which step an event is on, from its status. */
export function currentStepIndex(status: string) {
  const map: Record<string, number> = {
    draft: 0,
    researching: 1,
    shortlisting: 2,
    contacting: 3,
    comparing: 4,
    polling: 5,
    selecting: 5,
    booking_pending: 6,
    confirmed: 7,
    completed: 8,
    archived: 8,
    cancelled: -1,
  };
  return map[status] ?? 0;
}
