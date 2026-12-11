# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-11 · Pricing page states each price once, on its plan card ($2.99 first month / $6.99/mo on Pro, $5.83/mo billed $69.99 yearly on Pro yearly); the FAQ, comparison table and body copy reference the card instead of restating nu — why: Post-launch finding: the same price repeated in 2–3 places invited inconsistency; card is the single source of truth. (from run_a7a70f2f-8bd)

## Open issues
- 2026-12-10 · Audio Tools: home first-screen draft is written and kept in render_draft but never rendered (owner_browser_unavailable, cloud browser held for cost). Next run: render / with states "ready, working, playing, paused" befor — why: Owner chose no extra Cloudflare browser cost this month; the stage cannot produce the one approved drawing, so the build must render or verify from the kept draft, not redraw it. (from run_f3b27ca0-1e0-design)

## Lessons
- 2026-12-11 · Repair run on ver_7427073a: /refund/ RefundPage now renders ctas + FAQ from content/refund.json; .ss-button-secondary color must be declared at ≥ the specificity of the `.ss-* a.ss-button` rule in app/globals.css or it's — why: Future edits to buttons or event tracking here hit the same specificity trap and the same "missing event" question. (from run_b15def57-3b4)
