import { defaultsFor, easingFor, templates } from '@/templates';
import { effects } from '@/effects';
import type { EasingSpec } from '@/lib/easing';
import { sanitizeSceneCamera, type SceneCameraState } from '@/lib/sceneCamera';
import type { ActiveEffect, BackgroundSettings, SceneState } from '@/store/useSceneStore';

// ----- A LOOK: the adjustable half of a scene, small enough to travel -----
//
// The editor has 4.075 adjustable controls and, before this file, no way to take
// a setting anywhere: no copy, no paste, and a link that carried `?tpl=<id>`
// only — the preset, never the tweaks. That blocks the three things people
// actually do with a tool like this. Comparing two versions (you cannot hold
// one while you build the other), asking for help (you cannot send what you are
// looking at), and authoring a preset (the values live in your session and
// nowhere else).
//
// What travels is the LOOK and nothing else:
//
//   · the template, its values and its easing — the motion itself
//   · the scene-level things that change the picture: card shape, canvas,
//     duration, fps, background, effects, and the camera filming the scene
//
// What deliberately does NOT travel:
//
//   · MEDIA. Assets are the recipient's own, half of them are `blob:` URLs that
//     are dead outside the session that made them, and someone's photographs
//     are not something a link should carry to whoever it is forwarded to.
//   · layer stacks. A look describes ONE motion; it lands on the active layer
//     and leaves the rest of the composition alone, so pasting into a two-layer
//     scene changes the layer you are editing rather than demolishing the work.
//   · ids of any kind. Effect instance ids are regenerated on the way in, so a
//     look pasted twice makes two effects rather than colliding with itself.

export const LOOK_VERSION = 1;

export interface LookDocument {
  v: number;
  templateId: string;
  values: Record<string, unknown>;
  easing: EasingSpec;
  cardShape?: string;
  aspect?: string;
  width?: number;
  height?: number;
  duration?: number;
  fps?: number;
  background?: BackgroundSettings;
  effects?: Array<Omit<ActiveEffect, 'instanceId'>>;
  // Optional only because looks copied before the camera existed have none;
  // such a look leaves the camera of the scene it lands in alone.
  sceneCamera?: SceneCameraState;
}

// A URL is not a filesystem: browsers and chat clients start mangling links
// well before the 8k a server would accept. 6.000 characters of payload is
// roughly a scene with a dozen effects, and refusing past that is better than
// handing someone a link that arrives truncated and silently opens the wrong
// look.
export const MAX_LOOK_PAYLOAD = 6000;

// `imageUrl`/`logo` as a blob: URL is alive only inside the session that created
// it, so a look that carried one would arrive broken. The same rule the scene
// autosave already applies to disk.
function travelableBackground(bg: BackgroundSettings): BackgroundSettings {
  return bg.imageUrl?.startsWith('blob:') ? { ...bg, imageUrl: null } : bg;
}

export function buildLook(s: Pick<SceneState,
  'activeTemplateId' | 'values' | 'easing' | 'cardShape' | 'aspect' | 'width' | 'height'
  | 'duration' | 'fps' | 'background' | 'effects'> & Partial<Pick<SceneState, 'sceneCamera'>>): LookDocument {
  return {
    v: LOOK_VERSION,
    templateId: s.activeTemplateId,
    values: { ...s.values },
    easing: s.easing,
    cardShape: s.cardShape,
    aspect: s.aspect,
    width: s.width,
    height: s.height,
    duration: s.duration,
    fps: s.fps,
    background: travelableBackground(s.background),
    effects: s.effects.map(({ effectId, enabled, values, scope }) => ({
      effectId, enabled, values: { ...values }, ...(scope ? { scope } : {}),
    })),
    // Always written, a camera that is off included: the look says what the
    // picture is, and pasting it over a scene that has a camera must take that
    // camera away, or the two would not look the same.
    sceneCamera: sanitizeSceneCamera(s.sceneCamera),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown): number | undefined => (Number.isFinite(v) ? (v as number) : undefined);

export interface LookParse {
  look: LookDocument | null;
  // Plain enough to put in front of a person: what was wrong, not a code.
  error?: string;
}

// Everything that arrives here came off a clipboard or out of a URL, so nothing
// is trusted: the template has to exist in the registry, the values have to be
// an object, and an effect nobody has any more is dropped rather than allowed to
// break the scene it lands in.
export function parseLook(raw: unknown): LookParse {
  if (typeof raw === 'string') {
    try { return parseLook(JSON.parse(raw)); } catch { return { look: null, error: 'That is not a look — the text is not valid JSON.' }; }
  }
  if (!isObject(raw)) return { look: null, error: 'That is not a look.' };
  if (num(raw.v) !== LOOK_VERSION) {
    return { look: null, error: `This look was made by a different version (${String(raw.v)}), and cannot be read here.` };
  }
  const templateId = typeof raw.templateId === 'string' ? raw.templateId : '';
  if (!templateId) return { look: null, error: 'This look does not say which preset it belongs to.' };
  if (!(templateId in templates)) {
    return { look: null, error: `This look is for a preset this build does not have (${templateId}).` };
  }
  if (!isObject(raw.values)) return { look: null, error: 'This look has no control values.' };

  // Values are merged over the template's CURRENT defaults, so a look saved
  // before a control existed still opens, and a control that has since been
  // removed is ignored rather than carried as a dead key.
  const declared = defaultsFor(templateId);
  const values: Record<string, unknown> = { ...declared };
  for (const key of Object.keys(declared)) {
    if (key in raw.values) values[key] = (raw.values as Record<string, unknown>)[key];
  }

  const easing = isObject(raw.easing) && typeof raw.easing.id === 'string'
    ? (raw.easing as unknown as EasingSpec)
    : easingFor(templateId);

  const look: LookDocument = { v: LOOK_VERSION, templateId, values, easing };
  if (typeof raw.cardShape === 'string') look.cardShape = raw.cardShape;
  if (typeof raw.aspect === 'string') look.aspect = raw.aspect;
  const w = num(raw.width); if (w && w > 0) look.width = Math.round(w);
  const h = num(raw.height); if (h && h > 0) look.height = Math.round(h);
  const d = num(raw.duration); if (d && d > 0) look.duration = d;
  const f = num(raw.fps); if (f && f > 0) look.fps = f;
  if (isObject(raw.background)) look.background = travelableBackground(raw.background as unknown as BackgroundSettings);
  if (Array.isArray(raw.effects)) {
    look.effects = raw.effects
      .filter((e): e is Record<string, unknown> => isObject(e) && typeof e.effectId === 'string' && e.effectId in effects)
      .map((e) => ({
        effectId: e.effectId as string,
        enabled: e.enabled !== false,
        values: isObject(e.values) ? { ...e.values } : {},
        ...(typeof e.scope === 'string' ? { scope: e.scope as ActiveEffect['scope'] } : {}),
      }));
  }
  // Clamped and rebuilt from the declared controls, the same gate a saved
  // scene goes through: a hand-edited link must not hand the renderer a zoom of
  // 3405 or a stop with a hole in the path.
  if (isObject(raw.sceneCamera)) look.sceneCamera = sanitizeSceneCamera(raw.sceneCamera);
  return { look };
}

// ----- the link -----
//
// base64url of the JSON, and no compression on purpose: `CompressionStream` is
// async and not everywhere, and the saving does not decide anything here — a
// look is a couple of kilobytes either way, and the cap above is what keeps a
// link usable. Encoding by hand rather than with `btoa` directly because the
// values can hold any text the person typed, and `btoa` throws on anything
// outside latin-1.
export function encodeLook(look: LookDocument): string {
  const bytes = new TextEncoder().encode(JSON.stringify(look));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeLook(payload: string): LookParse {
  try {
    const padded = payload.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return parseLook(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return { look: null, error: 'That link is damaged — the look could not be read.' };
  }
}

/** Query parameter that carries an encoded look. */
export const LOOK_PARAM = 'look';
