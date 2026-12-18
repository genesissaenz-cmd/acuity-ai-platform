import { parse, parseFragment } from "parse5";
import type { Block } from "./core.ts";

export type UnresolvedPageContact = {
  email: string;
  label: string;
  reason: string;
  format: "next-rsc" | "json-ld";
  path: string;
  source: string;
};

const emailPattern = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;
const maxScriptChars = 500_000;
const maxStructuredBlocks = 100;

function visibleText(markup: string) {
  const root: any = parseFragment(markup);
  const text = (node: any): string =>
    node.nodeName === "#text"
      ? node.value
      : (node.childNodes ?? []).map(text).join(" ");
  return text(root).replace(/\s+/g, " ").trim();
}

function emailValue(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const raw = value.trim();
  const address = /^mailto:/i.test(raw)
    ? raw.slice(7).split(/[?#]/, 1)[0]
    : raw;
  return emailPattern.test(address) ? address : undefined;
}

function scriptTexts(html: string) {
  const root: any = parse(html);
  const found: { text: string; type: string }[] = [];
  function walk(node: any) {
    if (node.tagName === "script") {
      const text = (node.childNodes ?? [])
        .map((child: any) => child.value ?? "")
        .join("");
      found.push({
        text: text.slice(0, maxScriptChars),
        type: node.attrs?.find((a: any) => a.name === "type")?.value ?? "",
      });
      return;
    }
    for (const child of node.childNodes ?? []) walk(child);
  }
  walk(root);
  return found.slice(0, 200);
}

function jsonLdContacts(
  text: string,
  url: string,
  retrievedAt: string,
  startId: number,
) {
  const blocks: Block[] = [];
  const unresolved: UnresolvedPageContact[] = [];
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return { blocks, unresolved };
  }
  let count = 0;
  function visit(value: unknown, path: string) {
    if (!value || typeof value !== "object" || count >= maxStructuredBlocks)
      return;
    if (Array.isArray(value)) {
      value.slice(0, 200).forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    const entity = value as Record<string, unknown>;
    const types = Array.isArray(entity["@type"])
      ? entity["@type"]
      : [entity["@type"]];
    const kind = types.includes("Person")
      ? "person"
      : types.includes("Organization")
        ? "organization"
        : "";
    if (kind && typeof entity.email === "string") {
      const email = emailValue(entity.email);
      const name = typeof entity.name === "string" ? entity.name.trim() : "";
      const source = JSON.stringify({
        "@type": entity["@type"],
        name: entity.name,
        email: entity.email,
      });
      if (email && (kind === "organization" || name)) {
        count++;
        blocks.push({
          id: `structured${startId + blocks.length + 1}`,
          kind: "structured contact",
          heading: name,
          personLabel: kind === "person" ? name : undefined,
          text: [name, email].filter(Boolean).join(" · "),
          emails: [email],
          mailtoTargets: /^mailto:/i.test(entity.email) ? [entity.email] : [],
          url,
          retrievedAt,
          personal: kind === "person",
          structuredEvidence: {
            format: "json-ld",
            path,
            source,
          },
        });
      } else if (email) {
        unresolved.push({
          email,
          label: name,
          reason: "JSON-LD email has no explicit person or organization name",
          format: "json-ld",
          path,
          source,
        });
      }
    }
    for (const [key, child] of Object.entries(entity))
      visit(child, `${path}.${key}`);
  }
  visit(root, "$jsonld");
  return { blocks, unresolved };
}

function nextRscContacts(
  text: string,
  url: string,
  retrievedAt: string,
  startId: number,
) {
  const blocks: Block[] = [];
  const unresolved: UnresolvedPageContact[] = [];
  let count = 0;
  const pushPattern = /self\.__next_f\.push\((\[1,"(?:\\.|[^"\\])*"\])\)/g;
  for (const match of text.matchAll(pushPattern)) {
    if (count >= maxStructuredBlocks) break;
    let payload: unknown;
    try {
      payload = JSON.parse(match[1]!)[1];
    } catch {
      continue;
    }
    if (typeof payload !== "string" || payload.length > maxScriptChars) continue;
    for (const row of payload.split("\n").slice(0, 200)) {
      const colon = row.indexOf(":");
      if (colon < 1) continue;
      let root: unknown;
      try {
        root = JSON.parse(row.slice(colon + 1));
      } catch {
        continue;
      }
      const chunkId = row.slice(0, colon);
      function walk(value: unknown, path: string, depth = 0) {
        if (
          !value ||
          typeof value !== "object" ||
          depth > 32 ||
          count >= maxStructuredBlocks
        )
          return;
        if (Array.isArray(value)) {
          value.slice(0, 200).forEach((child, index) =>
            walk(child, `${path}[${index}]`, depth + 1),
          );
          return;
        }
        const object = value as Record<string, unknown>;
        const cardBlocks = object.blocks;
        if (Array.isArray(cardBlocks)) {
          const headings = cardBlocks
            .filter(
              (block: any) =>
                block?.type === "heading" &&
                typeof block.data?.text === "string",
            )
            .map((block: any) => visibleText(block.data.text))
            .filter(Boolean);
          const roleText = cardBlocks
            .filter(
              (block: any) =>
                block?.type === "paragraph" &&
                typeof block.data?.text === "string",
            )
            .map((block: any) => visibleText(block.data.text))
            .find((value) =>
              /pastor|minister|director|manager|leader|staff|coordinator|deacon|elder/i.test(
                value,
              ),
            );
          for (const [blockIndex, block] of cardBlocks.entries()) {
            const buttons = (block as any)?.data?.buttons;
            if (!Array.isArray(buttons)) continue;
            for (const [buttonIndex, button] of buttons.entries()) {
              const email = emailValue(button?.url);
              if (!email) continue;
              const rawLabel =
                typeof button.text === "string" ? button.text : "";
              const label = visibleText(rawLabel);
              const labelName = label.match(
                /^(?:contact|e-?mail)\s+([\p{L}][\p{L}'-]*)$/iu,
              )?.[1];
              const matchingHeadings = headings.filter(
                (heading) =>
                  /^[\p{Lu}][\p{L}'-]+(?: [\p{Lu}][\p{L}'-]+){1,3}$/u.test(
                    heading,
                  ) &&
                  heading.split(/\s+/)[0]?.toLocaleLowerCase() ===
                  labelName?.toLocaleLowerCase(),
              );
              const source = JSON.stringify({
                heading: headings,
                role: roleText ?? "",
                button: {
                  url: button.url,
                  text: rawLabel,
                  type: button.type,
                },
              });
              const evidencePath = `${path}.blocks[${blockIndex}].data.buttons[${buttonIndex}]`;
              if (matchingHeadings.length !== 1 || headings.length !== 1) {
                unresolved.push({
                  email,
                  label,
                  reason:
                    "Contact button is not uniquely associated with one named staff heading",
                  format: "next-rsc",
                  path: evidencePath,
                  source,
                });
                continue;
              }
              const name = matchingHeadings[0]!;
              count++;
              blocks.push({
                id: `structured${startId + blocks.length + 1}`,
                kind: "structured contact",
                heading: name,
                personLabel: name,
                text: [name, roleText, label].filter(Boolean).join(" · "),
                emails: [email],
                mailtoTargets: /^mailto:/i.test(button.url)
                  ? [button.url]
                  : [],
                url,
                retrievedAt,
                personal: true,
                structuredEvidence: {
                  format: "next-rsc",
                  path: evidencePath,
                  source,
                },
              });
              if (count >= maxStructuredBlocks) break;
            }
          }
        }
        for (const [key, child] of Object.entries(object))
          walk(child, `${path}.${key}`, depth + 1);
      }
      walk(root, `rsc:${chunkId}`);
    }
  }
  return { blocks, unresolved };
}

export function extractStructuredPageData(
  html: string,
  url: string,
  retrievedAt: string,
  existing: Block[] = [],
) {
  const blocks: Block[] = [];
  const unresolved: UnresolvedPageContact[] = [];
  let nextId = existing.length;
  for (const [index, script] of scriptTexts(html).entries()) {
    if (script.text.length >= maxScriptChars) continue;
    let found = { blocks: [] as Block[], unresolved: [] as UnresolvedPageContact[] };
    if (/^application\/ld\+json$/i.test(script.type))
      found = jsonLdContacts(script.text, url, retrievedAt, nextId);
    else if (!script.type || /next/i.test(script.type))
      found = nextRscContacts(script.text, url, retrievedAt, nextId);
    for (const block of found.blocks) {
      nextId++;
      if (
        existing.some(
          (current) =>
            current.emails.includes(block.emails[0]!) &&
            current.personal === block.personal &&
            (!block.personal ||
              current.personLabel === block.personLabel ||
              current.text.includes(block.personLabel!)),
        )
      )
        continue;
      blocks.push({ ...block, id: `structured${nextId}` });
      blocks[blocks.length - 1]!.structuredEvidence = {
        ...block.structuredEvidence!,
        path: `script[${index}].${block.structuredEvidence!.path}`,
      };
    }
    for (const item of found.unresolved) {
      if (existing.some((current) => current.emails.includes(item.email)))
        continue;
      unresolved.push({
        ...item,
        path: `script[${index}].${item.path}`,
      });
    }
  }
  return { blocks, unresolved };
}
