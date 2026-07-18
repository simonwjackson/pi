---
name: caliper-parts
description: Author UI for Caliper-consuming apps (lattice stack — Effect atoms, React, TanStack Router) as discoverable parts/segments — prop-driven only at the design-system atom floor, atom-edge-driven everywhere above. Use when building or changing any screen, component, or segment in a repo that mounts into Caliper (coach, pyxis, korri), when splitting a UI atomically, when a component needs fixture/preview state, whenever tempted to write a React component that takes data via props, whenever tempted to size UI by scaling a fixed-width comp (a magic reference width), or when standing up a Caliper-consuming app (establish the intrinsic-token substrate first).
---

# Caliper parts

**The philosophy: one design system codified as atomic design all the way to
the page, where every state of every layer is reachable by injecting data from
outside.** Two injection mechanisms serve that one philosophy:

- **Atom floor (design-system primitives): props.** Atoms are the product's
  visual vocabulary — Button, Sparkline, Eyebrow, Chip — generic and
  product-data-free. They ARE prop-driven: a button that cannot receive a label
  is not a button. Guardrails: props are **presentational only** (strings,
  numbers, unions, nodes, handlers) — never a domain object; an atom never
  imports the model/atom edge. The moment an atom wants a domain type, it is
  actually a molecule.
- **Molecule and up (feature parts): the atom edge.** Every unit of UI is a
  **part** (the user may say "segment") that Caliper discovers by filename and
  renders through the *real* app, reading its data from `useAtomValue` —
  **never from props**. This is Rule zero, and it is mechanical: the catalog
  renders a part as `createElement(Component)` with no props. A part never
  *receives* props — but it may *pass* props down into atoms; the molecule that
  reads the feature atom is where product data binds to the primitive.

Everything — atoms included — keeps the `*.part.tsx` suffix: discovery is how
the design system enters the tool. An atom's part file is **self-fixturing**:
its default export renders with representative built-in defaults, and named
story exports carry variant props in-file (fixture content, not product data).

**No binding/instance files.** Do not author `<Feature><Primitive>` parts
(`WorkingSetLogButton`) whose only job is piping one atom read into one
primitive — that is an *instance*, not an atom, and it pollutes the catalog
with N copies of one visual atom. Dissolve the glue into the parent
molecule/organism. An isolated gallery entry for a pure binding shows nothing
its parent doesn't already show with real seeded data.

The payoff: because every state is modeled as tagged unions read from
source-layer atoms, and the lab pins those atoms to fixtures while deriving the
state list from the machine's tags, **the whole application's state space is
navigable with zero database/backend**. That property only holds if you follow
the structure below.

**Rule one: size by intrinsic constraint, never by scaling a fixed canvas.**
The lab renders the real part at *true physical size* across a device roster
(handheld → TV). A part whose dimensions are all fractions of one reference
width (`--u: 100cqw/390`; `calc(var(--u) * 96)`) is a layering bug: it *zooms*
instead of adapting, and that reference width is a magic number. Parts consume
the consumer's fluid, clamped **design tokens** (bounds, not a reference;
container units, not viewport) and **intrinsic layout idioms** (additive grid,
bounded media, fluid measure); a part never
writes a raw `px` / `cqw` / reference ratio. Rule zero governs *data*; Rule one
governs *dimension*. The intrinsic-token substrate this rule consumes is not
optional or after-the-fact: every Caliper app establishes it **first** (Workflow
step 0), because true physical size across a device roster makes a
reference-width scale a latent bug in every screen. See *Sizing* below.

Full contract, field reference, and gotchas: see [REFERENCE.md](REFERENCE.md).

## The filename convention (how discovery works)

A part is a file: `<Name>.<layer>.part.tsx`, `<layer>` ∈
`page | template | organism | molecule | atom` (atomic order, page→atom).

It must live under a folder whose **first path segment equals the adapter
`id`** (the surfaceId). For an adapter with `id: "coach"`:

```
src/surfaces/coach/train/TrainHome.page.part.tsx
src/surfaces/coach/train/TrainHomeHero.organism.part.tsx
src/surfaces/coach/train/TrainHomePlanCard.molecule.part.tsx
src/surfaces/coach/train/TrainHomeSparkline.atom.part.tsx
```

Wire the glob once (keys must start `./coach/…` to match discovery):

```ts
// src/surfaces/parts-glob.ts  (sits one level above coach/)
// Structural cast, NOT a caliper type import — the app tree must build with
// the tool uninstalled; src/lab/ is the only caliper-import site.
export const partsGlob = import.meta.glob(
  "./coach/**/*.part.tsx",
) as Record<string, () => Promise<Record<string, unknown>>>
// lab entry: createCaliperApp(root, { adapters: [coachAdapter], partsGlob })
```

## Anatomy of a part file

```tsx
// TrainHome.page.part.tsx — the REAL screen, also what production mounts.
export const name = "Train · Home"
export const designPartId = "coach/train-home" // stable id; matches screen.pagePartId
export const surface = true                     // pages/full-surface parts only

export default function TrainHome() {
  // reads real atoms — NO props. Fixtures arrive by seeding these atoms.
  const view = useAtomValue(trainHomeAtom)
  return <TrainHomeHero /> /* …composes child parts, each atom-driven… */
}
```

- `default` export = the self-sufficient component (atom/context-driven).
- Reserved module exports (not stories): `name`, `note`, `surface`,
  `designPartId`, `rootProps`, `classNames`.
- Named **PascalCase** function exports = extra variant stories.
- Named **array** exports whose items each carry `state` = a state gallery.
- Everything else is ignored. Non-PascalCase named exports do nothing.

## Workflow: add a screen or segment

0. **Establish the intrinsic substrate — first, once per app, before any
   part.** App-owned, any file structure, any names. Register the tunable
   design inputs as CSS `@property` (typed; `initial-value` = the app default;
   bare-number factors × `1cqi`/`1cqh`/`1em` at point of use — typed initials
   must be computationally independent); derive ONE container-anchored scale
   (`clamp(floor, anchor·1cqi, cap·1cqh)`) and all type/space steps from it;
   set `font-size` = body and `container-type: size` on the surface scope.
   Caliper discovers registered properties from the CSSOM and scrubs them live
   (`knobHints` optionally refines ranges) — the app puts down standard CSS,
   the tool picks it up. Parts only *consume* the derived tokens. See *Sizing*.
1. **Model state as a tagged union** at the seam (`Result/Exit → FeatureState`,
   cases like `Loading | Ready | LoadError | Defect`). No boolean forests. The
   set of cases lives in the machine's `tags`.
2. **Expose a source-layer atom**: the part reads `useAtomValue(featureAtom)`;
   the *source* is a writable atom the lab can pin. Production wires the live
   layer; the lab swaps a fixture layer and restores the seed on release.
3. **Author the part file(s)** `<Name>.<layer>.part.tsx` under
   `src/surfaces/coach/…`, default-exporting the real component that reads
   atoms. Give the page a `designPartId`.
4. **Decompose atomically**: page → template → organism → molecule → atom, each
   its own `*.part.tsx`. Before decomposing screens, **inventory the design for
   recurring visual atoms** (buttons, sparklines, labels, chips) and author
   them once as prop-driven primitives — don't discover them as duplication
   mid-build. Molecules and up read their slice from atoms/context — never
   props — and bind product data into the primitives; sized from the app's
   derived tokens + intrinsic layout idioms, never a reference-width scale
   (Rule one).
5. **Register in the adapter**: add `screens[]` (`{ label, path, pagePartId }`)
   and `axesForScreen(path)` whose states come from `axisOptionsFromTags(
   Machine.tags)` — derived, never hand-listed.
6. **Seed fixtures**: `makeSeedInitialValues()` (and
   `makeSeedInitialValuesForBinding` for per-state) returns `[atom, value]`
   pairs feeding the real edge.
7. **Verify**: the part appears in the lab gallery under its layer; pinning each
   axis state renders the real case; typecheck + the boundary test pass.

## Sizing: the intrinsic substrate (invariants, not names)

The contract is **semantic — any files, any variable names, any mechanism**:

1. **One anchor.** A single fluid size the whole scale derives from, computed
   from the *container* (`clamp(floor, anchor·1cqi, cap·1cqh)`), bounds
   *grounded* (legibility floor; height-relative or stated-taste ceiling —
   never an arbitrary px, never a reference width).
2. **Everything derives.** Type = anchor · ratioⁿ; space tracks the anchor
   (em-relative; surface `font-size` = body step); radii/measures derived or
   deliberately static; tap targets floored at `44px`.
3. **No reference width, anywhere — and no steep slope either.** Nothing is a
   fraction of a comp width (`100cqw/N`), and the anchor's cqi coefficient must
   be *shallow* (≈1.5–2.5), with the floor set to the design's base size so
   type is **constant across handhelds** and only genuinely large panels lift
   it. A steep coefficient (e.g. 5.5cqi) is a linear function of width — the
   canvas-scale in disguise, zoom without a named reference. Verify by
   measuring a body-token probe at several widths: it should not move.
4. **Layout is intrinsic CSS, not scaled boxes.** Additive grids
   (`repeat(auto-fit, minmax(calc(anchor·N), 1fr))` — denser, not zoomed),
   bounded media (`min(<fluid cqh/cqw>, calc(anchor·N))` so art shares the
   type ceiling), fluid measures (`min(<ch>, <cqi>)`). Thresholds are content
   minimums, never device widths.
5. **Every design decision has one named source.** The substrate is not just
   the size scale: named **text styles** (family stack + weight + tracking +
   leading per role — eyebrow/body/title/display — one decision, one name),
   color roles, hairline, radii. A part never writes a raw family, weight,
   tracking, or leading inline; a style literal repeated across parts is an
   unnamed token — the same bug as a magic number, just smaller.
6. **Tunables are registered properties.** Every input you want scrubbing is a
   CSS `@property` with a typed syntax and an `initial-value` (the app's own
   default). **Registration is the opt-in**: derived tokens, data-conduit
   vars, and internal plumbing stay unregistered and invisible to the tool.
   Don't re-declare a driven property on the surface element itself — register
   + read, so an ancestor write (the lab) can cascade in.

The inversion that keeps Caliper optional: the app puts down standard CSS
(`@property` is a platform feature, meaningful with no tool); Caliper walks the
CSSOM, generates controls (adapter `knobHints` optionally refines), writes
inline vars on the canvas, and releasing restores the app's `initial-value`.
**App code never imports the tool** — the lab entry (`src/lab/`) is the only
caliper-import site, and the app tree must build with caliper uninstalled.

## Scope vs surface (paint is owned, never global)

The token scope (custom properties, font, `container-type`) wraps *every* part,
including atoms that own no surface — so it must **not paint** (no `background`).
Surface paint is a deliberate choice of the parts that ARE surfaces (a
page/template), expressed as an explicit `Surface`/`Screen` primitive or surface
class, so a page can paint a token, gradient, or image without smearing a
background onto every atom.

`previewScope` (the adapter hook wrapping an isolated part in the gallery) owns
three things and paints nothing globally: the **token scope** (so tokens
resolve), a **host backdrop** (an atom has no surface of its own), and
**centering**. Caliper's documented `previewScope` example is a *screen* scope
(`[data-pico].pico-screen`), which bundles surface paint into the token scope —
don't copy that shape; keep scope and surface separate.

## Fidelity: mine the comp, don't eyeball it

Screenshot comparison catches layout drift and nothing else. A comp (esp. a
runnable prototype) is mined along independent axes, each needing its own
pass — run them all before calling fidelity done:

1. **Markup value frequency** — grep the comp for `font:` shorthand, tracking,
   colors/alphas, radii, line-heights; frequency-cluster the values. Clusters
   are *roles*: name each one (a 9-role type ladder was hiding in what looked
   like scatter; two hairline weights; two gutters — screen vs card). Fit the
   type ratio against the cluster inventory (ratioⁿ should *land on* the
   comp's sizes) and extend the ladder rather than crushing its top end.
2. **Geometry** — paddings, gaps, margins, element heights, stroke widths,
   dot radii, max-widths, dasharrays. Constants that repeat across contexts
   (a 22px screen gutter, a 16px card inset) are named tokens, not spacing
   scale approximations.
3. **Copy** — extract every human string (markup text *and* JS state maps) and
   diff against model seeds. **Paraphrase is the worst fidelity loss: it
   survives every visual diff.** Seeds are part of the design — exact dates,
   weights, punctuation (a colon vs a middot is a decision).
4. **Runtime state generators** — the comp's JS (`pill()`, tone maps, verdict
   builders) is the spec for state-dependent styling and copy. **Copy maps to
   states, not slots**: trace each string to the branch that produces it, or
   you'll cross two states' copy and no screenshot will ever tell you.
5. **Chart data** — polyline points are *authored*; they carry the design's
   argument (two lines crossing mid-chart WAS the story). Convert the comp's
   raw coordinates through your renderer's inverse y-mapping; never invent
   "similar-looking" arrays.

**Alternate states are fidelity too.** Strings that belong to other states
(empty cases, target-met, per-item datasets) aren't out of scope — the state
space invariant means they become fixture records + `States` galleries the
same day they're discovered, not "model-scope work, later".

## Hard gotchas

- **surfaceId (parts folder first segment) MUST equal `adapter.id`** or nothing
  is discovered.
- **A part (molecule+) receives no props.** Data comes from seeded
  atoms/context. If a feature part reaches for a prop, add/point a source atom
  instead. Atoms are the exception by design: presentational props only, no
  domain types, no model imports, self-fixturing part file.
- **One visual atom, one atom file.** Six `<Feature>Button.atom.part.tsx`
  files that are one pill is a taxonomy lie — the primitive is the atom;
  bindings dissolve into their parent molecule. Variants are props on the one
  atom (`variant="ghost"`), not sibling files. And **name atoms generically —
  by what they are, not their first use**: the navigation micro-label is
  `NavLink` (glyph as a prop), not `BackLink`; "back" is one binding of it. A
  role-specific name couples the primitive to one screen's usage and invites a
  duplicate when the next role appears.
- **Every part file must pass the keep-test**: it *composes* something, or is
  *reused*, or *shows something in isolation* its parent doesn't — at least one.
  A single styled sentence bound to one field is not a part; dissolve it into
  its template. Same anatomy = same layer (a row of pills cannot be a molecule
  on one screen and an organism on another). Import-order checks can't catch
  this — it's a judgment audit; run it after refactors.
- **Unification must not launder the design.** Extracting a primitive or
  consolidating literals into role tokens is a *refactor* — the rendered values
  must survive it. Calibrate role values against the source design's actual
  clusters (measure, don't invent), keep the source's weights/casing/shapes
  (lowercase copy, card-vs-pill radius), and after any extraction pass,
  **re-audit the primitives against the original comp** — drift hides in the
  averaging.
- **The layer split is mechanically enforceable — enforce it.** A consumer-side
  check should fail the build when an `*.atom.part.tsx` reads the atom edge
  (`useAtomValue`/`useContext`) or imports a feature model, when any part
  carries a font-family/letter-spacing literal, or when a magic dimension
  appears. A feature leaf that reads an atom is a *molecule* — rename it, don't
  exempt it.
- **Never re-implement a screen for the lab.** The page part is the shipped
  screen (one-renderer rule).
- **Effect beta must match Caliper's peer version exactly** or atoms split into
  two instances and seeding silently fails.
- **Don't redeclare a knob's `cssVar` in CSS**; only read `var(--x, fallback)`.
- **No magic reference width.** A `--u: 100cqw/390` canvas ratio, or any raw
  `px` / `cqw` in a part, is a zoom, not a layout — the reference width is a
  magic number (Rule one). Size from the app's derived tokens + intrinsic
  layout idioms; let the device roster, not a reference width, be the range.
  Back it with a consumer-side no-magic-dimensions check.
- **True size reflows; it does not shrink.** At real physical size a narrow
  panel wraps/reflows content the canvas-scale would have zoomed away — that is
  correct, not a bug. Awkward wraps are knob-tuning work: scrub the registered
  inputs live in the lab at true size, then bake the settled values back into
  the `initial-value`s.
- **Never paint the token scope.** A `background` on the scope class that wraps
  every part (or on `previewScope`'s token scope) smears one surface onto atoms
  that own none. Surface is owned by a page/template `Surface` primitive; the
  scope only scopes tokens; the isolated preview owns its own backdrop +
  centering.
