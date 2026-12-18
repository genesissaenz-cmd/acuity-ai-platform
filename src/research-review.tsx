import { useEffect, useState } from "react";
import { api, post, message } from "./client.ts";
import type { SiteResult } from "../server/research/routes.ts";
import {
  review,
  pendingPages,
  type Changes,
  type Decision,
} from "../server/research/review.ts";

type Revision = { site: string; version: number; saved: string };
type Draft = Revision & {
  records: ReturnType<typeof review>;
  url: string;
  pages: SiteResult["pages"];
  sharedContacts: SiteResult["sharedContacts"];
};
const endpoint = "/api/research/drafts";

export function DraftHistory({
  versions,
  admin,
}: {
  versions: Revision[];
  admin: boolean;
}) {
  const [draft, set] = useState<Draft>();
  const [error, fail] = useState("");
  return (
    <details className="panel draft-box">
      <summary>
        Saved drafts · {new Set(versions.map((v) => v.site)).size}{" "}
        {new Set(versions.map((v) => v.site)).size === 1 ? "site" : "sites"}
      </summary>
      <p>
        Local draft history for this researcher. Saving does not start outreach.
      </p>
      {versions.map((v) => (
        <button
          className="secondary"
          key={v.site + ":" + v.version}
          onClick={async () => {
            try {
              set(
                await api<Draft>(
                  endpoint +
                    "/version?site=" +
                    encodeURIComponent(v.site) +
                    "&version=" +
                    v.version,
                ),
              );
              fail("");
            } catch (e) {
              fail(message(e));
            }
          }}
        >
          {v.site} · v{v.version} · {new Date(v.saved).toLocaleString()}
        </button>
      ))}
      {error && <p role="alert">{error}</p>}
      {draft && (
        <div>
          <h3>
            {draft.site} · Draft v{draft.version}
          </h3>
          {admin && (
            <button
              onClick={async () => {
                if (
                  confirm(
                    "Create directory profiles from this reviewed version?",
                  )
                )
                  try {
                    await post("/api/operations", {
                      site: draft.site,
                      version: draft.version,
                    });
                    location.hash = "operations";
                  } catch (e) {
                    alert(String(e));
                  }
              }}
            >
              Save to directory
            </button>
          )}
          {draft.pages.map((p) => (
            <p key={p.url}>
              {p.status} · {p.url} · {p.retrievedAt}
            </p>
          ))}
          {draft.sharedContacts?.map((g) => (
            <p key={g.email}>
              Shared · {g.email} · {g.entries.map((e) => e.name).join(", ")}
            </p>
          ))}
          {draft.records.map((r) => (
            <details key={r.id}>
              <summary>
                {r.kind} · {r.fields[0]?.value || r.id}
              </summary>
              {r.fields.map((f) => (
                <div className="draft-row" key={f.key}>
                  <strong>{f.key}</strong>
                  <span>{f.value || "—"}</span>
                  <span>
                    {f.status} · {f.decision}
                  </span>
                  <FieldEvidence field={f} />
                </div>
              ))}
            </details>
          ))}
        </div>
      )}
    </details>
  );
}
function FieldEvidence({
  field: f,
}: {
  field: ReturnType<typeof review>[number]["fields"][number];
}) {
  return (
    <div>
      {f.shared.map((g) => (
        <p key={g.email}>Shared · {g.email}</p>
      ))}
      {f.evidence.map((b) => (
        <details key={b.id}>
          <summary>
            {b.id} · {new URL(b.url).pathname}
          </summary>
          <a href={b.url} target="_blank" rel="noreferrer">
            {b.url}
          </a>
          <p>{b.retrievedAt}</p>
          <p>{b.text}</p>
          <code>
            {[...b.mailtoTargets, ...(b.phoneTargets ?? [])].join(" ")}{" "}
            {b.structuredEvidence?.path} {b.structuredEvidence?.source}{" "}
            {b.button?.heading} {b.button?.markup}
          </code>
        </details>
      ))}
    </div>
  );
}
export function Editor({
  result: r,
  versions,
  reload,
  canExpand,
}: {
  result: SiteResult;
  versions: Revision[];
  reload: () => Promise<void>;
  canExpand: boolean;
}) {
  const [changes, set] = useState<Changes>({});
  const [saved, setSaved] = useState(false);
  const [busy, wait] = useState(false),
    [notice, say] = useState("");
  const records = review(r, changes);
  const site = new URL(r.url).hostname.replace(/^www\./, "");
  const current = versions.find((v) => v.site === site);
  const names = records.map((rec) => rec.fields[0]?.value.toLowerCase().trim());
  const links = pendingPages(r);
  const duplicate = names.some(
    (name, i) =>
      i > 0 &&
      name &&
      !records[i]?.excluded &&
      names.some(
        (n, j) => j > 0 && j < i && n === name && !records[j]?.excluded,
      ),
  );
  function update(id: string, decision: Decision, value?: string) {
    set((old) => ({ ...old, [id]: { decision, value } }));
    setSaved(false);
    say("Unsaved changes");
  }
  async function submit(link?: string) {
    wait(true);
    say("");
    try {
      if (link) {
        await post("/api/research/expand", { url: r.url, link });
        say("Checking linked page. Review the updated evidence before saving.");
      } else {
        const v = await post<Revision>(endpoint, {
          url: r.url,
          stamp: r.pages.map((p) => p.retrievedAt).join("|"),
          version: current?.version ?? 0,
          changes,
        });
        say("Draft saved locally · version " + v.version);
        setSaved(true);
      }
      await reload();
    } catch (e) {
      say(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <details className="draft-box">
      <summary>Review draft · {records.length - 1} people</summary>
      <h3>Pages checked</h3>
      {r.pages.map((p) => (
        <p key={p.url}>
          <strong>{p.status}</strong> ·{" "}
          <a href={p.url} target="_blank" rel="noreferrer">
            {p.url}
          </a>{" "}
          · {p.retrievedAt}
          <br />
          {p.title}
        </p>
      ))}
      {r.pages.some((p) => p.extractionLimited) && (
        <p>
          Capture limit reached. Additional evidence may be available on the
          source site.
        </p>
      )}
      {links.map((u) => (
        <button
          className="secondary"
          key={u}
          disabled={
            busy || !canExpand || (!saved && !!Object.keys(changes).length)
          }
          onClick={() => submit(u)}
        >
          Check linked page · {new URL(u).pathname}
        </button>
      ))}
      {links.length > 0 && (
        <p>
          These pages were skipped by the initial capture limit. Finish the
          queue and save any edits before checking another page.
        </p>
      )}
      <h3>Review proposed records</h3>
      <p>
        Supported facts are selected together. Leave uncertain fields unresolved
        or reject a proposal. Edits stay marked for review. Use the page title
        above to check the organization name.
      </p>
      {records.map((rec, i) => (
        <details key={rec.id} open={i === 0}>
          <summary>
            {i === 0
              ? "Organization · " + site
              : rec.fields[0]?.value || rec.id}{" "}
            {rec.excluded
              ? "· Excluded"
              : i > 0 &&
                  names[i] &&
                  names.filter((n) => n === names[i]).length > 1
                ? "· Possible duplicate"
                : ""}
          </summary>
          {i > 0 && (
            <label>
              <input
                type="checkbox"
                checked={rec.excluded}
                onChange={(e) =>
                  update(rec.id, e.target.checked ? "reject" : "unresolved")
                }
              />{" "}
              Exclude duplicate or unwanted person
            </label>
          )}
          {!rec.excluded &&
            rec.fields.map((f) => {
              const id = rec.id + "." + f.key;
              return (
                <div key={id} className="draft-row">
                  <label>
                    {f.key}
                    <small>{f.status}</small>
                  </label>
                  <input
                    aria-label={rec.id + " " + f.key}
                    placeholder={f.proposal || "Unresolved"}
                    maxLength={500}
                    value={
                      changes[id]?.decision === "edit"
                        ? (changes[id]?.value ?? "")
                        : f.value
                    }
                    onChange={(e) => update(id, "edit", e.target.value)}
                  />
                  <select
                    aria-label={id + " decision"}
                    value={f.decision}
                    onChange={(e) =>
                      update(id, e.target.value as Decision, f.value)
                    }
                  >
                    {f.proposal && (
                      <option value="accept">Accept supported fact</option>
                    )}
                    <option value="unresolved">Leave unresolved</option>
                    <option value="edit">Edit for review</option>
                    <option value="reject">Reject fact</option>
                  </select>
                  <FieldEvidence field={f} />
                </div>
              );
            })}
        </details>
      ))}
      {duplicate && (
        <p>
          Matching names found. Exclude duplicate entries or distinguish the
          names before saving.
        </p>
      )}
      {current && (
        <p>
          Existing draft v{current.version} for this site. Saving creates a new
          version from this review. Earlier versions remain in Saved drafts.
        </p>
      )}
      <button
        className="primary"
        disabled={
          busy ||
          saved ||
          duplicate ||
          !r.pages.some((p) => p.status === "captured")
        }
        onClick={() => submit()}
      >
        {busy ? "Working…" : "Save draft"}
      </button>
      <p role="status">{notice}</p>
    </details>
  );
}
export function useDrafts() {
  const [versions, set] = useState<Revision[]>([]),
    [error, fail] = useState("");
  async function load() {
    try {
      set(await api<Revision[]>(endpoint));
      fail("");
    } catch (e) {
      fail(
        "Draft history unavailable. Check Acuity’s local server. " + message(e),
      );
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return { versions, error, load };
}
