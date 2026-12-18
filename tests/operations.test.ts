import test from "node:test";
import assert from "node:assert/strict";
import { operations } from "../server/operations.ts";
import { parseCSV } from "../server/operations-model.ts";
const admin = { tenant: "demo", user: "a", role: "admin" },
  staff = { ...admin, user: "s", role: "marketer" };
test("tenant separation, scoped work, version history and published survey", () => {
  const db = operations(":memory:"),
    run = (input?: object, id = admin) => db.run(id, ["a", "s"], input).history;
  const task = run({
    kind: "Task",
    v: { name: "Example", priority: "High", owner: "s", status: "Open" },
  }).at(-1)!;
  assert.equal(run(undefined, staff).length, 1);
  assert.equal(run(undefined, { ...staff, tenant: "other" }).length, 0);
  assert.throws(() =>
    run({ kind: "Organization", v: { name: "Example" } }, staff),
  );
  const change = {
    id: task.id,
    version: 1,
    v: { owner: "a", status: "Completed" },
  };
  assert.equal(run(change, staff)[0].v.owner, "s");
  assert.throws(() => run(change, staff));
  const survey = run({
    kind: "Survey",
    v: { name: "Example", visibility: "Published" },
  }).at(-1)!;
  const answer = { kind: "Response", v: { survey: survey.id, rating: "5" } };
  run(answer, staff);
  assert.throws(() => run(answer, staff));
  db.close();
});
test("CSV preview rollback, duplicate conflict and workflow task generation", () => {
  const db = operations(":memory:"),
    run = (input?: object) => db.run(admin, ["a"], input).history;
  const rows = parseCSV(
    "Department",
    'name,functions,positions,provisional\n"Demo, West",2,1,Yes',
  );
  assert.throws(() =>
    parseCSV(
      "Department",
      "name,functions,positions,provisional\nDemo,-2,1,Yes",
    ),
  );
  const n = run().length;
  run({ kind: "Department", rows, preview: true });
  assert.equal(run().length, n);
  assert.throws(() => run({ kind: "Department", rows: [...rows, ...rows] }));
  assert.equal(run().length, n);
  const template = run().find((e) => e.kind === "Template")!;
  assert.equal(
    run({
      kind: "Workflow",
      v: {
        template: template.id,
        name: "Example",
        owner: "a",
        due: "2027-01-01",
      },
    }).filter((e) => e.kind === "Task").length,
    5,
  );
  db.close();
});
test("attribution captures fee terms independently of cost markup", () => {
  const db = operations(":memory:"),
    add = (kind: string, v: Record<string, string>) =>
      db.run(admin, ["a"], { kind, v }).history.at(-1)!;
  const organization = add("Organization", { name: "Example" }).id;
  const agreement = add("Agreement", {
    name: "Demo",
    code: "A",
    organization,
    owner: "a",
    state: "Active",
    perEnrollment: "25",
  }).id;
  const referral = add("Referral", {
    name: "Example",
    agreement,
    channel: "Web",
    date: "2026-01-02",
    stage: "Received",
  }).id;
  assert.throws(() =>
    add("Enrollment", { referral, date: "2026-01-01", verifiedCount: "3" }),
  );
  assert.equal(
    (
      add("Enrollment", { referral, date: "2026-01-03", verifiedCount: "3" })
        .evidence as any
    ).estimate,
    "75.00",
  );
  assert.equal(
    (
      add("Cost", {
        name: "Sample",
        date: "2026-01-03",
        gas: "10",
        markup: "8",
      }).evidence as any
    ).total,
    "10.80",
  );
  db.close();
});
