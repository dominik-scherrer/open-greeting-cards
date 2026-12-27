# Greeting Cards

A digital greeting card that tries to feel like a physical one: a sealed envelope
you drag open, a card you pull out, a fold you unfold, and a PDF you can print and
put on a shelf.

![A sealed envelope turns over, the card is dragged out and unfolds, and a snowman draws itself beside the message](docs/demo.gif)

One sender, one link per card, no accounts for the recipient. The sender sees that a
card was opened and when, and nothing else about the visit (ADR-0041).

The decisions and the reasoning behind them are in `docs/ADRS.md` — read it before
changing anything structural. The short version is in `docs/SPEC.md`.

## Running it

```
npm install
npx playwright install chromium        # once: the keepsake PDF is rendered with it

GC_PASSWORD=something-real npm start   # → http://127.0.0.1:8080
```

`/admin` is the editor; the cards are public at `/c/<id>/`.

| variable | | |
|---|---|---|
| `GC_PASSWORD` | **required** | the admin password. The server refuses to start without it. |
| `GC_DATA` | `./data` | where the cards live. A mounted volume in production. |
| `GC_BASE_URL` | — | `https://cards.example.ch`, used for the link preview and the MCP sign-in. |
| `OPENROUTER_API_KEY` | — | lets the server draw card fronts. Without it you can still upload them. |
| `GC_IMAGE_MODEL` | `google/gemini-nano-banana-3` | any OpenRouter model that takes and returns images. |
| `PORT` | `8080` | |

## Deploying

Point Coolify at this repo; it picks up `compose.yaml`. Set `GC_PASSWORD` and
`GC_BASE_URL` in its environment tab. Everything else has a default.

**The cards are not in this repository and never should be** (ADR-0027). They live
in the `cards-data` volume, which is therefore the only copy:

```
docker run --rm -v cards-data:/d -v "$PWD":/out alpine tar czf /out/cards.tgz -C /d .
```

Put that on a schedule. Git used to be the backup by accident; nothing is now.

## Writing a card

In `/admin`: a form on the left, the real card live on the right, saving as you
type. Pick one of the default pictures, drop in an SVG, or paste one
straight out of an LLM.

The list groups the cards by occasion and year. Big groups start closed, and a search
finds a card by name (ADR-0040). The buttons beside a published card send
it with WhatsApp and copy its link.

**Send with WhatsApp** opens WhatsApp with the card's greeting and its link filled in;
you choose the person there. The chat shows an envelope with their name on it, and
nothing of the occasion (ADR-0043).

A card is a **draft** until you press Publish — its URL 404s until then, so a
half-written card is not reachable by anyone holding the link. Publishing renders
the printable PDF and hands you the link to paste into a message.

Edit a published card and the change is live as soon as it is saved, under the same
link. The PDFs are made again at the next download, so there is nothing to republish.

## The two PDFs

"Download card" offers **PDF (digital)**, three upright pages to look at on a screen,
and **PDF (print)**, an A4 sheet to print double-sided and fold (ADR-0039).

## One card for everyone

For people who do not get their own text, tick **One card for everyone** under the
name. The name is then optional, the envelope says "For you", and you send all of
them the same link. The inside picture can change at every opening, going through
all the defaults of the occasion; the PDF downloaded there shows the same one (ADR-0037).

## The front

Four ways to fill it; choosing one replaces the last (ADR-0030, ADR-0032):

- **The motif** of the occasion with the recipient's name. The default.
- **Text**, set large, with the name below it.
- **Any picture**: a stock image, a photo, your own drawing. PNG, JPEG, WebP or a
  static SVG, in portrait format, 3:4 or a little narrower. Your AI agent can write the SVG.
- **A painted one** from an image model: describe the scene, add lettering, and
  optionally a photo of the person to draw. Needs `OPENROUTER_API_KEY`, takes ten
  seconds or so and costs around five US cents. Check the lettering, models misspell.

A picture fills the whole front, on the page and in the PDF; the name is then only
on the envelope. For a painted one, the description, lettering and photo go to
OpenRouter; the photo is deleted from the server when the card is published.

## Writing cards from an AI agent

The server speaks MCP at `/mcp` (ADR-0031), so you can write cards in a chat with your
AI agent. It can create, edit, draw, publish and unpublish cards. It cannot delete them.

With `https://cards.example.ch/mcp` as the address:

- **Codex**: `codex mcp add cards --url https://cards.example.ch/mcp`, then
  `codex mcp login cards`.
- **Claude Code**: `claude mcp add --transport http cards https://cards.example.ch/mcp`,
  then `/mcp` to sign in.
- **claude.ai**, desktop and mobile: Settings → Connectors → Add custom connector.
- **ChatGPT**, **Cursor** and **VS Code**: add it as a remote MCP server (HTTP) in their
  settings, and sign in when asked.
- **Agents that only start local MCP servers**: use
  [`mcp-remote`](https://www.npmjs.com/package/mcp-remote) as a bridge, with the command
  `npx -y mcp-remote https://cards.example.ch/mcp`.

Any other MCP client should work too if it supports Streamable HTTP and its OAuth sign-in
returns to your own computer (`localhost`). Agents that run in the browser have to be on
the list: so far claude.ai, ChatGPT and Cursor (ADR-0044). To let another one in, add its
callback address to `CALLBACKS` in `lib/oauth.js`. VS Code works on the desktop, not in
the browser.

You approve each agent once with the admin password. Changing `GC_PASSWORD`
disconnects everything.

Under **Writing style** in the admin you can set several named tones, say one for
family and one for work. Each has a description, instructions and one or two of your
own Swiss German messages, which show the agent your dialect and spelling. It reads
them before it drafts, uses the tone you name or the one that fits, and offers a few
versions to choose from (ADR-0034, ADR-0035). They are kept in
`$GC_DATA/writing-style.json`.

## The cards on disk

```
$GC_DATA/cards/anna-christmas/
  card.json
  inside.svg          # or inside.png / inside.json (Lottie) — exactly one
  front.jpg           # optional: a picture that fills the front (or front.svg)
  still.svg           # optional: use this for the PDF instead of the settled asset
  card.pdf            # written at publish time
```

```json
{
  "to": "Anna & Tom",
  "occasion": "christmas",
  "message": "line breaks\n\nare kept",
  "signature": "— Dominik",
  "created": "2026-12-20",
  "id": "auowkfg45trb",
  "published": true
}
```

`occasion` is one of `christmas`, `birthday`, `newyear`, `generic`. The `id` is
the URL and is generated once; the folder name is just for you. `examples/` holds
two complete cards. `"shared": true` makes it one card for everyone, `"rotate": true`
lets its pictures change.

## The inside picture

Seventeen defaults ship with the engine, eight for Christmas and three for each other
occasion, offered in the admin for
whatever occasion the card is set to. Picking one copies it into the card, so it is
then yours to edit.

They are generated by `npm run insides` and committed as plain SVG. The engine
never runs the generator.

The interesting cards get their own artwork, made with an LLM. Two rules:

- **It must settle.** Finite iterations, `animation-fill-mode: both`, ending on the
  picture you want — the keepsake PDF is that final frame. Nothing may loop.
- **Never put a CSS transform animation on an element that already has a
  `transform` attribute.** The CSS replaces it and the element jumps to the origin.
  Placement on an outer group, animation on an inner one.

## How the ceremony works

The envelope arrives address side up, with the name and a stamp for the occasion.
After a short beat, or at the first touch, it turns over to the seal (ADR-0033).

`engine/engine.js`. Each reveal is a group of paused Web Animations; the drag sets
their `currentTime`, so the finger *is* the timeline. Release past 40% plays to the
end, short of it rewinds, a tap (or Enter) plays the reveal on its own. Sound is
synthesised with the Web Audio API rather than loaded, which is why its loudness
follows the same progress value the picture does.

Every visit starts with the sealed envelope. Someone who has opened the card on
that device before also gets a "Skip to the card" button (ADR-0036). That, and the
position in a rotation, is kept in `localStorage` and never leaves the device.

Once the inside is showing, the page tells the server that the card was opened. A link
preview in a chat does not count, and neither does the sender while signed in to the
admin. The date and time of the first and the last opening and their number are kept in
`opens.json` beside the card, on a card for everyone also the number of devices; no IP
address and nothing about the device. The admin shows them, and can forget them.

On a phone the open spread would be two 180px pages, so once it has finished
unfolding the card gives way to a single-column reading view. The fold still
happens; only the resting layout differs.

## Layout

```
server.js         one process: public cards + the admin
lib/cards.js      the card model — where cards live, what makes one valid
lib/pdf.js        the keepsake render (Chromium, at publish time)
lib/auth.js       the admin password, the session, signed tokens
lib/actions.js    what can be done to a card, shared by the admin and MCP
lib/style.js      the tones an agent drafts in
lib/draw.js       drawing a front through OpenRouter
lib/mcp.js        the MCP tools
lib/oauth.js      the sign-in in front of them
engine/           the card page: template, css, js, print template, motifs
engine/insides/   the default inside pictures
admin/            the editor UI
tools/            authoring tools — the picture generator, the link-preview image
examples/         two complete cards, for reference
docs/             ADRs, spec, glossary
```

## License

Copyright (C) 2026 Dominik Scherrer. Licensed under the
[GNU Affero General Public License, version 3](LICENSE): you may use, change and share
it, but if you pass it on, or run a changed version for others over a network, you have
to offer them its source under the same license.

The dependencies keep their own licenses: EB Garamond (OFL-1.1), lottie-web (MIT) and
Playwright (Apache-2.0).
