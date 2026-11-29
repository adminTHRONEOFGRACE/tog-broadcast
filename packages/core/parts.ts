// The parts of a graphic that can be moved and resized on their own (control page › Move and resize › What to move).
// Each part is an element the renderer marks with data-part="<key>". Graphics not listed here move only as a whole.
// Camera frames are left out on purpose: OBS lines its cameras up with the frame's windows.

export interface PartDef { key: string; label: string }

const P = (...l: [string, string][]): PartDef[] => l.map(([key, label]) => ({ key, label }));

const LOWER_THIRD = P(['name', 'Name'], ['role', 'Title and department'], ['swoosh', 'Swoosh line']);
const SCRIPTURE_LOWER = P(['ref', 'Reference'], ['text', 'Verse text']);
const TIMER_BIG = P(['label', 'Label'], ['number', 'Time'], ['note', 'Note under the time']);
const TICKER = P(['label', 'Label'], ['text', 'Scrolling text']);

const BY_TEMPLATE: Record<string, PartDef[]> = {
  'lowerThird.preacher': LOWER_THIRD,
  'lowerThird.pastor': LOWER_THIRD,
  'scripture.lt': SCRIPTURE_LOWER,
  'scripture.freeshow': SCRIPTURE_LOWER,
  'scripture.full': P(['ref', 'Reference'], ['text', 'Verse text'], ['page', 'Page number']),
  'title.sermon': P(['kicker', 'Top label'], ['title', 'Title'], ['subtitle', 'Subtitle'], ['swoosh', 'Swoosh line']),
  'card.announcement': P(['kicker', 'Top label'], ['heading', 'Heading'], ['body', 'Details'], ['meta', 'When and where']),
  'bar.copyright': P(['song', 'Song and writers'], ['licence', 'CCLI numbers']),
  'countdown.service': P(['label', 'Label'], ['number', 'Time left']),
};

/** The movable parts of a template (empty: it moves only as a whole). */
export function partsOf(template: string): PartDef[] {
  if (BY_TEMPLATE[template]) return BY_TEMPLATE[template];
  if (template.startsWith('timer.')) return TIMER_BIG;
  if (template.startsWith('ticker.')) return TICKER;
  return [];
}
