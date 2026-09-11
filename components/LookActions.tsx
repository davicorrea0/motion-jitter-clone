'use client';

import { useEffect, useRef, useState } from 'react';
import { useSceneStore } from '@/store/useSceneStore';
import { getTemplate } from '@/templates';
import {
  buildLook, encodeLook, LOOK_PARAM, MAX_LOOK_PAYLOAD, parseLook,
} from '@/lib/lookDocument';

/**
 * Copy / Paste / Copy link for the current LOOK — the preset plus every value
 * tweaked on top of it. See lib/lookDocument for what travels and why.
 *
 * Three separate jobs, and they are separate buttons because they fail
 * differently: writing to the clipboard is allowed everywhere the editor runs,
 * READING it is not (Firefox refuses `readText` to page script outright, Chrome
 * asks the first time), and a link has a length the other two do not.
 */
export default function LookActions() {
  const applyLook = useSceneStore((s) => s.applyLook);
  // A message the person can act on, cleared on its own so the row does not
  // keep yesterday's news.
  const [status, setStatus] = useState<{ text: string; bad?: boolean } | null>(null);
  // The fallback for browsers that will not hand page script the clipboard.
  const [pasting, setPasting] = useState(false);
  const [draft, setDraft] = useState('');
  const timer = useRef<number | null>(null);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const say = (text: string, bad = false) => {
    setStatus({ text, bad });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus(null), 6000);
  };

  const currentLook = () => buildLook(useSceneStore.getState());

  const write = async (text: string, ok: string) => {
    try {
      await navigator.clipboard.writeText(text);
      say(ok);
    } catch {
      // No clipboard: say so rather than looking like nothing happened.
      say('This browser would not let the page write to the clipboard.', true);
    }
  };

  const copyValues = () => {
    const look = currentLook();
    // Indented on purpose: this lands in a chat message or a ticket as often as
    // it lands back in the app, and a wall of one-line JSON is unreadable there.
    void write(JSON.stringify(look, null, 2), `Copied ${getTemplate(look.templateId).meta.name} and its ${Object.keys(look.values).length} values.`);
  };

  const copyLink = () => {
    const payload = encodeLook(currentLook());
    if (payload.length > MAX_LOOK_PAYLOAD) {
      say('This look is too big for a link — use Copy instead.', true);
      return;
    }
    const url = `${window.location.origin}${window.location.pathname}?${LOOK_PARAM}=${payload}`;
    void write(url, `Link copied — ${payload.length} characters.`);
  };

  const apply = (raw: string) => {
    const { look, error } = parseLook(raw.trim());
    if (!look) { say(error ?? 'That is not a look.', true); return; }
    applyLook(look);
    setPasting(false);
    setDraft('');
    say(`Applied ${getTemplate(look.templateId).meta.name}.`);
  };

  const pasteValues = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) { say('The clipboard is empty.', true); return; }
      apply(text);
    } catch {
      // Not an error to report: this browser simply does not let a page read the
      // clipboard, so open the field and let the person paste into it.
      setPasting(true);
      say('Paste the look into the box (Ctrl+V), then press Apply.');
    }
  };

  return (
    <div className="ctl-row">
      <label className="ctl-label">Look</label>
      <div className="ctl-input look-actions">
        <button type="button" className="badge" onClick={copyValues} title="Copy this preset and its values as text">Copy</button>
        <button type="button" className="badge" onClick={() => { void pasteValues(); }} title="Replace this layer's motion with a copied look">Paste</button>
        <button type="button" className="badge" onClick={copyLink} title="Copy a link that opens this exact look">Copy link</button>
      </div>
      {pasting && (
        <div className="look-paste">
          <textarea
            className="field"
            rows={3}
            value={draft}
            placeholder="Paste a look here"
            onChange={(e) => setDraft(e.target.value)}
            autoFocus
          />
          <div className="look-actions">
            <button type="button" className="badge" onClick={() => apply(draft)}>Apply</button>
            <button type="button" className="badge" onClick={() => { setPasting(false); setDraft(''); setStatus(null); }}>Cancel</button>
          </div>
        </div>
      )}
      {status && (
        <div className="ctl-hint" role="status" style={status.bad ? { color: 'var(--fg)' } : undefined}>
          {status.text}
        </div>
      )}
    </div>
  );
}
