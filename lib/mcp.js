/* The MCP server: writing cards from an AI agent (ADR-0031).
 *
 * Streamable HTTP without sessions or server-sent events. Every request is one
 * JSON-RPC message with one JSON answer, which is all that tools need. Deleting a
 * card is deliberately not offered; that stays in the admin.
 */
import fs from 'node:fs';
import path from 'node:path';
import { OCCASIONS, readCards, cardBySlug } from './cards.js';
import * as auth from './auth.js';
import * as act from './actions.js';
import { canDraw, DEFAULT_STYLE } from './draw.js';
import { readTones } from './style.js';
import { toJpeg, isSvg } from './pdf.js';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const UPLOAD_MS = 30 * 60 * 1000;

const str = (description, more) => ({ type: 'string', description, ...more });
const SLUG = str('The card, as named by list_cards or create_card');
const OCCASION = str('Chooses the motif, the accent colour and the default greeting', { enum: Object.keys(OCCASIONS) });
const AUDIENCE = str('"everyone" makes one card for many people who all get the same link; it needs no name and then says "For you". "one" is the default: a card for one recipient.', { enum: ['one', 'everyone'] });
const PICTURES = str('For a card for everyone: "rotate" shows a different default picture of the occasion at every opening, and the PDF downloaded there shows the same one. "one" is the default.', { enum: ['one', 'rotate'] });
const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

const TEXT = {
  message: str('The message inside the card, in any language. Line breaks are kept. Before writing one yourself, read get_writing_style.'),
  signature: str('How it is signed, e.g. "— Dominik"'),
  occasion_label: str('Replaces the default English greeting on a card with the motif front, e.g. "Schöni Wiehnachte"'),
  date: str('YYYY-MM-DD; the year is printed on the back', { pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
};
const FIELDS = {
  to: 'to', occasion: 'occasion', message: 'message', signature: 'signature',
  occasion_label: 'occasionLabel', date: 'created',
};
const patchOf = (a) => ({
  ...Object.fromEntries(Object.entries(FIELDS).filter(([k]) => a[k] !== undefined).map(([k, v]) => [v, a[k]])),
  ...(a.audience && { shared: a.audience === 'everyone' }),
  ...(a.inside_pictures && { rotate: a.inside_pictures === 'rotate' }),
});

function describe(card, base) {
  const { cfg } = card;
  return {
    slug: card.slug,
    audience: cfg.shared ? 'everyone' : 'one', to: cfg.to, occasion: cfg.occasion, occasion_label: cfg.occasionLabel || OCCASIONS[cfg.occasion],
    message: cfg.message, signature: cfg.signature, date: cfg.created,
    front: card.front ? 'picture' : cfg.frontText ? 'text' : 'motif',
    ...(!card.front && cfg.frontText && { front_text: cfg.frontText }),
    ...(cfg.drawing && { last_drawing: cfg.drawing }),
    portrait_photo: !!card.portrait,
    inside_picture: card.asset, ...(cfg.shared && { inside_pictures: cfg.rotate ? 'rotate' : 'one' }),
    published: card.published,
    ...(card.published && { link: `${base}/c/${card.id}/` }),
    ...(card.opens && { opened: {
      first: card.opens.first, last: card.opens.last, times: card.opens.times, ...(cfg.shared && { devices: card.opens.devices }),
    } }),
    ...(card.problems.length && { still_missing: card.problems }),
  };
}

async function frontImage(card) {
  const small = await toJpeg(fs.readFileSync(path.join(card.dir, card.front)), 640, 0.8);
  return { type: 'image', data: small.toString('base64'), mimeType: 'image/jpeg' };
}

const LIVE = 'If the card is already published, the change is visible to the recipient immediately.';

const TOOLS = [
  {
    name: 'list_cards', description: 'List all greeting cards with their state. "opened" is there once a published card has been opened; the sender\'s own visits are left out if they were signed in to the admin. Times are UTC.',
    inputSchema: obj(), annotations: { title: 'List cards', readOnlyHint: true },
    run: (a, { base }) => readCards().cards.map((c) => {
      const { slug, audience, to, occasion, front, published, link, opened } = describe(c, base);
      return { slug, audience, to, occasion, front, published, link, opened };
    }),
  },
  {
    name: 'get_card', description: 'Read one card in full, including a view of the picture on its front if it has one.',
    inputSchema: obj({ slug: SLUG }, ['slug']), annotations: { title: 'Read a card', readOnlyHint: true },
    run: async (a, { card, base }) => ({
      result: describe(card, base), images: card.front ? [await frontImage(card)] : [],
    }),
  },
  {
    name: 'get_writing_style',
    description: 'How the sender wants card messages to sound: one or more named tones, each with instructions and examples of their own Swiss German. '
      + 'Read this before drafting any message. Use the tone the user names; otherwise choose the one that fits the recipient and occasion, and say which you chose. '
      + 'Then propose two or three different versions in the conversation, and save only the one the user picks. '
      + 'What the user says in the conversation wins over a saved tone.',
    inputSchema: obj(), annotations: { title: 'Read the writing styles', readOnlyHint: true },
    run: () => {
      const tones = readTones();
      if (!tones.length) {
        return { note: 'No tones are set. Ask the user how the card should sound, or keep it short, warm and plain. They can set some in the admin under "Writing style".' };
      }
      return {
        tones: tones.map(({ name, tone, instructions, examples }) => ({
          name, ...(tone && { tone }), ...(instructions && { instructions }), ...(examples.length && { examples }),
        })),
        ...(tones.some((t) => t.examples.length) && {
          about_the_examples: 'The sender wrote these in Swiss German. For a Swiss German message, follow their dialect and spelling closely: there is no standard, so these are the reference, and spelling carries over from one tone to another. For any other language, take over only the voice, length and form of address. Never reuse their sentences, names or events.',
        }),
      };
    },
  },
  {
    name: 'create_card',
    description: 'Create a draft card. It starts with the default inside picture and front motif of its occasion. Nobody can open it until publish_card.',
    inputSchema: obj({ to: str('The recipient: a person, a couple, a family. Optional for a card for everyone, e.g. "all of you".'), audience: AUDIENCE, inside_pictures: PICTURES, occasion: OCCASION, ...TEXT }, ['occasion']),
    annotations: { title: 'Create a card', readOnlyHint: false, destructiveHint: false },
    run: (a, { base }) => {
      const slug = act.createCard({ ...a, ...patchOf(a) });
      act.updateCard(cardBySlug(slug), patchOf(a));
      return describe(cardBySlug(slug), base);
    },
  },
  {
    name: 'update_card', description: `Change a card's text, recipient, occasion or date. Only the fields given change. ${LIVE}`,
    inputSchema: obj({ slug: SLUG, to: str('The recipient'), audience: AUDIENCE, inside_pictures: PICTURES, occasion: OCCASION, ...TEXT }, ['slug']),
    annotations: { title: 'Edit a card', readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    run: (a, { card, base }) => {
      act.updateCard(card, patchOf(a));
      return describe(cardBySlug(card.slug), base);
    },
  },
  {
    name: 'list_inside_pictures', description: 'List the default pictures for the inside of a card, by occasion.',
    inputSchema: obj(), annotations: { title: 'List inside pictures', readOnlyHint: true },
    run: () => Object.values(act.library()).flat().map((i) => i.file),
  },
  {
    name: 'set_inside_picture',
    description: 'Set the picture on the left inside page: either a default from list_inside_pictures, or your own SVG. '
      + 'An SVG may be animated with CSS or SMIL but must come to rest on the final picture, because that frame is printed: '
      + `no endless loops, animation-fill-mode both. Scripts do not run. ${LIVE}`,
    inputSchema: obj({ slug: SLUG, picture: str('A default, e.g. "christmas/wreath.svg"'), svg: str('A complete <svg> element with a viewBox') }, ['slug']),
    annotations: { title: 'Set the inside picture', readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    run: (a, { card, base }) => {
      if (!a.picture === !a.svg) throw new Error('give either picture or svg');
      if (a.picture) act.pickInside(card, a.picture);
      else {
        if (!/^\s*<svg[\s>]/i.test(a.svg)) throw new Error('the svg has to start with <svg');
        if (/animation[^;"']*infinite|repeatCount\s*=\s*["']indefinite["']/i.test(a.svg)) {
          throw new Error('this animation loops forever; let it settle on the final picture');
        }
        act.setInside(card, 'inside.svg', Buffer.from(a.svg.trim()));
      }
      return describe(cardBySlug(card.slug), base);
    },
  },
  {
    name: 'set_front',
    description: 'Put your own SVG or plain text on the front, instead of the motif. '
      + 'An SVG suits line art and lettering: it fills the whole front, so use viewBox="0 0 148 210" with a full background, keep it still (no animation), rely on system fonts only, and note that the recipient\'s name is then only on the envelope. '
      + 'Text is set large in the card\'s typeface above the recipient\'s name. '
      + `For a photo or stock image use upload_link${canDraw() ? ', for a painted picture draw_front' : ''}. Look at the returned view of an SVG. Replaces what is on the front. ${LIVE}`,
    inputSchema: obj({ slug: SLUG, svg: str('A complete, static <svg> element'), text: str('A short greeting, e.g. "Schöni Wiehnachte". Line breaks are kept.') }, ['slug']),
    annotations: { title: 'Set the front', readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    run: async (a, { card, base }) => {
      if (!a.svg === !a.text) throw new Error('give either svg or text');
      if (a.text) act.setFrontText(card, a.text);
      else {
        if (!isSvg(Buffer.from(a.svg))) throw new Error('the svg has to start with <svg');
        await act.setFront(card, Buffer.from(a.svg));
      }
      const now = cardBySlug(card.slug);
      return { result: describe(now, base), images: now.front ? [await frontImage(now)] : [] };
    },
  },
  {
    name: 'draw_front', when: canDraw,
    description: 'Paint the front of the card with an image model and put it on the card. For simple line art or lettering, set_front with your own SVG is free and sharper. Takes up to a minute and costs a few cents. '
      + 'The drawing fills the whole front, so the greeting belongs in title and footer, and the recipient\'s name is then only on the envelope. '
      + 'If a portrait photo was uploaded (see upload_link), that person is drawn into the scene and the photo is sent to OpenRouter. '
      + `Look at the returned picture and check the lettering for spelling mistakes. Replaces what is on the front. ${LIVE}`,
    inputSchema: obj({
      slug: SLUG,
      scene: str('What to draw: place, people, clothing, season, mood'),
      title: str('Large lettering at the top, e.g. "Schöni Wiehnachte"'),
      footer: str('Small lettering at the bottom, e.g. "& es guets nöis"'),
      style: str(`Replaces the default style, which is: ${DEFAULT_STYLE}`),
    }, ['slug', 'scene']),
    annotations: { title: 'Draw the front', readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    run: async (a, { card, base }) => {
      await act.drawFront(card, a);
      const now = cardBySlug(card.slug);
      return { result: describe(now, base), images: [await frontImage(now)] };
    },
  },
  {
    name: 'remove_front', description: `Take the picture or text off the front and go back to the occasion's motif with the recipient's name. ${LIVE}`,
    inputSchema: obj({ slug: SLUG }, ['slug']),
    annotations: { title: 'Reset the front', readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    run: (a, { card, base }) => { act.removeFront(card); return describe(cardBySlug(card.slug), base); },
  },
  {
    name: 'upload_link',
    description: 'Get a link, valid for 30 minutes, for putting an image file on a card. Give it to the user to open in a browser, '
      + 'or, if you have the file and a shell, POST the bytes to it: curl --data-binary @file.jpg <link>. '
      + '"front" is any finished picture for the front, such as a stock image (portrait format, about 3:4 or narrower) or an SVG; "portrait" is a photo of the person whom draw_front should draw, and is deleted when the card is published. PNG, JPEG or WebP; front also takes SVG.',
    inputSchema: obj({ slug: SLUG, kind: str('What the image is for', { enum: ['front', 'portrait'] }) }, ['slug', 'kind']),
    annotations: { title: 'Get an upload link', readOnlyHint: true },
    run: (a, { card, base }) => ({
      link: `${base}/upload/${auth.seal('upload', { id: card.id, kind: a.kind }, UPLOAD_MS)}`, valid_minutes: 30,
    }),
  },
  {
    name: 'publish_card',
    description: 'Publish a card: render the printable PDF and make the link work for anyone who has it. A card edited after that needs no publishing again: the page and its PDFs follow by themselves. Confirm with the user first unless they asked for it. Nothing is sent; the user passes the link on.',
    inputSchema: obj({ slug: SLUG }, ['slug']),
    annotations: { title: 'Publish a card', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    run: async (a, { card, base }) => { await act.publishCard(card); return describe(cardBySlug(card.slug), base); },
  },
  {
    name: 'unpublish_card', description: 'Take a card offline. Its link stops working until it is published again.',
    inputSchema: obj({ slug: SLUG }, ['slug']),
    annotations: { title: 'Unpublish a card', readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    run: (a, { card, base }) => { act.unpublishCard(card); return describe(cardBySlug(card.slug), base); },
  },
];

/* Every schema above is a flat object of strings, so this is all the checking
   there is to do. */
function check(schema, args) {
  for (const k of schema.required) if (args[k] === undefined) throw new Error(`${k} is missing`);
  for (const [k, v] of Object.entries(args)) {
    const s = Object.hasOwn(schema.properties, k) && schema.properties[k];
    if (!s) throw new Error(`there is no argument "${k}"`);
    if (typeof v !== 'string') throw new Error(`${k} has to be text`);
    if (s.enum && !s.enum.includes(v)) throw new Error(`${k} has to be one of ${s.enum.join(', ')}`);
    if (s.pattern && !new RegExp(s.pattern).test(v)) throw new Error(`${k} has to be ${s.description.split(';')[0]}`);
  }
}

async function call(tool, args, base) {
  try {
    check(tool.inputSchema, args);
    const card = args.slug === undefined ? null : cardBySlug(args.slug);
    if (args.slug !== undefined && !card) throw new Error(`there is no card "${args.slug}"`);
    const out = await tool.run(args, { card, base });
    const { result, images } = out.images ? out : { result: out, images: [] };
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }, ...images] };
  } catch (e) {
    return { content: [{ type: 'text', text: e.message }], isError: true };
  }
}

/* One JSON-RPC message in, one answer out; null for a notification. */
export async function answer(msg, base) {
  const error = (code, message) => ({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code, message } });
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return error(-32600, 'not a JSON-RPC message');
  if (msg.id === undefined || msg.method === undefined) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
  const tools = TOOLS.filter((t) => !t.when || t.when());

  switch (msg.method) {
    case 'initialize': {
      const wanted = msg.params?.protocolVersion;
      return ok({
        protocolVersion: VERSIONS.includes(wanted) ? wanted : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'greeting-cards', title: 'Greeting Cards', version: '1.0.0' },
        instructions: 'Digital greeting cards that open like physical ones: an envelope, a front, and an inside with a picture '
          + 'on the left and the message on the right. When you write a message for the user, call get_writing_style first and offer a few versions to choose from. Create a draft, set its text and pictures, then publish it to get a link.',
      });
    }
    case 'ping': return ok({});
    case 'tools/list': return ok({
      tools: tools.map(({ name, description, inputSchema, annotations }) =>
        ({ name, title: annotations.title, description, inputSchema, annotations })),
    });
    case 'tools/call': {
      const tool = tools.find((t) => t.name === msg.params?.name);
      return tool ? ok(await call(tool, msg.params.arguments || {}, base)) : error(-32602, 'unknown tool');
    }
    default: return error(-32601, 'method not found');
  }
}
