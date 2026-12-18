import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import type { Router } from "express";
import type { ResearchState } from "./routes.ts";
import { review, pendingPages, type Changes } from "./review.ts";

export function attachDrafts(
  router: Router,
  state: ResearchState,
  path: string,
  identity: { tenant: string; user: string },
) {
  const db = new DatabaseSync(path);
  const owner = createHash("sha256")
    .update(JSON.stringify([identity.tenant, identity.user]))
    .digest("hex");
  db.exec(
    "CREATE TABLE IF NOT EXISTS drafts(owner TEXT, site TEXT, version INTEGER, saved TEXT, body TEXT, PRIMARY KEY(owner,site,version))",
  );
  router.get("/drafts", (req, res) => {
    const site = req.query.site;
    if (typeof site === "string") {
      const row = db
        .prepare(
          "SELECT body FROM drafts WHERE owner=? AND site=? ORDER BY version DESC LIMIT 1",
        )
        .get(owner, site);
      res.json(row ? JSON.parse(String(row.body)) : null);
      return;
    }
    res.json(
      db
        .prepare(
          "SELECT site,version,saved FROM drafts WHERE owner=? ORDER BY saved DESC",
        )
        .all(owner),
    );
  });
  router.get("/drafts/version", (req, res) => {
    const row = db
      .prepare("SELECT body FROM drafts WHERE owner=? AND site=? AND version=?")
      .get(owner, String(req.query.site), Number(req.query.version));
    res.json(row ? JSON.parse(String(row.body)) : null);
  });
  router.post("/drafts", (req, res) => {
    const { url, stamp, changes, version } = req.body;
    const result = state.job?.results.find((r) => r.url === url);
    if (
      !result ||
      !result.pages.some((p) => p.status === "captured") ||
      stamp !== result.pages.map((p) => p.retrievedAt).join("|")
    ) {
      res
        .status(409)
        .json({ error: "Capture changed. Reopen the evidence before saving." });
      return;
    }
    if (
      !changes ||
      typeof changes !== "object" ||
      Array.isArray(changes) ||
      Object.values(changes as Changes).some(
        (c) =>
          !c ||
          !["accept", "reject", "unresolved", "edit"].includes(c.decision) ||
          (c.decision === "edit" &&
            (typeof c.value !== "string" ||
              !c.value.trim() ||
              c.value.length > 500)),
      )
    ) {
      res
        .status(400)
        .json({
          error:
            "Check edited values. Enter a value or leave the field unresolved.",
        });
      return;
    }
    const site = new URL(result.url).hostname.replace(/^www\./, "");
    const saved = new Date().toISOString();
    const records = review(result, changes);
    const included = records.filter((r) => !r.excluded && r.kind === "person");
    const names = included
      .map((r) => r.fields[0]?.value.trim().toLowerCase())
      .filter(Boolean);
    if (new Set(names).size !== names.length) {
      res.status(400).json({ error: "Resolve duplicate names before saving." });
      return;
    }
    const draft = {
      site,
      saved,
      version: version + 1,
      status: "draft",
      url,
      records: records.filter((r) => !r.excluded),
      excluded: records.filter((r) => r.excluded).map((r) => r.id),
      pages: result.pages,
      remaining: pendingPages(result),
      sharedContacts: result.sharedContacts,
    };
    const insert = db.prepare(
      "INSERT INTO drafts SELECT ?,?,?,?,? WHERE ?=(SELECT COALESCE(MAX(version),0) FROM drafts WHERE owner=? AND site=?)",
    );
    if (
      !Number.isSafeInteger(version) ||
      !insert.run(
        owner,
        site,
        draft.version,
        saved,
        JSON.stringify(draft),
        version,
        owner,
        site,
      ).changes
    ) {
      res
        .status(409)
        .json({
          error: "A newer draft exists. Reload and compare it before saving.",
        });
      return;
    }
    res.status(201).json({ site, saved, version: draft.version });
  });
  return () => db.close();
}
