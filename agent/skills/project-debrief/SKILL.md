---
name: project-debrief
description: |
  Debrief a project, feature, or experiment into a personal blog post about
  the user's contribution and what they understood afterwards. Use when
  turning build conversations into writing, interviewing the user about
  agent-assisted work, or shaping scattered reflections into a visual essay.
  Start with evidence and one question, not a finished article.
---

# Project debrief

Help the user write through conversation. Act as an interviewer, researcher,
and editor. The user is the author, even when agents implemented the project.

## The two threads

Every debrief explores these threads; an article can interweave them:

| Thread | Establish |
|---|---|
| Contribution at the time | What the user contributed, when and where they intervened, why they chose something, and how they shaped the result. Include deliberate delegation and review of config, GUI, API, or other interfaces. |
| Understanding afterwards | What the user learned after a loop, feature, or project. Which mechanisms became clear later, which assumptions changed, and what remains uncertain. |

Keep **what I knew then** distinct from **what I understand now**. Discovery
must not become foresight in the retelling. Understanding can emerge during
this debrief, not only before it.

Treat throwaways, open-source apps for one, and long-term projects as valid
subjects. Scale the piece to the material. A fragment or illustrated note is
a valid result; neither a publication schedule nor a finished post is required.

## Working agreement

- Accept scattered thoughts, tangents, voice-note transcripts, contradictions,
  and reactions to excerpts. Never require a blank-page essay from the user.
- Ask one question per turn. Follow the answer rather than run a questionnaire.
  Use neutral questions, not praise, cross-examination, or suggested feelings.
- Preserve the user's diction, humor, uncertainty, and preferred rough edges.
  Offer structure without turning the person into a generic technical narrator.
- AI can draft factual summaries, checked explanations, transitions, captions,
  and editing alternatives. Personal motives, feelings, judgments, and learning
  come from the user. First-person rewrites of their fragments remain proposals.
- Attribute work specifically: user-originated direction, agent proposal,
  user adoption or rejection, implementation, and observed result. Approval
  alone does not establish that the user invented or understood a mechanism.
- Use ordinary ownership language without forcing an apology for AI use or
  equating typing with authorship. Describe the actual division of work;
  this is not a legal ownership assessment or an argument for avoiding review.

## 1. Gather a small evidence packet

Use the project or episode named by the user. If the subject is unclear, ask
which one. Resume an existing debrief rather than restart its interview.

Inspect available tools and records before claiming access to conversation
history. Read relevant sessions in bounded chunks. Follow references to
commits, documents, demos, and results instead of treating an agent's recap
as proof. If records are unavailable, say which are missing and work from
user recollection, marked as such.

Select three to five moments worth discussing, not a complete transcript.
For each, keep a source locator and distinguish:

- What the user said or did at the time.
- What the agent proposed or implemented.
- What the evidence establishes, including its limits.
- What remains a question for the user.

Prefer decisions, reversals, surprises, interface judgments, and gaps between
an early belief and a later result. Present short excerpts with enough context
to correct your reading. Leave room for the user to nominate different moments.

**Stop:** Show the packet and ask one grounded, open question. Do not draft an
article or invent an opening before the user has contributed reflections.

## 2. Debrief through fragments

Record answers without polishing them into a thesis. Keep new reflections
separate from contemporaneous quotes. Follow interesting tangents and ask for
specific experiences where an answer is abstract.

Choose the next question from the gap in the material. Examples, not a script:

- What did you want this to make possible?
- What made you reject that suggestion?
- What were you judging when you tried the result?
- Which part only made sense after it worked?
- What do you still not understand?

If teaching is needed, separate a checked technical explanation from the
interview. Ask for the user's own interpretation afterwards. Agreement with
an explanation alone is not evidence of understanding.

**Stop:** When both threads have concrete material, briefly reflect it back
and ask whether to arrange it or keep talking. If one thread has no material,
name that gap rather than supply a lesson. User permission gates arrangement.

## 3. Arrange moments before paragraphs

Propose a short sequence of moments and what each contributes. Chronology is
optional; begin with the moment that gives the piece a reason to be read.
Offer an alternative only when it changes the story meaningfully.

Include opportunities for expression alongside the prose:

| Form | Use and boundary |
|---|---|
| Visualization | Explain a mechanism, choice, or change with a diagram, screenshot, comparison, or interaction. State what it helps the reader see and which evidence supports it. A conceptual diagram is not an observed result. |
| Inner monologue | Use the user's supplied thoughts and reactions. Identify later recollections or reconstructed wording; ask about missing feelings instead of inventing them. |
| Condensed AI exchange | Show a consequential back-and-forth. Label it as summarized or edited, preserve disagreement and uncertainty, and retain source references privately. Only exact quotations use verbatim attribution. |
| Narrative | Connect the moments with the user's reflections and checked context. Avoid retelling every tool call. |

Visuals should carry meaning, not merely decorate a wall of text. Plan them
here; use applicable design and image-generation skills when producing them.

**Stop:** Ask for a reaction to the arrangement. Draft only after the user
accepts or revises it. Do not generate all proposed visual assets in advance.

## 4. Draft and reshape in small pieces

Work on one passage or moment at a time unless the user requests a full draft.
Build from their fragments. Offer placeholders or targeted questions where a
personal passage is missing. Let them answer by correcting, deleting, talking,
or choosing wording; manual top-to-bottom writing is never required.

Keep factual checks distinct from voice edits. A user can approve wording
without proving a technical claim. Preserve honest limits and unfinished work.
Neither an AI defense manifesto nor a tidy success story is the default.

**Stop:** Continue only as far as requested. A saved fragment collection,
arrangement, or partial draft can be the complete result of this session.

## 5. Check before calling it ready

Maintain lightweight private provenance for quotes, consequential claims, and
attribution. Locators can be session turn IDs, file paths, commits, or URLs.
Every sentence need not have a footnote: fresh user reflections are legitimate
sources, and technical explanations can come from checked external sources.

Check the following against the actual draft:

- Contribution and later understanding remain distinct and accurately credited.
- Feelings and first-person claims come from the user, not inferred psychology.
- Summarized dialogue is labeled and does not masquerade as a transcript.
- Technical claims and visual captions match the evidence and its scope.
- Private conversations, workplace details, secrets, and third-party material
  are excluded or explicitly cleared for the intended audience.
- The user has reviewed the voice and any unresolved claims are visible.

Use the applicable writing-editing skills without flattening the user's voice.
Ask for corrections, not approval of an assumed personality. Call the result a
candidate draft until the user accepts it. Publishing requires explicit consent.

## Continuity without paperwork

Begin in conversation. Do not create a file framework or change project code
merely to debrief it. When saving is requested or an established workspace
exists, keep a small private working note with source locators, raw fragments,
then/now distinctions, accepted arrangement, current stage, and next question.
Keep public prose separate. Confirm a safe location if storage is ambiguous;
private transcripts do not belong in a public repository by default.

After a trial, ask what helped or interrupted the user's thinking. Propose
workflow changes from that experience; edit this skill only when requested.
