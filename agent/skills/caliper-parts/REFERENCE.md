# Caliper parts — full contract reference

Source of truth: `@simonwjackson/caliper` `src/lab/parts-discovery.ts`,
`src/lab/surface-registry.ts`, `src/lab/model/lab-state-axis.ts`,
`src/lab/model/lab-source-state.ts`, `src/lab/LabSurfaceMount.tsx`,
`src/lab/part-mount/LabPartMount.tsx`. Verify against those when in doubt.

## 1. Discovery: exact path grammar

`parsePartPath` matches this regex:

```
(?:^|/)(?:product/surfaces/web/|\./)([^/]+)/(.+)\.(atom|molecule|organism|template|page)\.part\.tsx$
```

- Group 1 = **surfaceId** — the first segment after `./` (or after
  `product/surfaces/web/`). **Must equal the adapter `id`**; discovery is
  `loadSurfacePartsResult(adapter.id)` and filters `parsed.surfaceId === id`.
- Group 2 = path up to the suffix; `baseName` = its last `/`-segment.
- Group 3 = **layer**.
- Any path containing `/ai-takes/` is skipped (AI-authored runtime parts).

So with a Vite glob run from `src/surfaces/parts-glob.ts`:
`import.meta.glob("./coach/**/*.part.tsx")` → keys `./coach/train/X.atom.part.tsx`
→ surfaceId `coach`. Lazy globs (loader functions) and eager globs (modules)
both work; `configurePartModules` normalizes either.

Stories sort by layer (`page,template,organism,molecule,atom`) then name.

## 2. Export shapes → stories (`storiesFromModule` / `storyFromExport`)

Reserved module-level exports (metadata, never stories):
`default, name, note, surface, rootProps, classNames, designPartId`.

| Export | Becomes | Name | Notes |
|---|---|---|---|
| `default` = component fn | one story | `mod.name` ?? humanized `baseName` | `designPartId`, `note`, `surface` inherited from module; render = `createElement(Component)` **no props** |
| `default` = story-spec `{ render, name?, note?, state?, variants?, presentation?, designPartId? }` | one story | spec.name ?? humanized baseName | `presentation:"surface"` ⇒ `surface:true` |
| `default` = full `Story` (`{id,layer,name,render,…}`) | that story verbatim | — | escape hatch |
| named **PascalCase** fn | one variant story each | humanized export name | e.g. `export function Loading(){…}` |
| named **array** export | one story per item (`name{i}`) | — | if every item has `state`, items cross-link as `variants` (state gallery) |
| named non-PascalCase (not reserved/array) | ignored | — | silently dropped |

`Story` fields (`src/types.ts`): `id, designPartId?, layer, name, note?,
surface?, state?, variants?, aiTakeSlug?, pending?, render`.

`StoryLayer = page | template | organism | molecule | atom`. A `page` (and any
`surface:true` part) is given a sized, framed canvas; others render bare/
content-sized.

## 3. Data injection per layer — the one-renderer rule

The catalog renders a default component as `createElement(Component)` with no
arguments — there is no prop channel at render time. The two layers satisfy
that differently:

- **Atoms (design-system primitives)** are prop-driven in app code
  (presentational props only; no domain types; no model imports). Their part
  files are **self-fixturing**: the default export renders with representative
  built-in defaults, and named PascalCase story exports carry variant props
  in-file. Fixture content lives in the file because it is not product data.
- **Molecules and up (feature parts)** obtain everything from **source-layer
  atoms** (`useAtomValue`, seeded at the edge) or **context** established by
  the page/registry root — never props. They *pass* props down into atoms;
  the molecule reading the feature atom is the binding point. Binding-only
  wrapper parts (`<Feature><Primitive>`) are forbidden — dissolve into the
  parent.

This is the mechanical enforcement of "swap the data, never the mechanism." A
*feature* component that takes `props.data` is a re-implementation surface and
cannot be a part. Pages are the strongest case: the page part is the exact
component production mounts — never a lab-only copy.

## 4. State at the edge (the "no database" property)

Modeling rules (bedrock/lattice):

- Convert runtime primitives to a **tagged union** once at the seam:
  `AsyncResult → FeatureState`, `Exit → CommandState`, response → view model.
  Cases are explicit: `Loading | Ready | LoadError | Defect | Empty | …`.
- The **machine's `tags`** are the single source of truth for the case list.
- The route/part reads a **state atom** (`useAtomValue(featureStateAtom)`).
- The **source** of that state is a *writable* atom holding a `Layer`
  (`featureSourceLayerAtom` / a transport-protocol layer atom). Production wires
  the live layer; the lab pins a fixture layer with `registry.set(sourceAtom,
  fixtureLayer)` and restores the seed on release.

Axes (`LabStateAxis`, `src/lab/model/lab-state-axis.ts`):

- `axesForScreen(path)` returns the axes a screen exposes. Each axis's `states`
  come from `axisOptionsFromTags(Machine.tags)` — **derived, never
  hand-authored**, so a new state can't be added without the axis picking it up.
- `pin(stateId)` swaps the real source atom to the representative fixture for
  that tag; build it with `pinFromTable(table, apply)` (unknown id = no-op).
- `release()` restores the seed. `LAB_AXIS_LIVE` = "let the live machine drive".
- Axis kinds: `single` (one active state) or `multi` (0..n simultaneous).
  `parent` nests an axis under specific parent states (e.g. Launch only when
  Data = Ready).

Because every case is enumerable from tags and reproducible from seeded fixtures
through the real edge, the lab walks the entire app's state space with no
backend. That is the whole point; a screen that needs a live server to appear in
the lab has a layering bug.

## 5. Adapter contract (`LabSurfaceAdapter`)

Required: `id`, `devices`, `makeSeedInitialValues`, `mountSurface`.

`mountSurface(host, { initialValues, history?, dualScreen?, onRegistry? })` must:
- render the **real app** into `host` under an atom `RegistryProvider`,
- seed atoms from `initialValues` (the `[atom, value]` pairs; via
  `useAtomInitialValues`),
- use the injected TanStack `history` (memory history under the lab),
- call `onRegistry(registry)` so the lab can `registry.set(...)` real source
  atoms (inert in production — nothing passes `onRegistry`).
Return `{ router, dispose }`.

Common optional fields:
- `screens: [{ label, path, pagePartId? }]` — routes. `pagePartId` should equal
  the composed page part's `designPartId` (falls back to label ↔ page story
  name). This is how a live device inherits its edges from the page part.
- `axesForScreen(path) → LabStateAxis[]`.
- `knobs: ThemeKnob[]` — each a `cssVar` set on the stage; CSS reads
  `var(--x, fallback)` and must **not** redeclare it.
- `defaultPxPerMm`, `captureCoordinate`, `useControls`, `inputsForScreen`,
  `eventsForScreen`, `sources`, `states`, `makeSeedInitialValuesForBinding`.

Part-level live-edge preview (for previewing sub-parts through real atoms, not
just their baked render):
- `partRegistryRoot` — a `RegistryProvider`-shaped root hosting one part with a
  fresh registry (reports it via `onRegistry`).
- `surfacePartMount(story, binding) → { initialValues, reseedKeys?, node }` —
  mounts the part in that root; `LabPartMount` seeds atoms and re-writes only
  changed pairs on binding edits (no remount).
- `renderSurfacePart(story, binding)`, `surfacePartInputs(story)`,
  `surfacePartEvents(story)`, `previewScope(children)`.

Seeds: `makeSeedInitialValues() → readonly [Atom, value][]` (erased to
`Atom<unknown>`; every seedable atom must be a writable source atom).
`makeSeedInitialValuesForBinding({ sourceId, stateId })` for per-state seeds.

## 6. Input controls (`LabInputControl`)

For inputs/events/axis payload editors: `select | iso-datetime | range |
boolean | object | tagged`. `tagged` (discriminated by `tagField`, default
`_tag`) mirrors a tagged union — the lab renders a case picker with per-case
fields. Values are product-shaped (`LabInputValue`: string | number | boolean |
null | nested record).

## 7. Mount lifecycle (what the lab does)

`LabSurfaceMount`: creates a memory history at the screen path, calls
`adapter.mountSurface`, registers the reported registry with a seed map built
from `initialValues`, mirrors navigation, and on unmount disposes + restores.
Pinning an axis calls `registry.set(sourceAtom, fixture)` on that registry;
releasing restores the seeded value.

## 8. Checklist before you claim a screen is done

- [ ] Every UI unit is a `*.part.tsx` at the right layer under
      `src/surfaces/<id>/…`; molecules+ take no props; atoms take only
      presentational props and their part files are self-fixturing.
- [ ] Each recurring visual primitive exists exactly once at the atom layer
      (variants as props); no `<Feature><Primitive>` binding files; every
      feature leaf that reads the atom edge is labeled molecule or above.
- [ ] A parts-contract check runs with typecheck: atom purity (no atom-edge
      reads/feature-model imports in `*.atom.part.tsx`), no typography
      literals, no magic dimensions.
- [ ] Page part has `designPartId`; adapter `screens[]` references it via
      `pagePartId`.
- [ ] Feature state is a tagged union; `axesForScreen` derives states from
      `Machine.tags` (no hand-listed states).
- [ ] Reads go through source-layer atoms; fixtures seeded via
      `makeSeedInitialValues` as `[atom, value]` pairs.
- [ ] The app's intrinsic substrate exists *before* any part (Workflow step 0):
      `@property`-registered inputs, one container-anchored scale, derived
      semantic tokens; parts only consume the tokens. App tree builds with
      caliper uninstalled.
- [ ] No part contains a raw dimension or reference-width ratio (`px`, `cqw`,
      `100cqw/N`); sizes come from the app's derived tokens + intrinsic layout
      idioms (Rule one).
- [ ] The token scope doesn't paint; surface is owned by a page/template; the
      isolated preview (`previewScope`) supplies token scope + backdrop +
      centering only.
- [ ] The part shows in the lab gallery under its layer; each axis state pins to
      the real case; releasing returns to Live.
- [ ] Typecheck green; Caliper boundary test unaffected; Effect beta matches the
      Caliper peer version.

## 9. Anti-patterns (reject on sight)

- A *feature* component (molecule+) with a `data`/`view`/`lift`/`items` prop.
  → Make it a part reading an atom.
- An atom prop typed as a domain object, or an atom importing the model/atom
  edge. → That's a molecule wearing an atom's name; bind data one layer up.
- N `<Feature><Primitive>` binding parts over one visual primitive
  (`WorkingSetLogButton`, `RestSkipButton`, …). → One prop-driven atom; parents
  bind data.
- A style literal repeated across parts (`letterSpacing: "0.16em"` ×18, a font
  family ×100). → An unnamed token — same bug as a magic reference width; name
  it in the substrate (text styles: family/weight/tracking/leading as one
  decision).
- A lab-only re-implementation of a screen. → Mount the real page part.
- Hand-listed state arrays for a gallery. → `axisOptionsFromTags(tags)`.
- Fixture switching via a component boolean/flag. → Swap the source-layer atom.
- A dimension as a fraction of a reference width (`--u: 100cqw/390`), or a raw
  `px`/`cqw` in a part. → Zoom, not layout; size from the app's derived tokens +
  intrinsic layout idioms (Rule one).
- A `background` on the token/scope class that wraps every part (or on
  `previewScope`'s scope). → Paint is owned by a page/template `Surface`
  primitive; the scope only scopes; the isolated preview owns its backdrop +
  centering.
- Parts outside the `<adapter.id>/` folder, or not named `*.<layer>.part.tsx`.
- A screen that needs a live backend to render in the lab. → Layering bug; fix
  the unit, not the harness.

## 10. Techniques from the field

### Hover states without `!important` (custom-property indirection)

Class `:hover` rules lose to inline styles — unless the inline style reads an
*unset* custom property with the resting value as fallback, and `:hover` sets
the property:

```css
.hov-primary:hover { --hov-bg: var(--signal-hover); }
```

```tsx
style={{ background: "var(--hov-bg, var(--signal-button))" }}
```

No specificity fight, no `!important`; the resting value stays inline where
the part owns it.

### Frequency-scan recipes (comp mining)

```sh
grep -o "font:[0-9]* [0-9.]*px[^;\"]*" comp.html | sort | uniq -c | sort -rn
grep -o "letter-spacing:[-0-9.]*em"    comp.html | sort | uniq -c | sort -rn
grep -o "#[0-9a-fA-F]\{3,6\}\|rgba([^)]*)" comp.html | sort | uniq -c | sort -rn
grep -o "padding:[0-9px .]*\|gap:[0-9]*px\|border-radius:[0-9]*px" comp.html | sort | uniq -c
grep -o "'[^']\{10,95\}'" comp.html | <filter style noise> | sort -u   # copy audit
```

Cluster → name → map every element to its nearest role → list deliberate
deviations explicitly (an empty ledger is the goal, and each entry must be
argued, not assumed).

### Chart-point conversion (inverse mapping)

If the renderer plots `y = H − PAD − v·(H − 2·PAD)`, convert comp-space raw
`y` values with the inverse `v = (H − PAD − y·scale)/(H − 2·PAD)` (scale =
ourViewBoxH/compViewBoxH). One throwaway script per conversion
(`scripts/pts-convert.mjs`), deleted after the arrays land in the model.

### Container units on the container itself

`cqi`/`cqh` in properties **on the container element** resolve against the
*ancestor* container (or viewport) — a container can't query itself. Tokens
defined on the scope work fine on descendants (var substitution resolves at
point of use). Measure fidelity with a probe element *inside* the scope,
never on it.
