import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { setTimeout as pause } from "node:timers/promises";
import {
  researchRouter,
  type ResearchState,
} from "../server/research/routes.ts";
import { crawl, infer, search, localJSON } from "../server/research/core.ts";
const candidates = Array.from({ length: 20 }, (_, i) => ({
  title: `Public organization ${i}`,
  url: `https://public${i}.example.org/`,
  snippet: "Public fixture",
  engine: "fixture engine",
}));
async function harness(
  deps: Partial<{
    crawl: typeof crawl;
    infer: typeof infer;
    search: typeof search;
    localJSON: typeof localJSON;
    processingWindowMs?: number;
  }> = {},
) {
  const app = express();
  app.use(express.json());
  app.use(
    "/research",
    researchRouter({
      crawl: async (url) => [
        {
          url,
          status: "captured",
          retrievedAt: new Date().toISOString(),
          blocks: [],
          links: [],
        },
      ],
      infer: async () => ({
        blocks: [],
        raw: { contacts: [] },
        validated: [],
        status: "needs review",
        omittedBlocks: 0,
      }),
      search: async () => candidates,
      localJSON: async () => ({ models: [{ name: "qwen3.5:4b" }] }),
      ...deps,
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}/research`;
  return {
    get: async (query = "") =>
      (await (await fetch(base + "/state" + query)).json()) as ResearchState,
    post: async (path: string, body: unknown) => {
      const response = await fetch(base + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    },
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
async function until(work: () => Promise<boolean>) {
  for (let i = 0; i < 200; i++) {
    if (await work()) return;
    await pause(5);
  }
  throw Error("Expected state did not arrive");
}
test("research page can recover server state after reload; pagination adds deduplicated candidates", async () => {
  const pages: number[] = [];
  const h = await harness({
    search: async (_s, _a, page = 1) => {
      pages.push(page);
      return page === 1
        ? candidates
        : [
            candidates[0]!,
            { ...candidates[1]!, url: "https://new.example.org/" },
          ];
    },
  });
  try {
    const empty = await h.get();
    assert.equal(empty.job, null);
    assert.equal(
      (await h.get(`?revision=${empty.revision}&session=old-process`)).job,
      null,
      "A server restart cannot collide with a prior revision",
    );
    assert.equal(
      (
        (await h.get(
          `?revision=${empty.revision}&session=${empty.sessionId}`,
        )) as ResearchState & { unchanged?: boolean }
      ).unchanged,
      true,
    );
    assert.equal(
      (await h.post("/search", { subject: "churches", area: "Bakersfield" }))
        .status,
      200,
    );
    const next = await h.post("/search", {
      subject: "churches",
      area: "Bakersfield",
      page: 2,
    });
    assert.equal(next.status, 200);
    assert.deepEqual(pages, [1, 2]);
    assert.equal((await h.get()).candidates.length, 21);
    assert.equal((await h.get()).page, 2);
    assert.equal(
      (
        await h.post("/search", {
          subject: "new query",
          area: "Bakersfield",
          page: 3,
        })
      ).status,
      400,
    );
  } finally {
    await h.close();
  }
});
test("capture accepts more than three sites, returns immediately, survives reload, permits search and cancels with partial results", async () => {
  let firstWait = true;
  const h = await harness({
    crawl: async (url, { signal, onProgress } = {}) => {
      onProgress?.("Fetching page 1 of up to 4");
      if (url === candidates[1]!.url && firstWait) {
        firstWait = false;
        await pause(10000, undefined, { signal });
      }
      return [
        {
          url,
          status: "captured",
          retrievedAt: new Date().toISOString(),
          blocks: [],
          links: [],
        },
      ];
    },
  });
  try {
    await h.post("/search", { subject: "churches", area: "Bakersfield" });
    const started = await h.post("/capture", {
      urls: candidates.slice(0, 5).map((c) => c.url),
    });
    assert.equal(started.status, 202);
    const id = started.body.job.id;
    await until(async () => (await h.get()).job?.results.length === 1);
    const recovered = await h.get();
    assert.equal(recovered.job!.id, id);
    assert.equal(recovered.job!.sites.length, 5);
    assert.equal(recovered.job!.subject, "churches");
    assert.equal(recovered.job!.status, "running");
    assert.match(recovered.job!.sites[1]!.phase, /Fetching page/);
    assert.equal(
      (await h.post("/search", { subject: "schools", area: "Bakersfield" }))
        .status,
      200,
      "Searching must not be blocked by capture",
    );
    assert.equal(
      (await h.get()).job!.subject,
      "churches",
      "Capture keeps its original query when search changes",
    );
    assert.equal(
      (await h.post("/capture", { urls: [candidates[0]!.url] })).status,
      202,
    );
    assert.equal(
      (await h.post("/capture", { urls: [candidates[5]!.url] })).body.added,
      1,
    );
    assert.equal((await h.post("/cancel", { jobId: "wrong-job" })).status, 404);
    assert.equal((await h.post("/cancel", { jobId: id })).status, 200);
    await until(async () => (await h.get()).job?.status === "cancelled");
    assert.equal((await h.get()).job!.results.length, 1);
    assert(
      (await h.get())
        .job!.sites.slice(1)
        .every((s) => s.status === "cancelled"),
    );
    const duplicate = await h.post("/capture", { urls: [candidates[0]!.url] });
    assert.equal(duplicate.status, 202);
    assert.equal(duplicate.body.added, 0);
    assert.equal((await h.post("/resume", { jobId: id })).status, 202);
    await until(async () => (await h.get()).job?.status === "completed");
    assert.equal((await h.get()).job!.id, id);
    assert.equal((await h.get()).job!.results.length, 6);
  } finally {
    await h.close();
  }
});
test("model failure retains captured pages and does not strand later sites or the next capture", async () => {
  let calls = 0;
  const h = await harness({
    infer: async () => {
      if (++calls === 1) throw Error("fixture model failure");
      return {
        blocks: [],
        raw: { contacts: [] },
        validated: [],
        status: "needs review",
        omittedBlocks: 0,
      };
    },
  });
  try {
    await h.post("/search", { subject: "churches", area: "Bakersfield" });
    assert.equal(
      (
        await h.post("/capture", {
          urls: candidates.slice(0, 4).map((c) => c.url),
        })
      ).status,
      202,
    );
    await until(async () => (await h.get()).job?.status === "completed");
    const job = (await h.get()).job!;
    assert.equal(job.results.length, 4);
    assert.equal(job.results[0]!.pages.length, 1);
    assert.equal(job.sites[0]!.status, "failed");
    assert.equal(job.sites[3]!.status, "completed");
    assert.equal(
      (await h.post("/capture", { urls: ["http://127.0.0.1:11434"] })).status,
      400,
    );
    assert.equal(
      (await h.post("/capture", { urls: Array(51).fill(candidates[0]!.url) }))
        .status,
      202,
    );
    assert.equal((await h.get()).job!.results.length, 4);
    await h.post("/resume", { jobId: job.id, retryFailed: true });
    await until(async () => (await h.get()).job?.status === "completed");
    assert.equal((await h.get()).job!.sites[0]!.status, "completed");
  } finally {
    await h.close();
  }
});

test("research queue grows beyond fifty sites and keeps earlier evidence across searches; website aliases deduplicate", async () => {
  const many = Array.from({ length: 76 }, (_, i) => ({
    ...candidates[0]!,
    url: `https://site${i}.example.org/staff`,
  }));
  const h = await harness({
    search: async (subject) =>
      subject === "first"
        ? many.slice(0, 75)
        : [
            { ...many[0]!, url: "https://www.site0.example.org/about" },
            many[75]!,
          ],
  });
  try {
    await h.post("/search", { subject: "first", area: "Bakersfield" });
    const initial = await h.post("/capture", {
      urls: many.slice(0, 75).map((c) => c.url),
    });
    assert.equal(initial.status, 202);
    assert.equal(initial.body.added, 75);
    await until(async () => (await h.get()).job?.status === "completed");
    const id = (await h.get()).job!.id;
    assert.equal((await h.get()).job!.results.length, 75);
    await h.post("/search", { subject: "second", area: "Bakersfield" });
    const next = await h.post("/capture", {
      urls: ["https://www.site0.example.org/about", many[75]!.url],
    });
    assert.equal(next.body.added, 1);
    await until(async () => (await h.get()).job?.status === "completed");
    assert.equal((await h.get()).job!.id, id);
    assert.equal((await h.get()).job!.results.length, 76);
    assert.equal((await h.get()).job!.sites.at(-1)!.subject, "second");
  } finally {
    await h.close();
  }
});

test("processing windows pause rather than discard the queue, and resumption retains the job", async () => {
  let slow = true;
  const h = await harness({
    processingWindowMs: 20,
    crawl: async (url, { signal } = {}) => {
      if (slow) {
        slow = false;
        await pause(1000, undefined, { signal });
      }
      return [
        {
          url,
          status: "captured",
          retrievedAt: new Date().toISOString(),
          blocks: [],
          links: [],
        },
      ];
    },
  });
  try {
    await h.post("/search", { subject: "churches", area: "Bakersfield" });
    await h.post("/capture", {
      urls: candidates.slice(0, 2).map((c) => c.url),
    });
    await until(async () => (await h.get()).job?.status === "paused");
    const job = (await h.get()).job!;
    assert(job.sites.every((s) => s.status === "queued"));
    await h.post("/resume", { jobId: job.id });
    await until(async () => (await h.get()).job?.status === "completed");
    assert.equal((await h.get()).job!.id, job.id);
    assert.equal((await h.get()).job!.results.length, 2);
  } finally {
    await h.close();
  }
});

test("expand only an unchecked captured link, keeping the original evidence", async () => {
  const url = candidates[0]!.url;
  const link = new URL("/team", url).href;
  const h = await harness({
    crawl: async (target, options) => {
      if (target === link) assert.equal(options?.single, true);
      return [
        {
          url: target,
          retrievedAt: "2026-12-17",
          status: "captured",
          blocks: [],
          links: [link],
        },
      ];
    },
  });
  try {
    await h.post("/search", {
      subject: "churches",
      area: "Bakersfield",
      page: 1,
    });
    await h.post("/capture", { urls: [url] });
    await until(async () => (await h.get()).job?.status === "completed");
    assert.equal(
      (await h.post("/expand", { url, link: "https://other.example/team" }))
        .status,
      409,
    );
    assert.equal((await h.post("/expand", { url, link })).status, 202);
    await until(async () => (await h.get()).job?.status === "completed");
    assert.deepEqual(
      (await h.get()).job?.results[0]?.pages.map((p) => p.url),
      [url, link],
    );
    assert.equal((await h.post("/expand", { url, link })).status, 409);
  } finally {
    await h.close();
  }
});

test("draft history survives reopening and stays scoped to the local operator", async () => {
  const { attachDrafts } = await import("../server/research/drafts.ts");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const folder = mkdtempSync(join(tmpdir(), "acuity-draft-"));
  const url = candidates[0]!.url;
  const page = {
    url,
    retrievedAt: "now",
    status: "captured",
    links: [],
    blocks: [],
  };
  const state: ResearchState = {
    sessionId: "s",
    revision: 1,
    subject: "public",
    area: "city",
    candidates: [],
    page: 1,
    hasMore: false,
    searching: false,
    job: {
      id: "j",
      startedAt: "now",
      status: "completed",
      subject: "public",
      area: "city",
      sites: [],
      results: [
        {
          url,
          pages: [page],
          status: "needs review",
          raw: null,
          validated: [],
        },
      ],
    },
  };
  async function open(user: string, save = false) {
    const app = express();
    app.use(express.json());
    const router = express.Router();
    app.use(router);
    const close = attachDrafts(router, state, join(folder, "drafts.sqlite"), {
      user,
      tenant: "fixture",
    });
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const base =
      "http://127.0.0.1:" +
      (server.address() as { port: number }).port +
      "/drafts";
    try {
      if (save) {
        const request = () =>
          fetch(base, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              url,
              version: 0,
              stamp: "now",
              changes: {
                "organization.name": { decision: "edit", value: "Local draft" },
              },
            }),
          });
        assert.equal((await request()).status, 201);
        assert.equal((await request()).status, 409);
      }
      return await (
        await fetch(base + "?site=" + new URL(url).hostname)
      ).json();
    } finally {
      server.close();
      close();
    }
  }
  try {
    await open("one", true);
    const draft = await open("one");
    assert.equal(draft.status, "draft");
    assert.equal(draft.records[0].fields[0].status, "Needs review");
    assert.equal(draft.pages[0].url, url);
    assert.equal(await open("two"), null);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
