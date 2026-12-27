# Greeting Cards — Specification (v1)

Status 2026-09-16 — **as built**, after the move to a server (ADR-0027). Decisions are in `claude/greeting-cards-adrs.md` (ADR-0001…0029); terms in `claude/greeting-cards-glossary.md`. Numbers marked *(tunable)* are the values currently in the code, not decisions.

## 1. Goal

A link, opened on any phone or computer, that makes receiving a greeting card feel as exciting as a physical one. Three qualities to reproduce, nothing else: **Anticipation**, **the act of Opening**, **Keeping it**.

Not a goal: showing the sender's effort, replies, accounts, authoring UI.

## 2. Domain model

```
Sender (1, Dominik) ──sends──▶ Card ──addressed to──▶ Recipient (free-text name)
                                │
                                ├── Occasion ──▶ Motif (engine asset: christmas | birthday | newyear | generic)
                                ├── Message   (free text, any language)
                                ├── Inside asset (svg | png | animated svg | lottie json)
                                └── Still     (derived at Build, or explicit still.svg/png)

Card has three Faces:   Envelope ──reveal 1──▶ Front ──reveal 2──▶ Inside
                        (engine)              (Motif, text or picture)       (Still/asset + Message)

Card × Visit has a state:   sealed ──▶ opening ──▶ open   (ADR-0036)
                                        ▲            │
                                        └── replay ──┘

Card itself has a state:    draft ──publish──▶ published   (card.json; ADR-0029)
                                  ◀─unpublish─┘
```

Invariants:
- A card is unreachable until published; before that its URL 404s (ADR-0029).
- The Link preview carries the name and never the occasion (ADR-0043).
- Every Envelope carries the name and a stamp with the occasion's motif (ADR-0033). The name is also on the Front, unless a picture fills it (ADR-0030).
- Every Inside asset yields exactly one Still (ADR-0016).
- A card has one recipient's name, unless it is shared: one link for many, name optional (ADR-0037).
- A card is a folder with one config and one picture; nothing lives in a database (ADR-0027).

## 3. Card folder

Cards live in `GC_DATA`, a mounted volume — never in the repository (ADR-0027).

```
$GC_DATA/cards/
  anna-christmas/       # a name the sender picks; the URL id lives in card.json (ADR-0023)
    card.json
    inside.svg          # or inside.png | inside.json (Lottie); exactly one
                        # — a copy of an engine default, or the sender's own (ADR-0026)
    front.jpg           # optional front picture, or front.svg (ADR-0030, ADR-0032)
    portrait.jpg        # photo to draw from; never served, deleted at publish
    still.svg           # optional override (ADR-0016)
```

`card.json`
```json
{
  "to": "Anna & Tom",
  "occasion": "christmas",
  "message": "…free text, line breaks preserved…",
  "signature": "— Dominik",
  "created": "2026-12-20",
  "id": "auowkfg45trb",     // written on creation; 12 chars, ~60 bits — this is the URL
  "published": true         // false until you press Publish (ADR-0029)
}
```

Adding a card = adding a folder. No secrets anywhere in the repo (ADR-0001).

## 4. The server (ADR-0027, ADR-0028)

One Node process, two audiences:

```
public, no session, no cookies, no logging but the opening
  GET /                      neutral landing page
  GET /c/<id>/               the card — 404 unless published
  GET /c/<id>/card.pdf       the keepsake, rendered at publish time
  GET /c/<id>/preview.jpg    the Link preview, rendered at publish time (ADR-0043)
  POST /c/<id>/opened        the inside is showing (ADR-0041)
  GET /c/<id>/inside.*       the picture
  GET /c/<id>/front.*        the front picture, if any
  GET /engine.css /engine.js /og.png /favicon.svg /lottie.min.js
  GET /healthz

behind OAuth, approved with the same password (ADR-0031)
  POST /mcp                  the MCP tools
  *    /oauth/*  /.well-known/oauth-*
  *    /upload/<token>       30-minute signed link for a front or portrait

behind one password
  GET  /admin                the editor (login page when signed out)
  POST /admin/login|logout
  *    /admin/api/*          cards, pictures, publish, delete
  GET  /admin/preview/<slug>/  live preview of a draft
```

- The path says nothing about recipient or occasion (ADR-0013); the id is the only access control on a published card.
- `card.json` is never served. Only the whitelisted asset names and the PDF are.
- No analytics, no third-party requests, no cookies on the public side. What is kept of a visit is that the card was opened and when, in `opens.json` (ADR-0041). Type is a system serif/sans stack, so no font files.

## 5. The Ceremony

All engine words in English (ADR-0018); hints primarily visual.

**0 · Landing (state = sealed).** A dark table; the envelope lies address side up, with the recipient's name and a stamp for the occasion. After *1.7 s (tunable)* of silence, or at the first touch, it turns over to the wax seal, and "drag to open" fades in under a nudging arrow (ADR-0003, ADR-0033).

**1 · Reveal 1: Envelope → Front.** Drag the flap up (touch or mouse). Drag progress scrubs the reveal animation (flap opens, card slides out, envelope drops away). Release past *40 % (tunable)* plays to the end; release before snaps back. A tap or Enter/Space plays it to the end at normal speed (ADR-0015). Sound: paper slide + flap, synced to progress (ADR-0012). Payoff: the Front — the occasion Motif and "For Anna & Tom".

**2 · Reveal 2: Front → Inside.** Drag the card's right edge leftward to unfold. Same scrub / threshold / tap rules. Sound: unfold. Payoff: the Inside — the artwork (animated assets start playing at reveal end) and the message with the signature beneath, together in the middle of the page. A message too long for the page is set smaller, down to half size.

**3 · Open (state = open).** Controls appear quietly after *900 ms (tunable)*: **Download card** (a choice of two PDFs: digital and print, ADR-0039), **Watch again** (replay: returns to sealed), **mute** (this visit only). The next visit starts at 0 again, now with a **Skip to the card** button that leads straight here (ADR-0036).

On a viewport where the spread would render below *1.5×* scale — every phone — the stage then gives way to a single-column **reading view**: artwork, rule, message, signature, scrollable, on the same paper (ADR-0022). The fold still happens; only the resting layout differs.

Sound is synthesised, not loaded (ADR-0021): a filtered noise bed whose gain and colour follow the same progress value as the picture, plus shaped bursts for the flap and the two landings.

Drag vs. tap: pointer moved < *8 px (tunable)* before release = tap. Keyboard: Tab focuses the current face; Enter/Space = tap. `prefers-reduced-motion`: reveals play as short cross-fades, still gesture-gated.

## 6. Keepsake PDF (ADR-0017)

A4 landscape, 2 pages, intended for double-sided **short-edge** printing and one vertical fold:

- Page 1 (outside): left half — small mark ("made for you · <year>"), right half — the Front: Motif or text + name, or the picture edge to edge.
- Page 2 (inside spread): left half — the Still, right half — message + signature, set between 26 and 7 pt to suit the length.
- Both sit on a cream panel with a fine line in the accent colour, 9 mm from the edge, clear of what printers cannot reach. The typeface is EB Garamond, embedded (ADR-0038).

The digital version, `card.pdf?format=digital`, shows the same faces as three upright A5 pages: front, picture, message (ADR-0039). It is rendered on first request and kept as `card.digital.pdf`.

Rendered by Playwright from a print-only HTML template with the same motif/asset files, `@page { size: A4 landscape; margin: 0 }`. The sender opens every PDF before sending (ADR-0009).

## 5b. Default inside pictures (ADR-0026)

`engine/insides/<occasion>/<name>.svg` holds seventeen ready-made inside pictures, eight for Christmas and three for each other occasion, generated by `tools/make-insides.js` and committed as plain SVG. The editor offers those matching the card's occasion; picking one copies it into the card folder as `inside.svg`, so the card stays self-contained and the picture stays editable. A new card is created with its occasion's first picture in place, and that picture follows a change of occasion until the sender picks one.

A shared card (`shared`) may rotate through them (`rotate`), one per opening. The download links then ask for `card.pdf?picture=<name>`, rendered on first request and kept as `card-<name>.pdf` until the card changes (ADR-0037).

Every one of them settles: finite animations, `fill-mode: both`, no loops — because the keepsake is the final frame.

## 6b. Writing a card (ADR-0025)

`node edit.js` serves a local editor on `127.0.0.1:8079`: card list, a form (to, occasion, message, signature, date, inside picture), and the real card page live beside it. Typing is pushed into the preview by `postMessage` — no reload, so the ceremony is not restarted; a new motif or picture reloads it. The preview uses `?open=1`, which lands directly on the open card. A pasted SVG is checked for an endless loop, which would make the keepsake freeze on an arbitrary frame.

The card list is grouped by occasion and year, newest first. Groups of more than five cards start closed, and with more than eight cards there is a search by name (ADR-0040).

The editor binds to localhost, writes `cards/`, and is never deployed. Hand-editing `card.json` remains equivalent.

## 7. Publishing (ADR-0029)

1. The admin validates the card — occasion known, name, message, exactly one picture.
2. Chromium renders `card.pdf` into the card folder, driving every animation to its settled end (ADR-0024). One browser is kept warm and dropped after a minute idle.
3. `published` flips to true and the admin shows the link to copy.

Editing a published card deletes the cached PDFs. The page shows the change at once, and the next download renders the PDF anew (ADR-0042).

Deployment is a container image plus a volume; content never passes through git. Backing up the volume is the backup.

## 8. v1 scope

- Occasions and motifs: **christmas, birthday, newyear, generic**.
- Engine text: English.
- Formats: static SVG, PNG, animated SVG (CSS/SMIL), Lottie.
- Devices: current iOS Safari, Android Chrome, desktop Chrome/Firefox/Safari; mouse and touch.

Out of scope in v1, with the door left open: date lock (per-card option; sealed state already exists), locale per card (one field + one string table), video assets.

## 9. Open points

1. **Judge the ceremony on a real phone, with sound.** Pacing and the synthesised paper are the two things no amount of code review settles. Everything else here is adjustable numbers at the top of `engine.js`.
2. **Print one PDF** double-sided on a real printer, short-edge flip, and confirm the fold lines up, before the first Christmas send.
3. Motif art direction — the four front motifs are a consistent thin-line family, but they are a first pass, and now lighter than the inside pictures they sit in front of.
4. Message typography is a system serif stack; a bought face would be the single biggest visual upgrade, at the cost of self-hosting a font file.
5. iOS Safari audio unlock is implemented against the documented gesture rule but has not been exercised on a real device.
6. **Back up the volume.** It is the only copy of every card, and nothing does it yet.
