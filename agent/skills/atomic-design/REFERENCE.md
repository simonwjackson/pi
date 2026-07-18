# Atomic Design — reference (Brad Frost, Atomic Design, chapter 2)

Source: https://atomicdesign.bradfrost.com/chapter-2/ (© 2016 Brad Frost)

## The chemistry framing

Atomic elements combine into molecules, molecules into organisms; all matter
reduces to a finite set of elements (the periodic table). Interfaces reduce
the same way — Josh Duck's *Periodic Table of HTML Elements* shows every
website is composed from the same finite tag set. The analogy is deliberately
dropped after organisms: templates and pages use language "more appropriate
for our final output" — carrying chemistry into stakeholder conversations
"might cause them to think you're a bit crazy."

## Worked example: the search form, bottom-up

1. **Atoms**: form label, search input, button — each functional but abstract.
2. **Molecule**: label + input + button = search form. "The label atom now
   defines the input atom. Clicking the button atom now submits the form."
   Simple, portable, reusable — droppable anywhere search is needed.
3. **Organism**: the search form joins a logo atom and primary-nav molecule to
   form a **header** — a standalone section seen on almost every site.
4. **Template**: the header applied to a homepage layout, exposing content
   structure (image sizes, heading character lengths — see the Time Inc.
   example).
5. **Page**: real text/images/media poured in; the design system is judged.

## Non-web example: Instagram (native app)

- **Atoms**: icons, text elements, two image types (photo, avatar).
- **Molecules**: bottom nav bar; photo-actions bar (like/comment); simple
  text+image combos.
- **Organism**: the photo card — user info, timestamp, photo, actions, like
  count, caption — "the cornerstone of the entire Instagram experience,"
  stacked in a never-ending stream.
- **Template**: components in layout with the content skeleton exposed
  (handle, avatar, photo, like count, caption as dynamic slots).
- **Page**: real content in place.

Included precisely because atomic design "has nothing to do with web-specific
subjects like CSS or JavaScript architecture."

## Content and design (the chicken and the egg)

> "Content needs to be structured and structuring alters your content,
> designing alters content. It's not 'content then design', or 'content or
> design'. It's 'content and design'." — Mark Boulton

> "You can create good experiences without knowing the content. What you
> can't do is create good experiences without knowing your content structure.
> What is your content made from, not what your content is." — Mark Boulton

Templates are the clean separation (structure skeleton vs final content), but
the two influence each other: the person-block molecule repeated as a skeleton
vs populated with names — if a name wraps to five lines, "we would need to
address that broken behavior at a more atomic level."

## The part and the whole

> "The painter, when at a distance from the easel, can assess and analyze the
> whole of the work from this vantage. He scrutinizes and listens, chooses the
> next stroke to make, then approaches the canvas to do it. Then, he steps
> back again to see what he's done in relation to the whole. It is a dance of
> switching contexts, a pitter-patter pacing across the studio floor that
> produces a tight feedback loop between mark-making and mark-assessing."
> — Frank Chimero, *The Shape of Design*

## Advantages (chapter's summary)

- Traverse abstract ↔ concrete; parts and whole are intertwined and designed
  concurrently.
- A shared language for structure *and* for the content inside it.
- Hierarchy is legible from the names themselves (vs "module"/"component").
- Pages articulating variations (cart counts, first-run states, headline
  lengths, admin affordances) produce **resilient** systems.

## Taxonomy flexibility (GE case)

> "As we showed our initial design system concepts that used the Atomic
> Design taxonomy to our colleagues, we were met with some confused looks.
> […] The evidence was clear, for this to be successful within our
> organization we had to make the taxonomy more approachable."
> — Jeff Crossman, GE Design

GE landed on Principles / Basics / Components / Templates / Features /
Applications. Frost: "Do these labels make sense to you? It doesn't matter."
Atomic design is a buzzword-friendly shorthand and a hierarchy — **not rigid
dogma**.

## One-line summary (Frost's own)

- **Atoms**: UI elements that can't be broken down further; elemental blocks.
- **Molecules**: collections of atoms forming relatively simple components.
- **Organisms**: relatively complex components forming discrete sections.
- **Templates**: components in a layout, demonstrating content structure.
- **Pages**: real content applied to templates, articulating variations, to
  demonstrate the final UI and test the system's resilience.
