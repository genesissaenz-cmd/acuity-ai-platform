export type Values = Record<string, string>;
export type Entry = {
  id: string;
  kind: string;
  v: Values;
  version: number;
  actor: string;
  time: string;
  archived: boolean;
  evidence?: unknown;
};
export const fields: Record<string, string[]> = Object.fromEntries(
  Object.entries({
    Organization:
      "name type audience territory website email phone address relationship owner department notes source",
    Person:
      "name organization affiliations role email phone relationship territory department notes source",
    Outreach:
      "name organization person date outcome territory department notes",
    Task: "name owner collaborators priority status due description project territory department organization person agreement referral workflow reviewer assets deliverable",
    Agreement:
      "name organization owner territory department state start end code link perEnrollment notes",
    Referral: "name agreement channel date stage task",
    Enrollment: "referral date verifiedCount",
    Cost: "name gas markup date territory department",
    Department: "name functions positions provisional",
    Position: "name department provisional",
    Function: "name department provisional",
    Audience: "name department provisional",
    Template: "name steps",
    Workflow:
      "name template owner reviewer due project assets deliverable territory department organization person",
    Survey: "name visibility department territory",
    Response: "survey rating",
  }).map(([k, s]) => [k, s.split(" ")]),
);
export const choices: Record<string, string[]> = {
  priority: ["Normal", "High", "Low"],
  status: ["Open", "In progress", "Completed", "Cancelled"],
  state: ["Proposed", "Active", "Expired", "Closed"],
  stage: ["Received", "Qualified", "Converted", "Closed"],
  outcome: ["Sent", "Response"],
  visibility: ["Draft", "Published", "Closed"],
  rating: ["1", "2", "3", "4", "5"],
  provisional: ["Yes", "No"],
};
export const links: Values = {
  audience: "Audience",
  organization: "Organization",
  affiliations: "Organization",
  person: "Person",
  department: "Department",
  agreement: "Agreement",
  referral: "Referral",
  task: "Task",
  template: "Template",
  workflow: "Workflow",
  survey: "Survey",
};
export const dates = ["date", "due", "start", "end"];
export const numbers = [
  "functions",
  "positions",
  "verifiedCount",
  "gas",
  "markup",
  "perEnrollment",
];
export const required: Values = {
  Person: "organization source",
  Outreach: "organization date outcome",
  Task: "owner priority status",
  Agreement: "organization owner state code perEnrollment",
  Referral: "agreement channel date stage",
  Enrollment: "referral date verifiedCount",
  Cost: "gas markup date",
  Position: "department",
  Function: "department",
  Template: "steps",
  Workflow: "template owner due",
  Survey: "visibility",
  Response: "survey rating",
};
export function check(kind: string, v: Values) {
  if (!Object.hasOwn(fields, kind)) throw Error("Unknown record");
  for (const key of [
    ...(fields[kind].includes("name") ? ["name"] : []),
    ...(required[kind] || "").split(" ").filter(Boolean),
  ])
    if (!v[key]?.trim()) throw Error("Required field — " + key);
  for (const [k, x] of Object.entries(v)) {
    if (!fields[kind].includes(k) || typeof x !== "string" || x.length > 1600)
      throw Error("Invalid field — " + k);
    if (!x) continue;
    if (
      (choices[k] && !choices[k].includes(x)) ||
      (numbers.includes(k) &&
        (!/^\d{1,7}(\.\d{1,2})?$/.test(x) ||
          (["functions", "positions", "verifiedCount"].includes(k) &&
            !Number.isInteger(+x)) ||
          (k === "verifiedCount" && +x < 1))) ||
      (dates.includes(k) &&
        (!/^\d{4}-\d\d-\d\d$/.test(x) ||
          !Number.isFinite(Date.parse(x)) ||
          new Date(x).toISOString().slice(0, 10) !== x)) ||
      (k === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)) ||
      (["website", "link"].includes(k) && !/^https?:\/\/[^\s]+$/i.test(x))
    )
      throw Error("Invalid " + k);
  }
  if (v.end && v.start && v.end < v.start) throw Error("End precedes start");
  if (
    v.steps &&
    (!v.steps.split("\n").every((x) => x.trim()) ||
      v.steps.split("\n").length > 30)
  )
    throw Error("Use 1–30 nonempty steps");
}
export function parseCSV(kind: string, text: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n")) {
      row.push(cell.trim());
      cell = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  if (quoted) throw Error("Unclosed quote");
  if (cell || row.length) rows.push([...row, cell.trim()]);
  if (
    JSON.stringify(rows.shift()) !== JSON.stringify(fields[kind]) ||
    !rows.length
  )
    throw Error("Use template columns and include records");
  return rows.map((r) => {
    if (r.length !== fields[kind].length) throw Error("Column count mismatch");
    const v = Object.fromEntries(r.map((x, i) => [fields[kind][i], x]));
    check(kind, v);
    return v;
  });
}
