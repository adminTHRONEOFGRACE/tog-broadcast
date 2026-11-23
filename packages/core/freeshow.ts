// Reads FreeShow's `get_output` answer (REST POST / {action:"get_output"} on port 5506) and decides
// whether a Scripture passage is on screen. FAIL SAFE: anything we don't fully understand is 'unknown',
// and 'unknown' never puts text on air.
//
// Checked against FreeShow's source (ChurchApps/FreeShow, Nov 2026):
//   Scripture output: out.slide = { id: "temp", tempItems: Item[], customDynamicValues: { scripture_reference, ... } }
//   Verse text runs carry sourceDynamicKey "scripture_text:<n>" (or "scripture1_text:<n>", "scripture2_text:<n>" for
//   several translations side by side). Verse numbers are separate runs without that key.

export type FreeShowRead =
  | { kind: 'scripture'; reference: string; text: string; translation: string }
  | { kind: 'other' } // something else on screen (song, media) or nothing at all
  | { kind: 'unknown'; why: string };

const MAX_TEXT = 4000;
const MAX_REF = 80;

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** Plain text only: drop headings (undertitles) and tags, decode the few entities FreeShow uses, remove control characters. */
export function plain(v: unknown): string {
  return String(v ?? '')
    .replace(/<span class="undertitle"[^>]*>.*?<\/span>/gis, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/!\{|\}!/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** `body` is the parsed JSON FreeShow returned: { action: "get_output", data: out } (or out itself). */
export function readFreeShowOutput(body: unknown): FreeShowRead {
  if (body === null || body === undefined || body === '') return { kind: 'other' }; // 204: nothing on output
  if (!isObj(body)) return { kind: 'unknown', why: 'answer is not an object' };
  const out = 'data' in body || 'action' in body ? body.data : body;
  if (out === null || out === undefined) return { kind: 'other' };
  if (!isObj(out)) return { kind: 'unknown', why: 'output is not an object' };
  const slide = out.slide;
  if (slide === null || slide === undefined) return { kind: 'other' };
  if (!isObj(slide)) return { kind: 'unknown', why: 'slide is not an object' };
  if (slide.id !== 'temp') return { kind: 'other' }; // a song, show or other slide: not Scripture

  const dyn = isObj(slide.customDynamicValues) ? slide.customDynamicValues : null;
  const items = Array.isArray(slide.tempItems) ? slide.tempItems : null;
  if (!dyn || !items) return { kind: 'unknown', why: 'Scripture slide without reference or items' };

  // First translation only (several can be shown side by side): scripture_text, else scripture1_text.
  const keys = ['scripture_text', 'scripture1_text'];
  let text = '';
  for (const want of keys) {
    const runs: string[] = [];
    for (const it of items) {
      if (!isObj(it) || !Array.isArray(it.lines)) continue;
      for (const line of it.lines) {
        if (!isObj(line) || !Array.isArray(line.text)) continue;
        for (const run of line.text) {
          if (!isObj(run) || typeof run.sourceDynamicKey !== 'string') continue;
          if (run.sourceDynamicKey.split(':')[0] !== want) continue;
          runs.push(String(run.value ?? ''));
        }
      }
    }
    if (runs.length) {
      text = plain(runs.join(''));
      break;
    }
  }
  const reference = plain(dyn.scripture_reference ?? dyn.scripture1_reference ?? '');
  const translation = plain(dyn.scripture_name ?? dyn.scripture1_name ?? '');

  if (!reference) return { kind: 'unknown', why: 'no Scripture reference' };
  if (!text) return { kind: 'unknown', why: 'no verse text found (different FreeShow version?)' };
  // Unreplaced placeholders mean FreeShow's format changed: show nothing rather than "{key_0_0}".
  if (/\{[a-z0-9_]+\}/i.test(text) || /\{[a-z0-9_]+\}/i.test(reference)) return { kind: 'unknown', why: 'placeholders left in the text' };
  if (text.length > MAX_TEXT || reference.length > MAX_REF) return { kind: 'unknown', why: 'text too long' };
  return { kind: 'scripture', reference, text, translation: translation.slice(0, 20) };
}
