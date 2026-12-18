import type { SiteResult } from "./routes.ts";

export const keys = ["name", "role", "email", "phone", "address"] as const;
export type Decision = "accept" | "unresolved" | "reject" | "edit";
export type Changes = Record<string, { decision: Decision; value?: string }>;

export function pendingPages(r: SiteResult) {
  const checked = new Set(r.pages.map((p) => p.url));
  return [...new Set(r.pages.flatMap((p) => p.links))].filter(
    (u) => !checked.has(u) && new URL(u).origin === new URL(r.url).origin,
  );
}

export function review(r: SiteResult, changes: Changes = {}) {
  const blocks = r.blocks ?? [];
  const unavailable =
    !r.pages.length ||
    r.pages.some((p) => !["captured", "duplicate content"].includes(p.status));
  const complete =
    !unavailable &&
    r.pages.filter((p) => p.status === "captured").length >= 2 &&
    !pendingPages(r).length &&
    !r.pages.some(
      (p) =>
        p.extractionLimited ||
        p.unresolvedStructuredContacts?.length ||
        p.contactButtons?.some((b) => !b.targets.length),
    ) &&
    !!r.coverage &&
    !r.coverage.modelFailures &&
    !r.coverage.unmatchedStaffBlockIds.length &&
    !r.coverage.reviewReasons.some((x) => /interrupted/i.test(x));
  const groups = new Map<string, SiteResult["validated"]>([
    ["organization", []],
  ]);
  for (const v of r.validated) {
    const name = v.fields.name?.value;
    if (v.kind === "person" && !name) continue;
    const id = v.kind === "person" ? v.blockId : "organization";
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(v);
  }
  return [...groups].map(([id, rows]) => {
    const fields = keys
      .filter((k) => id !== "organization" || k !== "role")
      .map((key) => {
        const candidates = rows.map((row) => ({
          blockId: row.blockId,
          ...row.fields[key]!,
        }));
        if (id === "organization" && key === "name") {
          for (const b of blocks) {
            if (!b.organization) continue;
            const name = b.text.match(
              /^(.{3,120}?)\s+\d{1,6}\s+[^|]+, [A-Z]{2},? \d{5}/,
            )?.[1];
            if (
              name &&
              r.pages.some((p) => p.url === b.url && p.title?.includes(name))
            )
              candidates.push({
                blockId: b.id,
                value: name,
                status: "supported",
              });
          }
        }
        const values = [
          ...new Set(
            candidates
              .filter((c) => c.status === "supported" && c.value)
              .map((c) => c.value),
          ),
        ];
        const shared =
          r.sharedContacts?.filter(
            (g) => key === "email" && g.entries.some((e) => e.blockId === id),
          ) ?? [];
        const conflict =
          values.length > 1 ||
          shared.length > 0 ||
          candidates.some((c) =>
            ["ambiguous", "needs review", "shared"].includes(c.status),
          );
        const proposal = conflict ? "" : (values[0] ?? "");
        const evidence = blocks.filter((b) =>
          candidates.some(
            (c) =>
              c.blockId === b.id &&
              (id !== "organization" || c.value || c.status !== "missing"),
          ),
        );
        const weak =
          conflict ||
          !!r.coverage?.modelFailures ||
          !!r.pages.some((p) => p.extractionLimited) ||
          (key === "email" &&
            r.pages.some(
              (p) =>
                p.unresolvedStructuredContacts?.length ||
                p.contactButtons?.some((b) => !b.targets.length),
            )) ||
          evidence.some((b) =>
            key === "email"
              ? b.emails.length
              : key === "phone"
                ? b.phoneTargets?.length
                : key === "role"
                  ? b.roleLines?.length
                  : false,
          );
        const present = blocks.some((b) =>
          key === "email"
            ? b.emails.length
            : key === "phone"
              ? b.phoneTargets?.length || /\d{3}[ .-]\d{4}/.test(b.text)
              : key === "address"
                ? /\d{5}/.test(b.text)
                : true,
        );
        const status = proposal
          ? "Found"
          : weak
            ? "Needs review"
            : unavailable
              ? "Page unavailable"
              : complete && !present
                ? "Not published on reviewed site pages"
                : "Not found on pages checked";
        const change = changes[id + "." + key];
        const decision =
          change?.decision === "accept" && !proposal
            ? "unresolved"
            : (change?.decision ?? (proposal ? "accept" : "unresolved"));
        const edited = decision === "edit" ? change?.value?.trim() : "";
        return {
          key,
          proposal,
          sourceStatus: status,
          decision,
          value: decision === "accept" ? proposal : edited || "",
          status:
            decision === "reject"
              ? "Rejected"
              : decision === "edit" || (change && decision === "unresolved")
                ? "Needs review"
                : status,
          evidence,
          shared,
          candidates,
        };
      });
    return {
      id,
      kind: id === "organization" ? "organization" : "person",
      fields,
      excluded: changes[id]?.decision === "reject",
    };
  });
}
