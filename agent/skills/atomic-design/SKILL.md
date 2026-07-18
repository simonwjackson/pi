---
name: atomic-design
description: Classify and structure UI components using Brad Frost's atomic design methodology — atoms, molecules, organisms, templates, pages — with layer tests, naming guidance, and the part/whole mental model. Use when decomposing a UI or design system, deciding which layer a component belongs to (atom vs molecule vs organism), structuring a component library, debating component naming/taxonomy, or reviewing whether a decomposition is honest.
---

# Atomic Design (Brad Frost, ch. 2)

Five stages, one mental model: see the interface as **a cohesive whole and a
collection of parts at the same time**. It is explicitly **not a linear
process** ("step 1 atoms … step 5 pages" is a misreading) and has **nothing to
do with CSS/JS architecture** — it classifies UI design systems regardless of
technology, web or native.

## The five stages — definitions + layer tests

| Stage | Definition | Test: it belongs here if… |
|---|---|---|
| **Atom** | Foundational element that can't be broken down further without ceasing to be functional (label, input, button, icon, heading). | Breaking it apart yields nothing usable. Has innate properties (size, weight) but is abstract until applied. |
| **Molecule** | Simple group of atoms functioning together **as a unit** (label + input + button = search form). | It does *one thing* (single responsibility). The atoms gain purpose only in combination. Portable, reusable. |
| **Organism** | Relatively complex component forming a **distinct section** of the interface (header, product grid, photo card). May contain molecules, atoms, *and other organisms*. | You could point at the page and name it as a standalone section. May be dissimilar parts (header) or one molecule repeated (product grid). |
| **Template** | Page-level object placing components into a **layout**; articulates underlying **content structure**, not final content (image sizes, character lengths). | It's the page's skeleton: "what is your content made *from*, not what your content *is*" (Boulton). |
| **Page** | Specific instance of a template with **real representative content** poured in. | It's what users see and stakeholders sign off. Its job is to **test the system** — if content breaks a pattern, loop back and fix the more atomic level. |

## Classification heuristics (fast calls)

- Group of atoms doing one job → molecule. Add a second job → it's becoming an
  organism or needs splitting.
- "Is it a section?" is the organism question, not "is it big?"
- Same molecule repeated in a grid = an organism (repetition creates a section).
- Templates never carry real copy; pages never invent structure.
- A component's layer comes from its **anatomy**, not its visual loudness or
  where it's first used. Same anatomy ⇒ same layer, everywhere.

## Pages are the test bench — variations are mandatory

Pages must articulate **template variations**: cart with 1 vs 10 items,
dashboard with activity vs first-run suppressed, 40- vs 340-char headline,
admin vs non-admin. Same template, different content states. If a variation
breaks (name wraps to five lines), the fix belongs at the more atomic level.
A design system unproven against real/edge content isn't done.

## The part/whole dance

The method's core advantage: traverse abstract ↔ concrete quickly, like a
painter stepping to and from the canvas (Chimero). Never design atoms in
isolation and "hope everything comes together" — and never ship a whole whose
parts weren't scrutinized alone. When building a component, you're at the
canvas; when reviewing it inside a page with real content, you've stepped
back. Do both, continuously.

## Naming: hierarchy over familiarity — but taxonomy is negotiable

"Component/module" fail because **no hierarchy can be deduced from the
names**; atom/molecule/organism carry order intrinsically. But the taxonomy
is not dogma: GE renamed the stages (Principles/Basics/Components/Templates/
Features/Applications) to get org-wide buy-in. Pick names your team can
actually use; keep the five-stage *structure*.

Deeper material — chemistry framing, Instagram walkthrough, content-and-design
quotes, advantages: see [REFERENCE.md](REFERENCE.md).
