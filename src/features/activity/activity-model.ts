import type { WorkItem } from "./activity-types";

export function workTitle(work: WorkItem) {
  if (work.displayTitle) return work.displayTitle;
  if (work.title.length <= 85) return work.title;
  const name = work.id
    .replace(/^work-/, "")
    .replace(/-\d{4}-\d{2}-\d{2}$/, "")
    .replace(/-[a-f0-9]{8}$/, "")
    .replaceAll("-", " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}
export const earlierContext = (work: WorkItem) =>
  work.reason.startsWith("Company context changed");
export function attentionReasons(work: WorkItem) {
  return [
    ...(work.attention ? [work.attention] : []),
    ...(work.state === "blocked" && !earlierContext(work) ? [work.reason] : []),
    ...(work.state === "needs-check" ? ["Review the saved output."] : []),
    ...(work.draft?.status === "draft" &&
    work.draft.summary.trim() &&
    work.draft.body.trim()
      ? [`Review proposed process: ${work.draft.title}.`]
      : []),
  ];
}
export function activityGroups(work: WorkItem[], query = "", filter = "all") {
  const search = query.trim().toLowerCase();
  return work
    .filter((w) => !w.parentId)
    .map((root) => {
      const members = [root, ...work.filter((w) => w.parentId === root.id)];
      const updated = members.reduce(
        (time, w) => (w.updated > time ? w.updated : time),
        root.updated,
      );
      return {
        root,
        members,
        updated,
        actions: members.flatMap((w) =>
          attentionReasons(w).map((reason) => ({ work: w, reason })),
        ),
      };
    })
    .filter(
      ({ members }) =>
        members.some((w) =>
          `${workTitle(w)} ${w.title} ${w.summary ?? ""} ${w.id} ${w.process ?? ""} ${w.events.map((e) => e.summary).join(" ")}`
            .toLowerCase()
            .includes(search),
        ) &&
        (filter === "all" ||
          members.some((w) =>
            filter === "earlier"
              ? earlierContext(w)
              : !earlierContext(w) && w.state === filter,
          )),
    )
    .sort(
      (a, b) =>
        b.updated.localeCompare(a.updated) ||
        a.root.id.localeCompare(b.root.id),
    );
}
