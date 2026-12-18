# Acuity interface system

## Audit and type

The prior shell used system sans with Inter placed after platform fallbacks, tight workspace heading tracking, repeated optical panels and blur on dense operational content. Card borders competed with form and table dividers. The AI Workspace conversation panels carried nearly as much visual weight as the objective.

The browser study loaded Geist, Inter, Manrope and IBM Plex Sans over the same AI Workspace content and viewport. Inter was selected for the balance between dense label readability, open letterforms and measured title proportions. Geist was similarly compact, Manrope gave supporting labels a rounder character, and Plex gave headings a more technical tone. The shipped Latin variable Inter asset is hosted with the app under the SIL Open Font License. System fonts cover fallback scripts. Font display uses swap. Workspace titles run from 26 to 38 px, panel headings use 15 px, and description text uses 14 px. Statistics and table values use tabular figures.

## Usage

Primitive tokens live in `src/interface-tokens.css` and are loaded by the app shell, spatial overview and standalone rendering lab. They centralize the interface palette, repeated legacy record tones, type scale, corner radii, and shared spacing steps. Use the semantic `--ui-*` aliases for new UI; retain `--ui-palette-*` only when matching a repeated existing base stylesheet color. Keep unique shader, lighting and one-off reflection colors local to the effect that uses them. Shared frontend rules live in `src/interface-system.css`. Use the existing shell and its workspace transitions. Keep titles and supporting copy in the environment. Use graphite for dense records, restrained glass for contextual summaries and the full directional reflection for a single focal editor or inspector. Inputs sit inside a darker inset surface. Menus use an opaque optical gradient for legibility above the scene. The approved Overview framework panel remains the material reference.

Use the semantic text, metadata, accent, edge and divider variables in the stylesheet. Standard containers use a 12 px radius, controls use 8 px and focal glass uses 18 px. Standard workspace groups use a 24 px gap, reduced to 16 px at compact widths. Shared type starts at 8 px for intentionally tertiary annotation and 13 px for body copy. Primary controls use a 44 px target while keeping the surface treatment visually light. Primary actions use pale ice blue. Supporting actions use a low contrast fill and stronger focus outline. Keep existing Lucide icons for actions or navigation with meaningful accessible names. Short transitions preserve feedback; reduced-motion mode stops ambient and decorative movement while retaining brief state feedback.

Use existing accessible controls, dialog semantics and keyboard handlers. Keep dense tables inside their scroll region. Use text for operational status and fixture limitations. Platform native select menus retain OS rendering.

## Workspace changes

| Workspace | Refinement |
| --- | --- |
| Overview | Shared type and numeric alignment, retaining the approved atmosphere, nucleus and task composer. |
| AI Workspace | Glass objective editor, open conversation and example rails, and a quieter context inspector. |
| Assistants | Open result directory paired with a focal detail inspector. |
| Domains | Open navigation rail with a restrained dividing edge and a focal domain detail surface. |
| Knowledge Base | Search and domain filters lead into a selectable reference list and persistent detail inspector for provenance, access roles and content. |
| Skills Studio | Registry controls and dense records use graphite and consistent row spacing. |
| AI Providers | Configuration and status use the common functional treatment. |
| Institutions | Settings and management surfaces use the shared typography, form controls and graphite hierarchy. |
| Users & Roles | Records use consistent table typography, separators and action affordances. |
| Execution History | Log rows scan horizontally within the scroll region with tabular figures. |
| Usage & Costs | Open statistics with dividers above the ledger. |
| Evaluation Lab | Configuration and results use shared form spacing and a denser record surface. |
| Marketing Workflow | Bounded workflow width keeps its editor and action sequence closer together. |
| Tools & Integrations | Configuration and availability use the functional surface and shared controls. |

The route changes are visual and reuse existing data, form handlers and access controls. Some administrative workspaces retain their existing layout and use the shared system. The renderer and route choreography are inherited from the previous implementation.

## Reference notes

Shared navigation, alignment and density draw on [Linear's design refresh](https://linear.app/now/behind-the-latest-design-refresh). Material hierarchy uses [Apple's visionOS guidance](https://developer.apple.com/design/human-interface-guidelines/designing-for-visionos) and the existing Acuity framework panel. Tokens use [Vercel Geist](https://vercel.com/geist) as a system reference. The command palette uses [Raycast](https://www.raycast.com/) as a reference for search hierarchy.

## Verification

TypeScript and the production build passed. The build reports an existing large bundle advisory and notices about directives in Lucide. This pass's unit suite passed 84 of 96 with 12 skips; the focused navigation audit passed 11 of 11; the full browser suite passed 25 of 34 with 9 failures. Five release viewport cases expect a `Synthetic campaigns` string absent from the current campaign workspace. The desktop Knowledge Base workflow matches both the selected result and its inspector title without disambiguation. The skill workflow expects a `Synthetic data lookup` control absent from the current interface. The reference workflow expects the former `summary`-based list structure. The campaign workflow expects a `Create synthetic campaign` action absent from the current interface. These assertions were not hidden by changing application data or weakening the tests. The local bootstrap and references endpoints returned HTTP 200; the reported fetch failure did not reproduce. PostgreSQL strict verification was not run in this pass. An earlier claim of 34 passing browser scenarios does not describe this worktree's current run.

Previous work produced spatial-overview captures, interaction states, type studies, material studies and a renderer motion recording. This pass did not create a new screenshot package for every route or a transition recording. The screenshot script in `work/project03-screenshots.mjs` writes to the shared handoff workspace rather than this checkout.

Dense content and shared search remain free of backdrop blur. A comparative frame timing run, a fresh embedded browser pass and a comprehensive manual screen reader and contrast review are outstanding. Native dropdown appearance depends on platform. Physical device performance, production accessibility and hosted verification remain release gates. Persistent management of registry-defined function and position counts and authorization architecture remain separate work.

## Workspace archetypes and structural rules

- **Spatial exploration.** Overview keeps the nucleus, annotation layer, directory and task composer in its own spatial composition.
- **Intelligence workspaces.** AI Workspace centers the task editor and context. Assistants and Domains pair a directory with a detail inspector.
- **Operational interfaces.** Lead with the registry, relevant filters and one main action. Use tables for dense records and bounded inset editors for creation. Give sensitive lifecycle operations a separate treatment and preserve existing confirmations.

## Overview spatial composition

The nucleus is the primary subject. Keep its platinum particle field ringless and legible against the approved static teal environment; do not add decorative bands or moving color sweeps. Place the short institutional title high on the left, the complete authorized domain directory beneath it, and a compact glass summary on the right. These information surfaces frame the nucleus without competing with its silhouette. The directory remains complete even while the renderer limits the visible annotations to three at a time; labels and leaders follow the rotating domains.

Use one compact “Domains / Functions” header to establish the meaning of the aligned numerical column. Each row shows the value alone, while its accessible name retains the full domain and defined-function count. Keep the summary title concise, put institutional totals first, and leave the manager-role allocation explanation available in the card. Use low contrast dividers and a quiet directional glass surface only for the summary. The main task composer sits under the nucleus as one shallow glass field: scope first, prompt second, and a small review arrow inside the field. This is task preparation, separate from global search, and uses the existing no-inference workspace handoff.

The overview title needs no marketing eyebrow or supporting sentence. Prefer Inter with a lighter display weight, modest tracking and tabular facts. Reserve the environment around the central visualization; align directory, summary and composer to the composition rather than distributing them into equal dashboard columns. Compact layouts stack the same hierarchy and preserve all domains. Keep the three annotations collision-aware and visually secondary to the sphere.

Three browser-rendered arrangements were compared under identical desktop data and camera state. Study A emphasized editorial subtraction, Study B emphasized spatial instrumentation, and Study C combined the two. Study C is the shipped default: it best retains the existing spatial identity while making the information and task interaction quieter and more coherent. Studies remain reachable only with the standalone preview query `?artStudy=a`, `?artStudy=b`, or `?artStudy=c`; there is no user-facing variant selector.

Workspace scenes participate in document flow and share the same heading block and breakpoint-based content insets beneath the shell. The document owns vertical scrolling, with horizontal overflow contained within tables. Route changes reset the document to the top and move focus to main. Footers follow the content and can settle at the bottom of a short workspace. Overview keeps its independent positioning for scene transitions.

The Manage disclosure groups authorized links in Institution, Capabilities and Operations order. Each category has a heading above its own links. Use the existing keyboard disclosure and Escape behavior. At narrow widths the groups stack. Final constrained embedded-window navigation verification remains a separate pass.

Knowledge Base combines search, domain filtering and Add reference in one toolbar. Institution creation sits in the registry toolbar and lifecycle controls are visually distinct. Marketing Workflow keeps the list and inset campaign editor separate and uses a close icon when the editor is expanded. Operational forms use bounded widths where useful, while tables retain room for records and numeric reporting.

## Apple platform design review — December 11, 2026

This is a responsive web application, so macOS guidance informs desktop hierarchy, keyboard use, search, navigation and target comfort; it is not a native AppKit menu-bar implementation. visionOS principles inform material, depth and motion restraint without implying native eye tracking, hand input or adaptive system glass.

| Page | Review against Apple patterns | Action |
| --- | --- | --- |
| Overview | A spatial visualization is meaningful here; its directory, summary and task controls remain understandable 2D surfaces around one focal object. | Keep the three-label limit, static directional frame and selectable domains; provide clear text and keyboard-accessible controls. |
| AI Workspace | The task editor is the primary work surface and conversation history is navigable context. | Preserve the editor’s visual priority, explicit review step, clear execution status and keyboard focus behavior. |
| Assistants | Directory plus inspector matches a familiar split-view pattern and lets selection retain context. | Keep search and domain scope next to results; keep task preparation in the selected assistant’s inspector. |
| Domains | The domain list and selected detail make the hierarchy visible without a nested modal flow. | Retain direct selection, counts, authorization state and readable function disclosures. |
| Knowledge Base | The former full-width accordion hid source content and made selection harder to track. | Replaced it with a selectable list and persistent inspector; filters remain above both and lifecycle actions remain permission-gated. |
| Skills Studio | Registry, validation, versioning and approval form a dense but ordered workflow. | Keep version and approval states explicit, with test and editing content in the selected skill’s detail area. |
| Tools & Integrations | Read-only registry records prioritize capability details over a dashboard summary. | Keep availability, scope and restrictions together and never style disconnected tools as active. |
| AI Providers | Connection setup is a consequential configuration surface. | Keep readiness and connection states explicit and grouped with their configuration; do not imply connectivity from key presence. |
| Institutions | Configuration and lifecycle controls are administrative and should stay distinct from regular workspaces. | Keep tenant scope, identity state and confirmed lifecycle actions explicit. |
| Users & Roles | Roles and membership are high consequence and dense. | Preserve readable row labels, role text, tenant context and separated actions. |
| Execution History | Logs are naturally tabular and may need horizontal scanning. | Keep table scrolling contained, status textual and execution detail available without losing the list. |
| Usage & Costs | Estimates need interpretation alongside their measurements. | Keep source, rate date, estimate basis and fixture limits adjacent to totals. |
| Evaluation Lab | Configuration and results should be distinguishable and repeatable. | Keep scenario inputs grouped and results tied to their originating scenario. |
| Marketing Workflow | Workflow order is the important structure. | Keep the editor bounded, steps readable and primary actions placed at the end of the relevant task. |

The shared shell follows macOS guidance by keeping frequent destinations in primary navigation, grouping less frequent administration in Manage, placing global search in the trailing toolbar area and retaining Command-K. Shared text and controls now have larger baseline sizes and comfortable hit regions. The knowledge directory uses a persistent split view. Dense records stay mostly opaque for legibility; translucency and depth are reserved for navigation and focal summaries. Reduced-motion preferences stop ambient and decorative animations while preserving brief, meaningful control feedback. The Manage disclosure is rendered in a body-level overlay so the WebGL scene cannot cover it; it remains anchored to its trigger, responds to Escape, and works with keyboard activation.

Apple describes visionOS glass as an adaptive system material and advises using depth to establish meaningful hierarchy, not to decorate every element. The web glass treatment is an approximation and does not simulate an adaptive physical environment. visionOS spatial target dimensions and gaze comfort require native device validation and are not claims of this browser UI. The nucleus remains manually rotatable because it represents a data object inside a stable page, not a rotating immersive world. See Apple's [macOS guidance](https://developer.apple.com/design/human-interface-guidelines/designing-for-macos), [spatial layout](https://developer.apple.com/design/human-interface-guidelines/spatial-layout), [materials](https://developer.apple.com/design/human-interface-guidelines/materials), [motion](https://developer.apple.com/design/human-interface-guidelines/motion), [toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars), [buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) and [menus](https://developer.apple.com/design/human-interface-guidelines/menus).
