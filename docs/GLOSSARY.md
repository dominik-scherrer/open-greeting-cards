# Greeting Cards — Glossary

Status 2026-09-12. Terms as used in the design interview. *Proposed* = used by Claude, not yet confirmed by Dominik. One meaning per term; if a term means two things, it gets split.

| Term | Meaning | Status |
|---|---|---|
| **Card** | One greeting from the Sender to one Recipient (a free-text name — a person, a couple, a family) for one Occasion. The unit of the whole system. Stored as a Card folder (ADR-0006). Has three Faces. | proposed |
| **Card folder** | The on-disk form of a Card inside the Data directory: a config file (recipient name, occasion, message, the generated id, the published flag) plus one Inside asset, optionally a Still override and the rendered Keepsake. Named by the Sender, not by the id (ADR-0023). | built |
| **Occasion** | The reason for a Card: Christmas, birthday, a special event. Selects the Motif. | proposed |
| **Motif** | The engine-provided artwork for an Occasion, shown on the Front. Not per card (ADR-0011). v1 set: christmas, birthday, newyear, generic. | proposed |
| **Front picture** | An optional image (stock, uploaded, generated, or a static SVG) that fills the Front; the name is then on the Envelope (ADR-0030, ADR-0032). | built |
| **Front text** | Optional words that take the Motif's place on the Front, above the name (ADR-0032). | built |
| **Portrait** | A photo a generated Front picture is drawn from. Working material: never served, deleted when the Card is Published (ADR-0030). | built |
| **Tone** | A named way of writing: a description, instructions and up to two example messages in Swiss German. The Sender keeps several in the Admin under Writing style; an agent reads them over MCP before it drafts a message (ADR-0034, ADR-0035). | built |
| **Sender** | The person who creates and sends a Card. In this project: Dominik only (ADR-0001). | confirmed |
| **Recipient** | The person a Card is addressed to. Opens it on a phone or computer via a link (ADR-0002). Never installs anything, has no account. | confirmed |
| **Face** | One of the three visual surfaces of a Card: Envelope, Front, Inside (ADR-0010). Each Reveal moves from one Face to the next. | proposed |
| **Envelope** | Face 1: everything the Recipient sees *before* the first Reveal — the Link preview in the messenger and the sealed state on the page. On the page it has two sides: the address side, with name and stamp, then the sealed back (ADR-0033). The Link preview shows the address side, with a neutral stamp (ADR-0043). Carries Anticipation. | proposed |
| **Front** | Face 2: the outside of the card as it is pulled out of the Envelope — the Occasion's Motif plus the Recipient's name (ADR-0011, ADR-0014). Payoff of Reveal 1. | confirmed |
| **Inside** | Face 3: the content revealed by unfolding — the message plus the Inside asset, an LLM-generated illustration placed by hand (ADR-0006). Payoff of Reveal 2. | confirmed |
| **Default picture** | One of the seventeen engine-provided Inside assets (eight for Christmas, three for each other Occasion) in `engine/insides/`. Picking one in the Editor copies it into the Card folder; it is then that card's own (ADR-0026). | built |
| **Inside asset** | The one artwork file of a Card: static SVG, PNG, SVG with CSS/SMIL animation, or Lottie JSON (ADR-0016). | confirmed |
| **Link preview** | The title/image/description a messenger renders for a pasted URL (Open Graph). An envelope with the Recipient's name, and nothing of the Occasion (ADR-0043). | confirmed |
| **Anticipation** | The stretch between the Recipient knowing a Card exists and seeing its Inside. Reproduced in *seconds*, by staging inside the page — not by a date lock (ADR-0003). | confirmed |
| **Ceremony** | The staged sequence from sealed Envelope to open Card: the beat, two drag Reveals, the payoffs, the sound. Runs on every visit (ADR-0036). | proposed |
| **Reveal** | A transition between two Faces with a payoff. The Ceremony has exactly two: Envelope→Front, Front→Inside (ADR-0010). Driven by drag; a tap plays it to completion (ADR-0015). | proposed |
| **Opening** | The Recipient's deliberate gestures within the Ceremony. Drag, on touch and mouse alike. | confirmed |
| **Sealed / Opening / Open** | The three states of a Card *during one visit*. Every visit starts *Sealed*; the browser only remembers that the Card was opened before, to offer the Shortcut (ADR-0007, ADR-0036). Replay goes back to *Sealed* from *Open*. | proposed |
| **Shortcut** | "Skip to the card": from the sealed Envelope straight to the Inside, offered only to someone who has opened the Card on this device before (ADR-0036). | built |
| **Shared card** | One Card for many Recipients, all with the same link. The name is optional; without one it says "For you" (ADR-0037). | built |
| **Rotation** | An option of a Shared card: every opening shows the next Default picture of its Occasion (ADR-0037). | built |
| **Replay** | Re-running the Ceremony on demand after the Card is Open ("watch again"), sound included. | proposed |
| **Still** | The settled final state of an Inside asset, reached by driving its animations to the end inside the print page itself — not a separate exported file (ADR-0016, ADR-0024). An explicit `still.svg`/`still.png` in the Card folder overrides it. | built |
| **Keepsake** | The kept form of a Card, as two PDFs: *print* (A4 landscape, outside + inside spread, folds into a card), rendered when the Card is Published, and *digital* (three upright A5 pages to look at on a screen, ADR-0039), rendered at the first download. Both are downloadable by the Recipient (ADR-0005, ADR-0009, ADR-0017, ADR-0029). | confirmed |
| **Publish** | The Sender's explicit act that validates a Card, renders its Keepsake, and makes its URL reachable. Before it, the Card is a **Draft** and the URL 404s (ADR-0029). | built |
| **Data directory** | `GC_DATA` — where Cards live. A mounted volume in production, never the repository (ADR-0027). The only copy: backing it up is the backup. | built |
| **Admin** | The password-protected UI at `/admin` for writing Cards, with the real card page live beside it. Deployed alongside the public cards, on the same server (ADR-0027, ADR-0028). | built |
| **Reading view** | The resting layout on viewports too narrow for the spread: one column — artwork, message, signature — on the same paper. The Ceremony is unchanged; only what it settles into differs (ADR-0022). | built |

Engine text (hints, controls) is English for every card; name and message are free text in any language (ADR-0018).

There are no audio assets: the Ceremony's sound is synthesised and follows the Reveal's progress (ADR-0021).

Explicitly *not* a goal: reproducing the Sender's visible effort (handwriting, voice). The Inside's quality comes from the illustration, not from proof of labour. Also out of scope: reactions, replies. That a Card was opened is recorded, see ADR-0041.
