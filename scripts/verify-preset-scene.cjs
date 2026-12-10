#!/usr/bin/env node
// Picking a preset must land the scene where it always did.
//
// The clip length, the canvas and the card shape a preset asks for used to be
// 141 lines of family predicates and lookup tables inside `setActiveTemplate`.
// Moving them to lib/presetScene.ts is worth nothing if a single preset comes
// out at a different tempo, and "it looked fine" cannot see that across 332 of
// them — a duration off by a second is invisible until someone exports.
//
// So the baseline in scripts/fixtures/ was CAPTURED FROM THE OLD CODE, before
// the move, by driving the real store: for every preset, from an identical
// starting scene, what did setActiveTemplate leave behind. This suite drives
// the store the same way and demands the same answer.
//
// That makes the fixture a record of behaviour, not of intent. A deliberate
// change to a preset's tempo SHOULD fail here, and the fix is to re-capture and
// say so in the commit — not to loosen the comparison.
const path = require('path');
const Module = require('module');
const fs = require('fs');
require('sucrase/register');
const root = path.resolve(__dirname, '..');
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith('@/')) request = path.join(root, request.slice(2));
  return originalResolve.call(this, request, parent, isMain, options);
};
const assert = require('node:assert/strict');

// The store reaches for localStorage as it loads. A stub is enough: nothing
// here reads a persisted scene back.
const mem = {};
global.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; },
};

const { useSceneStore } = require('../store/useSceneStore');
const { templateList, catalogTemplateList } = require('../templates');
const { presetSceneFor } = require('../lib/presetScene');

const baseline = JSON.parse(fs.readFileSync(path.join(root, 'scripts/fixtures/preset-scene-baseline.json'), 'utf8'));
const inicial = baseline._inicial;

let checked = 0;
const diffs = [];
for (const t of templateList) {
  const id = t.meta.id;
  const want = baseline.presets[id];
  if (!want) { diffs.push(`${id}: not in the baseline — re-capture it and say why in the commit`); continue; }
  // Every preset starts from the SAME scene, or the chain would inherit
  // whatever the previous pick left behind and the comparison would drift.
  useSceneStore.setState({
    duration: inicial.duration,
    aspect: inicial.aspect,
    width: inicial.width,
    height: inicial.height,
    cardShape: inicial.cardShape,
    background: {
      ...useSceneStore.getState().background,
      userSet: false, source: 'color', color: '#1a1a1a', gradient: false,
    },
  });
  useSceneStore.getState().setActiveTemplate(id);
  const s = useSceneStore.getState();
  const got = {
    duration: s.duration, aspect: s.aspect, width: s.width, height: s.height,
    cardShape: s.cardShape, bgSource: s.background.source, bgColor: s.background.color,
    bgGradient: !!s.background.gradient,
  };
  for (const k of Object.keys(want)) {
    if (got[k] !== want[k]) diffs.push(`${id}.${k}: ${JSON.stringify(got[k])} != ${JSON.stringify(want[k])}`);
  }
  checked++;
}
assert.deepEqual(diffs, [], `picking a preset no longer lands where it did:\n  ${diffs.slice(0, 12).join('\n  ')}`);
assert.equal(checked, Object.keys(baseline.presets).length);

// ---- a template that declares its own wins over the table ----
{
  // Field by field: a template can pin its duration and still take the
  // catalogue's canvas.
  const comTabela = templateList.find((t) => presetSceneFor(t.meta.id).duration !== undefined && presetSceneFor(t.meta.id).aspect);
  assert.ok(comTabela, 'the catalogue should still hold a preset with both');
  const antes = presetSceneFor(comTabela.meta.id);
  comTabela.meta.scene = { duration: 99 };
  const depois = presetSceneFor(comTabela.meta.id);
  assert.equal(depois.duration, 99, 'a declared duration wins');
  assert.equal(depois.aspect, antes.aspect, 'and what it does not declare still comes from the table');
  delete comTabela.meta.scene;
  assert.deepEqual(presetSceneFor(comTabela.meta.id), antes, 'removing the declaration restores the table');
  checked += 3;
}

// ---- a preset in no table asks for nothing ----
{
  const semNada = templateList.find((t) => Object.keys(presetSceneFor(t.meta.id)).length === 0);
  assert.ok(semNada, 'there should still be presets that leave the scene alone');
  assert.deepEqual(presetSceneFor('an-id-that-does-not-exist'), {},
    'an unknown id must not throw, and must not invent a duration');
  checked += 2;
}

const pedem = templateList.filter((t) => presetSceneFor(t.meta.id).duration !== undefined).length;
console.log(`Preset scene: ${checked} checks passed; ${templateList.length} presets land exactly where the pre-move baseline says (${catalogTemplateList.length} in the catalogue), ${pedem} of them pinning their own clip length.`);
