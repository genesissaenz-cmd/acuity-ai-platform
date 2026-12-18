import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { check, links, type Entry, type Values } from "./operations-model.ts";
const departments = [
  "Administrative",
  "Teacher & Staff",
  "Student",
  "Operational",
  "Marketing",
  "Parent",
  "Stakeholder",
  "Executive",
  "Investors",
  "Community Partners",
];
const templates: Values = {
  "Marketing asset": "Brief\nDraft\nReview\nApproval\nPublication",
  Registration: "Inquiry\nFollow-up\nSession or next step\nDisposition",
  "Post-enrollment support":
    "Receive request\nRoute support\nConfirm resolution",
  "Records routing":
    "Receive reference\nRoute to records officer\nConfirm handoff",
  "Course / video":
    "Scope course, unit or standard\nProduce deliverable\nReview\nRelease",
};
export function operations(path: string) {
  const db = new DatabaseSync(path);
  db.exec(
    "CREATE TABLE IF NOT EXISTS operation_versions(tenant TEXT,id TEXT,version INTEGER,body TEXT,PRIMARY KEY(tenant,id,version))",
  );
  function run(
    identity: { tenant: string; user: string; role: string },
    members: string[],
    input?: any,
  ) {
    const { tenant, user: actor } = identity,
      admin = identity.role === "admin",
      time = new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      const history: Entry[] = db
        .prepare(
          "SELECT body FROM operation_versions WHERE tenant=? ORDER BY rowid",
        )
        .all(tenant)
        .map((r) => JSON.parse(String(r.body)));
      const current = new Map(history.map((e) => [e.id, e]));
      const active = () => [...current.values()].filter((e) => !e.archived);
      function put(
        kind: string,
        v: Values,
        old?: Entry,
        archived = false,
        evidence = old?.evidence,
      ) {
        const entry = {
          kind,
          v,
          id: old?.id ?? randomUUID(),
          actor,
          time,
          version: (old?.version ?? 0) + 1,
          archived,
          evidence,
        };
        db.prepare("INSERT INTO operation_versions VALUES(?,?,?,?)").run(
          tenant,
          entry.id,
          entry.version,
          JSON.stringify(entry),
        );
        current.set(entry.id, entry);
        history.push(entry);
        return entry;
      }
      if (!history.length && admin) {
        departments.forEach((name, i) =>
          put("Department", {
            name,
            functions: String([10, 10, 11, 18, 12, 10, 11][i] ?? ""),
            positions: String([4, 4, 3, 12, 3, 2, 2][i] ?? ""),
            provisional: "Yes",
          }),
        );
        for (const [name, steps] of Object.entries(templates))
          put("Template", { name, steps });
      }
      const assigned = (e: Entry) =>
        [e.v.owner, ...(e.v.collaborators || "").split(",")].includes(actor);
      function save(kind: string, v: Values, old?: Entry, evidence?: unknown) {
        check(kind, v);
        if (kind === "Workflow" && old && v.template !== old.v.template)
          throw Error("Start a new workflow to change templates");
        if (
          old?.kind === "Referral" &&
          old.v.agreement !== v.agreement &&
          active().some(
            (e) => e.v.referral === old.id && e.kind === "Enrollment",
          )
        )
          throw Error("This referral already has attributed enrollments");
        if (kind === "Response" && old) throw Error("Responses are immutable");
        for (const [key, value] of Object.entries(v))
          if (value) {
            if (
              (links[key] || ["owner", "reviewer"].includes(key)) &&
              key !== "affiliations" &&
              value.includes(",")
            )
              throw Error("Choose one " + key);
            for (const part of value.split(",")) {
              if (
                admin &&
                ["owner", "reviewer", "collaborators"].includes(key) &&
                !members.includes(part)
              )
                throw Error("Select active members");
              if (
                links[key] &&
                !active().some((e) => e.kind === links[key] && e.id === part)
              )
                throw Error(
                  "Unknown or archived " + key + " — use active record IDs",
                );
            }
          }
        const get = (id: string) => current.get(id)!.v;
        if (
          v.person &&
          v.organization &&
          ![
            get(v.person).organization,
            ...(get(v.person).affiliations || "").split(","),
          ].includes(v.organization)
        )
          throw Error("Person belongs to another organization");
        if (
          kind === "Response" &&
          (get(v.survey).visibility !== "Published" ||
            active().some(
              (e) =>
                e.kind === kind && e.actor === actor && e.v.survey === v.survey,
            ))
        )
          throw Error("Survey closed or already answered");
        if (kind === "Enrollment") {
          if (old && v.referral === old.v.referral && old.evidence) {
            const terms = old.evidence as { rate: string };
            evidence = {
              ...terms,
              estimate: (+terms.rate * +v.verifiedCount).toFixed(2),
            };
          }
          const agreement = current.get(get(v.referral).agreement);
          if (!agreement || agreement.archived)
            throw Error("Agreement unavailable");
          const a = agreement.v;
          if (
            a.state !== "Active" ||
            v.date < get(v.referral).date ||
            (a.start && v.date < a.start) ||
            (a.end && v.date > a.end)
          )
            throw Error("Check active agreement and attribution dates");
          evidence ??= {
            rate: a.perEnrollment,
            estimate: (+a.perEnrollment * +v.verifiedCount).toFixed(2),
            agreement: a.name,
            code: a.code,
          };
        }
        if (kind === "Cost")
          evidence = { total: (+v.gas * (1 + +v.markup / 100)).toFixed(2) };
        const norm = (x: string) => x?.trim().toLowerCase();
        for (const e of active().filter(
          (e) => e.kind === kind && e.id !== old?.id,
        )) {
          if (kind === "Agreement" && norm(e.v.code) === norm(v.code))
            throw Error("Duplicate code");
          if (
            [
              "Organization",
              "Person",
              "Department",
              "Position",
              "Function",
              "Audience",
            ].includes(kind) &&
            ((norm(e.v.name) === norm(v.name) &&
              (!["Position", "Function", "Audience"].includes(kind) ||
                e.v.department === v.department)) ||
              (v.email && norm(e.v.email) === norm(v.email)) ||
              (v.website && norm(e.v.website) === norm(v.website))) &&
            !input.distinct
          )
            throw Error(
              "Possible duplicate — " +
                e.v.name +
                ". Edit the existing entry or confirm distinct.",
            );
        }
        const entry = put(kind, v, old, false, evidence);
        if (kind === "Workflow" && !old) {
          const { template, name, ...common } = v;
          for (const step of get(template).steps.split("\n"))
            save("Task", {
              ...common,
              name: name + " · " + step,
              status: "Open",
              priority: "Normal",
              workflow: entry.id,
            });
        }
      }
      if (input) {
        const old = current.get(input.id);
        if (
          !admin &&
          input.id &&
          (!old || old.kind !== "Task" || !assigned(old))
        )
          throw Error("Access denied");
        if (input.id && (!old || old.version !== input.version))
          throw Error("Reload stale record");
        if (!admin) {
          if (
            old?.kind === "Task" &&
            assigned(old) &&
            !old.archived &&
            !input.archive
          ) {
            if (
              !["Open", "In progress", "Completed", "Cancelled"].includes(
                input.v.status,
              )
            )
              throw Error("Invalid status");
            put("Task", { ...old.v, status: input.v.status }, old);
          } else if (input.kind === "Response" && !input.id && !input.rows)
            save("Response", input.v);
          else throw Error("Access denied");
        } else if (input.site) {
          const owner = createHash("sha256")
            .update(JSON.stringify([tenant, actor]))
            .digest("hex");
          const row = db
            .prepare(
              "SELECT body FROM drafts WHERE owner=? AND site=? AND version=?",
            )
            .get(owner, input.site, input.version);
          if (!row) throw Error("Draft unavailable");
          const d = JSON.parse(String(row.body));
          let organization = "";
          for (const r of d.records) {
            const v: Values = Object.fromEntries(
              r.fields
                .filter(
                  (f: any) =>
                    f.value &&
                    (r.kind === "organization" || f.key !== "address"),
                )
                .map((f: any) => [f.key, f.value]),
            );
            if (!v.name)
              throw Error("Review or exclude unnamed entries before promotion");
            v.source = d.url;
            if (r.kind === "organization") v.website = d.url;
            else if (!organization)
              throw Error("Review organization name first");
            else v.organization = organization;
            save(organization ? "Person" : "Organization", v, undefined, {
              site: d.site,
              version: d.version,
              fields: r.fields,
              pages: d.pages.map((p: any) => [p.url, p.retrievedAt]),
              shared: d.sharedContacts,
            });
            organization ||= history.at(-1)!.id;
          }
          if (!organization) throw Error("Review name first");
        } else if (old && input.archive !== undefined) {
          if (typeof input.archive !== "boolean")
            throw Error("Invalid archive choice");
          if (!input.archive && old.kind !== "Response")
            save(old.kind, old.v, old);
          else put(old.kind, old.v, old, input.archive);
        } else if (input.rows) {
          if (
            !Array.isArray(input.rows) ||
            input.rows.length > 100 ||
            input.distinct
          )
            throw Error("Check batch size");
          for (const v of input.rows) {
            if (v.department) {
              const matches = active().filter(
                (e) => e.kind === "Department" && e.v.name === v.department,
              );
              if (matches.length === 1) v.department = matches[0].id;
            }
            save(input.kind, v);
          }
        } else save(old?.kind ?? input.kind, input.v, old);
      }
      const visible = admin
        ? history
        : active().filter(
            (e) =>
              (e.kind === "Task" && assigned(e)) ||
              (e.kind === "Survey" && e.v.visibility === "Published") ||
              (e.kind === "Response" && e.actor === actor),
          );
      db.exec(input?.preview ? "ROLLBACK" : "COMMIT");
      return { history: visible, admin, actor, members: admin ? members : [] };
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return { run, close: () => db.close() };
}
