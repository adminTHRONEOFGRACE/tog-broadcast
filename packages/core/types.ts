import type { HLC } from './hlc';

export type OutputId = 'obs' | 'freeshow' | 'stage';
export const OUTPUTS: OutputId[] = ['obs', 'freeshow', 'stage'];
export const OUTPUT_LABEL: Record<OutputId, string> = { obs: 'OBS', freeshow: 'FreeShow', stage: 'Stage' };

export interface OutputConfig {
  id: OutputId;
  enabled: boolean;
  /** fullframe = opaque branded background (FreeShow fallback if it can't show transparency) */
  mode: 'overlay' | 'fullframe';
  quality: 'auto' | 'lite' | 'full';
  fps: 30 | 60;
  /** % inset for title-safe area */
  safeArea: number;
  theme: string;
  /** master clear for this output */
  blackout: boolean;
  reduceMotion: boolean;
}

export type Slot = 'background' | 'frame' | 'fullscreen' | 'lower' | 'banner' | 'ticker' | 'badge' | 'watermark' | 'transition';

export const SLOT_Z: Record<Slot, number> = {
  background: 0, frame: 10, fullscreen: 20, lower: 30, banner: 40, ticker: 45, badge: 50, watermark: 55, transition: 60,
};
/** How many items a slot may show at once, per output. Taking one more animates the oldest out. */
export const SLOT_MAX: Record<Slot, number> = {
  background: 1, frame: 1, fullscreen: 1, lower: 1, banner: 2, ticker: 1, badge: 3, watermark: 1, transition: 1,
};

/** Where an item sits on one screen: an offset in stage pixels (1920×1080) and a size (1 = as designed). */
export interface Pos {
  x: number;
  y: number;
  s: number;
}
export const POS_LIMITS = { x: 1920, y: 1080, sMin: 0.3, sMax: 2.5 };

export interface Item {
  id: string;
  template: string;
  data: Record<string, unknown>;
  targets: Record<OutputId, boolean>;
  state: 'cued' | 'on' | 'off';
  slot: Slot;
  /** when it was last taken (ms); orders items within a slot */
  takenAt: number;
  autoOutMs?: number;
  /** position in the list on the control page */
  order: number;
  /** moved or resized by hand on the control page, per screen; missing = where the template puts it */
  pos?: Partial<Record<OutputId, Pos>>;
  /** parts of the graphic (name, title, time…) moved or resized on their own, per screen, by part key (core/parts.ts) */
  parts?: Partial<Record<OutputId, Record<string, Pos>>>;
  /** front/back order set by hand on the control page, per screen (higher = in front); missing = the slot's usual place */
  layer?: Partial<Record<OutputId, number>>;
  updatedBy: string;
}

/** One shared speaker clock: #116 and #218–227 are views of it. */
export interface TimerState {
  running: boolean;
  /** server ms when it was last started; meaningful only while running */
  startedAt: number;
  /** ms already elapsed before the last start */
  elapsedMs: number;
  durationMs: number;
  /** ms allowed after zero before overtime (#227); 0 = off */
  graceMs: number;
  /** clock-time target for #220 (ms since epoch), 0 = none */
  untilMs: number;
  label: string;
  silent: boolean;
}

export interface Settings {
  churchName: string;
  location: string;
  /** CCLI licence number, shown by #108 Copyright Information */
  ccliLicence: string;
  /** shown by #213 Motto Overlay; empty = template hidden from the gallery */
  motto: string;
  website: string;
  liveManual: boolean;
}

/** FreeShow link: what the control page asks of the link program on the FreeShow computer. */
export interface LinkSettings {
  /** show FreeShow's Scripture in our lower third automatically, and hide it when FreeShow moves on */
  follow: boolean;
  /** FreeShow's NDI picture in OBS: shown or hidden (the link program switches the OBS source) */
  ndiShow: boolean;
  /** the OBS source that carries FreeShow's NDI output */
  ndiSource: string;
  /** camera frames: the link moves these OBS sources under the frame's windows (current program scene) */
  camAuto?: boolean;
  /** fill = cover the window (edges cropped), fit = whole picture inside the window */
  camFit?: 'fill' | 'fit';
  cam1?: string;
  cam2?: string;
  cam3?: string;
  cam4?: string;
  camSlides?: string;
  camGuest?: string;
  /** OBS scene transition to use (e.g. "TOG Stinger – Gold Iris"); empty = leave OBS's choice alone */
  obsTransition?: string;
  /** when it was picked: the link applies each pick once, so a change made in OBS itself is not fought */
  obsTransitionAt?: number;
}
/** OBS source names used when the room has none saved yet. */
export const CAM_DEFAULTS = { camAuto: false, camFit: 'fill', cam1: 'Camera 1', cam2: 'Camera 2', cam3: 'Camera 3', cam4: 'Camera 4', camSlides: 'Slides', camGuest: 'Guest' } as const;

export interface State {
  v: 1;
  outputs: Record<OutputId, OutputConfig>;
  items: Record<string, Item>;
  timer: TimerState;
  settings: Settings;
  link: LinkSettings;
}

export interface Op {
  path: string[];
  value: unknown;
  hlc: HLC;
}
