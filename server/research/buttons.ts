import { parse, serializeOuter } from "parse5";
import type { Block, Page } from "./core.ts";

function scan(html: string) {
  const found: {
    label: string;
    name: string;
    targets: string[];
    markup: string;
    heading: string;
  }[] = [];
  const children = (n: any) => n.childNodes ?? [];
  const attr = (n: any, k: string) =>
    n.attrs?.find((a: any) => a.name === k)?.value ?? "";
  const hidden = (n: any) =>
    ["script", "style", "template", "noscript"].includes(n.tagName) ||
    n.attrs?.some((a: any) => a.name === "hidden") ||
    attr(n, "aria-hidden") === "true" ||
    /display:\s*none/i.test(attr(n, "style"));
  const text = (n: any): string =>
    hidden(n)
      ? ""
      : (n.value ??
        children(n).map(text).join(" ").replace(/\s+/g, " ").trim());
  function walk(n: any) {
    if (hidden(n) || found.length >= 100) return;
    if (["button", "a"].includes(n.tagName) || attr(n, "role") === "button") {
      const label = text(n) || attr(n, "aria-label");
      const match = label.match(
        /^(?:contact|e-?mail)\s+([\p{L}'-]+(?: [\p{L}'-]+)?)$/iu,
      );
      if (match && !/^(us|me|our team|the office)$/i.test(match[1])) {
        const targets: string[] = [];
        for (const a of n.attrs ?? []) {
          if (
            a.name === "href" ||
            a.name.startsWith("data-") ||
            a.name === "onclick"
          ) {
            const dest = a.value.match(/mailto:[^\s"'<>\x60)]+/gi) ?? [];
            targets.push(...dest);
            if (
              /^data-(email|mail)$/.test(a.name) &&
              /^[^@\s]+@[^@\s]+$/.test(a.value)
            )
              targets.push("mailto:" + a.value);
          }
        }
        let name = "",
          heading = "";
        for (
          let parent = n.parentNode, depth = 0;
          parent && depth < 5;
          parent = parent.parentNode, depth++
        ) {
          const heads = children(parent).filter(
            (x: any) => /^h[1-6]$/.test(x.tagName) && !hidden(x),
          );
          if (!heads.length) continue;
          const title = text(heads[0]);
          if (
            heads.length === 1 &&
            /^[\p{Lu}][\p{L}'-]+(?: [\p{Lu}][\p{L}'-]+){1,3}$/u.test(title) &&
            [title, title.split(" ")[0]].includes(match[1]) &&
            !/office|team|church|staff|contact/i.test(title)
          ) {
            name = title;
            heading = serializeOuter(heads[0]).slice(0, 500);
          }
          break;
        }
        found.push({
          label,
          name,
          targets: [...new Set(targets)],
          markup: serializeOuter(n).slice(0, 1500),
          heading,
        });
      }
    }
    for (const c of children(n)) walk(c);
  }
  walk(parse(html));
  return found;
}
async function render(html: string, signal?: AbortSignal) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({
    channel: "chrome",
    timeout: 5000,
    chromiumSandbox: true,
    args: ["--disable-background-networking", "--disable-extensions"],
  });
  const close = () => void browser.close().catch(() => {});
  const timer = setTimeout(close, 5000);
  signal?.addEventListener("abort", close, { once: true });
  try {
    signal?.throwIfAborted();
    const context = await browser.newContext({
      serviceWorkers: "block",
      acceptDownloads: false,
      offline: true,
    });
    const page = await context.newPage();
    await context.route("**/*", (r) => r.abort());
    // Only execute inline scripts inside an opaque sandbox. No user actions or protocol handoff.
    await page.setContent('<iframe sandbox="allow-scripts"></iframe>');
    const frame = page.frames()[1]!;
    await frame.setContent(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">` +
        html,
      { waitUntil: "domcontentloaded", timeout: 3000 },
    );
    await page.waitForTimeout(650);
    // Read assigned handler source without dispatching a click.
    await frame.evaluate(() => {
      for (const el of Array.from(
        document.querySelectorAll<HTMLElement>("button,a,[role=button]"),
      ).slice(0, 500)) {
        if (!el.hasAttribute("onclick") && typeof el.onclick === "function") {
          const handler = Function.prototype.toString.call(el.onclick);
          if (handler.length < 800 && handler.includes("mailto:"))
            el.setAttribute("data-inspected-handler", handler);
        }
      }
    });
    const dom = await frame.content();
    if (dom.length > 2000000) throw Error("DOM budget");
    return scan(dom);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", close);
    await browser.close();
  }
}
export async function inspectButtons(
  page: Page,
  html: string,
  signal?: AbortSignal,
) {
  const initial = scan(html);
  if (!initial.length) return;
  const missing = initial.filter((b) => !b.targets.length);
  let dynamic: typeof initial = [];
  if (missing.length)
    try {
      dynamic = await render(html, signal);
    } catch {
      signal?.throwIfAborted();
    }
  page.contactButtons = [];
  for (const original of initial) {
    const matches = dynamic.filter(
      (b) => b.name === original.name && b.label === original.label,
    );
    const rendered =
      !original.targets.length &&
      matches.length === 1 &&
      matches[0].targets.length > 0;
    const b = rendered ? matches[0] : original;
    const evidence = { ...b, method: rendered ? "rendered" : "static" };
    page.contactButtons.push(evidence);
    if (!b.name || !b.targets.length) continue;
    const addresses = b.targets.map((t) => t.slice(7).split("?")[0]);
    const block: Block = {
      id: "button" + page.contactButtons.length,
      kind: "contact button",
      heading: b.name,
      personLabel: b.name,
      text: b.name + " " + b.label,
      personal: true,
      emails: addresses,
      mailtoTargets: b.targets,
      url: page.url,
      retrievedAt: page.retrievedAt,
      button: evidence,
    };
    const linked = page.blocks.find(
      (x) =>
        x.linkedStaff &&
        x.personLabel === b.name &&
        x.mailtoTargets.includes(b.targets[0]!),
    );
    if (linked) {
      linked.button = evidence;
      page.blocks = page.blocks.filter(
        (x) => !(x.kind === "a" && x.text === b.label && x.heading === b.name),
      );
      continue;
    }
    page.blocks = page.blocks.filter(
      (x) => !(x.kind === "a" && x.text === b.label && x.heading === b.name),
    );
    page.blocks.push(block);
  }
}
