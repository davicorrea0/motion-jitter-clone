#!/usr/bin/env node
// Copiar, colar e abrir por link — no editor rodando, nao no teste puro.
//
// O teste puro prova o documento. Isto prova as tres coisas que dependem do
// navegador e da store: o clipboard recebe o texto, o Paste devolve a cena ao
// que era, e um link `?look=` aplica o look numa aba limpa.
//
// O canal de leitura e o autosave do projeto no localStorage, nao o DOM — ver a
// licao do campo que mostra um valor e nao commitou.
const fs = require('fs');
const puppeteer = require('puppeteer-core');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe']
  .find((p) => { try { return fs.existsSync(p); } catch { return false; } });
const U = process.argv[2] || 'http://localhost:3124';
const TPL = process.argv[3] || 'arc-01';
const OUTRO = process.argv[4] || 'carousel';

const semear = function (templateId) {
  const scene = {
    activeTemplateId: templateId,
    tracks: [{ id: 't0', templateId }],
    width: 810, height: 1080, fps: 30, duration: 8,
    background: { source: 'color', color: '#1a1a1a', gradient: false, color2: '#1a1a1a', imageUrl: null, blur: 28 },
    effects: [],
  };
  localStorage.setItem('motion-welcome-seen', '1');
  localStorage.setItem('motion-tour-seen', '1');
  localStorage.setItem('motion-scene-v1', JSON.stringify(scene));
  localStorage.setItem('motion-project-look', JSON.stringify(scene));
  localStorage.setItem('motion-projects-v1', JSON.stringify({
    activeId: 'look', projects: [{ id: 'look', name: 'Look', createdAt: 1, updatedAt: 2, mode: '2d' }],
  }));
};

// O que o autosave gravou: preset ativo, duracao e alguns valores.
const lerStore = function () {
  try {
    const s = JSON.parse(localStorage.getItem('motion-project-look'));
    const t = (s.tracks || [])[0] || {};
    const vals = t.values || {};
    const num = Object.keys(vals).filter((k) => typeof vals[k] === 'number').sort();
    return {
      tpl: t.templateId, duracao: s.duration, cardShape: s.cardShape,
      nValores: Object.keys(vals).length,
      // assinatura estavel dos valores numericos, para comparar cenas
      assinatura: num.map((k) => k + '=' + vals[k]).join(';').slice(0, 200),
    };
  } catch (e) { return String(e); }
};

const botao = async function (rotulo) {
  const cab = Array.from(document.querySelectorAll('.ctl-row'))
    .find((r) => ((r.querySelector('.ctl-label') || {}).textContent || '').trim() === 'Look');
  if (!cab) return 'sem a linha Look';
  const b = Array.from(cab.querySelectorAll('button')).find((x) => x.textContent.trim() === rotulo);
  if (!b) return 'sem botao ' + rotulo;
  b.click();
  await new Promise((r) => setTimeout(r, 1500));
  const st = cab.querySelector('[role=status]');
  return st ? st.textContent.trim() : '(sem status)';
};

// Mexe num slider qualquer do template, para a cena deixar de ser o default.
const mexerUmValor = async function () {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const row = Array.from(document.querySelectorAll('.ctl-section .ctl-row'))
    .find((r) => r.querySelector('.strack'));
  if (!row) return 'sem slider';
  const rotulo = ((row.querySelector('.ctl-label') || {}).textContent || '?').trim();
  row.querySelector('.strack').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await sleep(150);
  const input = row.querySelector('.sval-input');
  if (!input) return 'editor nao abriu';
  const atual = Number(input.value);
  const novo = String(Number.isFinite(atual) ? atual + 3 : 7);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, novo);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(150);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await sleep(1500);
  return rotulo + ' -> ' + novo;
};

// O `navigator.clipboard` real exige documento em FOCO, e o headless nunca tem:
// o writeText recusa e o proprio componente responde "este navegador nao deixou",
// que e verdade sobre o harness e nao sobre o app. Entao por padrao o probe
// instala um clipboard falso ANTES do app carregar, e mede tudo o que importa —
// o texto que o botao produz, o parse e o applyLook. Com REAL_CLIP=1 e HEADED=1
// o caminho real roda, para conferir a API de vez em quando.
const CLIPBOARD_FALSO = function () {
  let buf = '';
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (t) => { buf = String(t); },
      readText: async () => buf,
    },
  });
};

const trocarPreset = async function (nome) {
  const sel = document.querySelector('.section-head select');
  if (!sel) return 'sem select';
  const opt = Array.from(sel.options).find((o) => o.value === nome);
  if (!opt) return 'sem opcao ' + nome;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, opt.value);
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 2000));
  return opt.value;
};

(async () => {
  console.log('  clipboard:       ' + (process.env.REAL_CLIP ? 'REAL' : 'instrumentado (o real exige foco de documento)'));
  const b = await puppeteer.launch({
    executablePath: CHROME, headless: process.env.HEADED ? false : 'new',
    args: ['--enable-gpu'], defaultViewport: { width: 1600, height: 1000 },
  });
  // Sem isto o `navigator.clipboard` recusa, e o proprio componente cai no
  // campo de colar — o caminho de fallback, nao o que se quer medir aqui.
  await b.defaultBrowserContext().overridePermissions(new URL(U).origin, ['clipboard-read', 'clipboard-write']);
  const p = await b.newPage();
  // O clipboard exige documento em FOCO. Sem isto o headless recusa o writeText
  // e o proprio componente diz 'este navegador nao deixou' — verdade sobre o
  // harness, nao sobre o app.
  await p.bringToFront();
  if (!process.env.REAL_CLIP) await p.evaluateOnNewDocument(CLIPBOARD_FALSO);
  p.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));
  await p.goto(U + '/library', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await p.evaluate(semear, TPL);
  await p.goto(U + '/library', { waitUntil: 'networkidle2', timeout: 180000 });
  await p.evaluate(() => {
    document.querySelectorAll('[role=dialog], .modal-backdrop').forEach((el) => { el.style.display = 'none'; });
  });
  await p.waitForFunction(() => !!document.querySelector('.ctl-row'), { timeout: 60000 }).catch(() => {});

  console.log('  mexi num valor:  ' + await p.evaluate(mexerUmValor));
  const antes = await p.evaluate(lerStore);
  console.log('  cena A           ' + JSON.stringify(antes));

  console.log('  Copy             ' + await p.evaluate(botao, 'Copy'));
  const texto = await p.evaluate(() => navigator.clipboard.readText());
  console.log('  clipboard        ' + texto.length + ' chars, comeca com ' + JSON.stringify(texto.slice(0, 24)));

  console.log('  troquei preset   ' + await p.evaluate(trocarPreset, OUTRO));
  const meio = await p.evaluate(lerStore);
  console.log('  cena B           ' + JSON.stringify(meio));

  console.log('  Paste            ' + await p.evaluate(botao, 'Paste'));
  const depois = await p.evaluate(lerStore);
  console.log('  cena A de volta  ' + JSON.stringify(depois));
  console.log('  iguais?          ' + (JSON.stringify(antes) === JSON.stringify(depois) ? 'SIM' : 'NAO'));

  // ---- o link, numa aba limpa ----
  console.log('  Copy link        ' + await p.evaluate(botao, 'Copy link'));
  const url = await p.evaluate(() => navigator.clipboard.readText());
  console.log('  url              ' + url.length + ' chars');
  if (!/^https?:/.test(url)) { console.log('  (sem url no clipboard, pulei a metade do link)'); await b.close(); return; }
  const p2 = await b.newPage();
  await p2.bringToFront();
  if (!process.env.REAL_CLIP) await p2.evaluateOnNewDocument(CLIPBOARD_FALSO);
  p2.on('pageerror', (e) => console.log('  [pageerror2]', String(e).slice(0, 200)));
  await p2.goto(U + '/library', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await p2.evaluate(semear, OUTRO);          // aba comeca noutro preset
  await p2.goto(url, { waitUntil: 'networkidle2', timeout: 180000 });
  await new Promise((r) => setTimeout(r, 3000));
  const viaLink = await p2.evaluate(lerStore);
  console.log('  cena pelo link   ' + JSON.stringify(viaLink));
  console.log('  bate com A?      ' + (viaLink.tpl === antes.tpl && viaLink.assinatura === antes.assinatura ? 'SIM' : 'NAO'));
  console.log('  url limpa?       ' + await p2.evaluate(() => location.search === '' ? 'SIM (' + location.pathname + ')' : 'NAO: ' + location.search.slice(0, 40)));
  await b.close();
})();
