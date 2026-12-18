import { attachDrafts } from "./drafts.ts";
import { pendingPages } from "./review.ts";
import { classifySource, siteKey, type SourceType } from "./sources.ts";
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { crawl, infer, localJSON, search } from "./core.ts";
export type Candidate = {
  title: string;
  url: string;
  snippet: string;
  engine: string;
  sourceType?: SourceType;
  classificationReason?: string;
};
export type SiteResult = {
  url: string;
  pages: Awaited<ReturnType<typeof crawl>>;
  status: string;
  raw: unknown;
  validated: Awaited<ReturnType<typeof infer>>["validated"];
  sharedContacts?: Awaited<ReturnType<typeof infer>>["sharedContacts"];
  blocks?: Awaited<ReturnType<typeof infer>>["blocks"];
  omittedBlocks?: number;
  coverage?: Awaited<ReturnType<typeof infer>>["coverage"];
  sourceType?: SourceType;
  classificationReason?: string;
};
export type ResearchJob = {
  id: string;
  subject: string;
  area: string;
  status:
    "running" | "cancelling" | "cancelled" | "completed" | "failed" | "paused";
  startedAt: string;
  finishedAt?: string;
  sites: {
    url: string;
    title: string;
    subject: string;
    area: string;
    sourceType: SourceType;
    classificationReason: string;
    expansion?: string;
    phase: string;
    status: "queued" | "running" | "completed" | "failed" | "cancelled";
  }[];
  results: SiteResult[];
  error?: string;
};
export type ResearchState = {
  sessionId: string;
  revision: number;
  subject: string;
  area: string;
  candidates: Candidate[];
  page: number;
  hasMore: boolean;
  searching: boolean;
  job: ResearchJob | null;
};
type Dependencies = {
  crawl: typeof crawl;
  infer: typeof infer;
  search: typeof search;
  localJSON: typeof localJSON;
  processingWindowMs?: number;
};
export function researchRouter(
  deps: Dependencies = { crawl, infer, search, localJSON },
  storage?: { path: string; identity: { tenant: string; user: string } },
) {
  const router = Router();
  const state: ResearchState = {
    sessionId: randomUUID(),
    revision: 0,
    subject: "churches",
    area: "Bakersfield",
    candidates: [],
    page: 0,
    hasMore: true,
    searching: false,
    job: null,
  };
  const closeDrafts =
    storage && attachDrafts(router, state, storage.path, storage.identity);
  let controller: AbortController | undefined;
  const changed = () => {
    state.revision++;
  };
  router.get("/state", (req, res) => {
    res.json(
      req.query.session === state.sessionId &&
        String(req.query.revision) === String(state.revision)
        ? { unchanged: true, revision: state.revision }
        : state,
    );
  });
  router.get("/diagnostics", async (_req, res) => {
    const checks = await Promise.allSettled([
      deps.localJSON(
        "/search?format=json&q=churches%20in%20Bakersfield",
        undefined,
        "search",
      ),
      deps.localJSON("/api/tags"),
    ]);
    res.json({
      searxng: checks[0].status === "fulfilled" ? "reachable" : "unavailable",
      ollama:
        checks[1].status === "fulfilled" &&
        Array.isArray(checks[1].value.models) &&
        checks[1].value.models.some((m: any) => m.name === "qwen3.5:4b")
          ? "qwen3.5:4b available"
          : "unavailable",
    });
  });
  router.post("/search", async (req, res) => {
    const { subject, area } = req.body;
    const page = req.body.page ?? 1;
    if (
      [subject, area].some(
        (v) => typeof v !== "string" || !v.trim() || v.length > 120,
      ) ||
      !Number.isSafeInteger(page) ||
      page < 1
    ) {
      res.status(400).json({
        error:
          "Enter a public subject and area (up to 120 characters each); load the next available search page.",
      });
      return;
    }
    if (state.searching) {
      res.status(409).json({
        error:
          "A search is already loading. Your capture can continue separately.",
      });
      return;
    }
    if (
      page > 1 &&
      (subject.trim() !== state.subject ||
        area.trim() !== state.area ||
        page !== state.page + 1)
    ) {
      res
        .status(400)
        .json({ error: "Load the next page of the current search." });
      return;
    }
    state.searching = true;
    changed();
    try {
      const results = (
        await deps.search(subject.trim(), area.trim(), page)
      ).map((c) => ({ ...c, ...classifySource(c.url, c.title) }));
      const prior = page === 1 ? [] : state.candidates;
      const seen = new Set(prior.map((c) => c.url));
      const added = results.filter(
        (c) => !seen.has(c.url) && !!seen.add(c.url),
      );
      state.subject = subject.trim();
      state.area = area.trim();
      state.candidates = [...prior, ...added];
      state.page = page;
      state.hasMore = results.length > 0;
      res.json({
        results: state.candidates,
        page,
        hasMore: state.hasMore,
        added: added.length,
      });
    } catch {
      res.status(502).json({
        error: "Search is unavailable. Check the local connections and retry.",
      });
    } finally {
      state.searching = false;
      changed();
    }
  });
  async function execute(job: ResearchJob, control: AbortController) {
    let windowExpired = false;
    const saveResult = (result: SiteResult) => {
      const index = job.results.findIndex((r) => r.url === result.url);
      if (index >= 0) job.results[index] = result;
      else job.results.push(result);
    };
    const timer = setTimeout(
      () => {
        windowExpired = true;
        control.abort(
          Error(
            "Processing window finished. Resume to continue the retained queue.",
          ),
        );
      },
      deps.processingWindowMs ?? 30 * 60_000,
    ).unref();
    try {
      for (const site of job.sites) {
        if (site.status !== "queued") continue;
        control.signal.throwIfAborted();
        site.status = "running";
        site.phase = "Starting capture";
        changed();
        let pages: Awaited<ReturnType<typeof crawl>> = [];
        try {
          if (site.sourceType === "document") {
            saveResult({
              url: site.url,
              pages: [],
              raw: null,
              validated: [],
              sourceType: site.sourceType,
              status: "unsupported document — manual research required",
            });
            site.status = "failed";
            site.phase = "Document extraction unsupported";
            changed();
            continue;
          }
          const previous = site.expansion
            ? (job.results.find((r) => r.url === site.url)?.pages ?? [])
            : [];
          const fresh = await deps.crawl(site.expansion ?? site.url, {
            single: !!site.expansion,
            signal: AbortSignal.any([
              control.signal,
              AbortSignal.timeout(90_000),
            ]),
            onProgress: (phase) => {
              site.phase = phase;
              changed();
            },
          });
          control.signal.throwIfAborted();
          pages = [...previous, ...fresh];
          delete site.expansion;
          site.phase = "Extracting contacts with local Qwen";
          changed();
          const result = await deps.infer(pages, control.signal, (phase) => {
            site.phase = phase;
            changed();
          });
          const thirdParty = site.sourceType !== "website";
          if (thirdParty && result.coverage)
            result.coverage.reviewReasons.push(
              "Third-party source: verify this contact on the organization’s own website.",
            );
          saveResult({
            url: site.url,
            pages,
            ...result,
            sourceType: site.sourceType,
            classificationReason: site.classificationReason,
          });
          control.signal.throwIfAborted();
          site.status = pages.some((p) => p.status === "captured")
            ? "completed"
            : "failed";
          site.phase =
            site.status === "completed"
              ? "Processed — evidence review required"
              : "No usable page captured";
        } catch {
          if (control.signal.aborted) {
            if (
              pages.length &&
              !job.results.some((r) => r.url === site.url && r.raw)
            )
              saveResult({
                url: site.url,
                pages,
                status:
                  "needs review (capture cancelled before model completion)",
                raw: null,
                validated: [],
              });
            throw control.signal.reason;
          }
          if (!site.expansion)
            saveResult({
              url: site.url,
              pages,
              status:
                "needs review (capture timed out or local model unavailable)",
              raw: null,
              validated: [],
            });
          site.status = "failed";
          site.phase = "Needs review — timed out or unavailable";
        }
        changed();
      }
      job.status = "completed";
    } catch {
      job.status = windowExpired
        ? "paused"
        : control.signal.aborted
          ? "cancelled"
          : "failed";
      job.error =
        job.status === "failed"
          ? "Capture stopped unexpectedly. Completed evidence is available for review."
          : String(control.signal.reason?.message ?? "Cancelled by you.");
    } finally {
      clearTimeout(timer);
      for (const site of job.sites)
        if (["queued", "running"].includes(site.status)) {
          site.status = windowExpired ? "queued" : "cancelled";
          site.phase = windowExpired ? "Waiting — resume queue" : "Cancelled";
        }
      job.finishedAt = new Date().toISOString();
      changed();
    }
  }
  function start(job: ResearchJob) {
    controller = new AbortController();
    job.status = "running";
    delete job.finishedAt;
    delete job.error;
    changed();
    void execute(job, controller);
  }
  router.post("/capture", (req, res) => {
    const urls = req.body.urls;
    if (
      !Array.isArray(urls) ||
      !urls.length ||
      urls.some(
        (u) =>
          typeof u !== "string" || !state.candidates.some((c) => c.url === u),
      )
    ) {
      res
        .status(400)
        .json({ error: "Select candidates from your loaded search results." });
      return;
    }
    if (state.job?.status === "cancelling") {
      res.status(409).json({
        error:
          "Cancellation is settling. Wait for the queue to stop, then add or resume sites.",
      });
      return;
    }
    const job: ResearchJob = state.job ?? {
      id: randomUUID(),
      subject: state.subject,
      area: state.area,
      status: "completed",
      startedAt: new Date().toISOString(),
      sites: [],
      results: [],
    };
    const seen = new Set(job.sites.map((s) => siteKey(s.url, s.sourceType)));
    let added = 0;
    for (const url of new Set<string>(urls)) {
      const c = state.candidates.find((c) => c.url === url)!;
      const classification = classifySource(c.url, c.title);
      const key = siteKey(url, classification.sourceType);
      if (seen.has(key)) continue;
      seen.add(key);
      added++;
      job.sites.push({
        url,
        title: c.title,
        subject: state.subject,
        area: state.area,
        ...classification,
        status: "queued",
        phase: "Waiting in queue",
      });
    }
    state.job = job;
    changed();
    res.status(202).json({ job, added, duplicates: urls.length - added });
    if (
      job.status !== "running" &&
      job.sites.some((s) => s.status === "queued")
    )
      start(job);
  });
  router.post("/expand", (req, res) => {
    const job = state.job;
    const site = job?.sites.find((s) => s.url === req.body.url);
    const result = job?.results.find((r) => r.url === req.body.url);
    if (
      !job ||
      !site ||
      !result ||
      job.status !== "completed" ||
      !pendingPages(result).includes(req.body.link)
    ) {
      res
        .status(409)
        .json({
          error:
            "Finish the queue and select an unchecked link from this site.",
        });
      return;
    }
    site.expansion = req.body.link;
    site.status = "queued";
    start(job);
    res.status(202).json({ job });
  });
  router.post("/resume", (req, res) => {
    const job = state.job;
    if (!job || req.body.jobId !== job.id) {
      res.status(404).json({ error: "Queue not found." });
      return;
    }
    if (["running", "cancelling"].includes(job.status)) {
      res.status(409).json({ error: "The queue is already processing." });
      return;
    }
    for (const site of job.sites)
      if (
        site.status === "cancelled" ||
        (req.body.retryFailed === true && site.status === "failed")
      ) {
        site.status = "queued";
        site.phase = "Waiting to retry";
      }
    res.status(202).json({ job });
    if (job.sites.some((s) => s.status === "queued")) start(job);
  });
  router.post("/cancel", (req, res) => {
    if (!state.job || req.body.jobId !== state.job.id) {
      res
        .status(404)
        .json({ error: "Capture not found. Refresh the research state." });
      return;
    }
    if (["running", "cancelling"].includes(state.job.status)) {
      state.job.status = "cancelling";
      controller?.abort(
        Error("Cancelled by you. Completed evidence is retained."),
      );
      changed();
    }
    res.json({ job: state.job });
  });
  return Object.assign(router, {
    stop: () => {
      controller?.abort(Error("Local research server stopped."));
      closeDrafts?.();
    },
  });
}
