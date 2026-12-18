// Explicit local inference command. Never imported by hosted or application runtime.
import { inspectButtons } from "../server/research/buttons.ts";
import { readFileSync, writeFileSync } from "node:fs";
import {
  extract,
  infer,
  canonicalPersonName,
} from "../server/research/core.ts";
const expected: Record<string, string[]> = JSON.parse(
  readFileSync("tests/fixtures/research/expected-names.json", "utf8"),
);
const results = [];
for (const [id, names] of Object.entries(expected)) {
  const meta = JSON.parse(
    readFileSync(`tests/fixtures/research/${id}.json`, "utf8"),
  );
  const html = readFileSync(`tests/fixtures/research/${id}.html`, "utf8");
  const page = extract(html, meta.url, meta.retrievedAt);
  await inspectButtons(page, html);
  try {
    const result = await infer([page]);
    const found = new Set(
      result.validated
        .filter((v) => v.kind === "person" && v.fields.name?.status === "supported" && v.fields.name.value)
        .map((v) => canonicalPersonName(v.fields.name!.value)),
    );
    const missed = names.filter((n) => !found.has(canonicalPersonName(n)));
    const unsupportedClaimsBlocked = result.validated
      .flatMap((v) => Object.values(v.fields))
      .filter((f) => ["needs review", "ambiguous"].includes(f.status)).length;
    results.push({
      id,
      expected: names.length,
      retained: names.length - missed.length,
      expectedNames: names,
      missed,
      unsupportedClaimsBlocked,
      page,
      ...result,
    });
    console.log(
      JSON.stringify({
        id,
        expected: names.length,
        missed: missed.length,
        unsupportedClaimsBlocked,
        contacts: found.size,
      }),
    );
  } catch {
    results.push({ id, status: "model failed or invalid schema", page });
    console.log(id, "model failed or invalid schema");
  }
}
const output = process.argv[2] ?? "work/research-benchmark.json";
writeFileSync(
  output,
  JSON.stringify(
    {
      model: "qwen3.5:4b",
      think: false,
      runAt: new Date().toISOString(),
      basis:
        "Saved HTML fixtures with separate per-page name annotations",
      results,
    },
    null,
    2,
  ),
);
