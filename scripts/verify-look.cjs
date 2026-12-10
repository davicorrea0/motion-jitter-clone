#!/usr/bin/env node
// A look has to survive the round trip, and it has to refuse everything that is
// not one.
//
// Both halves matter for the same reason: what arrives here came off somebody's
// clipboard or out of a forwarded URL. A look that loses a value on the way is
// a tool that cannot be trusted to compare two versions; a look that applies
// garbage is a tool that can destroy the scene you were working on.
const path = require('path');
const Module = require('module');
require('sucrase/register');
const root = path.resolve(__dirname, '..');
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith('@/')) request = path.join(root, request.slice(2));
  return originalResolve.call(this, request, parent, isMain, options);
};
const assert = require('node:assert/strict');

// `btoa`/`atob` are on globalThis in modern node, but the browser build is what
// ships — assert they exist rather than silently testing a different path.
assert.equal(typeof btoa, 'function');
assert.equal(typeof atob, 'function');

const {
  buildLook, parseLook, encodeLook, decodeLook, LOOK_VERSION, MAX_LOOK_PAYLOAD, LOOK_PARAM,
} = require('../lib/lookDocument');
const { catalogTemplateList, defaultsFor, easingFor } = require('../templates');
const { effectList, effectDefaults } = require('../effects');

const BG = {
  source: 'color', color: '#1a1a1a', alpha: 100, gradient: false,
  color2: '#222222', imageUrl: null, blur: 28,
};
const sceneFor = (t, over = {}) => ({
  activeTemplateId: t.meta.id,
  values: defaultsFor(t.meta.id),
  easing: easingFor(t.meta.id),
  cardShape: 'auto', aspect: '3:4', width: 810, height: 1080,
  duration: 8, fps: 30, background: BG, effects: [],
  ...over,
});

let cases = 0;
let maiorPayload = 0;
let maiorId = '';

// ---- every preset in the catalogue round-trips ----
for (const t of catalogTemplateList) {
  const look = buildLook(sceneFor(t));
  assert.equal(look.v, LOOK_VERSION);
  assert.equal(look.templateId, t.meta.id);

  // Through JSON, the way Copy/Paste travels.
  const viaText = parseLook(JSON.stringify(look));
  assert.equal(viaText.error, undefined, `${t.meta.id}: ${viaText.error}`);
  assert.deepEqual(viaText.look, look, `${t.meta.id} lost something through the clipboard`);

  // Through the URL, the way a link travels.
  const payload = encodeLook(look);
  assert.ok(/^[A-Za-z0-9_-]+$/.test(payload), `${t.meta.id}: payload must be URL-safe with no padding`);
  const viaLink = decodeLook(payload);
  assert.equal(viaLink.error, undefined, `${t.meta.id}: ${viaLink.error}`);
  assert.deepEqual(viaLink.look, look, `${t.meta.id} lost something through the link`);
  if (payload.length > maiorPayload) { maiorPayload = payload.length; maiorId = t.meta.id; }
  cases++;
}

// The cap is a claim about the catalogue, so it is checked against it: a preset
// that could not fit in a link would make Copy link a button that fails.
assert.ok(maiorPayload < MAX_LOOK_PAYLOAD,
  `the widest preset (${maiorId}) needs ${maiorPayload} characters, over the ${MAX_LOOK_PAYLOAD} cap`);

// ---- a look carries what makes it look like itself ----
{
  const t = catalogTemplateList[0];
  const keys = Object.keys(defaultsFor(t.meta.id));
  assert.ok(keys.length > 0);
  const tweaked = { ...defaultsFor(t.meta.id) };
  // Change every numeric value, so a dropped key cannot hide behind a default.
  for (const k of keys) if (typeof tweaked[k] === 'number') tweaked[k] = tweaked[k] + 7;
  const look = buildLook(sceneFor(t, {
    values: tweaked,
    cardShape: '1:1', aspect: '1:1', width: 1080, height: 1080,
    duration: 13, fps: 24,
    background: { ...BG, color: '#ff0000', gradient: true },
    effects: effectList.slice(0, 3).map((e) => ({
      instanceId: 'must-not-travel', effectId: e.meta.id, enabled: true,
      values: effectDefaults(e.meta.id), scope: 'artwork',
    })),
  }));
  const back = decodeLook(encodeLook(look)).look;
  assert.deepEqual(back.values, tweaked, 'every tweaked value travels');
  assert.equal(back.cardShape, '1:1');
  assert.equal(back.duration, 13);
  assert.equal(back.fps, 24);
  assert.equal(back.width, 1080);
  assert.equal(back.background.color, '#ff0000');
  assert.equal(back.effects.length, 3);
  assert.equal(back.effects[0].scope, 'artwork');
  // Ids do NOT travel: pasting the same look twice must make two effects, not
  // two rows fighting over one id.
  for (const e of back.effects) assert.ok(!('instanceId' in e), 'an instance id must not travel');
  cases += 9;
}

// ---- media never travels ----
{
  const t = catalogTemplateList[0];
  const look = buildLook(sceneFor(t, {
    background: { ...BG, source: 'image', imageUrl: 'blob:http://localhost/deadbeef' },
  }));
  assert.equal(look.background.imageUrl, null, 'a blob: URL is dead outside its session and must not travel');
  // And no key that could carry someone's pictures is in the document at all.
  const text = JSON.stringify(look);
  for (const banned of ['assets', 'audioUrl', 'tracks', 'logo']) {
    assert.ok(!text.includes(`"${banned}"`), `a look must not carry ${banned}`);
  }
  cases += 5;
}

// ---- values merge over the CURRENT defaults ----
{
  const t = catalogTemplateList.find((x) => Object.keys(defaultsFor(x.meta.id)).length >= 3);
  const keys = Object.keys(defaultsFor(t.meta.id));
  // A look saved before a control existed: it simply has fewer keys.
  const antigo = { v: LOOK_VERSION, templateId: t.meta.id, values: {}, easing: easingFor(t.meta.id) };
  const { look } = parseLook(antigo);
  assert.deepEqual(look.values, defaultsFor(t.meta.id), 'missing keys fall back to the declared defaults');
  // A look from a build that had a control this one does not: the stale key is
  // dropped rather than carried into the scene as a dead value.
  const futuro = {
    v: LOOK_VERSION, templateId: t.meta.id, easing: easingFor(t.meta.id),
    values: { ...defaultsFor(t.meta.id), controlThatNoLongerExists: 42 },
  };
  const dois = parseLook(futuro).look;
  assert.ok(!('controlThatNoLongerExists' in dois.values), 'a key the template does not declare is dropped');
  assert.deepEqual(Object.keys(dois.values).sort(), keys.sort());
  cases += 3;
}

// ---- and it refuses everything that is not a look ----
const recusas = [
  [undefined, 'undefined'],
  [null, 'null'],
  ['', 'empty string'],
  ['hello', 'plain text'],
  ['{', 'truncated JSON'],
  ['[1,2,3]', 'an array'],
  [{ v: 1 }, 'no template'],
  [{ v: 1, templateId: 'nope-99', values: {} }, 'a template that does not exist'],
  [{ v: 99, templateId: catalogTemplateList[0].meta.id, values: {} }, 'a future version'],
  [{ templateId: catalogTemplateList[0].meta.id, values: {} }, 'no version'],
  [{ v: 1, templateId: catalogTemplateList[0].meta.id }, 'no values'],
  [{ v: 1, templateId: catalogTemplateList[0].meta.id, values: 'x' }, 'values that are not an object'],
];
for (const [raw, why] of recusas) {
  const { look, error } = parseLook(raw);
  assert.equal(look, null, `should have refused ${why}`);
  assert.ok(error && error.length > 10, `refusing ${why} needs a reason a person can read, got ${JSON.stringify(error)}`);
  cases++;
}
// A damaged link is refused, not thrown.
for (const bad of ['', '!!!!', 'YWJj', 'eyJ2IjoxfQ']) {
  const { look, error } = decodeLook(bad);
  assert.equal(look, null, `should have refused the payload ${JSON.stringify(bad)}`);
  assert.ok(error, 'a damaged link needs a reason too');
  cases++;
}

// ---- an unknown effect is dropped, the rest of the look survives ----
{
  const t = catalogTemplateList[0];
  const { look } = parseLook({
    v: LOOK_VERSION, templateId: t.meta.id, values: {}, easing: easingFor(t.meta.id),
    effects: [
      { effectId: 'an-effect-from-the-future', enabled: true, values: {} },
      { effectId: effectList[0].meta.id, enabled: false, values: {}, scope: 'artwork' },
      'not even an object',
    ],
  });
  assert.equal(look.effects.length, 1, 'only the effect this build has survives');
  assert.equal(look.effects[0].effectId, effectList[0].meta.id);
  assert.equal(look.effects[0].enabled, false, 'a disabled effect stays disabled');
  cases += 3;
}

// ---- the camera filming the scene travels with the look ----
{
  const { SCENE_CAMERA_DEFAULTS, SCENE_CAMERA_ON, cameraStopKeys } = require('../lib/sceneCamera');
  const t = catalogTemplateList[0];
  const s0 = cameraStopKeys(0);
  const s1 = cameraStopKeys(1);
  const camera = {
    ...SCENE_CAMERA_DEFAULTS, _camZoom: 150, _camPanX: -20, [SCENE_CAMERA_ON]: 1,
    [s0.pad]: { x: -30, y: 10 }, [s0.zoom]: 120,
    [s1.pad]: { x: 25, y: -15 }, [s1.zoom]: 180,
    _camMove: 'push-in', _camMoveStops: 2,
  };
  const look = buildLook(sceneFor(t, { sceneCamera: camera }));
  const back = decodeLook(encodeLook(look)).look;
  assert.deepEqual(back.sceneCamera, look.sceneCamera, 'the camera survives the link');
  assert.equal(back.sceneCamera._camZoom, 150);
  assert.deepEqual(back.sceneCamera[s1.pad], { x: 25, y: -15 }, 'every stop travels');
  assert.equal(back.sceneCamera[SCENE_CAMERA_ON], 1, 'a camera that is on arrives on');
  assert.equal(back.sceneCamera._camMove, 'push-in', 'and remembers which move it was built from');

  // A scene with no camera still writes one, the default: pasting that look
  // over a scene that has a camera has to take the camera away.
  const plain = buildLook(sceneFor(t));
  assert.deepEqual(plain.sceneCamera, SCENE_CAMERA_DEFAULTS, 'no camera is written as the default camera');
  assert.ok(!(SCENE_CAMERA_ON in plain.sceneCamera), 'and it is off');

  // A link is hand-editable, so the camera goes through the same clamp a saved
  // scene does.
  const junk = parseLook({
    v: LOOK_VERSION, templateId: t.meta.id, values: {}, easing: easingFor(t.meta.id),
    sceneCamera: { _camZoom: 3405, [s0.pad]: { x: 999, y: 0 }, [s1.pad]: 'not a stop', [cameraStopKeys(2).pad]: { x: 1, y: 1 } },
  }).look;
  assert.equal(junk.sceneCamera._camZoom, 300, 'an out-of-range zoom is clamped');
  assert.equal(junk.sceneCamera[s0.pad].x, 100, 'an out-of-range stop is clamped');
  assert.ok(!(cameraStopKeys(2).pad in junk.sceneCamera), 'a hole in the path ends it, so nothing past the hole arrives');

  // A look copied before the camera existed leaves the camera alone.
  const antigo = parseLook({ v: LOOK_VERSION, templateId: t.meta.id, values: {}, easing: easingFor(t.meta.id) }).look;
  assert.equal(antigo.sceneCamera, undefined, 'an old look carries no camera');
  const store = require('fs').readFileSync(path.join(root, 'store/useSceneStore.ts'), 'utf8');
  const from = store.indexOf('applyLook: (look) =>');
  const apply = store.slice(from, store.indexOf('resetValues: () =>', from));
  assert.ok(/look\.sceneCamera \?/.test(apply), 'applyLook has to apply the camera only when the look carries one');
  cases += 12;
}

// ---- the query parameter is the one the link builder writes ----
assert.equal(LOOK_PARAM, 'look');
const deepLink = require('fs').readFileSync(path.join(root, 'components/TemplateDeepLink.tsx'), 'utf8');
assert.ok(deepLink.includes('LOOK_PARAM'), 'the deep link has to read the look parameter, or a shared link does nothing');
assert.ok(deepLink.includes('applyLook'), 'and it has to apply it through the store action');
cases += 3;

console.log(`Look: ${cases} checks passed; ${catalogTemplateList.length} presets round-trip through clipboard and link, widest payload ${maiorPayload} chars (${maiorId}), ${recusas.length} kinds of junk refused with a readable reason.`);
