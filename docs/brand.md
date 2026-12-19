# Siftwake · Identity guide v1.0

**Know what to build next.**

Siftwake helps app teams compare firsthand observations with competitor feedback, choose an experiment and review what changed after release. Say **SIFT-wake**. “Sift” describes weighing the evidence. The “wake” is what a team can observe after shipping. Write **Siftwake** as one word, with a single capital S.

## The mark

The two tapered cuts in the S suggest the wake of a moving boat. The same curve appears at both ends, joined by a continuous stroke from the original question to the follow-up. Carry the curve into a single illustration or divider on broad surfaces. Leave charts and tables clear for the evidence.

| File | Use |
| --- | --- |
| `lockup.svg` | Primary signature on white, paper or mist. Use 32–36 px high on the site, 30 px in the workspace rail and 24 px on mobile. |
| `lockup-reverse.svg` | White signature for ink or indigo backgrounds. |
| `mark.svg`, `mark-reverse.svg` | Standalone S in indigo or white. Minimum size 16 px. |
| `favicon.svg` | White S on an indigo tile. Use for browser tabs and compact app icons. |

Keep the lockup at its original 324 × 64 ratio. Leave at least a quarter of the mark’s height clear around it. Use the mark alone if a 24 px high lockup cannot fit. Avoid added outlines, glows and gradients. Give the logo the accessible name “Siftwake” once. Hide the SVG from assistive technology when surrounding text already supplies that name.

## Color

Use the shared `tokens.css` file in both products. Keep the SVG paths and tokens identical across releases.

| Token | Color | Role |
| --- | --- | --- |
| `--sw-ink` | `#19192C` | Headlines, body text and dark backgrounds |
| `--sw-indigo` | `#5145E5` | Mark, primary action, links and focus on pale surfaces |
| `--sw-deep` | `#3F33C8` | Hover and pressed states |
| `--sw-mist` | `#EEEDFF` | Active navigation and quiet callouts |
| `--sw-lime` | `#D9F67E` | Small highlights with ink text, focus on dark surfaces |
| `--sw-paper` | `#FAFAFE` | Workspace background behind white reading surfaces |
| `--sw-muted` | `#61627A` | Secondary text and captions |
| `--sw-line` | `#E4E4EF` | Decorative rules and separators |

White on indigo gives 6.30 to 1 contrast. Ink on paper gives 16.58 to 1. Muted text on mist gives 5.14 to 1. Use ink on lime for 14.33 to 1. Lime on white and indigo on ink are too faint for text. Give keyboard focus a visible offset ring. Pair chart colors with labels and counts. Keep positive, negative and uncertain findings visually distinct from selection and action states.

## Type and layout

The outlined lockup uses [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) at weight 790 with custom spacing. Use Bricolage Grotesque at 700–800 for display headlines, tightly spaced with short lines. Use Inter for controls, reading and evidence, with tabular figures for comparison. Reserve IBM Plex Mono for short data labels, dates and identifiers. Let labels wrap at 200% zoom and keep all information available with reduced motion.

## Voice and examples

Write as a researcher helping a teammate choose the next test. Name the question, show the count and denominator, then describe what remains uncertain. Use the same terms across the site, the workspace and exported briefs.

- **Sample finding** — “4 of 12 participants paused at checkout. Two mentioned the annual price.”
- **Next decision** — “Should we show the monthly cost beside the annual total?”
- **Follow-up** — “Review completion rates 7 and 30 days after release.”

Keep fictional records visibly labeled as samples. Distinguish observations from reported opinions and possible explanations. Describe integrations as optional until connected. Avoid promises of automatic collection, universal coverage or guaranteed outcomes.
