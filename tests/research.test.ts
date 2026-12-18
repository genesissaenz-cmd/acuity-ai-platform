import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  extract,
  validate,
  parseOutput,
  publicAddress,
  publicURL,
  infer,
  type Proposal,
} from "../server/research/core.ts";
const contact = (overrides: Partial<Proposal> = {}): Proposal => ({
  kind: "person",
  name: "Alex Public",
  role: "Pastor",
  email: "alex@example.org",
  phone: "",
  address: "",
  blockId: "b1",
  ...overrides,
});
test("research keeps cards, exact mailto targets, headings and timestamps; hidden content excluded", () => {
  const p = extract(
    '<h1>Team</h1><article><h2>Alex Public</h2><p>Pastor</p><a href="mailto:alex@example.org?subject=Hello">Email</a></article><article><h2>Sam Public</h2><a href="mailto:sam@example.org">Email</a></article><p hidden>hidden@example.org</p><script>evil@example.org</script>',
    "https://example.org/team",
    "2026-12-17T00:00:00Z",
  );
  const b = p.blocks.find((b) => b.personal && b.text.includes("Alex"))!;
  assert.deepEqual(b.mailtoTargets, ["mailto:alex@example.org?subject=Hello"]);
  assert.equal(b.retrievedAt, "2026-12-17T00:00:00Z");
  assert(!JSON.stringify(p).includes("hidden@example.org"));
  const good = validate([contact({ blockId: b.id })], p.blocks)[0]!;
  assert.equal(good.fields.email!.status, "supported");
  const wrong = validate(
    [contact({ blockId: b.id, email: "sam@example.org" })],
    p.blocks,
  )[0]!;
  assert.equal(wrong.fields.email!.value, "");
  assert.equal(
    validate(
      [contact({ blockId: b.id, email: "invented@example.org" })],
      p.blocks,
    )[0]!.fields.email!.status,
    "needs review",
  );
});
test("research blocks general email assignment, conflicts, invalid citations, multi-person ownership and schema violations", () => {
  const p = extract(
    '<p>Alex Public — contact office@example.org</p><article>Alex Public and Sam Public <a href="mailto:shared@example.org">Email</a></article>',
    "https://example.org",
  );
  assert.equal(
    validate([contact({ email: "office@example.org" })], p.blocks)[0]!.fields
      .email!.value,
    "",
  );
  const b = p.blocks.find((b) => b.personal)!;
  const multi = validate(
    [
      contact({ blockId: b.id, email: "shared@example.org" }),
      contact({
        blockId: b.id,
        email: "shared@example.org",
        name: "Sam Public",
      }),
    ],
    p.blocks,
  );
  assert(multi.every((v) => v.fields.email!.status === "ambiguous"));
  assert.equal(
    validate([contact({ blockId: "invented" })], p.blocks)[0]!.fields.name!
      .value,
    "",
  );
  const conflicting = validate(
    [
      contact({ blockId: b.id, email: "shared@example.org" }),
      contact({ blockId: b.id, email: "other@example.org" }),
    ],
    p.blocks,
  );
  assert(conflicting.every((v) => v.fields.email!.value === ""));
  for (const data of [
    { contacts: [{ name: "x" }] },
    { contacts: [], extra: true },
    { contacts: "no" },
    null,
  ])
    assert.throws(() => parseOutput(data));
  assert.deepEqual(parseOutput({ contacts: [contact()] }), [contact()]);
});
test("research egress rejects private addresses and unsafe URLs; JS-only shells unsupported", async () => {
  for (const host of [
    "127.0.0.1",
    "10.1.2.3",
    "169.254.169.254",
    "::1",
    "::ffff:127.0.0.1",
  ])
    await assert.rejects(publicAddress(host));
  for (const url of [
    "file:///etc/passwd",
    "http://user:pass@example.org",
    "https://example.org:8080",
  ])
    assert.throws(() => publicURL(url));
  assert.match(
    extract(
      '<div id="root"></div><script>render()</script>',
      "https://example.org",
    ).status,
    /unsupported/,
  );
});
const expected: Record<string, string[]> = JSON.parse(
  readFileSync("tests/fixtures/research/expected-names.json", "utf8"),
);
for (const id of [
  "calvary",
  "riverlakes",
  "faith",
  "fumc",
  "capk",
  "capk-staff",
])
  test(`Bakersfield fixture: ${id}; static record recall and unsupported email blocking`, (t) => {
    const meta = JSON.parse(
      readFileSync(`tests/fixtures/research/${id}.json`, "utf8"),
    );
    if (!existsSync(`tests/fixtures/research/${id}.html`)) {
      assert.match(meta.status, /fetch failed|unsupported/);
      t.diagnostic(
        "Unverified content: " + meta.status + "; record recall not measurable",
      );
      return;
    }
    const p = extract(
      readFileSync(`tests/fixtures/research/${id}.html`, "utf8"),
      meta.url,
      meta.retrievedAt,
    );
    let captured = 0,
      supported = 0,
      blocked = 0;
    for (const name of expected[id] ?? []) {
      const b =
        p.blocks.find((b) => b.personal && b.text.includes(name)) ??
        p.blocks.find((b) => b.text.includes(name));
      if (!b) continue;
      captured++;
      const v = validate(
        [
          contact({
            name,
            role: "",
            email: "fabricated@example.org",
            blockId: b.id,
          }),
        ],
        p.blocks,
      )[0]!;
      if (v.fields.name!.value) supported++;
      if (!v.fields.email!.value) blocked++;
    }
    assert.equal(blocked, captured);
    assert.equal(captured, expected[id]!.length);
    assert.equal(supported, expected[id]!.length);
    t.diagnostic(
      JSON.stringify({
        expected: expected[id]!.length,
        captured,
        supported,
        missed: expected[id]!.length - supported,
        unsupportedClaimsBlocked: blocked,
        benchmark: "Deterministic annotated-name proposals; not model recall",
      }),
    );
  });

test("local inference uses only public blocks, no redirects, thinking off, and schema validated JSON", async () => {
  const original = globalThis.fetch;
  let called = false;
  try {
    globalThis.fetch = async (input, init) => {
      called = true;
      assert.equal(input, "http://127.0.0.1:11434/api/chat");
      assert.equal(init?.redirect, "error");
      const body = JSON.parse(init!.body as string);
      assert.equal(body.think, false);
      assert.equal(body.model, "qwen3.5:4b");
      assert.equal(body.format.type, "object");
      const blocks = JSON.parse(body.messages[1].content);
      assert.equal(blocks[0].url, "https://example.org/team");
      return new Response(
        JSON.stringify({
          message: {
            content: JSON.stringify({
              contacts: [
                contact({ blockId: "p0-b1", email: "invented@example.org" }),
              ],
            }),
          },
        }),
      );
    };
    const result = await infer([
      extract(
        '<article>Alex Public Pastor <a href="mailto:alex@example.org">Email</a></article>',
        "https://example.org/team",
      ),
    ]);
    assert(called);
    assert.equal(result.validated[0]!.fields.email!.value, "");
    assert.equal(result.raw.contacts[0].email, "invented@example.org");
  } finally {
    globalThis.fetch = original;
  }
});

test("field formats and organization/person boundaries fail closed", () => {
  const p = extract(
    '<article>Alex Public Pastor phone address <a href="mailto:office@example.org">Email</a></article>',
    "https://example.org/team",
  );
  const person = validate(
    [
      contact({
        email: "office@example.org",
        phone: "phone",
        address: "address",
      }),
    ],
    p.blocks,
  )[0]!;
  for (const key of ["email", "phone", "address"])
    assert.equal(person.fields[key]!.value, "");
  const organization = validate(
    [contact({ kind: "organization", email: "office@example.org" })],
    p.blocks,
  )[0]!;
  assert.equal(organization.fields.email!.value, "");
  assert.equal(organization.fields.name!.value, "");
});

test("person identity must match the card heading, not another person mentioned in the text", () => {
  const p = extract(
    '<article><h2>Alex Public</h2><p>Works with Sam Public.</p><a href="mailto:alex@example.org">Email</a></article>',
    "https://example.org/team",
  );
  const card = p.blocks.find((b) => b.personal)!;
  const v = validate(
    [contact({ name: "Sam Public", blockId: card.id })],
    p.blocks,
  )[0]!;
  assert.equal(v.fields.name!.value, "");
  assert.equal(v.fields.email!.value, "");
  const truncated = validate(
    [contact({ name: "Alex Pub", blockId: card.id })],
    p.blocks,
  )[0]!;
  assert.equal(truncated.fields.name!.value, "");
});

test("small local batches retry missing staff cards and report coverage without certifying accuracy", async () => {
  const original = globalThis.fetch;
  const sizes: number[] = [];
  try {
    globalThis.fetch = async (_input, init) => {
      const body = JSON.parse(init!.body as string);
      const blocks = JSON.parse(body.messages[1].content);
      sizes.push(blocks.length);
      assert(blocks.length <= 4);
      const b = blocks[0];
      const c = contact({
        name: b.personLabel,
        blockId: b.id,
        email: "",
        role: "",
      });
      return new Response(
        JSON.stringify({
          message: { content: JSON.stringify({ contacts: [c] }) },
        }),
      );
    };
    const p = extract(
      Array.from(
        { length: 5 },
        (_, i) =>
          `<article><h2>Public Person${String.fromCharCode(65 + i)}</h2><p>Pastor</p></article>`,
      ).join(""),
      "https://example.org/team",
    );
    const result = await infer([p]);
    assert.deepEqual(sizes, [4, 1, 1, 1, 1]);
    assert.equal(result.coverage!.recognizedStaffBlocks, 5);
    assert.equal(result.coverage!.representedStaffBlocks, 5);
    assert.equal(result.coverage!.peopleMissingEmail, 5);
    assert.equal(result.status, "needs review");
    assert(
      result.coverage!.reviewReasons.some((r) =>
        r.includes("no evidence-matched email"),
      ),
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("footer contact columns remain organization evidence, not staff cards", () => {
  const p = extract(
    '<div class="sp-col"><h3>Contact Info</h3><p>Organization Office 123 Public Street</p><a href="mailto:office@example.org">Email</a></div>',
    "https://example.org",
  );
  const b = p.blocks.find((b) => b.emails.length)!;
  assert.equal(b.personal, false);
  assert.equal(
    validate(
      [
        contact({
          kind: "organization",
          name: "Organization Office",
          email: "office@example.org",
          blockId: b.id,
        }),
      ],
      p.blocks,
    )[0]!.fields.email!.value,
    "office@example.org",
  );
});

test("organization phone link evidence is retained; company text is not accepted as a person role", () => {
  const p = extract(
    '<a href="tel:+1-661-555-0100">Call</a><article><h2>Alex Public</h2><p>Public Company</p></article>',
    "https://example.org/contact",
  );
  const phone = p.blocks.find((b) => b.phoneTargets?.length)!;
  assert.deepEqual(phone.phoneTargets, ["tel:+1-661-555-0100"]);
  const general = validate(
    [
      contact({
        kind: "organization",
        name: "",
        role: "",
        email: "",
        phone: "+1-661-555-0100",
        blockId: phone.id,
      }),
    ],
    p.blocks,
  )[0]!;
  assert.equal(general.fields.phone!.status, "supported");
  const person = p.blocks.find((b) => b.personal)!;
  assert.equal(
    validate(
      [contact({ role: "Public Company", blockId: person.id })],
      p.blocks,
    )[0]!.fields.role!.value,
    "",
  );
});
test("interrupted local inference retains earlier validated batches and reports unprocessed cards", async () => {
  const original = globalThis.fetch;
  const control = new AbortController();
  let calls = 0;
  try {
    globalThis.fetch = async (_url, init) => {
      if (++calls === 2) {
        control.abort(Error("fixture cancellation"));
        throw control.signal.reason;
      }
      const body = JSON.parse(init!.body as string);
      const input = JSON.parse(body.messages[1].content);
      return new Response(
        JSON.stringify({
          message: {
            content: JSON.stringify({
              contacts: input.map((b: any) =>
                contact({
                  name: b.personLabel,
                  email: "",
                  role: "",
                  blockId: b.id,
                }),
              ),
            }),
          },
        }),
      );
    };
    const p = extract(
      Array.from(
        { length: 6 },
        (_, i) =>
          `<article><h2>Public Person${String.fromCharCode(65 + i)}</h2></article>`,
      ).join(""),
      "https://example.org/team",
    );
    const result = await infer([p], control.signal);
    assert.equal(
      result.validated.filter((v) => v.fields.name?.value).length,
      4,
    );
    assert.equal(result.coverage!.unmatchedStaffBlockIds.length, 2);
    assert(
      result.coverage!.reviewReasons.some((r) => r.includes("interrupted")),
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("Discovery static and script-populated destinations remain separate from the office", async () => {
  const { inspectButtons } = await import("../server/research/buttons.ts");
  const html = readFileSync(
    "tests/fixtures/research/discovery-buttons.html",
    "utf8",
  );
  const page = extract(html, "https://www.ilovediscovery.church/our-staff");
  await inspectButtons(page, html);
  const cards = page.blocks.filter((b) => b.button);
  assert.deepEqual(
    cards.map((b) => b.button!.method),
    ["static", "rendered"],
  );
  assert.equal(page.contactButtons!.at(-1)!.targets.length, 0);
  for (const card of cards) {
    const name = card.personLabel!,
      email = name.split(" ")[0].toLowerCase() + "@ilovediscovery.church";
    const check = (address: string) =>
      validate(
        [contact({ name, email: address, blockId: card.id })],
        page.blocks,
      )[0].fields.email.value;
    assert.equal(check(email), email);
    assert.equal(check("office@example.org"), "");
    assert.equal(check(cards.find((c) => c !== card)!.emails[0]), "");
  }
  assert(
    page.blocks.some(
      (b) => !b.personal && b.emails.includes("office@example.org"),
    ),
  );
});

test("Discovery Next hydration keeps explicit staff contacts and withholds ambiguous or office links", () => {
  const html = readFileSync(
    "tests/fixtures/research/discovery-next-hydration.html",
    "utf8",
  );
  const url = "https://www.ilovediscovery.church/our-staff";
  const retrievedAt = "2026-12-17T22:03:36.390Z";
  const page = extract(html, url, retrievedAt);
  const structured = page.blocks.filter(
    (block) => block.structuredEvidence?.format === "next-rsc",
  );
  const expected: Record<string, string> = {
    "brennan@ilovediscovery.church": "Brennan LaMar",
    "jessenia@ilovediscovery.church": "Jessenia Marines",
    "robert@ilovediscovery.church": "Robert Marines",
    "kevin@ilovediscovery.church": "Kevin Earnest",
    "nic@discoverybakersfield.com": "Nic Gagliardi",
    "robert@discoverybakersfield.com": "Robert Marines",
  };
  assert.equal(structured.length, 6);
  for (const [email, name] of Object.entries(expected)) {
    const block = structured.find(
      (candidate) => candidate.emails[0] === email,
    )!;
    assert(block, `missing explicit structured evidence for ${email}`);
    assert.equal(block.personLabel, name);
    assert.equal(block.url, url);
    assert.equal(block.retrievedAt, retrievedAt);
    assert.match(block.structuredEvidence!.path, /^script\[\d+\]\.rsc:/);
    assert.match(
      block.structuredEvidence!.source,
      new RegExp(email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    );
  }
  assert.deepEqual(
    page.unresolvedStructuredContacts?.map((item) => item.email),
    ["shared@example.org"],
  );
  assert(
    !page.blocks.some((block) => block.emails.includes("shared@example.org")),
  );

  const unique = structured.filter(
    (block) => !block.emails[0]!.startsWith("robert@"),
  );
  for (const block of unique) {
    const result = validate(
      [
        contact({
          name: block.personLabel!,
          email: block.emails[0]!,
          blockId: block.id,
        }),
      ],
      page.blocks,
    )[0]!;
    assert.equal(result.fields.email!.value, block.emails[0]);
    assert.equal(result.fields.email!.status, "supported");
  }

  const roberts = structured.filter(
    (block) => block.personLabel === "Robert Marines",
  );
  assert.equal(roberts.length, 2);
  const conflicting = validate(
    roberts.map((block) =>
      contact({
        name: block.personLabel!,
        email: block.emails[0]!,
        blockId: block.id,
      }),
    ),
    page.blocks,
  );
  assert(
    conflicting.every((result) => result.fields.email!.status === "ambiguous"),
  );
  assert(conflicting.every((result) => result.fields.email!.value === ""));

  const office = page.blocks.find(
    (block) => block.structuredEvidence?.format === "json-ld",
  )!;
  const officeEmail = "office@ilovediscovery.church";
  assert.equal(office.personal, false);
  assert.equal(office.emails[0], officeEmail);
  assert.equal(
    validate(
      [
        contact({
          name: "Discovery Church",
          email: officeEmail,
          blockId: office.id,
        }),
      ],
      page.blocks,
    )[0]!.fields.email!.value,
    "",
  );
  assert.equal(
    validate(
      [
        contact({
          kind: "organization",
          name: "Discovery Church",
          email: officeEmail,
          blockId: office.id,
        }),
      ],
      page.blocks,
    )[0]!.fields.email!.value,
    officeEmail,
  );
});

function associationFixture(id: string) {
  const path = "tests/fixtures/research/" + id;
  const meta = JSON.parse(readFileSync(path + ".json", "utf8"));
  return extract(
    readFileSync(path + ".html", "utf8"),
    meta.url,
    meta.retrievedAt,
  );
}

test("FUMC named link stays in its row", () => {
  const p = associationFixture("fumc");
  const owner = p.blocks.find((b) => b.personLabel === "Jason Thornton")!;
  const email = "pastor@bakersfieldmethodist.church";
  assert.deepEqual(owner.mailtoTargets, ["mailto:" + email]);
  assert.equal(
    validate(
      [contact({ blockId: owner.id, name: owner.personLabel!, email })],
      p.blocks,
    )[0]!.fields.email!.value,
    email,
  );
  assert(
    !p.blocks.some(
      (b) => b.personal && b !== owner && b.emails.includes(email),
    ),
  );
  const split = extract(
    '<section><h3>Alex Public</h3></section><section><a href="mailto:a@example.org">Email Alex</a></section>',
    p.url,
  );
  assert(!split.blocks.some((b) => b.personal && b.emails.length));
});

test("RiverLakes shares one mailbox across five distinct elder cards", async () => {
  const p = associationFixture("riverlakes");
  const email = "elderb@riverlakeschurch.org";
  const elders = p.blocks.filter((b) => b.emails.includes(email));
  assert.equal(elders.length, 5);
  const claims = elders.map((b) =>
    contact({ name: b.personLabel!, blockId: b.id, email }),
  );
  assert(
    validate(claims, p.blocks).every(
      (v) => v.fields.email!.status === "shared" && !v.fields.email!.value,
    ),
  );
  const controller = new AbortController();
  controller.abort();
  const result = await infer([p], controller.signal);
  assert.equal(result.sharedContacts!.length, 1);
  assert.equal(result.sharedContacts![0]!.entries.length, 5);
});

test("CAPK staff and board use separate sources and deterministic footer contacts", async () => {
  for (const [id, path] of [
    ["capk", "board-of-directors"],
    ["capk-staff", "staff"],
  ] as const) {
    const page = associationFixture(id);
    assert.equal(new URL(page.url).pathname, "/about/" + path + "/");
    assert.deepEqual(
      page.blocks
        .filter((b) => b.personal)
        .map((b) => b.personLabel)
        .sort(),
      [...expected[id]!].sort(),
    );
    page.blocks = page.blocks.filter((b) => b.organization);
    const result = await infer([page]);
    assert(result.validated.every((v) => v.kind === "organization"));
    for (const value of [
      "CAPKFoundation@CAPK.org",
      "661-336-5236 ×1156",
      "1300 18th Street, Suite 200. Bakersfield, CA 93301",
    ])
      assert.equal(
        result.validated
          .flatMap((v) => Object.values(v.fields))
          .filter((f) => f.value === value).length,
        1,
      );
  }
});

test("unclassified section links and labeled office contacts stay separate", async () => {
  const page = extract(
    '<section><h3>Alex Public</h3><p>Director</p><a href="mailto:alex@example.org">Email</a></section><section><h3>Contact Us</h3><p>123 Main Street, Bakersfield, CA 93301</p><p>(661) 555-0101</p><a href="mailto:office@example.org">Email</a></section>',
    "https://example.org",
  );
  const card = page.blocks.find((b) => b.personal)!;
  assert.equal(card.personLabel, "Alex Public");
  assert.deepEqual(card.emails, ["alex@example.org"]);
  const result = await infer([
    { ...page, blocks: page.blocks.filter((b) => b.organization) },
  ]);
  assert.deepEqual(
    result.validated.flatMap((v) =>
      Object.values(v.fields)
        .map((f) => f.value)
        .filter(Boolean),
    ),
    [
      "123 Main Street, Bakersfield, CA 93301",
      "(661) 555-0101",
      "office@example.org",
    ],
  );
});

test("CAPK supervisor role cites staff card independently of the footer", () => {
  const page = associationFixture("capk-staff");
  const card = page.blocks.find(
    (b) => b.personLabel === "Annelisa Corona-Perez",
  )!;
  const role = "Community Development Supervisor";
  const row = validate(
    [
      contact({
        name: card.personLabel!,
        role,
        blockId: card.id,
        email: "CAPKFoundation@CAPK.org",
      }),
    ],
    page.blocks,
  )[0]!;
  assert.equal(row.fields.role!.value, role);
  assert.equal(row.fields.email!.value, "");
});

test("CAPK board keeps cited names through omitted and empty Qwen replies", async () => {
  const page = associationFixture("capk");
  const original = globalThis.fetch;
  try {
    for (const omitAll of [false, true]) {
      globalThis.fetch = async (_, init) => {
        const request = JSON.parse(String(init?.body));
        const input = JSON.parse(
          request.messages[1].content,
        ) as typeof page.blocks;
        const contacts = input.flatMap((b) => {
          if (omitAll || b.personLabel === "Mike Riar") return [];
          const name =
            b.personLabel === "Chei Whitmore" ||
            (input.length > 1 && b.personLabel === "Janea Roberts")
              ? ""
              : b.personLabel!;
          return [
            contact({
              blockId: b.id,
              name,
              email: "",
              role: name === "Lillian Brust" ? "Clifford and Bradford" : "",
              address: page.url,
            }),
          ];
        });
        return Response.json({
          message: { content: JSON.stringify({ contacts }) },
        });
      };
      const result = await infer([page]);
      const people = result.validated.filter((v) => v.kind === "person");
      assert.equal(result.coverage!.modelFailures, 0);
      assert.equal(result.coverage!.representedStaffBlocks, 16);
      assert.deepEqual(
        people.map((v) => v.fields.name!.value).sort(),
        [...expected.capk!].sort(),
      );
      assert.equal(result.raw.retainedNames.length, omitAll ? 16 : 2);
      for (const row of people) {
        const name = row.fields.name!.value;
        assert.equal(
          result.blocks.find((b) => b.id === row.blockId)?.personLabel,
          name,
        );
        assert.equal(row.fields.name!.status, "supported");
        const roles: Record<string, string> = {
          "Kevin Burton": "Board Chair",
          "Ariana Joven": "Vice Chair",
          "Denise Boshers": "Certified Public Accountant",
        };
        assert.equal(row.fields.role!.value, roles[name] ?? "");
        for (const key of ["email", "phone", "address"])
          assert.equal(row.fields[key]!.value, "");
        if (omitAll || ["Mike Riar", "Chei Whitmore"].includes(name))
          assert.equal(row.status, "needs review");
      }
    }
  } finally {
    globalThis.fetch = original;
  }
});

test("card evidence survives omissions and rejects URLs and organization contacts", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      Response.json({ message: { content: '{"contacts":[]}' } });
    const result = await infer([associationFixture("riverlakes")]);
    const people = result.validated.filter((v) => v.kind === "person");
    assert.equal(people.length, 18);
    assert.equal(people.filter((v) => v.fields.email!.value).length, 13);
    assert.equal(
      people.filter((v) => v.fields.email!.status === "shared").length,
      5,
    );
    assert.equal(result.sharedContacts!.length, 1);
    assert(
      people.every((v) => v.fields.role!.value && v.status === "needs review"),
    );
    const staff = await infer([associationFixture("capk-staff")]);
    assert.equal(
      staff.validated.find((v) => v.fields.name!.value === "Jeremy Tobias")!
        .fields.role!.value,
      "President / Chief Executive Officer",
    );
    const url = "https://example.org/team/123";
    const p = extract(
      "<article><h2>Alex Public</h2><p>" +
        url +
        '</p><a href="mailto:team@example.org">Email</a></article><footer><a href="mailto:team@example.org">Team</a></footer>',
      url,
    );
    const row = validate(
      [contact({ address: url, email: "team@example.org" })],
      p.blocks,
    )[0]!;
    assert.equal(row.fields.address!.value, "");
    assert.equal(row.fields.email!.value, "");
  } finally {
    globalThis.fetch = original;
  }
});

test("draft review distinguishes absent, unavailable, unresolved and rejected evidence", async () => {
  const { review, pendingPages } = await import("../server/research/review.ts");
  const page = associationFixture("faith");
  page.links = [];
  const b = page.blocks.find((b) => b.personal)!;
  const validated = validate(
    [
      contact({
        name: b.personLabel!,
        blockId: b.id,
        email: "",
        role: "Pastor",
      }),
    ],
    page.blocks,
  );
  const site = {
    url: page.url,
    pages: [page],
    status: "needs review",
    blocks: page.blocks,
    validated,
    raw: null,
    coverage: {
      recognizedStaffBlocks: 1,
      representedStaffBlocks: 1,
      unmatchedStaffBlockIds: [],
      withheldFields: 0,
      peopleMissingEmail: 1,
      modelFailures: 0,
      otherBlocksRetained: 0,
      reviewReasons: [],
    },
  };
  const email = () => review(site)[1]!.fields.find((f) => f.key === "email")!;
  assert.equal(email().status, "Not found on pages checked");
  const extra = {
    ...page,
    url: new URL("/team", page.url).href,
    status: "fetch failed",
  };
  site.pages.push(extra);
  assert.equal(email().status, "Page unavailable");
  extra.status = "captured";
  site.blocks = [b];
  assert.equal(email().status, "Not published on reviewed site pages");
  page.links = [new URL("/contact", page.url).href];
  assert.equal(pendingPages(site).length, 1);
  assert.equal(email().status, "Not found on pages checked");
  const fields = review(site, {
    [b.id + ".role"]: { decision: "reject" },
    [b.id + ".name"]: { decision: "edit", value: "Edited name" },
  })[1]!.fields;
  assert.equal(fields[0]!.status, "Needs review");
  assert.equal(fields[1]!.value, "");
  assert.equal(fields[1]!.status, "Rejected");
});
