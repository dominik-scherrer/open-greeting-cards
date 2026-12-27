# Greeting Cards — Architecture Decision Records

Status 2026-09-12. Written during the design interview (grill-with-docs). All ADRs are *proposed* until the design is settled. Companion: `claude/greeting-cards-glossary.md`.

---

# ADR-0001: Personal single-sender project, code published

**Status:** proposed
**Date:** 2026-09-12

## Context

The problem statement — "opening a digital greeting card should feel as exciting as a physical one" — could be built as a product for anyone, a business tool, or a personal tool. Each implies a different system: accounts and authoring UI for a product, brand rules and batch sending for a business tool, none of that for a personal tool.

## Decision

This is a personal tool: Dominik is the only sender. The code may be shared on GitHub, so it must be runnable by others, but nothing is built for other *senders* (no accounts, no multi-tenant, no hosted authoring).

## Rationale

The interesting problem is the recipient's experience, not sender tooling. A single sender can author cards as files or config; a product would spend most of its effort on the part that isn't the point.

Rejected: product for anyone (accounts, moderation, hosting for strangers), business use (brand-bound, low personalization — the opposite of the goal).

## Consequences

Easier: no auth, no user management, cards can be data files; iteration on the experience is cheap.

Harder: "shareable on GitHub" is a real constraint — no secrets in the repo, card content separated from the engine, setup documented so a stranger can send their own card.

## References

- ADR-0002, ADR-0006

---

# ADR-0002: Delivery is a link in a message

**Status:** proposed
**Date:** 2026-09-12

## Context

The card has to reach the recipient somehow: a link in a chat/email, a timed release the recipient is told about, a QR code on a physical object, or an app. Recipients are friends and family on phones and computers; nothing may need installing.

## Decision

The card is delivered as a link the sender pastes into a message (WhatsApp, Signal, email, …). Opening the link on any phone or computer is the whole distribution.

## Rationale

Zero install and zero onboarding for the recipient; works on every device; the sender already has a channel to every recipient.

Rejected for now: QR on a physical object (reintroduces physical mail — defeats "digital only"), native app (install barrier kills casual recipients).

## Consequences

Easier: distribution is solved by existing messengers.

Harder — these are the open design problems that follow directly from this decision:

1. **The link preview is the envelope.** Messengers render an Open Graph preview (title, image) and the URL itself. Anything visible there is seen *before* opening — resolved by ADR-0013.
2. **No postal delay.** A link is openable the instant it arrives. Anticipation cannot come from the mail taking three days — resolved by ADR-0003.
3. **Privacy by unguessable URL.** No login means the URL is the only access control. Card IDs must be unguessable; a card is as private as the message it was sent in.

## References

- ADR-0001, ADR-0003, ADR-0013

---

# ADR-0003: Anticipation is staged inside the page, not calendar-locked

**Status:** proposed
**Date:** 2026-09-12

## Context

With link delivery there is no postal delay (ADR-0002). Anticipation could be manufactured over *days* — a sealed envelope with a countdown that refuses to open before 24 Dec — or over *seconds*, by staging the arrival inside the page itself.

## Decision

Anticipation lives inside the page. The recipient lands on a sealed envelope; the page paces a deliberate beat before the opening gesture completes. There is no date lock in v1.

## Rationale

A lock the recipient cannot influence is frustration, not anticipation — the physical analogue is at most the walk from the mailbox to the table, not a card that refuses to be opened. A date lock also needs a trusted clock (a server), otherwise it is bypassed by changing the device time, and it forces every reader of the message to remember to come back.

Rejected: date lock (can be added later as a per-card option without changing the model, because *sealed* is already a first-class state — ADR-0004); "sender decides per card" (no default means every card is a design decision).

## Consequences

Easier: no server, no clock trust, the whole experience can be static.

Harder: the entire anticipation burden is on craft — pacing, the sealed envelope must be worth looking at, the beat must feel intentional rather than like loading. Shortcutting is settled in ADR-0015.

## References

- ADR-0002, ADR-0004, ADR-0015

---

# ADR-0004: Opening happens once by default, replay on demand

**Status:** superseded by ADR-0036
**Date:** 2026-09-12

## Context

A torn envelope stays torn. Digitally, every visit could replay the ceremony (stateless, simple), or the first visit could be *the* opening and later visits show the open card.

## Decision

The first visit runs the opening ceremony. Every later visit shows the open card directly, with a "watch again" affordance that replays the ceremony without resetting anything.

## Rationale

Irreversibility is part of the thrill, and the tenth forced replay undermines "keeping" — a card on the shelf is open, you don't re-tear the envelope to read it. Replay on demand keeps the ceremony available for showing someone else.

Rejected: always replay (cheap, but turns the ceremony into an obstacle between the recipient and the card).

## Consequences

A card has explicit states: **sealed → opening → open**. Replay re-enters *opening* from *open*.

Harder: "already opened" is state that has to live somewhere — decided in ADR-0007.

## References

- ADR-0003, ADR-0007

---

# ADR-0005: Keeping means a PDF the recipient can download

**Status:** proposed
**Date:** 2026-09-12

## Context

"Keeping" a physical card means it sits on a shelf. Candidates: a permanent URL, a per-recipient shelf of all cards ever received, saving offline (home-screen app, self-contained file), or simply the open state on revisit.

## Decision

The kept form of a card is a **PDF** the recipient can download.

## Rationale

A PDF is the closest digital thing to the physical object: it survives the site disappearing, it can be printed and actually put on a shelf, and it needs no account. It also honestly bounds the hosting commitment — the link may die one day, the PDF doesn't.

Rejected: per-recipient shelf (needs recipient identity — contradicts no-accounts), permanent-URL promise (a hosting commitment for years, unverifiable), home-screen app (recipients won't).

## Consequences

Easier: no identity, no long-term hosting promise.

Harder: **every card needs a static, printable representation — a *still* — even when its inside is animated.** The PDF is the physical-card analogue (front, inside). Production decided in ADR-0009; page layout still open.

## References

- ADR-0006, ADR-0009

---

# ADR-0006: The inside is a hand-placed, LLM-generated illustration; cards are data

**Status:** proposed
**Date:** 2026-09-12

## Context

The inside of the card is in scope, not only the container. The sender's intent: a funny illustration, SVG or animation generated with an LLM and inserted manually.

## Decision

A **card is data**: a folder with a config (recipient, occasion, message) and an inside asset (SVG / animated SVG / image / animation). The engine renders any such folder. There is no in-app authoring; the sender's authoring tool is a text editor plus an LLM.

## Rationale

Fits ADR-0001 exactly: one sender, cards as files, GitHub-shareable without secrets. Keeps the engine small and the creative part where the fun is.

## Consequences

Easier: adding a card is adding a folder; versioning is git.

Harder: the engine must render arbitrary inside assets it did not author — accepted formats and the Still rule are settled in ADR-0016. Assets are the sender's own, so no sanitisation for the personal case; a GitHub fork inherits that trust model.

## References

- ADR-0001, ADR-0005, ADR-0011, ADR-0016

---

# ADR-0007: "Already opened" lives on the recipient's device

**Status:** still holds, but ADR-0036 changes what it is used for
**Date:** 2026-09-12

## Context

ADR-0004 requires remembering that a card was opened. It could be stored per device (browser storage) or per card on a server (first open anywhere marks it).

## Decision

The opened state is stored per **(card, device)** in the browser's local storage. There is no server-side notion of "opened".

## Rationale

The ceremony belongs to the *viewer*, not to the card: if the recipient forwards the link to their partner, the partner deserves their own first opening — a server-side flag would hand them an already-open card. Messenger preview crawlers fetch every URL; a server-side flag would have to tell crawlers from humans, a per-device flag never sees a crawler. And it keeps the site fully static in behaviour.

Rejected: per-card server state (crawler problem, forwarding problem, needs a backend for something the recipient never notices).

## Consequences

Easier: no backend needed for correctness; nothing to secure.

Accepted: opening on the phone and later on the laptop replays the ceremony; a cleared browser replays. Cross-device consistency is explicitly not a goal — replay on demand exists anyway.

## References

- ADR-0004, ADR-0008

---

# ADR-0008: A static site, hosted on own infrastructure (Coolify VPS)

**Status:** proposed
**Date:** 2026-09-12

## Context

ADR-0003, ADR-0007 and ADR-0009 together mean no server-side logic is needed. Hosting candidates: a static PaaS (GitHub Pages, Cloudflare Pages), static plus a tiny beacon for read receipts, or Dominik's own Coolify VPS. And the server could still be given dynamic duties: recording opens, storing cards, rendering on request.

## Decision

The artefact is a **static site**: the server serves built files and nothing else. It runs on Dominik's Coolify VPS under his own domain — a hosting choice, not an architecture.

## Rationale

The infrastructure and domain already exist; full control over response headers (Open Graph for the link preview), URL scheme and caching. Keeping the server dumb keeps ADR-0007's reasoning intact (no crawler-vs-human problem) and means a GitHub forker can host the same build anywhere — GitHub Pages included.

Rejected: recording opens (a backend for one feature, and physical mail gives no read receipt either), serving cards without rebuild (moves the PDF render and the trust boundary onto the server; forkers would need the backend), static PaaS (fine, just not needed).

## Consequences

Easier: deployment is one Coolify static app; no runtime, no database, nothing to patch. Any static host works for forkers. Anything that would need a server — reactions, replies, read receipts — is out of scope by construction.

Harder: adding a card means build + deploy, every time. The build must therefore be one command.

## References

- ADR-0007, ADR-0009, area `self-hosted-infrastructure`

---

# ADR-0009: The keepsake PDF is pre-rendered at build time

**Status:** proposed
**Date:** 2026-09-12

## Context

The PDF (ADR-0005) could be produced by a browser print stylesheet at click time, generated in the browser (jsPDF/svg2pdf), or rendered once by the sender when the card is built.

## Decision

Each card's PDF is rendered when the card is **built**, by headless Chromium printing the card's still layout, and stored next to the card. The "Download" button links to a file.

## Rationale

Deterministic and browser-independent; the sender can look at every PDF before sending — with one sender and a handful of cards per year, that check is free. No runtime dependency, no fragile in-browser SVG-to-PDF. A print dialog is not a keepsake moment.

Rejected: print stylesheet (output varies by browser, recipient ends up in a system dialog), in-browser generation (fonts, filters and animated SVG break).

## Consequences

Easier: the recipient gets a real file; the site stays static.

Harder: a build step exists and must be re-run when a card changes; the still must render headless — see the Still rule in ADR-0016.

## References

- ADR-0005, ADR-0006, ADR-0016

---

# ADR-0010: Two drag-driven reveals

**Status:** proposed
**Date:** 2026-09-12

## Context

The opening gesture is the core of the domain. Options: two reveals by drag (envelope → card front → inside), one continuous drag, tap/press-and-hold, or phone sensors (shake, tilt, blow).

## Decision

The ceremony has **two reveals, both driven by drag**: (1) open the envelope and pull the card out — reveals the **front**; (2) unfold the card — reveals the **inside**.

## Rationale

It mirrors the physical object completely, and drag couples the recipient's motion to the animation — direct manipulation is what makes it feel like handling an object rather than watching a video. Drag works identically with a mouse.

Rejected: sensors (phone-only, needs a computer fallback anyway), tap (no physical coupling), one reveal (drops the card front, halving the payoff).

## Consequences

The card model has **three faces: Envelope, Front, Inside.** What goes on the Front is decided in ADR-0011 and ADR-0014.

Harder: drag needs real physics — follow the finger, thresholds, snap-open vs. snap-back, momentum. The fallback for those who cannot drag is ADR-0015. The ceremony is the longest of the options; pacing decides whether it feels rich or slow.

## References

- ADR-0003, ADR-0004, ADR-0006, ADR-0011, ADR-0014, ADR-0015

---

# ADR-0011: Generic motif on the Front, the personal artwork Inside

**Status:** revised by ADR-0030 (the Front may carry a drawing)
**Date:** 2026-09-12

## Context

Two reveals (ADR-0010) need two payoffs. The one LLM-generated artwork per card (ADR-0006) could be the Front (as on most physical cards), or the Front could carry a generic occasion motif with artwork and message both Inside; or each face could get its own artwork.

## Decision

The **Front shows a generic occasion motif** (Christmas, birthday, …) — engine-provided, not per card. The **Inside carries the personal artwork and the message.** One asset per card.

## Rationale

The ceremony builds toward one big payoff at the second reveal rather than spending it at the first; the Front's job is to confirm "this is a real card, for this occasion" and raise the stakes. Authoring stays at one artwork per card, which is what keeps sending cheap enough to actually happen.

Rejected: artwork on the Front (spends the surprise before the unfold), two assets (doubles authoring per card), per-card choice (the engine would need to handle an empty face gracefully — a design decision deferred to every card).

## Consequences

Easier: the engine ships a motif set per occasion; a card folder needs exactly one asset. The Keepsake PDF has a known layout: motif page + inside page.

Harder: the motif set is engine work and must be good enough to carry reveal 1 on its own. A new occasion means a new motif before a card can be sent.

## References

- ADR-0006, ADR-0010, ADR-0014

---

# ADR-0012: Sound is always on

**Status:** proposed
**Date:** 2026-09-12

## Context

Sound — paper sliding, the flap, the unfold — is half the physicality of opening a card. Browsers block audio until a user gesture; the drag (ADR-0010) is that gesture. Options: always on, opt-in via toggle, none.

## Decision

The ceremony plays sound by default, triggered by and synchronised with the drag reveals.

## Rationale

An opt-in toggle is a toggle nobody flips; the physicality argument only works if the sound is there the first time. A muted device fails silently, which is the correct failure.

Rejected: opt-in (effectively "no sound"), no sound (gives up a cheap half of the effect).

## Consequences

Easier: nothing to explain to the recipient.

Harder: audio must be gesture-gated correctly on iOS Safari and Android Chrome (unlock on first pointer-down, play on reveal). Sounds are engine assets, not per card. A visible mute affordance is still needed for the crowded-room case. Replay (ADR-0004) replays sound too.

## References

- ADR-0004, ADR-0010

---

# ADR-0013: The link preview is a generic sealed envelope

**Status:** replaced by ADR-0043
**Date:** 2026-09-12

## Context

Messengers render an Open Graph preview for every pasted link (ADR-0002). It is seen before the page. Options: a generic sealed envelope with no name and no occasion; an addressed envelope ("For Anna"); the occasion visible; or no preview tags at all.

## Decision

Every card's link preview is the **same generic sealed envelope image** with a neutral title. It reveals neither recipient nor occasion.

## Rationale

Maximum suspense at the point of least control — the preview is rendered by software the sender doesn't own. Personalization belongs on the page, where the ceremony controls when it appears.

Rejected: addressed preview (name leaks into any chat the link is forwarded to), occasion visible (spends part of the surprise), no tags (a bare URL looks like spam and gets ignored).

## Consequences

Easier: one OG image and title for the whole site; no per-card preview generation.

Harder: **the URL itself must be as generic as the preview** — no `/christmas-2026/anna`; card paths are unguessable random IDs (also required by ADR-0002 for privacy). Where the name first appears is settled in ADR-0014.

## References

- ADR-0002, ADR-0008, ADR-0014

---

# ADR-0014: The recipient's name appears on the Front

**Status:** revised by ADR-0030 and ADR-0033 (the name is on every envelope)
**Date:** 2026-09-12

## Context

The link preview is generic (ADR-0013) and the Front is a generic motif (ADR-0011). Somewhere the recipient must learn the card is for *them*: on the sealed envelope on the page (like a postal address), on the Front when the card is pulled out, or only Inside.

## Decision

The sealed envelope on the page is anonymous. The **recipient's name appears on the Front**, together with the occasion motif, at reveal 1.

## Rationale

It gives reveal 1 a personal payoff — the motif alone would be a weak first reveal — while keeping the envelope stage pure suspense. Only-Inside was rejected because a recipient who is unsure the link is even for them may not finish the ceremony.

Rejected: name on the envelope (spends the personal moment before any gesture), only Inside (see above).

## Consequences

Easier: the envelope face is entirely engine-provided — identical for every card, and identical to the link preview.

Harder: the Front is now per card (motif + name), so the Front is a rendered composition, not a static image; the Keepsake PDF's front page carries the name too. The name is a free string, so a card can address a family or a couple.

## References

- ADR-0011, ADR-0013

---

# ADR-0015: A tap completes the current reveal

**Status:** proposed
**Date:** 2026-09-12

## Context

Drag is the intended gesture (ADR-0010). Some recipients cannot or will not drag — accessibility, hurry, a misbehaving trackpad. Options: no shortcut at all, a tap that plays the current reveal on its own, or a visible "skip to card" link.

## Decision

A **tap (or Enter/Space) on the current face plays that reveal's animation to completion** — including sound. There is no visible skip control and no way to jump past both reveals at once.

## Rationale

Covers accessibility and impatience without advertising that the ceremony is optional. Each reveal still happens, with its payoff, in order — the tap only replaces the recipient's hand with the engine's.

Rejected: no shortcut (excludes keyboard and assistive-tech users; a stuck recipient closes the tab), visible skip (turns the ritual into a loading screen with a skip button).

## Consequences

Easier: keyboard accessibility falls out of the same mechanism; the reveal animation must exist as a self-playing sequence anyway (replay, ADR-0004).

Harder: the drag interaction must distinguish a tap from a short drag cleanly (movement threshold). A tapped reveal needs the same pacing as a dragged one — it must not look like a fast-forward.

## References

- ADR-0004, ADR-0010, ADR-0012

---

# ADR-0016: Inside assets are SVG, PNG, animated SVG or Lottie; every asset yields a Still

**Status:** proposed
**Date:** 2026-09-12

## Context

The Inside asset is LLM-generated and hand-placed (ADR-0006). Candidate formats: static SVG/PNG, SVG with CSS or SMIL animation, Lottie/JSON animation, video/GIF. Every format must produce a Still for the Keepsake PDF (ADR-0009).

## Decision

Accepted formats: **static SVG, PNG, SVG with CSS/SMIL animation, Lottie (JSON)**. Video and GIF are not accepted.

**Still rule:** the Still is the asset's *settled final state*. The build renders it by loading the asset headless, driving the animation to its end (SMIL: seek to end and pause; CSS: wait for animations to finish or seek via the Web Animations API; Lottie: `goToAndStop(lastFrame)`), then printing. A card may override this with an explicit `still.svg` or `still.png` in its folder, in which case the build uses that instead.

## Rationale

The three accepted formats are what an LLM can produce as text and what a vector pipeline can print sharply. Video/GIF would force a raster still and a heavy download for an inside that is mostly a drawing. The settled-final-state rule means an animation that *ends on the picture* needs no extra authoring; the override exists for the cases where the interesting frame isn't the last one.

Rejected: video/GIF (weight, no vector print), "still is always a separate file" (doubles authoring for the common case).

## Consequences

Easier: adding a card is one asset file in the common case; Lottie covers rich motion without hand-writing SMIL.

Harder: three renderers in the engine (inline SVG, `<img>`, Lottie player) and three "drive to end" strategies in the build. Looping animations never settle — the build must cap the wait and take the frame at the cap, and the sender sees the result in the PDF check (ADR-0009). Lottie adds the only third-party runtime dependency of the page.

## References

- ADR-0006, ADR-0009

---

# ADR-0017: The Keepsake is a foldable print layout

**Status:** proposed
**Date:** 2026-09-12

## Context

The Keepsake PDF (ADR-0005, ADR-0009) could be two flat portrait pages (front, inside), one page with only the inside, or a foldable layout that becomes a physical card when printed.

## Decision

The Keepsake is **A4 landscape, two pages**: page 1 is the *outside* (Front — motif and name — on the right half, the left half blank or a small back-of-card mark), page 2 is the *inside spread* (artwork and message). Printed double-sided and folded once, it is a card.

## Rationale

"Keeping it" was defined by the physical shelf. Two flat sheets are a printout; a folded A5 card is the object the whole project imitates. On screen the PDF still reads fine page by page.

Rejected: two flat pages (a printout, not a card), inside only (loses the Front and the name).

## Consequences

Easier: the layout is fixed for all cards — one template, four occasions of motif.

Harder: page 2 must be laid out mirrored to page 1 so the fold lines up after double-sided printing (short-edge vs. long-edge flip must be chosen and stated in the PDF). The inside spread has two halves — the Still on one, the message on the other — so a wide Inside asset does not fit; the Still gets the left half by default. Text length in the message is bounded by half a page.

## References

- ADR-0005, ADR-0009, ADR-0011, ADR-0014, ADR-0016

---

# ADR-0018: The engine speaks English, the message speaks whatever the sender writes

**Status:** proposed
**Date:** 2026-09-12

## Context

Recipients are in Swiss-German, Dutch, Belgian and English-speaking circles. The engine has a handful of its own words — the drag hint, "download", "watch again", the mute control. Options: per-card locale from a fixed set, one language for all, no words at all.

## Decision

All engine text is **English**, for every card. The message and the name are free text in any language.

## Rationale

The engine's words are five short labels that every recipient in these circles can read; a locale system for five strings is cost without payoff. Wordless UI was rejected because "download your card" cannot be made unambiguous with an icon alone.

Rejected: per-card locale (machinery for five strings), no words (the keepsake affordance needs a word).

## Consequences

Easier: no i18n layer, no locale in the card config.

Accepted: a Swiss grandmother sees "drag to open" — the drag hint should therefore be primarily visual (a moving flap) with the English word as secondary.

Open for later: if a locale is ever wanted, it is one field in the card config and one string table — nothing in the model prevents it.

## References

- ADR-0006, ADR-0015

---

# ADR-0019: Build runs locally; the built output is committed

**Status:** proposed
**Date:** 2026-09-12

## Context

The Build (ADR-0009) needs Node and headless Chromium to render Keepsake PDFs and Stills. It could run on the sender's machine with the output committed to git, on Coolify from source (Dockerfile with Playwright), or in GitHub Actions publishing an artefact.

## Decision

The Build runs **locally**, with one command. The **built output — site and PDFs — is committed** to the repository, and Coolify serves that folder as a static app with no build step of its own.

## Rationale

A few cards a year do not justify a Chromium image on the server or a CI pipeline; the sender is already looking at the PDF before sending (ADR-0009), so the machine that renders it is the machine that checks it. Committed output makes every deployed state reproducible from git and keeps the server dumb (ADR-0008). Deploy is `git push`.

Rejected: Coolify from source (heavy image, slow deploy for a kilobyte change), GitHub Actions (one more moving part for a one-person project; can be added later without changing anything else).

## Consequences

Easier: no server-side toolchain; a forker needs only Node + Playwright locally.

Harder: the repo carries binary PDFs and grows with every card; a `.gitattributes` for PDFs and a `dist/` convention are needed. Forgetting to build before pushing ships a stale card — the build command should therefore also be a pre-push check, or the deploy folder should be verified against sources.

## References

- ADR-0008, ADR-0009

---

# ADR-0020: Vanilla web platform plus a Node build script

**Status:** proposed — Claude's proposal after the model was settled, not yet confirmed by Dominik
**Date:** 2026-09-12

## Context

The model is settled: a static site (ADR-0008), three faces and a three-state ceremony per card (ADR-0010, ADR-0004), one Node + headless-Chromium build (ADR-0009, ADR-0019). Candidates for the engine: hand-written HTML/CSS/JS with a small Node build script; Astro (static site generator with content collections); Svelte compiled to static output.

## Decision

**Vanilla HTML, CSS and JavaScript for the page; one Node script for the build.** Reveals are Web Animations API animations whose `currentTime` is scrubbed by drag progress (Pointer Events) and played to completion on release or tap. Sound via the Web Audio API (unlocked on first pointer-down). `lottie-web` is loaded only on pages whose card uses a Lottie asset. Playwright drives Chromium for Stills and PDFs. Cards are stamped into a page template by the build script; no framework, no bundler.

## Rationale

The page is three faces, one state machine and two animations — a few hundred lines. A framework earns its keep through components and reactivity at a scale this project never reaches, and it costs a toolchain, version churn and a learning curve for every GitHub forker who just wants to change a colour. Scrubbing a WAAPI animation by drag progress turns "drag physics" from a hand-rolled simulation into "seek an animation", which is both simpler and exactly the coupling ADR-0010 wants: the recipient's finger *is* the timeline.

Rejected: Astro (good fit for content collections, but a toolchain for four occasions and a handful of cards), Svelte (reactivity would help the state machine, but the state machine has three states).

## Consequences

Easier: the whole engine is readable in one sitting; `node build.js` is the entire toolchain; Playwright is the only heavy dependency and it lives in the build, not the page.

Harder: no component model — the four motifs and the envelope are hand-maintained SVG/CSS; the build script is bespoke code (templating, ID generation, PDF orchestration) that would come for free from an SSG. If the motif set or the number of occasions grows a lot, revisit Astro.

## References

- ADR-0008, ADR-0009, ADR-0010, ADR-0015, ADR-0016, ADR-0019

---

# ADR-0021: Sound is synthesised in the browser, not shipped as audio files

**Status:** accepted in the build
**Date:** 2026-09-12

## Context

ADR-0012 put sound in the ceremony by default. The spec assumed audio assets (`sounds/*`): recorded or bought paper, flap and unfold sounds.

## Decision

There are no audio files. The engine synthesises the ceremony's sound with the Web Audio API: a looping noise buffer (brown-ish, so it reads as paper rather than hiss) through a band-pass filter for the friction beds, shaped noise bursts for the flap and the landing, and a short sine for the body thump.

## Rationale

The decisive argument is not weight but coupling. ADR-0010 wants the drag to feel like handling an object, and a synthesised bed can have its gain and filter frequency driven by the *same progress value* that drives the picture — the paper gets louder and brighter exactly as fast as the recipient pulls. A recorded clip can only be triggered; it cannot follow the finger.

Secondary: nothing to license or source, nothing to download, and it works offline.

Rejected: recorded samples (no coupling, an asset pipeline, licensing), no sound (ADR-0012 already settled that).

## Consequences

Easier: no audio assets in the repo; the sound is a dozen lines and tunable by editing numbers.

Harder: it is synthetic, and a listener who knows real paper will hear that. Whether it is convincing enough is the first thing to judge on a real phone with the volume up. If it is not, the interface for swapping in samples is the four calls `friction / flap / settle / fold`.

## References

- ADR-0010, ADR-0012

---

# ADR-0022: On a phone, the unfolded spread gives way to a reading view

**Status:** accepted in the build
**Date:** 2026-09-12

## Context

The open card is a spread of two A5 pages, 296 × 210. On a 390 px phone that is two 179 px columns: the artwork is a thumbnail and the message is 8 px type. The spec treated the spread as the final resting state at every size.

## Decision

The fold happens at every size. Once reveal 2 finishes, if the spread would render below a legibility threshold, the stage fades out and the card continues as a **single-column reading view** — artwork, rule, message, signature — on the same paper, scrollable.

## Rationale

The two goals collide at phone width: fidelity to the object versus being able to read the thing. Fidelity belongs to the *ceremony*, legibility to the *resting state*, so the split is along that seam. The recipient still unfolds a card; they just do not have to read it at 8 px afterwards.

Rejected: keep the spread at all sizes (the message becomes unreadable, and the whole point of the inside is the message), never fold on phones (removes reveal 2 — the bigger payoff — from the majority device).

## Consequences

Easier: the message can breathe on a phone; the artwork gets full width.

Harder: two resting layouts to maintain, and a threshold to tune. The artwork must be mounted into whichever layout will show it — mounting it into the spread and then moving it restarts its animation, so on narrow viewports the build holds it back and mounts it directly into the reading view.

## References

- ADR-0010, ADR-0011, ADR-0016

---

# ADR-0023: The card folder stays readable; the id lives inside card.json

**Status:** accepted in the build · refines ADR-0006 and ADR-0013
**Date:** 2026-09-12

## Context

ADR-0013 requires an unguessable URL. The spec drew that as `cards/<id>/`, making the folder name the id — which means authoring in folders called `cards/k7m2rq9xw4tn/`.

## Decision

The folder keeps a name the sender chose (`cards/anna-christmas/`). The build generates the id once, writes it into `card.json`, and uses it for the URL. Ids are 12 characters from an unambiguous alphabet, ~60 bits.

## Rationale

Both properties are wanted and they are not in conflict: the URL must be opaque to the recipient, the folder must be legible to the sender. Putting the id in the file rather than the path gets both. It also makes the id survive renaming the folder, and keeps `git log` readable.

Rejected: folder-as-id (unreadable authoring), id derived from the content (a hash of the name and occasion is guessable — the point is that it is not).

## Consequences

Easier: authoring and version control read like prose.

Harder: `card.json` is now partly build-owned — the first build modifies a source file. That is visible and logged, but it does mean a build has a side effect on `cards/`.

## References

- ADR-0006, ADR-0013

---

# ADR-0024: The Still is the settled asset in the print page, not an exported file

**Status:** accepted in the build · refines ADR-0016
**Date:** 2026-09-12

## Context

ADR-0016 defines the Still as the asset's settled final state and implies producing it as an artefact — serialise the animated SVG after driving it to its end, then place the result in the PDF.

## Decision

No Still artefact is produced. The print page inlines the *same* asset, and the build drives its animations to the end **in that page** immediately before printing: SMIL by `setCurrentTime` + `pauseAnimations`, CSS and WAAPI by `finish()` on every entry of `document.getAnimations()`, Lottie by `goToAndStop(lastFrame)`. Then it prints.

## Rationale

Serialising a settled animation does not work in the general case: finishing a CSS animation changes computed style, not the DOM, so the serialised markup would replay from frame zero in the PDF renderer. Settling in the page that is about to be printed sidesteps the whole problem and removes a build stage.

The `still.*` override from ADR-0016 stays, and is the answer whenever the interesting frame is not the last one, or an asset loops and never settles.

## Consequences

Easier: one less artefact, one less thing to keep in sync, and the Still is by construction the same drawing the recipient saw.

Harder: SVG assets must be **inlined** rather than referenced with `<img>`, because animations inside an `<img>` are in a document the build cannot reach. That is now a rule of the asset pipeline. Looping animations are capped at five seconds and the frame at the cap is used; the sender sees the result when checking the PDF.

## References

- ADR-0009, ADR-0016

---

# ADR-0025: A local editor, never a deployed one

**Status:** accepted in the build · amends ADR-0006
**Date:** 2026-09-12

## Context

ADR-0006 said the sender's authoring tool is "a text editor plus an LLM", and ADR-0001 ruled out in-app authoring. In practice the sender does not want to write a card in JSON. The obvious answer — a page on the site with a form — is not available: ADR-0008 makes the deployed server serve files and nothing else, and an editor needs to write to disk.

## Decision

There is an editor, and it is a **workstation tool**: `node edit.js` binds to `127.0.0.1`, reads and writes `cards/`, and serves a form beside a live preview of the real card page. It is never deployed and nothing about it ships in `dist/`.

Two mechanics are worth naming:

- **Typing does not reload the preview.** The editor pushes text into the preview by `postMessage`; a reload on every keystroke would restart the ceremony. Only a change that alters the markup — a new occasion motif, a new inside picture — reloads it.
- **The preview opens on the inside.** The engine accepts `?open=1`, which lands on the open card without writing the stored state, so the sender sees what they are writing rather than a sealed envelope.

## Rationale

The split keeps both properties intact: the sender writes in a browser, and the *published* thing is still a folder of static files with no server logic, no database and no attack surface. A GitHub forker gets the editor too, and can run it or ignore it — the card format is unchanged either way, so `card.json` remains editable by hand.

Rejected: an editor served from the deployed site (needs a writable backend — abandons ADR-0008, the decision the whole architecture rests on), a desktop app (a build target and an install for one person), doing nothing (the sender asked, and JSON is a poor writing surface for prose).

## Consequences

Easier: writing a card is typing in a form with the card visible next to it; adding a picture is dropping a file or pasting an LLM's SVG, which is checked for the one failure that matters — a loop that never settles, so the PDF would freeze on an arbitrary frame (ADR-0024).

Harder: a second UI to maintain, and the editor now depends on the shape of the card page — `.front-name`, `.msg`, `.sig` are addressed by class from the preview bridge, so renaming them silently breaks live preview. The page-stamping logic moved into `lib/cards.js` so the editor and the build cannot drift apart.

The editor writes to `cards/` with no undo. It is a personal tool on a personal machine, and git is the undo.

## References

- ADR-0001, ADR-0006, ADR-0008, ADR-0020, ADR-0024

---

# ADR-0026: A generated library of default inside pictures

**Status:** accepted in the build · amends ADR-0006 · Christmas has eight pictures since 2026-12-25, seventeen in all
**Date:** 2026-09-13

## Context

ADR-0006 made the inside artwork the sender's own work, generated with an LLM and placed by hand. That is right for a card that matters, but it means every new card starts empty, and the editor's first message on a new card is "needs an inside picture". A card you cannot send without first commissioning a drawing is a card you often do not send.

## Decision

The engine ships a **library of twelve inside pictures**, three per occasion, in `engine/insides/<occasion>/<name>.svg`. The editor offers them, filtered to the card's occasion; picking one **copies** it into the card folder as `inside.svg`. A new card is created with its occasion's first picture already in place, so it is valid and previewable from the moment it exists.

The pictures are **generated** by `tools/make-insides.js` and committed as plain SVG. The generator is a authoring tool, not a dependency: the engine, the editor and the build never know it exists.

## Rationale

Copying rather than referencing keeps ADR-0006 intact — a card folder still holds its own single picture, which the sender can then edit, replace or hand to an LLM as a starting point. Nothing about the card format changed, and a card that used a default is indistinguishable from one that did not.

Generating rather than hand-drawing is the only honest way to get the density these want. Forty leaves on a wreath at jittered angles, a frost fern branching to five levels, three hundred stipple dots on a hillside, sixty clock ticks: that is arithmetic. A seeded RNG makes it reproducible, so regenerating yields byte-identical files and the committed SVGs stay trustworthy.

Rejected: no library (the status quo — every card blocked on a drawing), referencing the library from the card instead of copying (a card would stop being self-contained, and editing a default would edit every card using it), shipping raster art (loses the vector print and the animation).

## Consequences

Easier: a card can be sent in two minutes. The library also serves as worked examples of what an inside picture is — the format, the scale, and above all the settling rule.

Harder: twelve more files to keep looking like one family, and a generator to maintain alongside them. A change to the house style means regenerating and re-checking all twelve.

**The rule these pictures encode:** every animation is finite with `fill-mode: both`, because the keepsake PDF is the settled final frame (ADR-0016, ADR-0024). Nothing in the library loops.

**One trap they taught:** a CSS transform animation *replaces* an element's `transform` attribute rather than composing with it. Four of the first twelve silently collapsed to the origin. Placement now always lives on an outer group and animation on an inner one — the `place()` helper in the generator exists only to make that impossible to get wrong.

## References

- ADR-0006, ADR-0016, ADR-0024, ADR-0025

---

# ADR-0027: One server, and the cards live in a volume

**Status:** accepted in the build · supersedes ADR-0008, ADR-0019 and ADR-0025
**Date:** 2026-09-16

## Context

ADR-0019 committed the built site to the repository so that deploying was `git push`. That was tidy until the repository had to go somewhere: `dist/` contains every card's page and PDF, so committing it publishes the correspondence along with the code. Putting a real card in git is wrong whether the repository is public or private — a private repo is the right answer to the wrong question, because the repository is for the engine and a card is a letter.

Removing `cards/` alone does not fix it: `dist/` is built *from* the cards and reintroduces them by another door. So both leave the repository, and with them goes the deployment mechanism.

## Decision

**One Node server** (`server.js`) serves both halves of the system:

- the cards, publicly, at `/c/<id>/`, rendered from the data directory per request
- the admin, at `/admin`, behind a password (ADR-0028)

Cards live in **`GC_DATA`** — a Docker volume in production, `./data` (gitignored) in development. The repository holds the engine, the admin, the generator, the docs, and `examples/`; it holds no card and no build output.

A card is still a folder with a `card.json` and one picture. **No database.** The format from ADR-0006 is untouched, which is why nothing else in this document had to change.

## Rationale

The thing that has to be private is the content, and the thing that has to be shareable is the engine. Once they are separated, the deployment question answers itself: ship the engine as an image, mount the content as a volume.

Rendering per request rather than building ahead costs nothing at this scale — a card page is a template fill, and the expensive part (the PDF) is done once at publish time (ADR-0029). It buys the thing the static model could not have: the admin can write to the same place the server reads from, so there is no build-and-deploy step between writing a card and sending it.

Rejected: a private repo for everything (keeps letters in git, and the first reflex on any repo is to make it public); two repos, engine public and cards private (the build then needs to know where the cards are, and adding a card means working across two repos); a database (buys nothing — there is no query, no concurrency, and no relation here — and would cost the card format, the git-diffable examples, and the ability to copy a card folder by hand).

## Consequences

Easier: the repo is publishable as-is. Writing and sending a card is one place, no deploy step. Adding a card does not touch the engine's history.

Harder — and this is the real cost:

- **The volume is now the only copy of every card.** Git was accidentally providing backup and undo; nothing does now. `docker run --rm -v cards-data:/d -v $PWD:/out alpine tar czf /out/cards.tgz -C /d .` is the whole backup, and it wants to be on a schedule.
- **There is a server to keep alive and patched**, where before there was a folder of files that could not fail.
- **Chromium ships in the image** (~1 GB) so the PDF can be rendered at publish time.

`examples/` keeps the two demo cards, so a fresh clone still has something to look at and the card format stays documented by an actual card.

## References

- ADR-0006, ADR-0008 (superseded), ADR-0013, ADR-0019 (superseded), ADR-0023, ADR-0025 (superseded), ADR-0028, ADR-0029

---

# ADR-0028: The admin has a password, and the server will not start without one

**Status:** accepted in the build
**Date:** 2026-09-16

## Context

ADR-0025's editor needed no authentication because it bound to `127.0.0.1` on a personal machine. ADR-0027 puts it on a public domain, where it writes files and publishes pages. The same UI, unchanged, is now a hole.

## Decision

`/admin` and everything under it require a session. The password is `GC_PASSWORD`; the **server exits at startup if it is not set**. The session is a signed cookie — `<expiry>.<HMAC>` — HttpOnly, SameSite=Lax, Secure behind TLS, valid a month. Password comparison is constant-time over digests. After eight failed attempts an IP waits fifteen minutes. Behind a proxy the IP is the one the proxy itself reports, never one the visitor sent along.

The card pages stay completely public: no session, no cookie, no logging.

## Rationale

Failing closed is the whole decision. A missing password is exactly the situation where a default would be reached for, and a default password on a public admin is worse than no admin at all — so the process refuses to run instead.

A signed cookie rather than server-side sessions means there is nothing to store, nothing to expire, and a restart simply signs you out. The signing key is derived from the password and a salt in the data directory, so changing the password invalidates every existing session for free.

The rate limit is deliberately crude — an in-memory map, cleared if it grows. One person, one password: the eighth guess needs to cost fifteen minutes, and that is all.

Rejected: no auth with an obscure path (an unguessable URL is fine for a card nobody can write to, and useless for a UI that writes); OAuth or an identity provider (a dependency and an account boundary for a single user); basic auth (no sign-out, and the browser caches it in ways that surprise).

## Consequences

Easier: one environment variable is the entire security configuration.

Harder: the password is the only factor, so it has to be a real one. Lose it and you set a new one and restart — the cards are untouched, since they are files in the volume, but every session is invalidated.

**Accepted:** anyone with the link can read a published card. That is the design (ADR-0013) and the same property a posted envelope has.

## References

- ADR-0013, ADR-0025 (superseded), ADR-0027

---

# ADR-0029: A card is a draft until it is published

**Status:** accepted in the build
**Date:** 2026-09-16

## Context

Until now a card was reachable at its URL the moment its folder existed. That was survivable when publishing meant a deliberate build-and-push, but ADR-0027's server reads the data directory live: a card half-written in the admin would be openable by anyone holding the link — including anyone the link had already been forwarded to.

The keepsake PDF had the same shape of problem in reverse: rendered lazily on first request, the first recipient pays three seconds for Chromium to start.

## Decision

Every card carries `published`. While it is false the URL **404s** — the same response a wrong id gets, so nothing is leaked by the distinction. Publishing is an explicit action in the admin that validates the card, **renders the keepsake PDF**, and only then flips the flag. The admin then shows the link, ready to copy.

Editing a published card or changing its picture **deletes the cached PDF** and marks the card as edited-since — the link keeps working, the printable version is honestly labelled stale until you publish again.

## Rationale

The draft state is what makes the admin safe to think in. Writing a card is not a single act; the URL should not be live during it.

Rendering the PDF at publish rather than on demand puts the one slow operation in the one place where waiting is expected and a failure can still be reported to the person who can fix it. A recipient never waits, and never meets a PDF that failed to render.

The stale marker exists because the alternatives are both wrong: silently re-rendering on every keystroke wastes a browser launch per edit, and silently serving the old PDF hands the recipient a printed card that contradicts the page they are reading.

Rejected: publish-on-save (no draft state at all); rendering the PDF lazily (the first recipient pays, and a render failure surfaces to the wrong person); a separate "send" concept beyond the link (there is nothing to send — the link is the artefact).

## Consequences

Easier: the admin is a safe place to draft. The recipient's download is instant. A card can be taken off the air with one button.

Harder: one more state to hold in mind, and publishing takes a few seconds while Chromium runs. An unpublished card is invisible rather than broken-looking, which is right for the recipient and means the sender must remember that a draft is not live — hence the state pill and the plain sentence next to it.

## References

- ADR-0009, ADR-0013, ADR-0016, ADR-0027, ADR-0028

---

# ADR-0030: The Front may carry a drawing

**Status:** accepted in the build
**Date:** 2026-12-24

Revises ADR-0011 (motif only on the Front) and ADR-0014 (the name on the Front).

## Context

ADR-0011 kept artwork off the Front so that the second reveal would hold the surprise. In use, the picture the sender wants to send is often the *cover*: an illustration with its own lettering, like the front of a bought card.

## Decision

A card may hold one **front drawing**, `front.jpg`. With it, the drawing fills the whole Front, on the page and in the Keepsake; motif, name and occasion line are not shown there. The **name moves to the envelope**. Without it nothing changes.

The drawing is uploaded, or **drawn by an image model** through OpenRouter from a description, optional lettering and an optional portrait photo. That needs `OPENROUTER_API_KEY`; without it the option is absent.

Uploads are PNG, JPEG or WebP and are re-encoded to one JPEG, at most 1400 px wide.

## Rationale

The motif stays the default, so a card still needs no artwork to be sent. The name cannot share the Front with a drawing whose lettering may sit anywhere, and an address belongs on an envelope.

Re-encoding gives the file one name, bounds its weight and removes metadata such as a phone photo's location. Chromium is already there for the PDF and does it without a new dependency.

Rejected: SVG on the Front (it would need the settling rules of ADR-0024 on a second face; later allowed when static, ADR-0032), overlaying the name on the drawing (covers lettering).

## Consequences

Easier: a cover like a bought card's.

Harder: the envelope is no longer the same for every card, and names the recipient before the first reveal. The link preview stays anonymous. A drawing is 3:4 and the card is narrower, so a few percent are trimmed at each side.

**Privacy:** drawing sends the description, lettering and portrait to OpenRouter and the model behind it; never the message, signature or recipient. The portrait is never served, and is deleted from the server when the card is published.

## References

- ADR-0011, ADR-0013, ADR-0014, ADR-0017

---

# ADR-0031: Claude writes cards through MCP, behind OAuth

**Status:** accepted in the build
**Date:** 2026-12-24

## Context

The sender already works out text and pictures with an LLM and then carries them to the admin by hand. An MCP server removes the carrying. claude.ai connects to remote MCP servers through OAuth, so ADR-0028's cookie cannot protect it.

## Decision

The same process serves **`/mcp`**: Streamable HTTP, stateless, one JSON answer per request. Its tools create, edit, draw, publish and unpublish. **Deleting is not offered.** The admin and the tools call the same functions in `lib/actions.js`.

In front of it stands a minimal OAuth 2.1 server (`lib/oauth.js`) whose authorization page asks for `GC_PASSWORD` every time. Codes are PKCE-bound, single-use and live two minutes; access tokens live an hour, refresh tokens ninety days. Clients, codes and tokens are signed values, not stored. Codes are only ever sent to Claude's callback or to a loopback address.

Images do not travel through the conversation: `upload_link` returns a signed address, valid thirty minutes, that takes the file directly.

Card pages now carry a **Content-Security-Policy** that runs only the engine's own scripts.

## Rationale

ADR-0028 rejected OAuth as an identity provider for one user. This is the opposite direction: the server issues tokens to a client, and the one password remains the only credential.

Client registration has to be open, which would let anyone register a client and send the sender a plausible approval link. Restricting where codes may go removes that attack.

The policy exists because an LLM can now place SVG on a page that shares its origin with the admin. A script in it could use the sender's session, including to delete.

Rejected: a fixed bearer token (claude.ai cannot use one), the MCP SDK (brings a web framework for what is a small amount of JSON-RPC), a token store (one more thing to back up).

## Consequences

Easier: a card can be written, drawn and published in one conversation, on a phone too.

Harder: a single token cannot be revoked; **changing the password revokes all of them**. Other MCP clients with their own web callback have to be added to the list in `lib/oauth.js`. Scripts inside an inside SVG no longer run; CSS and SMIL animation do.

## References

- ADR-0006, ADR-0027, ADR-0028, ADR-0029, ADR-0030

---

# ADR-0032: The Front is an open choice

**Status:** accepted in the build
**Date:** 2026-12-24

Extends ADR-0030.

## Context

ADR-0030 allowed raster images only. That shut out what Claude can make itself, for free: line art and lettering as SVG. It also left no way to have just words on the Front.

## Decision

The Front is one of three things, and choosing one replaces the others:

- the occasion's **motif** with the name, the default
- **text**, set large in the motif's place, with the name below it (`frontText` in `card.json`)
- a **picture** that fills the Front, with the name on the envelope: a stock image, an upload or a generated drawing (`front.jpg`), or an SVG (`front.svg`)

An SVG on the Front must be **static** and is shown as an image, not inlined. Animation stays on the Inside.

## Rationale

As an image, an SVG prints sharply and is sealed off from the page. The price is that nothing can drive its animations to their end for the Keepsake, so animated ones are refused rather than printed at an arbitrary frame.

Rejected: a built-in stock image search (another service and key, and licences to track, for what an upload already does).

## Consequences

Easier: a card's front can cost nothing and still be its own.

Harder: three kinds of Front to keep looking right on the page and in print.

## References

- ADR-0024, ADR-0030, ADR-0031

---

# ADR-0033: The envelope arrives address side up and turns itself over

**Status:** accepted in the build
**Date:** 2026-12-24

Revises ADR-0014 and the envelope part of ADR-0030.

## Context

ADR-0030 put the name on the envelope, but the side on show was the back, with flap and seal. Nobody addresses a letter there.

## Decision

Every card arrives **address side up**: the recipient's name, and a stamp bearing the occasion's motif. After a beat of 1.7 s, or at the first touch or key, the envelope **turns over by itself** to the wax seal. From there the two reveals are unchanged. "Watch again" starts from the address side.

## Rationale

It is what one does with a letter: read the name, turn it over, break the seal. The beat of silence from ADR-0003 already existed and now has something to show. Turning is not a third gesture, so ADR-0010's two reveals stand.

The name is on every envelope, so all cards arrive the same way. With the motif or text it is on the Front as well.

Rejected: keeping the address side in front and opening the flap behind it (the seal is never seen, and the opening happens out of sight).

## Consequences

Easier: the card is personal from the first second.

Harder: the envelope tells the name and, by its stamp, the occasion before the first reveal. The link preview still tells neither (ADR-0013). Sound cannot play before the first touch, so the turn is usually silent.

## References

- ADR-0003, ADR-0010, ADR-0013, ADR-0014, ADR-0030

---

# ADR-0034: The sender's writing style is data, Claude does the writing

**Status:** accepted in the build; extended by ADR-0035 (several tones)
**Date:** 2026-12-24

## Context

Claude can write a card's message over MCP (ADR-0031), but every conversation starts without knowing how the sender sounds.

## Decision

The admin holds one **writing style**: a tone, free instructions, and up to two example messages. It lives in `writing-style.json` in the data directory. The MCP tool `get_writing_style` returns it, and the tool descriptions ask Claude to read it before drafting, to propose two or three versions in the conversation, and to save only the chosen one.

## Rationale

The examples are in **Swiss German**. It has no standard spelling, so only the sender's own text can show how they write it. English and High German need no sample; there Claude takes over only the voice.

The conversation is already where drafts are discussed, and the model is already there. The server only has to remember.

Rejected: a "draft" button in the admin (a second model integration, key and bill for what the conversation does); a style per card (what is particular to one card is said in the conversation); letting Claude edit the style (it is the sender's own description of themselves).

## Consequences

Easier: drafts start close to the sender's voice.

Harder: it is guidance, not a guarantee; Claude decides whether to call the tool. Example messages are sent to Claude when it does, so private details should be left out of them.

## References

- ADR-0027, ADR-0028, ADR-0031

---

# ADR-0035: Several named tones

**Status:** accepted in the build
**Date:** 2026-12-24

Extends ADR-0034.

## Context

ADR-0034 kept one writing style for all cards. One sender does not write to a grandmother, a friend and a client in the same voice.

## Decision

The writing style is a list of up to twelve **named tones**, each with its own description, instructions and up to two Swiss German examples. `get_writing_style` returns all of them. Claude uses the one the user names, otherwise the one that fits recipient and occasion, and says which it chose. A style saved before this becomes a tone called "Default".

## Rationale

Returning every tone in one call lets Claude choose with the recipient in mind, and spelling learned from one tone's examples helps in the others.

Rejected: storing a tone on each card (it matters while drafting, not afterwards); a shared set of base instructions next to the tones (a second place to look for why a draft sounds as it does).

## Consequences

Easier: the right voice without explaining it each time.

Harder: a rule that holds for every tone has to be written into each.

## References

- ADR-0031, ADR-0034

---

# ADR-0036: The ceremony runs on every visit

**Status:** accepted in the build
**Date:** 2026-12-25

Supersedes ADR-0004. ADR-0007 keeps its store, with a smaller job.

## Context

ADR-0004 ran the ceremony on the first visit only and showed the open card from then on, with "watch again" to replay it. ADR-0007 kept that fact in the browser's local storage.

## Decision

**Every visit starts with the sealed envelope.** Someone who has opened the card on this device before also gets a **"Skip to the card"** button, which goes straight to the inside from any point of the ceremony. That is all the stored flag of ADR-0007 decides now. "Watch again" stays, for replaying without a reload. `?open=1` still lands on the open card, for the admin's preview.

## Rationale

The sender wants the opening to happen every time someone opens the card. It also helps when a card is shown to someone else on the same phone.

ADR-0004 rejected this because a forced replay stands between the recipient and the message. The button answers that: one tap to reread. On a first visit it is absent, so nobody is offered a way past an opening they have not seen.

## Consequences

Easier: the opening is there for everyone who is shown the card.

Harder: the ceremony can now be left from any point, so everything in motion has to stop cleanly (`landOpen` in `engine.js`).

## References

- ADR-0003, ADR-0004 (superseded), ADR-0007, ADR-0033

---

# ADR-0037: One card for everyone, with pictures that rotate

**Status:** accepted in the build
**Date:** 2026-12-25

Extends ADR-0014 (the name on the Front) and ADR-0026 (the default pictures).

## Context

A card is addressed to one recipient by name. Not everyone gets an individual text, and for those people a card each, with its own link, is work without a point.

## Decision

A card can be **shared** (`shared: true` in `card.json`): one card, one link, sent to as many people as the sender likes. The name becomes optional. Without one, the envelope reads "For you" and the front "for you"; anything typed instead, such as "all of you", is shown as a name would be.

A shared card can also **rotate** its inside picture (`rotate: true`): every opening shows the next default picture of its occasion, starting at a random one, and all of them come round before any repeats. A picture of the sender's own takes part as well.

## Rationale

It stays a card in every other respect, so publishing, the PDF and the tools for Claude work unchanged. The flag is explicit rather than implied by an empty name, so a forgotten name still stops a personal card from being published.

The page picks the picture, not the server: only the device knows which one it showed last. The position is kept in local storage, next to the flag of ADR-0007.

Rejected: a name in the link (`?to=Anna`), because then it is no longer the same link for all; a random picture each time, because it repeats.

## Consequences

Easier: one text and one link for everybody else on the list.

Harder: the Keepsake is no longer one file. The one downloaded from a rotating card shows the picture that was on screen; it is rendered at the first request, kept, and dropped when the card changes. Only names in the card's own rotation are accepted, so a visitor cannot make the server render anything else. The default pictures are now served publicly under `/insides/`.

## References

- ADR-0007, ADR-0014, ADR-0017, ADR-0026, ADR-0036

---

# ADR-0038: The Keepsake looks like card stock, in its own typeface

**Status:** accepted in the build
**Date:** 2026-12-25

Extends ADR-0017. The fold and the two pages are unchanged.

## Context

The PDF was plain text on white. The default pictures are drawn for the cream paper of the card page, so their snow and icing vanished on white. The server has hardly any fonts, so the type was a fallback. A long message was cut off at the edge of the page.

## Decision

The front and the inside spread are **cream panels with a fine line in the accent colour**, 9 mm from the edge of the sheet. The type is **EB Garamond** (OFL, from `@fontsource/eb-garamond`), embedded in the PDF only. The **size of the message follows its length**, from 26 down to 7 pt.

## Rationale

A tint to the edge of the sheet would leave an uneven white border on most home printers; a panel makes that border part of the design. The font goes only into the PDF, so the public page still loads none.

## Consequences

Easier: the PDF looks the same wherever it is rendered.

Harder: one more dependency. A PDF made before this keeps the old look until its card is published again.

## References

- ADR-0017, ADR-0024, ADR-0026

---

# ADR-0039: Two keepsakes, one to print and one to look at

**Status:** accepted in the build
**Date:** 2026-12-25

Extends ADR-0017 and ADR-0038.

## Context

The Keepsake is a print sheet: page 1 holds the back on the left and the front on the right. Someone who only looks at it on a phone sees a half-empty page first, and then the message at a third of its size.

## Decision

"Download card" opens a choice: **PDF (digital)** and **PDF (print)**. The print version is unchanged. The digital one has **three upright A5 pages**: front, picture, message, with the cream running to the edge and a shade at the fold. There is no back and no folding note.

## Rationale

One file cannot do both, because a sheet that folds has to have its pages in the wrong order for reading. Upright single pages keep the message readable on a phone; side by side on a computer, the last two are the open card.

Rejected: the inside as one wide page (looks more like an open card, but the message is too small on a phone); two separate buttons next to "Watch again" (too wide for a phone).

## Consequences

Easier: the card can be kept without a printer.

Harder: one more tap to download, and both versions share one template, so a change to it has to be checked in both.

## References

- ADR-0017, ADR-0018, ADR-0022, ADR-0037, ADR-0038

---

# ADR-0040: The card list groups itself

**Status:** accepted in the build
**Date:** 2026-12-25

Extends ADR-0025.

## Context

The admin showed every card in one alphabetical list. With 28 Christmas cards in it, the other cards and the "New card" button were pushed out of view.

## Decision

The list is **grouped by occasion and year**, the newest group first, each with its number of cards and drafts. **Groups of more than five cards start closed**; what the sender opens or closes is remembered in the browser. With more than eight cards there is a **search by name**, which looks into closed groups too. "New card" sits at the top.

## Rationale

Cards come in batches, and the batch is already in the data: the occasion and the date. Nothing has to be filed, so nothing is filed wrongly, and last year's cards move out of the way by themselves.

Rejected: an archive (a step to remember for every card, and one more state next to draft and published); hiding published cards (their links are still needed); folders or tags (upkeep for a tool with one user).

## Consequences

Easier: thirty cards take one line, and what is still a draft shows at a glance.

Harder: changing the occasion or the year of a card moves it to another group; the list then opens that group.

## References

- ADR-0025, ADR-0029, ADR-0037

---

# ADR-0041: The sender sees that a card was opened

**Status:** accepted in the build
**Date:** 2026-12-25

Reverses one point of ADR-0008, which rejected recording opens, and narrows "no logging" in ADR-0028.

## Context

The sender wants to know whether the cards arrive and work. ADR-0008 rejected this because it would have needed a backend for one feature, and because physical mail gives no receipt. There is a server now, and thirty cards go out at once.

## Decision

When the inside is showing, the page sends one request. The server keeps the **time of the first and the last opening and their number**, on a shared card also the number of devices. It keeps **no IP address, no browser and no place**. The admin shows it per card and per group, the MCP server returns it, and the sender can reset it.

## Rationale

Counting page loads would be simpler and wrong: chats fetch every link for its preview, so a card would be "opened" before anyone saw it. Reaching the inside also shows that the ceremony works on that device, which is the question behind the feature.

The sender's own visits are left out by the admin session, so there is nothing to set up. The record sits in a file of its own, because an opening may arrive while the sender is typing.

Rejected: an analytics service (third-party requests, far more data than the question needs); recording the device or the place (not needed to know that it works).

## Consequences

Easier: a card that nobody opened can be sent again.

Harder: the card is no longer silent, and it does not say so to the recipient. The number is an indication, not proof: whoever has the link can open it, a private window counts as a new device, and openings before this version are unknown.

## References

- ADR-0008, ADR-0028, ADR-0029, ADR-0031, ADR-0036, ADR-0037, ADR-0040

---

# ADR-0042: A published card never needs publishing again

**Status:** accepted in the build
**Date:** 2026-12-25

Replaces the "edited since" marker of ADR-0029. The rest of ADR-0029 stands.

## Context

ADR-0029 marked the printable card as out of date after an edit, until the sender published again. But the server renders a missing PDF at the first download, so an edited card always had a current one. The admin said the opposite, and the sender asked what had to be republished.

## Decision

An edit deletes the cached PDFs, and **the next download makes them again**. The marker and the "Publish again" button are gone. The admin says that changes are live once they are saved.

## Rationale

The marker described a state that no recipient ever met. Rendering takes about half a second while the browser is warm, which is acceptable for a download after an edit.

## Consequences

Easier: there is one rule, saved means live.

Harder: if rendering fails after an edit, the recipient meets the failure and not the sender. A change to the print layout itself reaches a published card only with its next edit, or by unpublishing and publishing it.

## References

- ADR-0029, ADR-0037, ADR-0038, ADR-0039

---

# ADR-0043: The link preview is addressed, and WhatsApp is one tap away

**Status:** accepted in the build
**Date:** 2026-12-25

Replaces ADR-0013.

## Context

Cards are sent through WhatsApp, which has no format of its own for something like a card: a link with a preview is as close as it gets. Every preview showed the same anonymous envelope, and sending a card meant copying the link, changing to WhatsApp and writing a line around it.

## Decision

The preview shows **an envelope with the recipient's name**, titled "A card for Anna"; a shared card says "For you". The stamp carries a neutral seal, so the **occasion stays hidden**. The picture is rendered at publishing and kept with the card. Its address contains a hash of the name, so a corrected name is not hidden by a cached picture. If rendering fails, the old anonymous envelope stands in.

**Send with WhatsApp**, in the list and in the form, opens `wa.me` with the card's own greeting ("Hey Anna") and the link. The person is chosen in WhatsApp.

## Rationale

An addressed envelope is what a letter looks like, and it tells a personal card from a forwarded link. ADR-0013 rejected the name because it shows in any chat the link is forwarded to; the sender accepts that, as the name is on the envelope of the page anyway.

The greeting comes from the message because it is already in the right language. If the message does not start with one, "Hey" and the name stand in, so that a first line like "Happy birthday" does not give the occasion away.

Rejected: the WhatsApp Business API (an account and approved templates, for a private greeting); a video of the opening (nobody opens anything); storing phone numbers.

## Consequences

Easier: thirty cards are thirty taps and thirty names.

Harder: the name is visible before the card is opened, also to whoever reads over a shoulder. Links sent earlier may keep the preview they were sent with. The site does not know whether a message was really sent.

## References

- ADR-0002, ADR-0014, ADR-0033, ADR-0037, ADR-0041

---

# ADR-0044: More agents than Claude may sign in

**Status:** accepted in the build
**Date:** 2026-12-27

Widens the list of callbacks in ADR-0031. The rest of ADR-0031 stands.

## Context

The tools never depended on Claude, but the sign-in did: a code was only sent to Claude or to a loopback address. ChatGPT and Cursor's web agents were refused. So was VS Code, although it signs in over loopback, because it also registers web addresses and one unknown address refused them all.

## Decision

The list in `lib/oauth.js` now also holds **ChatGPT and Cursor**. A registration keeps the addresses that are on the list, **drops the others**, and fails only if none is left.

`https://vscode.dev/redirect` stays off the list. The approval page asks the sender to allow only what they have just started.

## Rationale

Open registration is safe only while a code cannot reach a stranger (ADR-0031). Named addresses of known agents keep that. A page that forwards the code elsewhere does not, and VS Code on the desktop does not need it.

Rejected: accepting any address (anyone could then send the sender a plausible approval link and collect the code).

## Consequences

Easier: Codex, ChatGPT, Cursor, VS Code and Claude use the same address and the same password.

Harder: the addresses belong to other companies, who may change them. VS Code in the browser cannot sign in.

## References

- ADR-0028, ADR-0031
