import { templates } from '@/templates';
import { carouselReferenceDurations } from '@/templates/carousel';
import type { PresetScene } from '@/lib/types';

// ----- What a preset wants the SCENE to be when it is picked -----
//
// A motion is authored against a clip length. Almost every ported family bakes
// a cadence in SECONDS — a belt that advances one slot per step, a pause
// measured in seconds, a rate computed from the reference's own clip — so the
// same preset at the app's default 8s runs at a tempo nobody chose. Pulse is
// the case that named the problem: left at 8s it reads "too fast", and pinning
// its clip is the whole fix.
//
// That knowledge used to live inside `setActiveTemplate`, as 141 lines of
// family predicates and lookup tables rebuilt on every template switch. Two
// things were wrong with that. A NEW preset could not declare its own tempo
// without editing the store, which is the opposite of how everything else about
// a template works; and the store carried a list of ids for families it has no
// other business knowing about.
//
// So: a template MAY declare `meta.scene`, and that wins. What it does not
// declare falls back to the table below, which is the ported catalogue as it
// stands — kept as data, in one place, rather than dissolved into 332 template
// files in a single sweep. New presets should declare; this table should only
// ever shrink.
//
// Everything here is what the preset ASKS for. The store decides what to do
// with it, and a value the preset leaves out means "leave the scene alone".

// ---- the ported catalogue, by family ----

// The reference authors a Duration per spinner preset, and what that really
// pins is the SECONDS PER CARD: its belt advances one slot per step, so the
// cadence is duration/count and the same 18s clip is a third slower on a 6-card
// belt than on a 9-card one. 2s per card everywhere except the Hinge subfamily,
// which runs 1.33s (1s at count 12, 1.25s on Hinge 05).
const SPINNER_DURATION: Record<string, number> = {
  'spinner-06': 80, 'spinner-03': 64, 'spinner-05': 64, 'spinner-04': 36,
  'fan-01': 24, 'fan-03': 18, 'hinge-05': 15,
};
const SPINNER_DEFAULT = 12; // Hinge 01-04 at count 9/12, Spinner 01/02 + Fan 02 at count 6
const isSpinnerId = (id: string) => /^(spinner|hinge|fan)-/.test(id);

const STICKER_DURATION: Record<string, number> = { 'stickers-01': 36, 'stickers-02': 5 };
const STICKER_DEFAULT = 13;

const POSTER_DURATION: Record<string, number> = { 'poster-04': 13, 'poster-05': 13, 'poster-06': 22 };
const POSTER_DEFAULT = 21;

// Flicker/Pulse 03-12 each bake a cards/sec `speed` computed from the
// reference's own clip length (see templates/flicker.ts refFlicker). That rate
// only lands on the intended lap count when the scene duration matches the
// length it was measured at.
const PULSE_DURATION: Record<string, number> = {
  'flicker-r02': 4, 'flicker-r10': 3,
  'flicker-r06': 8, 'flicker-r07': 8, 'flicker-r08': 8, 'flicker-r09': 8,
};
const PULSE_DEFAULT = 6; // flicker-r01, r03, r04, r05

// Flip advances one card every `stepTime` seconds, but `loopCycles` snaps the
// clip to a whole number of passes through the pool — so the authored 2s step
// only survives when the clip is a multiple of count * stepTime. At the app's
// default 8s all six presets would silently run their step in 1.33s.
const FLIP_DURATION = 12; // the reference's own clip: 6 cards x 2s

// Orbit 3D's ported presets, same story as Spinner's: the ring advances one
// slot per step, so the Duration pins the seconds per card — and the ones that
// step (a curve plus a Hold) stop landing on their own beat otherwise.
const ORBIT_3D_DURATION: Record<string, number> = {
  'orbit-3d-04': 20, 'orbit-3d-05': 20, 'orbit-3d-06': 18, 'orbit-3d-07': 36,
  'orbit-3d-08': 36, 'orbit-3d-09': 36,
  'orbit-3d-10': 20, 'orbit-3d-11': 20, 'orbit-3d-12': 11.25, 'orbit-3d-13': 25,
  'orbit-3d-14': 7.5,
  'orbit-3d-15': 20, 'orbit-3d-16': 20, 'orbit-3d-17': 20, 'orbit-3d-18': 30,
  'orbit-3d-19': 18, 'orbit-3d-20': 18, 'orbit-3d-21': 36, 'orbit-3d-22': 36,
  'orbit-3d-23': 20, 'orbit-3d-24': 10, 'orbit-3d-25': 10, 'orbit-3d-26': 10,
  'orbit-3d-27': 12,
};
// Its artboard is per preset too — square for five of the six Pure presets, 4:5
// for the rest — and the ring is framed against the frame's half-HEIGHT, so the
// canvas ratio decides how much of the ring the sides show. Only the ported
// presets pin it; orbit-3d-01..03 are ours and leave the user's canvas alone.
const ORBIT_3D_SQUARE = new Set(['orbit-3d-04', 'orbit-3d-05', 'orbit-3d-07', 'orbit-3d-08', 'orbit-3d-09']);

// The reference's Wheel category, our Ferris group: a row of cards on the rim
// of a very large wheel. Its Pause and Stagger are authored in SECONDS against
// a specific clip length, so the clip is what has to be pinned.
const ARC_DURATION: Record<string, number> = { 'arc-01': 4.2, 'arc-02': 13.5, 'arc-03': 13.5 };

// The reference's Wheel, same reasoning: one slot per step, so the Duration
// pins the seconds per card. Its own artboard for the family is 1:1.
const WHEEL_R_DURATION: Record<string, number> = {
  'wheel-r01': 20, 'wheel-r02': 12, 'wheel-r03': 12, 'wheel-r04': 10, 'wheel-r05': 12,
};

// Revolve and Proximity, the reference's Spin and Proximity families. Both
// author their cadence as a CLIP LENGTH: Revolve turns 180 degrees every
// duration/count seconds, and Proximity walks its whole path once per duration.
const REF_2D_DURATION: Record<string, number> = {
  'revolve-01': 8, 'revolve-02': 7, 'revolve-03': 12, 'revolve-04': 10,
  'field-prox-01': 14.3, 'field-prox-02': 12, 'field-prox-03': 16,
  'field-prox-04': 15, 'field-prox-05': 14,
  'magazine-01': 10, 'magazine-02': 12, 'magazine-03': 10, 'magazine-04': 10,
  'magazine-05': 10, 'magazine-06': 10, 'magazine-07': 8, 'magazine-08': 10, 'magazine-09': 10,
};

// The reference's Globe: its continuous presets run one CYCLE per its own
// Duration, so the clip is duration * cycles; the stepped ones author the clip.
const GLOBE_R_DURATION: Record<string, number> = {
  'globe-r01': 7, 'globe-r02': 6, 'globe-r03': 15, 'globe-r04': 10,
  'globe-r05': 10, 'globe-r06': 15, 'globe-r07': 15, 'globe-r08': 10,
  'globe-r09': 10, 'globe-r10': 9, 'globe-r11': 15, 'globe-r12': 15,
  'globe-r13': 15, 'globe-r14': 15, 'globe-r15': 12, 'globe-r16': 10,
};

// The reference's one 3D scene, three of its branches. Coil and Carousel 3D run
// its continuous model, so their clip is duration * cycles; the Ring steps per
// CARD, so its Duration fixes the seconds per slot.
const REF_3D_DURATION: Record<string, number> = {
  'ring-r01': 12.8, 'ring-r02': 16, 'ring-r03': 12.8, 'ring-r04': 15, 'ring-r05': 15,
  'ring-r06': 12.8, 'ring-r07': 12.8, 'ring-r08': 12.8, 'ring-r09': 12.8, 'ring-r10': 16,
  'ring-r11': 12.8, 'ring-r12': 20, 'ring-r13': 12.8, 'ring-r14': 12.8, 'ring-r15': 20,
  'coil-01': 10, 'coil-02': 10, 'coil-03': 10, 'coil-04': 15, 'coil-05': 12,
  'coil-06': 12, 'coil-07': 20, 'coil-08': 15, 'coil-09': 24,
  'carousel3d-01': 8, 'carousel3d-02': 9,
  'carousel3d-03': 8, 'carousel3d-04': 12, 'carousel3d-05': 20,
  'deck-r01': 7, 'deck-r02': 7, 'deck-r03': 7, 'deck-r04': 7, 'deck-r05': 10,
  'deck-r06': 7, 'deck-r07': 7, 'deck-r08': 7, 'deck-r09': 10, 'deck-r10': 10,
  'deck-r11': 10, 'deck-r12': 10,
};

// A sheet of paper, not a photograph: the three families the reference authors
// on white ask for it, and only until the person picks a background of their
// own (the store checks `userSet`).
const PAPER_BACKGROUND = { source: 'color' as const, color: '#FFFFFF', gradient: false };

// Order matters where two families could both claim an id, so this reads in the
// same order the chain it replaces did.
function fromCatalogue(id: string, group: string | undefined): PresetScene {
  const out: PresetScene = {};

  if (isSpinnerId(id)) {
    out.duration = SPINNER_DURATION[id] ?? SPINNER_DEFAULT;
    out.aspect = '4:5';
    out.cardShape = 'auto';
    out.background = PAPER_BACKGROUND;
    return out;
  }
  if (id.startsWith('stickers-')) {
    out.duration = STICKER_DURATION[id] ?? STICKER_DEFAULT;
    out.aspect = '4:5';
    out.cardShape = '1:1';
    out.background = PAPER_BACKGROUND;
    return out;
  }
  if (id.startsWith('poster-')) {
    out.duration = POSTER_DURATION[id] ?? POSTER_DEFAULT;
    out.aspect = '4:5';
    out.cardShape = '4:5';
    out.background = PAPER_BACKGROUND;
    return out;
  }
  if (id.startsWith('flicker-r')) {
    out.duration = PULSE_DURATION[id] ?? PULSE_DEFAULT;
    return out;
  }
  if (group === 'Flip') {
    out.duration = FLIP_DURATION;
    return out;
  }
  if (ORBIT_3D_DURATION[id] !== undefined) {
    out.duration = ORBIT_3D_DURATION[id];
    out.aspect = ORBIT_3D_SQUARE.has(id) ? '1:1' : '4:5';
    out.cardShape = 'auto';
    return out;
  }
  if (ARC_DURATION[id] !== undefined) {
    out.duration = ARC_DURATION[id];
    out.aspect = '4:5';
    out.cardShape = 'auto';
    return out;
  }
  if (WHEEL_R_DURATION[id] !== undefined) {
    out.duration = WHEEL_R_DURATION[id];
    out.aspect = '1:1';
    out.cardShape = 'auto';
    return out;
  }
  // Runway, the reference's own carousel: its table already lives with its
  // family, which is the shape the tables above should end up in.
  if (carouselReferenceDurations[id] !== undefined) {
    out.duration = carouselReferenceDurations[id];
    out.aspect = '3:4';
    return out;
  }
  if (REF_2D_DURATION[id] !== undefined) {
    out.duration = REF_2D_DURATION[id];
    out.aspect = '3:4';
    return out;
  }
  if (GLOBE_R_DURATION[id] !== undefined) {
    out.duration = GLOBE_R_DURATION[id];
    out.aspect = '3:4';
    return out;
  }
  if (REF_3D_DURATION[id] !== undefined) {
    out.duration = REF_3D_DURATION[id];
    out.aspect = '3:4';
    return out;
  }
  return out;
}

/**
 * What this preset asks the scene to be. A field left out means "leave it".
 *
 * A template's own `meta.scene` wins field by field, so a template can pin its
 * duration and still take the catalogue's canvas — and a new template can
 * declare everything and appear in no table at all.
 */
export function presetSceneFor(id: string): PresetScene {
  const meta = templates[id]?.meta;
  const base = fromCatalogue(id, meta?.group);
  const declared = meta?.scene;
  return declared ? { ...base, ...declared } : base;
}
