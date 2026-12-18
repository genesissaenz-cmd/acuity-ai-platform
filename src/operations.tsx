import { useEffect, useState } from "react";
import { api, post, download, message } from "./client.ts";
import {
  fields,
  choices,
  links,
  dates,
  numbers,
  required,
  parseCSV,
  type Entry,
  type Values,
} from "../server/operations-model.ts";
import "./operations.css";
const endpoint = "/api/operations";
const labels: Values = {
  perEnrollment: "Fee per enrollment ($)",
  gas: "Processing cost ($)",
  markup: "Markup (%)",
  verifiedCount: "Verified enrollment count",
  steps: "Steps · one per line",
  channel: "Referral source",
  source: "Source / relationship evidence",
  assets: "Source assets",
  project: "Project / course / unit / standard",
  name: "Name or reference",
  affiliations: "Additional organizations",
  rating: "Rating · 1 low to 5 high",
};
const today = new Date().toLocaleDateString("sv-SE");
type Snapshot = {
  history: Entry[];
  actor: string;
  admin: boolean;
  members: string[];
};
export function Operations() {
  const [data, set] = useState<Snapshot>(),
    [kind, K] = useState("Dashboard"),
    [edit, E] = useState<Entry>(),
    [v, V] = useState<Values>({}),
    [open, O] = useState(false),
    [error, F] = useState(""),
    [q, Q] = useState(""),
    [filters, B] = useState<Values>({}),
    [sort, S] = useState("name"),
    [board, A] = useState(true),
    [rows, R] = useState<Values[]>([]),
    [metric, M] = useState(""),
    [notice, N] = useState("");
  useEffect(() => {
    api<Snapshot>(endpoint)
      .then(set)
      .catch((e) => F(message(e)));
  }, []);
  function go(k: string) {
    K(k);
    O(false);
    E(undefined);
    F("");
    Q("");
    M("");
    B({});
    R([]);
    N("");
  }
  function form(k: string, x: Values = {}, e?: Entry) {
    go(k);
    O(true);
    E(e);
    V(x);
    window.scrollTo(0, 0);
  }
  async function send(body: object) {
    try {
      set(await post<Snapshot>(endpoint, body));
      O(false);
      R([]);
      F("");
      N("Saved locally");
    } catch (e) {
      F(message(e));
    }
  }
  if (!data) return <p role="status">{error || "Loading operations…"}</p>;
  const { history, admin, actor, members } = data;
  const map = new Map(history.map((e) => [e.id, e])),
    all = [...map.values()],
    active = all.filter((e) => !e.archived);
  const of = (k: string) => active.filter((e) => e.kind === k);
  const title = (e: Entry) =>
    e.v.name || e.kind + " · " + (e.v.date || e.actor);
  const ref = (id: string) => map.get(id)?.v || {};
  const context = (e: Entry) => {
    const x = e.v,
      r = ref(x.referral),
      a = ref(x.agreement || r.agreement),
      org = ref(x.organization || a.organization);
    return {
      ...org,
      ...a,
      ...r,
      ...x,
      organization:
        x.organization ||
        a.organization ||
        (e.kind === "Organization" ? e.id : ""),
      department: x.department || a.department || org.department,
      territory: x.territory || a.territory || org.territory,
      date: x.date || e.time.slice(0, 10),
    } as Values;
  };
  const overdue = (e: Entry) =>
    e.kind === "Task" &&
    e.v.due &&
    e.v.due < today &&
    !["Cancelled", "Completed"].includes(e.v.status);
  const match = (e: Entry) => {
    const c = { ...context(e), record: e.id } as Values;
    return (
      Object.entries(filters).every(
        ([k, x]) =>
          !x ||
          (k === "from"
            ? c.date >= x
            : k === "until"
              ? c.date <= x
              : k === "archived"
                ? !!e.archived
                : c[k] === x),
      ) &&
      (!q ||
        Object.values(e.v).join(" ").toLowerCase().includes(q.toLowerCase()))
    );
  };
  const list = (filters.archived ? all : active)
    .filter(match)
    .sort((a, b) => (a.v[sort] || "").localeCompare(b.v[sort] || ""));
  const metrics: Record<string, Entry[]> = {};
  for (const k of [
    "Organization",
    "Person",
    "Outreach",
    "Agreement",
    "Referral",
    "Enrollment",
    "Task",
    "Workflow",
    "Cost",
  ])
    metrics[k] = list.filter((e) => e.kind === k);
  Object.assign(metrics, {
    Researched: metrics.Organization.filter((e) => e.evidence),
    Reviewed: list.filter(
      (e) => ["Organization", "Person"].includes(e.kind) && e.evidence,
    ),
    Responses: metrics.Outreach.filter((e) => e.v.outcome === "Response"),
    Active: metrics.Agreement.filter(
      (e) =>
        e.v.state === "Active" &&
        (!e.v.end || e.v.end >= today) &&
        (!e.v.start || e.v.start <= today),
    ),
    Completed: metrics.Task.filter((e) => e.v.status === "Completed"),
    Overdue: list.filter(overdue),
  });
  const shown = metrics[metric || kind] || list.filter((e) => e.kind === kind);
  function csv(entries: Entry[]) {
    download(
      kind + ".csv",
      [
        fields[kind].join(","),
        ...entries.map((e) =>
          fields[kind]
            .map(
              (k) =>
                '"' +
                (e.v[k] || "").replace(/^[=+@-]/, "'$&").replaceAll('"', '""') +
                '"',
            )
            .join(","),
        ),
      ].join("\n"),
    );
  }
  function card(e: Entry) {
    const { v: x, kind: k } = e,
      related = active.filter((t) =>
        Object.entries(t.v).some(
          ([key, val]) => links[key] && val.split(",").includes(e.id),
        ),
      ),
      tasks = related.filter((t) => t.kind === "Task"),
      answers = related.filter((t) => t.kind === "Response");
    const link = k.toLowerCase(),
      seed = {
        [link]: e.id,
        organization: k === "Organization" ? e.id : x.organization || "",
        territory: x.territory || "",
        department: x.department || "",
      };
    return (
      <article key={e.id}>
        <strong>{title(e)}</strong> {overdue(e) && <mark>Overdue</mark>}
        <p>
          {[
            x.role,
            x.owner,
            x.status,
            x.due,
            x.email,
            x.state,
            x.code,
            x.verifiedCount,
            x.channel,
            x.territory,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {k === "Workflow" && (
          <p>
            {tasks.filter((t) => t.v.status === "Completed").length} /{" "}
            {tasks.length} tasks completed
          </p>
        )}
        {k === "Department" &&
          ["Function", "Position"].map((t) => {
            const n = related.filter((r) => r.kind === t).length,
              target = x[t.toLowerCase() + "s"];
            return (
              <p key={t}>
                {t} · {n} / {target || "unconfirmed"}{" "}
                {target &&
                  (+target < n
                    ? "Conflict · excess " + (n - +target)
                    : "Missing " + (+target - n))}
              </p>
            );
          })}
        {k === "Survey" && (
          <>
            {admin && (
              <p>
                {answers.length} responses · mean{" "}
                {answers.length
                  ? (
                      answers.reduce((n, t) => n + +t.v.rating, 0) /
                      answers.length
                    ).toFixed(1)
                  : "—"}
              </p>
            )}
            {x.visibility === "Published" &&
              !answers.some((t) => t.actor === actor) && (
                <button onClick={() => form("Response", { survey: e.id })}>
                  Respond
                </button>
              )}
          </>
        )}
        {["Cost", "Enrollment"].includes(k) && (
          <p>
            Estimated ${" "}
            {(e.evidence as any)?.estimate ?? (e.evidence as any)?.total}
          </p>
        )}
        <details>
          <summary>Details & history</summary>
          <small>Record ID {e.id}</small>
          {fields[k].map((f) => (
            <p key={f}>
              {labels[f] || f} ·{" "}
              {links[f] && map.has(x[f]) ? (
                <button
                  onClick={() => {
                    go(links[f]);
                    B({
                      record: x[f],
                      archived: map.get(x[f])!.archived ? "Archived" : "",
                    });
                  }}
                >
                  {title(map.get(x[f])!)}
                </button>
              ) : (
                x[f] || "Missing"
              )}
            </p>
          ))}
          {(e.evidence as any)?.fields?.map((field: any) => (
            <p key={field.key}>
              {field.key} · {field.status} · {field.decision}{" "}
              {x[field.key] !== field.value
                ? " · current value differs from review"
                : ""}
            </p>
          ))}
          {related.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                go(t.kind);
                B({ record: t.id });
              }}
            >
              {t.kind} · {title(t)}
            </button>
          ))}
          {e.evidence != null && (
            <pre>{JSON.stringify(e.evidence, null, 2)}</pre>
          )}
          {history
            .filter((h) => h.id === e.id)
            .reverse()
            .map((h) => (
              <details key={h.version}>
                <summary>
                  {h.time} · {h.actor} · {h.archived ? "Archived" : h.v.status}{" "}
                  {h.v.owner}
                </summary>
                <pre>{JSON.stringify([h.v, h.evidence], null, 2)}</pre>
              </details>
            ))}
        </details>
        {admin ? (
          <>
            {!e.archived && (
              <>
                {k !== "Response" && (
                  <button onClick={() => form(k, x, e)}>Edit</button>
                )}
                {["Organization", "Person", "Agreement", "Referral"].includes(
                  k,
                ) && (
                  <button onClick={() => form("Task", seed)}>Add task</button>
                )}
                {k === "Organization" && (
                  <>
                    <button
                      onClick={() => form("Person", { organization: e.id })}
                    >
                      Add person
                    </button>
                    <button
                      onClick={() => form("Agreement", { organization: e.id })}
                    >
                      Agreement
                    </button>
                  </>
                )}
                {["Organization", "Person"].includes(k) && (
                  <button onClick={() => form("Outreach", seed)}>
                    Log outreach
                  </button>
                )}
                {k === "Agreement" && (
                  <button onClick={() => form("Referral", { agreement: e.id })}>
                    Add referral
                  </button>
                )}
                {k === "Referral" && (
                  <button
                    onClick={() => form("Enrollment", { referral: e.id })}
                  >
                    Attribute enrollment
                  </button>
                )}
                {k === "Template" && (
                  <button onClick={() => form("Workflow", { template: e.id })}>
                    Start workflow
                  </button>
                )}
              </>
            )}
            <button
              onClick={() =>
                confirm(
                  (e.archived ? "Restore " : "Archive ") + title(e) + "?",
                ) &&
                send({ id: e.id, version: e.version, archive: !e.archived })
              }
            >
              {e.archived ? "Restore" : "Archive"}
            </button>
          </>
        ) : (
          k === "Task" && (
            <button onClick={() => form(k, x, e)}>Update status</button>
          )
        )}
      </article>
    );
  }
  return (
    <section className="ops">
      <div>
        {[
          "Dashboard",
          ...(admin ? Object.keys(fields) : ["Task", "Survey", "Response"]),
        ].map((k) => (
          <button key={k} aria-pressed={kind === k} onClick={() => go(k)}>
            {k}
          </button>
        ))}
      </div>
      <h2>
        {kind === "Dashboard"
          ? admin
            ? "Executive overview"
            : "My work"
          : kind}
      </h2>
      <p>
        Local workspace · {actor} · Use synthetic operational references only.
        Exclude student details and financial records.
      </p>
      {kind === "Department" && (
        <p>
          Provisional framework · {of("Function").length} functions recorded
          against{" "}
          {of("Department").reduce((s, e) => s + Number(e.v.functions || 0), 0)}{" "}
          planned · {of("Position").length} positions recorded against{" "}
          {of("Department").reduce((s, e) => s + Number(e.v.positions || 0), 0)}{" "}
          planned. Unconfirmed divisions have no target.
        </p>
      )}
      {kind === "Survey" && admin && (
        <p>
          Use the question as the survey name. Publishing makes it available to
          all active members here. Each member can rate it once from 1 to 5.
        </p>
      )}
      {kind === "Workflow" && (
        <p>
          Starting a workflow creates a task for each template step. Edit
          existing assignments in Task.
        </p>
      )}
      {kind === "Cost" && (
        <p>
          Processing estimate = gas × (1 + markup / 100). These amounts are
          separate from referral terms.
        </p>
      )}
      {kind === "Enrollment" && (
        <p>
          Record verified aggregate counts only. Estimated fee = verified count
          × agreement rate at attribution.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <span role="status">{notice}</span>
      {open ? (
        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            send({
              kind,
              v,
              id: edit?.id,
              version: edit?.version,
              distinct:
                error.startsWith("Possible duplicate") &&
                confirm("Save as a separate distinct record?"),
            });
          }}
        >
          <div className="opgrid">
            {fields[kind]
              .filter((f) => admin || f === "status" || kind === "Response")
              .map((f) => {
                const multiple = ["affiliations", "collaborators"].includes(f);
                const opts =
                  choices[f] ||
                  (["owner", "reviewer", "collaborators"].includes(f)
                    ? members
                    : links[f]
                      ? of(links[f]).map((t) => t.id)
                      : null);
                const props = {
                  value: v[f] || "",
                  required:
                    f === "name" || required[kind]?.split(" ").includes(f),
                  onChange: (event: any) =>
                    V({ ...v, [f]: event.target.value }),
                };
                return (
                  <label key={f}>
                    {labels[f] || f}
                    {props.required ? " *" : ""}
                    {opts ? (
                      <select
                        {...props}
                        disabled={
                          !!edit && kind === "Workflow" && f === "template"
                        }
                        multiple={multiple}
                        value={multiple ? (v[f] || "").split(",") : props.value}
                        onChange={(ev) =>
                          V({
                            ...v,
                            [f]: multiple
                              ? Array.from(
                                  ev.target.selectedOptions,
                                  (o) => o.value,
                                ).join(",")
                              : ev.target.value,
                          })
                        }
                      >
                        {!multiple && <option value="">Choose…</option>}
                        {opts.map((t) => (
                          <option key={t} value={t}>
                            {map.has(t) ? title(map.get(t)!) : t}
                          </option>
                        ))}
                      </select>
                    ) : ["steps", "description", "notes", "source"].includes(
                        f,
                      ) ? (
                      <textarea {...props} />
                    ) : (
                      <input
                        {...props}
                        type={
                          dates.includes(f)
                            ? "date"
                            : numbers.includes(f)
                              ? "number"
                              : f === "email"
                                ? "email"
                                : "text"
                        }
                        step="any"
                      />
                    )}
                  </label>
                );
              })}
          </div>
          <button>Save {kind}</button>
          <button type="button" onClick={() => go(kind)}>
            Cancel
          </button>
        </form>
      ) : (
        <>
          {admin && fields[kind] && kind !== "Response" && (
            <>
              <button onClick={() => form(kind)}>New {kind}</button>
              <details key={kind}>
                <summary>CSV import & export</summary>
                <p>
                  Use record IDs from Details for links. Department also accepts
                  a unique department name. Dates use YYYY-MM-DD. Import creates
                  new records.
                </p>
                <button onClick={() => csv([])}>Template CSV</button>
                <button onClick={() => csv(shown)}>Export CSV</button>
                <input
                  aria-label="Import CSV"
                  type="file"
                  accept=".csv"
                  onChange={async (ev) => {
                    R([]);
                    try {
                      const rows = parseCSV(
                        kind,
                        await ev.target.files![0].text(),
                      );
                      await post(endpoint, { kind, rows, preview: true });
                      R(rows);
                      F("");
                    } catch (e) {
                      F(message(e));
                    }
                  }}
                />
                {rows.length > 0 && (
                  <>
                    <pre>{JSON.stringify(rows, null, 2)}</pre>
                    <button onClick={() => send({ kind, rows })}>
                      Apply {rows.length} rows
                    </button>
                  </>
                )}
              </details>
            </>
          )}
          {filters.record && (
            <button onClick={() => B({})}>Show all records</button>
          )}
          <div className="opgrid">
            <label>
              Search
              <input value={q} onChange={(e) => Q(e.target.value)} />
            </label>
            {[
              "from",
              "until",
              "territory",
              "department",
              "owner",
              "organization",
              "channel",
              "audience",
              "type",
              "state",
              "priority",
              "project",
              "relationship",
              "stage",
              "status",
              ...(admin ? ["archived"] : []),
            ]
              .filter(
                (f) =>
                  ["from", "until", "archived"].includes(f) ||
                  (kind === "Dashboard" ? active : of(kind)).some(
                    (e) => context(e)[f],
                  ),
              )
              .map((f) => (
                <label key={f}>
                  {f === "organization" ? "Partner" : f}
                  {["from", "until"].includes(f) ? (
                    <input
                      type="date"
                      value={filters[f] || ""}
                      onChange={(e) => B({ ...filters, [f]: e.target.value })}
                    />
                  ) : (
                    <select
                      value={filters[f] || ""}
                      onChange={(e) => B({ ...filters, [f]: e.target.value })}
                    >
                      <option value="">All active</option>
                      {(f === "archived"
                        ? ["Archived"]
                        : [
                            ...new Set(
                              active.map((e) => context(e)[f]).filter(Boolean),
                            ),
                          ]
                      ).map((t) => (
                        <option key={t} value={t}>
                          {map.has(t) ? title(map.get(t)!) : t}
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              ))}
            <label>
              Sort
              <select value={sort} onChange={(e) => S(e.target.value)}>
                {["name", "due", "priority", "owner", "date"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </div>
          {kind === "Dashboard" && (
            <>
              <p>
                Dates use event date or last revision. Reviewed counts profiles
                from drafts. Active counts agreements in term. Overdue excludes
                cancelled and completed work. Enrollment sums verified counts.
              </p>
              {Object.entries(metrics)
                .filter(
                  ([k]) =>
                    admin || ["Task", "Completed", "Overdue"].includes(k),
                )
                .map(([k, items]) => (
                  <button
                    key={k}
                    aria-pressed={metric === k}
                    onClick={() => M(k)}
                  >
                    {k} ·{" "}
                    {k === "Enrollment"
                      ? items.reduce((s, t) => s + +t.v.verifiedCount, 0)
                      : items.length}
                  </button>
                ))}
            </>
          )}
          {kind === "Task" && (
            <button onClick={() => A(!board)}>
              {board ? "List view" : "Board view"}
            </button>
          )}
          {kind === "Task" && board ? (
            <div className="opgrid">
              {choices.status.map((s) => (
                <div key={s}>
                  <h3>{s}</h3>
                  {shown.filter((t) => t.v.status === s).map(card)}
                </div>
              ))}
            </div>
          ) : (
            <div className="opgrid">{shown.map(card)}</div>
          )}
          {!shown.length && (
            <p>
              {kind === "Dashboard" && !metric
                ? "Select a measure to inspect records."
                : "No matching records."}
            </p>
          )}
        </>
      )}
    </section>
  );
}
