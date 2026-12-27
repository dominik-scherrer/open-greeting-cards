/* Drawing a card front with an image model, through OpenRouter (ADR-0030).
 *
 * Optional: without OPENROUTER_API_KEY the feature is absent and everything else
 * works. The scene, the lettering and the portrait photo, if there is one, are
 * sent to OpenRouter and the model behind it. The message, the signature and the
 * recipient's name are not.
 */
const API   = 'https://openrouter.ai/api/v1/chat/completions';
const MODEL = process.env.GC_IMAGE_MODEL || 'google/gemini-nano-banana-3';
const TIMEOUT_MS = 180_000;

export const canDraw = () => !!process.env.OPENROUTER_API_KEY;

export const DEFAULT_STYLE =
  'drawn by hand in loose black ink lines with watercolour washes on textured white '
  + 'watercolour paper, the paint fading out unevenly towards the paper at the edges';

const fail = (status, message) => Object.assign(new Error(message), { status });

function prompt({ scene, title, footer, style, portrait }) {
  const line = (s) => JSON.stringify(s.trim());
  return [
    `The front of a greeting card in portrait format, ${style || DEFAULT_STYLE}.`,
    'It is an illustration, never a photograph, and fills the whole image: no border, no mock-up, no table or envelope around it.',
    `Scene: ${scene.trim()}`,
    portrait && 'The attached photo shows the person who appears in the scene. Draw them in the same illustrated style, recognisable and flattering.',
    title && `Large hand-painted brush lettering in the upper third, spelled exactly: ${line(title)}`,
    footer && `Smaller hand lettering at the bottom, spelled exactly: ${line(footer)}`,
    title || footer ? 'No other text.' : 'No text or lettering anywhere.',
    'Keep faces and lettering well clear of the edges; the sides are trimmed slightly.',
  ].filter(Boolean).join('\n');
}

/* Returns the image bytes as the model made them. */
export async function draw({ scene, title = '', footer = '', style = '', portrait = null }) {
  if (!canDraw()) throw fail(400, 'drawing is not set up: OPENROUTER_API_KEY is missing');
  if (!String(scene || '').trim()) throw fail(400, 'describe the scene first');

  const content = [{ type: 'text', text: prompt({ scene, title, footer, style, portrait }) }];
  if (portrait) {
    content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${portrait.toString('base64')}` } });
  }

  let r, data;
  try {
    r = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        modalities: ['image', 'text'],
        image_config: { aspect_ratio: '3:4', image_size: '2K' },
        messages: [{ role: 'user', content }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    data = await r.json();
  } catch (e) {
    throw fail(502, e.name === 'TimeoutError' ? 'the drawing took too long, try again' : `could not reach OpenRouter: ${e.message}`);
  }
  if (!r.ok || data.error) throw fail(502, `OpenRouter: ${data.error?.message || r.status}`);

  const msg = data.choices?.[0]?.message;
  const url = msg?.images?.[0]?.image_url?.url || '';
  const m = url.match(/^data:image\/[a-z+]+;base64,/);
  if (!m) throw fail(502, `the model returned no picture${msg?.content ? `: ${String(msg.content).slice(0, 300)}` : ''}`);
  return Buffer.from(url.slice(m[0].length), 'base64');
}
