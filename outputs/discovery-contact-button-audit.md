# Discovery Church rendered email button audit

Run date: 2026-12-17. Five-site before snapshot: `five-before.json`; fresh local rerun: `five-after.json`.

## Discovery trace

- **Fetch and discovery:** Static HTML fetched for `https://www.ilovediscovery.church/`, `/our-staff`, and `/about`. The homepage and about page had no staff contact blocks. `/our-staff` supplied the two named cards.
- **HTML / staff card evidence:** The fetched `/our-staff` HTML contains `<h3>Jason Hanash</h3><a class="lnk" href="mailto:jason@ilovediscovery.church">Contact Jason</a>` and `<h3>Veronica Hanash</h3><a class="lnk" href="mailto:veronica@ilovediscovery.church">Contact Veronica</a>`. Both are static `mailto:` anchors; browser rendering was not needed for this live site.
- **Original extraction:** The two anchors were preserved as individual link blocks with headings, addresses, and exact mailto targets, but were tagged `personal: false`.
- **Original local Qwen output:** Qwen returned Jason Hanash with `jason@ilovediscovery.church` and Veronica Hanash with `veronica@ilovediscovery.church`, schema valid.
- **Original validation — loss point:** The validator could not prove either address belonged to the named person because the anchor blocks were non-personal. It blanked both names and email values and marked them `needs review`. This was the precise point where export results lost the contacts; fetch and Qwen did not lose them.
- **Fresh capture and validation:** Named contact buttons are now linked to their enclosing staff heading and retained with exact markup, source URL, and retrieval time. Qwen returned both records again. Both names and emails now validate as `supported`. The shared, unscoped header buttons remain unassigned to a person.

## Rendered fallback and safety

Static extraction remains first. When an email-style contact button has no address, a bounded local Chrome/Playwright pass renders the fetched HTML offline in a sandboxed iframe, blocks network requests, waits briefly for inline scripts, and reads populated attributes or inline handler source. It does not click buttons or navigate to mailto. The regression fixture resolves Veronica's script-populated button, keeps Jason's static button, and verifies a general office address is not attributed to either person. It also keeps an unresolved Taylor button unreadable rather than guessing.

In the five-site rerun, every inspected Discovery email-style button had a readable static destination. No unreadable email-style contact button appeared in the captured pages. The fixture's Taylor button remains unresolved by design. The St Philip page could not be fetched, and Yelp was disallowed by robots.txt; their buttons could not be inspected.

## Five-site rerun

- Discovery Church: 3 pages captured; Jason and Veronica emails supported.
- Yelp directory result: fetch disallowed by robots.txt; no contacts.
- Canyon Hills: 4 pages captured; organization email `hello@canyonhills.com` supported; six unsupported person fields withheld for review.
- St Philip the Apostle: fetch failed; no contacts.
- Sovereign Grace Church: 3 pages captured and one page fetch failed; `info@sgcb.org` supported as organization contact; ambiguous person fields withheld for review.

The rerun called only the configured local Ollama model. No profiles or production records were written.

## Checks

- `npm run build`: passed.
- `npm test`: 108 passed, 0 failed, 12 skipped.
- `git diff --check`: passed.
- Discovery regression verifies static and rendered extraction, exact identity-to-email pairing, office-email isolation, and unresolved destination handling.

## Rendered DOM observation and missed records

An offline Chrome render of the fetched `/our-staff` HTML showed four contact anchors: two shared/header links and the two person-card links. All four had static `mailto:` hrefs; no rendered fallback was needed for Jason or Veronica. The named profile anchors were adjacent to their matching `h3` headings.

The raw HTML also serializes six more email destinations inside inline Next.js hydration data (`brennan@`, `jessenia@`, two `robert@` addresses, `kevin@`, and `nic@`). Those are not DOM links in the fetched page with external scripts blocked, so this capture does not treat them as rendered staff-card evidence or feed them to Qwen. They are a potential missed-record source if Acuity later chooses to parse a site's structured hydration payload. They were not included in the requested before/after Jason and Veronica comparison and were not attributed or exported.

The staff page evidence is sourced from `https://www.ilovediscovery.church/our-staff`, retrieved at `2026-12-17T22:03:36.390Z`.
