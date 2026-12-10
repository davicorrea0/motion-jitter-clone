#!/usr/bin/env node
// PNG still e PNG sequence — no editor rodando.
//
// O still da para medir inteiro: sai um arquivo, com nome e bytes. A sequencia
// depende do `showDirectoryPicker`, que e um dialogo nativo que o puppeteer nao
// abre; entao o probe INSTALA um picker falso antes do app carregar e mede o que
// o app faz com a pasta — quantos arquivos, com que nomes, e se os bytes de cada
// quadro sao diferentes (um loop que fotografa a tela viva devolveria o mesmo
// quadro repetido).
const fs = require('fs');
const puppeteer = require('puppeteer-core');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe']
  .find((p) => { try { return fs.existsSync(p); } catch { return false; } });
const U = process.argv[2] || 'http://localhost:3124';
const TPL = process.argv[3] || 'carousel';

const PASTA_FALSA = function () {
  const escritos = [];
  window.__pasta = escritos;
  window.showDirectoryPicker = async () => ({
    name: 'pasta-de-teste',
    getFileHandle: async (nome) => ({
      createWritable: async () => ({
        write: async (blob) => { escritos.push({ nome, bytes: blob.size }); },
        close: async () => {},
      }),
    }),
  });
};

const semear = function (templateId) {
  const scene = {
    activeTemplateId: templateId,
    tracks: [{ id: 't0', templateId }],
    width: 810, height: 1080, fps: 30, duration: 2,   // 2s: 60 quadros, rapido
    background: { source: 'color', color: '#1a1a1a', gradient: false, color2: '#1a1a1a', imageUrl: null, blur: 28 },
    effects: [],
  };
  localStorage.setItem('motion-welcome-seen', '1');
  localStorage.setItem('motion-tour-seen', '1');
  localStorage.setItem('motion-scene-v1', JSON.stringify(scene));
  localStorage.setItem('motion-project-png', JSON.stringify(scene));
  localStorage.setItem('motion-projects-v1', JSON.stringify({
    activeId: 'png', projects: [{ id: 'png', name: 'PNG', createdAt: 1, updatedAt: 2, mode: '2d' }],
  }));
};

const abrirExport = async function () {
  const b = Array.from(document.querySelectorAll('button,[role=tab],a')).find((e) => e.textContent.trim() === 'Export');
  if (!b) return 'sem aba Export';
  b.click();
  await new Promise((r) => setTimeout(r, 1500));
  const pills = Array.from(document.querySelectorAll('.export-modal .pill')).map((p) => p.textContent.trim());
  return pills.join(' | ');
};

const escolherFormato = async function (rotulo) {
  const p = Array.from(document.querySelectorAll('.export-modal .pill')).find((x) => x.textContent.trim() === rotulo);
  if (!p) return 'sem pill ' + rotulo;
  p.click();
  await new Promise((r) => setTimeout(r, 400));
  return 'ok';
};

const rodar = async function () {
  const achar = (re) => Array.from(document.querySelectorAll('.export-modal button'))
    .find((x) => re.test(x.textContent.trim()));
  const b = achar(/Start export|^Export$/);
  if (!b) return 'sem botao de export';
  b.click();
  // A cena de demonstracao pede confirmacao antes de exportar; o probe responde
  // "Export anyway" porque o que se mede aqui e o encoder, nao o aviso.
  await new Promise((r) => setTimeout(r, 600));
  const anyway = achar(/Export anyway/);
  if (anyway) { anyway.click(); return 'clicado (confirmei os slots de demo)'; }
  return 'clicado';
};

const estado = function () {
  const m = document.querySelector('.export-modal');
  if (!m) return { fase: 'sem modal' };
  const links = Array.from(m.querySelectorAll('a[download], .export-file')).map((a) => a.textContent.trim());
  const erro = m.querySelector('[role=alert]');
  return {
    texto: (m.textContent || '').replace(/\s+/g, ' ').slice(0, 220),
    links,
    erro: erro ? erro.textContent.trim().slice(0, 120) : null,
    pasta: (window.__pasta || []).length,
  };
};

(async () => {
  const b = await puppeteer.launch({
    executablePath: CHROME, headless: process.env.HEADED ? false : 'new',
    args: ['--enable-gpu'], defaultViewport: { width: 1600, height: 1000 },
  });
  const p = await b.newPage();
  p.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));
  await p.evaluateOnNewDocument(PASTA_FALSA);
  await p.goto(U + '/library', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await p.evaluate(semear, TPL);
  await p.goto(U + '/library', { waitUntil: 'networkidle2', timeout: 180000 });
  await p.evaluate(() => {
    document.querySelectorAll('[role=dialog], .modal-backdrop').forEach((el) => { el.style.display = 'none'; });
  });
  await new Promise((r) => setTimeout(r, 3000));

  console.log('  formatos:    ' + await p.evaluate(abrirExport));

  // ---- still ----
  console.log('  PNG:         ' + await p.evaluate(escolherFormato, 'PNG'));
  console.log('  rodar:       ' + await p.evaluate(rodar));
  await p.waitForFunction(() => /Save file|Save to folder|could not|error/i.test(document.querySelector('.export-modal')?.textContent || ''),
    { timeout: 120000 }).catch(() => console.log('  (timeout esperando o still)'));
  const still = await p.evaluate(estado);
  console.log('  still ->     ' + JSON.stringify(still.links) + (still.erro ? '  ERRO: ' + still.erro : ''));
  const bytes = await p.evaluate(async () => {
    const a = document.querySelector('.export-modal a[download]');
    if (!a) return null;
    const r = await fetch(a.href);
    const bl = await r.blob();
    return { tipo: bl.type, bytes: bl.size };
  });
  console.log('  still bytes: ' + JSON.stringify(bytes));

  // ---- sequencia ----
  // Recarrega em vez de tentar zerar o modal: depois do "done" o botao de
  // rodar nao esta mais na tela, e um estado limpo e mais barato que adivinhar
  // qual botao volta para o inicio.
  await p.goto(U + '/library', { waitUntil: 'networkidle2', timeout: 180000 });
  await p.evaluate(() => {
    document.querySelectorAll('[role=dialog], .modal-backdrop').forEach((el) => { el.style.display = 'none'; });
  });
  await new Promise((r) => setTimeout(r, 3000));
  await p.evaluate(abrirExport);
  console.log('  PNG SEQ:     ' + await p.evaluate(escolherFormato, 'PNG SEQ'));
  console.log('  rodar:       ' + await p.evaluate(rodar));
  await p.waitForFunction(() => (window.__pasta || []).length >= 60, { timeout: 300000 })
    .then(() => {}).catch(() => console.log('  (timeout esperando a sequencia)'));
  const seq = await p.evaluate(() => {
    const l = window.__pasta || [];
    const nomes = l.map((x) => x.nome);
    const tamanhos = l.map((x) => x.bytes);
    return {
      arquivos: l.length,
      primeiro: nomes[0], ultimo: nomes[nomes.length - 1],
      nomesUnicos: new Set(nomes).size,
      tamanhosDistintos: new Set(tamanhos).size,
      menor: Math.min(...tamanhos), maior: Math.max(...tamanhos),
    };
  });
  console.log('  sequencia:   ' + JSON.stringify(seq));
  console.log('  estado:      ' + JSON.stringify((await p.evaluate(estado)).texto.slice(0, 120)));
  await b.close();
})();
