import { DraftHistory, Editor, useDrafts } from "./research-review.tsx";
import {
  classifySource,
  sourceLabels,
  siteKey,
  type SourceType,
} from "../server/research/sources.ts";
import { useEffect, useRef, useState } from "react";
import {
  Search,
  ArrowRight,
  Download,
  Square,
  CheckCircle2,
  LoaderCircle,
  Globe2,
  RefreshCw,
} from "lucide-react";
import { api, post, message, download } from "./client.ts";
import type {
  ResearchState,
  ResearchJob,
  SiteResult,
} from "../server/research/routes.ts";
import "./research.css";
export function Research({admin}:{admin:boolean}) {
  const drafts = useDrafts();
  const [subject, setSubject] = useState("churches"),
    [area, setArea] = useState("Bakersfield");
  const [state, setState] = useState<ResearchState | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [tab, setTab] = useState<"organizations" | "review">("organizations");
  const [submitting, setSubmitting] = useState(""),
    [error, setError] = useState(""),
    [connectionError, setConnectionError] = useState(""),
    [diagnostics, setDiagnostics] = useState<{
      searxng: string;
      ollama: string;
    } | null>(null);
  const [sourceType, setSourceType] = useState<"all" | SourceType>("website");
  const [filterText, setFilterText] = useState("");
  const [uniqueSites, setUniqueSites] = useState(true);
  const session = useRef("");
  const revision = useRef(-1),
    initialized = useRef(false);
  const active =
    state?.job && ["running", "cancelling"].includes(state.job.status);
  async function refresh() {
    const data = await api<ResearchState & { unchanged?: boolean }>(
      "/api/research/state?revision=" +
        revision.current +
        "&session=" +
        encodeURIComponent(session.current),
    );
    if (!data.unchanged) {
      if (session.current && session.current !== data.sessionId) {
        initialized.current = false;
        setSelected([]);
        setTab(data.job ? "review" : "organizations");
      }
      session.current = data.sessionId;
      revision.current = data.revision;
      setState(data);
      if (!initialized.current) {
        initialized.current = true;
        setSubject(data.subject);
        setArea(data.area);
        if (data.job) {
          setTab("review");
        }
      }
    }
    setConnectionError("");
  }
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        if (!disposed) await refresh();
      } catch {
        if (!disposed)
          setConnectionError("Reconnecting to the local research server…");
      } finally {
        if (!disposed) timer = setTimeout(poll, 1200);
      }
    }
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, []);
  async function run(label: string, work: () => Promise<void>) {
    setSubmitting(label);
    setError("");
    try {
      await work();
      await refresh();
    } catch (e) {
      setError(message(e));
      await refresh().catch(() => {});
    } finally {
      setSubmitting("");
    }
  }
  const candidates = state?.candidates ?? [];
  const classified = candidates.map((c) => ({
    ...c,
    ...classifySource(c.url, c.title),
  }));
  const filtered = classified.filter(
    (c) =>
      (sourceType === "all" || c.sourceType === sourceType) &&
      (!filterText ||
        [c.title, c.url, c.snippet].some((t) =>
          t.toLowerCase().includes(filterText.toLowerCase()),
        )),
  );
  const seenSites = new Set<string>();
  const visible = filtered.filter((c) => {
    if (!uniqueSites || c.sourceType !== "website") return true;
    const key = siteKey(c.url, c.sourceType);
    if (seenSites.has(key)) return false;
    seenSites.add(key);
    return true;
  });
  const queuedKeys = new Set(
    state?.job?.sites.map((s) => siteKey(s.url, s.sourceType)) ?? [],
  );
  const eligible = visible.filter(
    (c) => !queuedKeys.has(siteKey(c.url, c.sourceType)),
  );
  const results = state?.job?.results ?? [];
  const fields = results.flatMap((r) => r.validated);
  const people = fields.filter(
    (v) => v.kind === "person" && v.fields.name?.value,
  ).length;
  const general = fields.filter(
    (v) =>
      v.kind === "organization" && Object.values(v.fields).some((f) => f.value),
  ).length;
  function toggle(url: string, checked: boolean) {
    setSelected((old) =>
      checked ? [...new Set([...old, url])] : old.filter((u) => u !== url),
    );
  }
  return (
    <div className="research-workspace">
      <div className="research-intro">
        <p>
          Find public organizations, capture their website evidence, and review
          contacts before using them.
        </p>
        <span className="research-local-label">
          <span />
          Local model · human review
        </span>
      </div>
      {drafts.error && <p role="alert">{drafts.error}</p>}
      <DraftHistory admin={admin} versions={drafts.versions} />
      <form
        className="research-search-bar"
        onSubmit={(e) => {
          e.preventDefault();
          setTab("organizations");
          void run("search", async () => {
            await post("/api/research/search", { subject, area, page: 1 });
            setSelected([]);
          });
        }}
      >
        <label>
          What are you researching?
          <input
            required
            maxLength={120}
            placeholder="Churches, schools, community organizations…"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </label>
        <label>
          Target area
          <input
            required
            maxLength={120}
            placeholder="City or region"
            value={area}
            onChange={(e) => setArea(e.target.value)}
          />
        </label>
        <button
          className="primary"
          disabled={!!submitting || state?.searching || !state}
          type="submit"
        >
          <Search size={16} />
          {submitting === "search" || state?.searching
            ? "Searching…"
            : "Find organizations"}
        </button>
      </form>
      <div className="research-utility">
        <span>
          Public queries only. Save reviewed drafts on this local server.
        </span>
        <details className="research-connections">
          <summary>Local connections</summary>
          <p>
            Acuity’s local server must reach SearXNG at http://localhost:8080
            and Ollama at http://localhost:11434 on the same machine. Use only a
            trusted network. Keep service ports private. Internal notes and
            private data do not belong in public searches.
          </p>
          <button
            className="secondary"
            disabled={!!submitting}
            type="button"
            onClick={() =>
              run("diagnostics", async () =>
                setDiagnostics(await api("/api/research/diagnostics")),
              )
            }
          >
            <RefreshCw size={14} />
            Check connections
          </button>
          {diagnostics && (
            <div className="research-service-states">
              <span>
                Search ·{" "}
                {diagnostics.searxng === "reachable"
                  ? "Connected"
                  : "Start SearXNG and enable JSON search, then retry."}
              </span>
              <span>
                Local model ·{" "}
                {diagnostics.ollama === "qwen3.5:4b available"
                  ? "Ready"
                  : "Start Ollama and install qwen3.5:4b, then retry."}
              </span>
            </div>
          )}
        </details>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {connectionError && (
        <p className="research-notice" role="status">
          {connectionError} Captures already running on the server may still be
          active.
        </p>
      )}
      {state?.job && (
        <CaptureProgress
          job={state.job}
          submitting={!!submitting}
          resume={(retryFailed = false) =>
            run("resume", async () => {
              await post("/api/research/resume", {
                jobId: state.job!.id,
                retryFailed,
              });
            })
          }
          cancel={() =>
            run("cancel", async () => {
              await post("/api/research/cancel", { jobId: state.job!.id });
            })
          }
        />
      )}
      <div className="research-tabs" role="group" aria-label="Research views">
        <button
          className="secondary"
          aria-pressed={tab === "organizations"}
          onClick={() => setTab("organizations")}
        >
          Organizations <span>{candidates.length}</span>
        </button>
        <button
          className="secondary"
          aria-pressed={tab === "review"}
          onClick={() => setTab("review")}
        >
          Evidence & contacts <span>{people + general}</span>
        </button>
      </div>
      {tab === "organizations" ? (
        <section
          className="panel research-directory"
          aria-label="Organization candidates"
        >
          <div className="panel-head">
            <div>
              <h2>Organization candidates</h2>
              <p>
                {candidates.length
                  ? `${visible.length} visible of ${candidates.length} loaded · search page ${state?.page}. Search results are not a complete area directory.`
                  : "Start with a subject and target area."}
              </p>
            </div>
            <div className="research-selection-actions">
              <span>{selected.length} selected</span>
              <button
                className="secondary"
                disabled={!eligible.length || !!submitting}
                onClick={() => setSelected(eligible.map((c) => c.url))}
              >
                Select filtered results
              </button>
              <button
                className="primary"
                disabled={
                  !selected.length ||
                  state?.job?.status === "cancelling" ||
                  !!submitting ||
                  !state
                }
                onClick={() => {
                  setTab("review");
                  void run("capture", async () => {
                    for (let i = 0; i < selected.length; i += 20)
                      await post("/api/research/capture", {
                        urls: selected.slice(i, i + 20),
                      });
                    setSelected([]);
                  });
                }}
              >
                {submitting === "capture" ? (
                  <LoaderCircle className="research-spinner" size={16} />
                ) : (
                  <ArrowRight size={16} />
                )}
                {state?.job ? "Add" : "Queue"} {selected.length || "selected"}{" "}
                {selected.length === 1 ? "site" : "sites"}
              </button>
            </div>
          </div>
          {!!candidates.length && (
            <div className="research-filters">
              <label>
                Source type
                <select
                  value={sourceType}
                  onChange={(e) => {
                    setSourceType(e.target.value as typeof sourceType);
                    setSelected([]);
                  }}
                >
                  <option value="all">All sources</option>
                  {Object.entries(sourceLabels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label} (
                      {classified.filter((c) => c.sourceType === key).length})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Filter loaded results
                <input
                  type="search"
                  value={filterText}
                  onChange={(e) => {
                    setFilterText(e.target.value);
                    setSelected([]);
                  }}
                  placeholder="Name, website or snippet"
                />
              </label>
              <label className="research-unique">
                <input
                  type="checkbox"
                  checked={uniqueSites}
                  onChange={(e) => {
                    setUniqueSites(e.target.checked);
                    setSelected([]);
                  }}
                />
                One result per website
              </label>
              <p>
                Website candidates are not confirmed official sites.
                Classification uses URL/domain clues; inspect the source before
                relying on it.
              </p>
            </div>
          )}
          {visible.length ? (
            <div className="scroll">
              <table className="research-candidate-table">
                <thead>
                  <tr>
                    <th>
                      <span className="visually-hidden">Select</span>
                    </th>
                    <th>Organization / website</th>
                    <th>Search evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((c) => (
                    <tr
                      key={c.url}
                      className={selected.includes(c.url) ? "is-selected" : ""}
                    >
                      <td>
                        <input
                          aria-label={"Select " + c.title}
                          type="checkbox"
                          checked={selected.includes(c.url)}
                          disabled={queuedKeys.has(
                            siteKey(c.url, c.sourceType),
                          )}
                          onChange={(e) => toggle(c.url, e.target.checked)}
                        />
                      </td>
                      <td>
                        <a href={c.url} target="_blank" rel="noreferrer">
                          {c.title}
                        </a>
                        <small>{c.url}</small>
                        <small>
                          {sourceLabels[c.sourceType]}
                          {queuedKeys.has(siteKey(c.url, c.sourceType))
                            ? " · Already queued"
                            : ""}
                        </small>
                      </td>
                      <td>
                        <p>{c.snippet || "No search snippet returned."}</p>
                        <small>{c.engine}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="research-empty">
              <Globe2 size={26} />
              <h3>
                {candidates.length
                  ? "No candidates match these filters"
                  : "Research starts with a public search"}
              </h3>
              <p>
                Search above, select organizations, then capture their website
                evidence.
              </p>
            </div>
          )}
          {!!candidates.length && (
            <div className="research-directory-footer">
              <span>
                Add sites across searches without replacing earlier results.
                Requests run one at a time. Processing windows can be resumed.
              </span>
              <button
                className="secondary"
                disabled={!state?.hasMore || state.searching || !!submitting}
                onClick={() =>
                  run("more", async () => {
                    await post("/api/research/search", {
                      subject: state!.subject,
                      area: state!.area,
                      page: state!.page + 1,
                    });
                  })
                }
              >
                {submitting === "more"
                  ? "Loading…"
                  : state?.hasMore
                    ? "Load more organizations"
                    : "No more results returned"}
              </button>
            </div>
          )}
        </section>
      ) : (
        <section
          className="research-review"
          aria-label="Evidence and contact review"
        >
          <div className="research-review-head">
            <div>
              <h2>Evidence & contacts</h2>
              <p>
                {people} supported person names · {general} general contact
                records · {results.length} sites returned. Missing fields need
                review.
              </p>
            </div>
            <button
              className="secondary"
              disabled={!results.length}
              onClick={() =>
                download(
                  "acuity-public-research-audit.json",
                  JSON.stringify(state, null, 2),
                )
              }
            >
              <Download size={15} />
              Export evidence
            </button>
          </div>
          {results.map((r) => (
            <EvidenceResult key={r.url} result={r}>
              <Editor
                key={r.pages.map((p) => p.retrievedAt).join("|")}
                result={r}
                versions={drafts.versions}
                canExpand={state?.job?.status === "completed"}
                reload={async () => {
                  await drafts.load();
                  await refresh();
                }}
              />
            </EvidenceResult>
          ))}
          {!results.length && (
            <div className="research-empty">
              {active ? (
                <>
                  <LoaderCircle className="research-spinner" size={26} />
                  <h3>Your capture is running</h3>
                  <p>
                    Site progress appears above. Evidence and contacts appear
                    here as each site finishes. You can reload or leave this
                    page and reconnect.
                  </p>
                </>
              ) : (
                <>
                  <Search size={26} />
                  <h3>No captured evidence yet</h3>
                  <p>
                    Select organizations and start a capture. Completed results
                    remain available through page reloads while the local server
                    runs.
                  </p>
                  <button
                    className="secondary"
                    onClick={() => setTab("organizations")}
                  >
                    Browse organizations
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      )}
      <p className="research-footnote">
        Public HTML, structured data and limited offline button inspection. Some
        scripted pages require manual review. Search and model extraction can
        miss organizations or people. Review the original evidence. Restarting
        the local server clears the temporary queue. Saved draft versions and
        source evidence remain local.
      </p>
    </div>
  );
}
function CaptureProgress({
  job,
  cancel,
  resume,
  submitting,
}: {
  job: ResearchJob;
  cancel: () => void;
  resume: (retryFailed?: boolean) => void;
  submitting: boolean;
}) {
  const active = ["running", "cancelling"].includes(job.status);
  const finished = job.sites.filter((s) =>
    ["completed", "failed", "cancelled"].includes(s.status),
  ).length;
  const current = job.sites.find((s) => s.status === "running");
  return (
    <section className="panel research-progress" aria-label="Capture progress">
      <div className="panel-head">
        <div>
          <h2>
            {active ? (
              <LoaderCircle size={17} className="research-spinner" />
            ) : (
              <CheckCircle2 size={17} />
            )}
            Research queue ·{" "}
            {job.status === "completed" ? "processed" : job.status}
          </h2>
          <p>
            {job.sites.every(
              (s) => s.subject === job.subject && s.area === job.area,
            )
              ? `${job.subject} · ${job.area}`
              : "Across multiple public searches — see site activity"}
          </p>
          <p role="status" aria-live="polite">
            {finished} of {job.sites.length} sites finished
            {current ? " · " + current.phase : ""}
          </p>
        </div>
        {active && (
          <button
            className="secondary"
            disabled={submitting || job.status === "cancelling"}
            onClick={cancel}
          >
            <Square size={13} />
            {job.status === "cancelling" ? "Cancelling…" : "Cancel capture"}
          </button>
        )}
        {!active &&
          job.sites.some((s) => ["queued", "cancelled"].includes(s.status)) && (
            <button
              className="primary"
              disabled={submitting}
              onClick={() => resume()}
            >
              Resume pending sites
            </button>
          )}
        {!active &&
          job.sites.some(
            (s) => s.status === "failed" && s.sourceType !== "document",
          ) && (
            <button
              className="secondary"
              disabled={submitting}
              onClick={() => resume(true)}
            >
              Retry failed sites
            </button>
          )}
      </div>
      <div className="research-progress-body">
        <progress
          aria-label="Sites completed"
          value={finished}
          max={job.sites.length}
        />
        <p>
          {active
            ? "You can leave or reload this page. This local server keeps the capture and completed evidence available."
            : (job.error ??
              "Review the captured evidence below. You can search or start another selection.")}
        </p>
        <details open={active}>
          <summary>Site activity</summary>
          <ul className="research-activity">
            {job.sites.map((s) => (
              <li key={s.url}>
                <span>
                  <strong>{s.title}</strong>
                  <small>
                    {new URL(s.url).hostname} · {s.subject} in {s.area}
                  </small>
                </span>
                <span className={"research-phase is-" + s.status}>
                  {s.phase}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </section>
  );
}
function EvidenceResult({
  result: r,
  children,
}: {
  result: SiteResult;
  children: React.ReactNode;
}) {
  const people = r.validated.filter((v) => v.kind === "person");
  const organizations = r.validated.filter((v) => v.kind === "organization");
  const blocked = r.validated
    .flatMap((v) => Object.values(v.fields))
    .filter((f) => ["ambiguous", "needs review"].includes(f.status)).length;
  return (
    <article className="panel research-evidence">
      <div className="panel-head">
        <div>
          <h3>
            <a href={r.url} target="_blank" rel="noreferrer">
              {new URL(r.url).hostname}
            </a>
          </h3>
          <p>
            {r.pages.filter((p) => p.status === "captured").length} pages
            captured · {blocked} fields withheld · {r.status}
          </p>
        </div>
      </div>
      <div className="research-evidence-body">
        {children}
        <p className="research-quality-note">
          Evidence matched means an exact value is present in the cited public
          source. It does not confirm a current role, email delivery, or
          complete coverage. Human review is still required.
        </p>
        {r.sharedContacts?.map((group) => (
          <section key={group.email} className="research-block">
            <strong>Shared email · {group.email}</strong>
            <p>
              {group.entries
                .map((entry) => entry.name + " (" + entry.blockId + ")")
                .join(", ")}
            </p>
          </section>
        ))}
        {r.sourceType && (
          <p className="research-quality-note">
            {sourceLabels[r.sourceType]} ·{" "}
            {r.classificationReason ??
              "Cross-check this source on the organization’s own website."}
          </p>
        )}
        {r.coverage && (
          <div className="research-quality-summary">
            <strong>
              {r.coverage.representedStaffBlocks} /{" "}
              {r.coverage.recognizedStaffBlocks} recognized staff blocks
              represented
            </strong>
            <p>
              {r.coverage.peopleMissingEmail} people missing an individual email
              · {r.coverage.withheldFields} fields withheld ·{" "}
              {r.coverage.modelFailures} model/citation failures
            </p>
            {r.coverage.reviewReasons.map((reason) => (
              <p key={reason}>{reason}</p>
            ))}
            <p>
              Other captured blocks retained for manual review:{" "}
              {r.coverage.otherBlocksRetained}. This measures recognized blocks,
              not every person on the website.
            </p>
          </div>
        )}

        {[
          ["People", people],
          ["General organization contacts", organizations],
        ].map(([label, records]) => (
          <section key={label as string}>
            <h4>{label as string}</h4>
            {!(records as typeof people).length ? (
              <p className="muted">
                No supported{" "}
                {label === "People" ? "person records" : "general contacts"}{" "}
                returned. This does not mean none exist.
              </p>
            ) : (
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Role</th>
                      <th>Email</th>
                      <th>Phone</th>
                      <th>Address</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(records as typeof people).map((v, i) => (
                      <tr key={i}>
                        {["name", "role", "email", "phone", "address"].map(
                          (key) => (
                            <td key={key}>
                              {v.fields[key]?.value || "—"}
                              <small>
                                {v.fields[key]?.status === "supported"
                                  ? "Evidence matched"
                                  : v.fields[key]?.status}
                              </small>
                            </td>
                          ),
                        )}
                        <td>
                          Review required
                          <small>Evidence {v.blockId || "not cited"}</small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}
        <details>
          <summary>Captured page evidence ({r.pages.length})</summary>
          {r.pages.map((p) => (
            <details key={p.url} className="research-page-evidence">
              <summary>
                {p.status} · {p.url}
              </summary>
              <p>Retrieved {p.retrievedAt}</p>
              {p.contactButtons?.map((b, i) => (
                <div className="research-block" key={i}>
                  <strong>
                    {b.label} ·{" "}
                    {b.targets.length ? b.method : "Destination unreadable"}
                  </strong>
                  <p>
                    {b.name || "No individual attribution"} ·{" "}
                    {b.targets.join(", ") || "Needs review"}
                  </p>
                  <code>
                    {b.heading} {b.markup}
                  </code>
                </div>
              ))}
              {p.unresolvedStructuredContacts?.map((contact, i) => (
                <div className="research-block" key={`unresolved-${i}`}>
                  <strong>Structured contact · ambiguous</strong>
                  <p>
                    {contact.label || "Unlabeled contact"} · {contact.email} ·{" "}
                    {contact.reason}
                  </p>
                  <code>
                    {contact.format} · {contact.path} · {contact.source}
                  </code>
                </div>
              ))}
              {p.blocks.map((b) => (
                <div key={b.id} className="research-block">
                  <strong>
                    {b.id} · {b.kind} · {b.heading}
                  </strong>
                  <p>{b.text}</p>
                  <small>Emails: {b.emails.join(", ") || "missing"}</small>
                  <small>
                    Mailto targets: {b.mailtoTargets.join(", ") || "missing"}
                  </small>
                  {b.structuredEvidence && (
                    <code>
                      {b.structuredEvidence.format} ·{" "}
                      {b.structuredEvidence.path} ·{" "}
                      {b.structuredEvidence.source}
                    </code>
                  )}
                </div>
              ))}
            </details>
          ))}
        </details>
        <details>
          <summary>Local model output and field validation</summary>
          <pre className="code-view">
            {JSON.stringify(
              {
                raw: r.raw,
                validated: r.validated,
                capturedBlocks: r.blocks,
                coverage: r.coverage,
                omittedBlocks: r.omittedBlocks,
              },
              null,
              2,
            )}
          </pre>
        </details>
      </div>
    </article>
  );
}
