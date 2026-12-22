/* =====================================================================
   Inventário Rotativo · Mobit
   Site estático (GitHub Pages) + Supabase (opcional, p/ compartilhar)
   ===================================================================== */
(() => {
'use strict';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nfN = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nfBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const nfBRL0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const nfBRLc = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const pct = v => (isFinite(v) ? (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '0') + '%';
const round = (v, d = 6) => Math.round(v * 10 ** d) / 10 ** d;
const num = v => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fmtDate = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '';
const fmtDT = iso => { if (!iso) return '—'; const d = new Date(iso); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
const monthLabel = ym => { const [y, m] = ym.split('-'); return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+m - 1] + '/' + y; };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const chunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
const normArm = v => { const s = String(v ?? '').trim().toUpperCase(); return /^\d+$/.test(s) && s.length < 2 ? s.padStart(2, '0') : s; };
const DEFAULT_CFG = {
  conferentes: ['ALLAN', 'CLEUDIANO', 'DAVI', 'LEOPOLDO', 'LUCAS', 'RAFAEL', 'WANESSA'],
  filiais: ['07', '15'],
  armazens: ['01', '14', '30', '32', '80', '84', '89'],
  saldoAtualizadoEm: null, saldoArquivo: ''
};

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 3200); }
function setMsg(el, text, kind = 'info', html = false) { el.className = 'msg ' + kind; el[html ? 'innerHTML' : 'textContent'] = text; }

/* ---------- camada de dados ---------- */
const CFG = window.APP_CONFIG || {};
const ONLINE = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase);
let sb = null;
const CONT_FIELDS = ['id', 'key', 'filial', 'cod', 'descricao', 'armazem', 'data', 'conferente', 'c1', 'c2', 'c3', 'saldo_snap', 'custo', 'status', 'justificativa', 'rodada', 'criado_por', 'criado_em', 'conferido_em', 'encerrada', 'encerrada_em'];
const pickC = c => Object.fromEntries(CONT_FIELDS.map(k => [k, c[k] === undefined ? null : c[k]]));

const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Sem espaço no navegador para salvar localmente.'); } };

const Local = {
  async load() { return { saldo: lsGet('inv_saldo', []), contagens: lsGet('inv_contagens', []), config: lsGet('inv_config', null) }; },
  async loadContagens() { return lsGet('inv_contagens', []); },
  async replaceSaldo(rows) { lsSet('inv_saldo', rows); },
  async saveContagens(list) {
    const all = lsGet('inv_contagens', []); const m = new Map(all.map(c => [c.id, c]));
    list.forEach(c => m.set(c.id, pickC(c))); lsSet('inv_contagens', [...m.values()]);
  },
  async deleteContagem(id) { lsSet('inv_contagens', lsGet('inv_contagens', []).filter(c => c.id !== id)); },
  async wipeContagens() { lsSet('inv_contagens', []); },
  async saveConfig(cfg) { lsSet('inv_config', cfg); }
};

async function fetchAll(table, order) {
  let from = 0; const out = [];
  for (;;) {
    const { data, error } = await sb.from(table).select('*').order(order).range(from, from + 999);
    if (error) throw error;
    out.push(...data); if (data.length < 1000) break; from += 1000;
  }
  return out;
}
const must = r => { if (r.error) throw r.error; return r; };
const Remote = {
  async load() {
    const [saldo, contagens, cfg] = await Promise.all([fetchAll('saldo', 'key'), fetchAll('contagens', 'id'), sb.from('config').select('v').eq('k', 'app').maybeSingle()]);
    return { saldo, contagens, config: cfg.data ? cfg.data.v : null };
  },
  async loadContagens() { return fetchAll('contagens', 'id'); },
  async replaceSaldo(rows) {
    const now = new Date().toISOString();
    for (const part of chunks(rows, 500)) must(await sb.from('saldo').upsert(part.map(r => ({ ...r, atualizado_em: now })), { onConflict: 'key' }));
    const keep = new Set(rows.map(r => r.key));
    const old = (await fetchAll('saldo', 'key')).map(r => r.key).filter(k => !keep.has(k));
    for (const part of chunks(old, 150)) must(await sb.from('saldo').delete().in('key', part));
  },
  async saveContagens(list) {
    try { for (const part of chunks(list.map(pickC), 500)) must(await sb.from('contagens').upsert(part, { onConflict: 'id' })); }
    catch (e) { if (/encerrada/i.test(e.message || '')) throw new Error('Falta atualizar o banco: rode o arquivo supabase-update-encerrada.sql no SQL Editor do Supabase e tente de novo.'); throw e; }
  },
  async deleteContagem(id) { must(await sb.from('contagens').delete().eq('id', id)); },
  async wipeContagens() { must(await sb.from('contagens').delete().not('id', 'is', null)); },
  async saveConfig(cfg) { must(await sb.from('config').upsert({ k: 'app', v: cfg }, { onConflict: 'k' })); }
};
const DB = ONLINE ? Remote : Local;

/* ---------- estado ---------- */
const S = {
  saldo: [], saldoByKey: new Map(), byCod: new Map(), codU: new Map(), byCA: new Map(), codList: [], abc: new Map(),
  contagens: [], latest: new Map(), config: { ...DEFAULT_CFG }, user: null, recent: [], listLimit: 200, histLimit: 200
};

/* ---------- regras de negócio ---------- */
function considered(c) { for (const k of ['c3', 'c2', 'c1']) { const v = num(c[k]); if (v !== null) return v; } return null; }
function diffOf(c) { const q = considered(c); return q === null ? null : round(q - Number(c.saldo_snap || 0)); }
function statusOf(c) { const d = diffOf(c); return d === null ? '' : d === 0 ? 'CORRETO' : d < 0 ? 'FALTANDO' : 'SOBRANDO'; }
function nextN(c) { if (num(c.c1) === null) return 1; if (num(c.c2) === null) return 2; if (num(c.c3) === null) return 3; return 0; }
function latestMap(list) {
  const m = new Map();
  for (const c of list) { const p = m.get(c.key); if (!p || c.rodada > p.rodada || (c.rodada === p.rodada && (c.criado_em || '') > (p.criado_em || ''))) m.set(c.key, c); }
  return m;
}
function rowOf(c) { return S.saldoByKey.get(c.key) || S.byCA.get(c.cod + '|' + c.armazem) || null; }
const keyOf = c => (rowOf(c) || c).key;
const custoOf = c => c.custo || (rowOf(c) || {}).custo || 0;
function reindex() {
  S.saldoByKey = new Map(S.saldo.map(r => [r.key, r]));
  const bc = new Map();
  S.saldo.forEach(r => { if (!bc.has(r.cod)) bc.set(r.cod, []); bc.get(r.cod).push(r); });
  S.byCA = new Map(); S.saldo.forEach(r => { const k = r.cod + '|' + r.armazem; if (!S.byCA.has(k)) S.byCA.set(k, r); });
  S.byCod = bc; S.codU = new Map([...bc.keys()].map(k => [k.toUpperCase(), k]));
  S.codList = [...bc.entries()].map(([cod, rows]) => ({ cod, desc: rows[0].descricao || '', n: norm(cod + ' ' + (rows[0].descricao || '')) })).sort((a, b) => a.cod.localeCompare(b.cod));
  // Curva ABC pelo valor em estoque (80% / 95%)
  const tot = S.saldo.reduce((s, r) => s + Math.max(0, r.valor), 0); let acc = 0; S.abc = new Map();
  [...S.saldo].sort((a, b) => b.valor - a.valor).forEach(r => { acc += Math.max(0, r.valor); const p = tot ? acc / tot : 1; S.abc.set(r.key, r.valor <= 0 ? 'C' : p <= 0.8 ? 'A' : p <= 0.95 ? 'B' : 'C'); });
  S.latest = latestMap(S.contagens);
}

/* ---------- carga ---------- */
async function loadAll() {
  const d = await DB.load();
  S.saldo = d.saldo.map(r => { const q = Number(r.qtd), cu = Number(r.custo), v = Number(r.valor); return { ...r, qtd: q, custo: cu, valor: v || (q > 0 ? q * cu : 0) }; });
  S.contagens = d.contagens.map(c => ({ ...c, c1: num(c.c1), c2: num(c.c2), c3: num(c.c3), saldo_snap: Number(c.saldo_snap), custo: Number(c.custo), rodada: Number(c.rodada) || 1, data: String(c.data).slice(0, 10) }));
  S.config = { ...DEFAULT_CFG, ...(d.config || {}) };
  reindex(); renderAll();
}
async function reloadContagens() {
  try {
    S.contagens = (await DB.loadContagens()).map(c => ({ ...c, c1: num(c.c1), c2: num(c.c2), c3: num(c.c3), saldo_snap: Number(c.saldo_snap), custo: Number(c.custo), rodada: Number(c.rodada) || 1, data: String(c.data).slice(0, 10) }));
    S.latest = latestMap(S.contagens); renderAll(false);
  } catch (e) { console.warn(e); }
}
async function persist(list) {
  await DB.saveContagens(list);
  list.forEach(c => { const i = S.contagens.findIndex(x => x.id === c.id); if (i >= 0) S.contagens[i] = c; else S.contagens.push(c); });
  S.latest = latestMap(S.contagens);
}

/* ---------- render geral ---------- */
function renderAll(full = true) {
  const sa = S.config.saldoAtualizadoEm;
  $('#saldoInfo').textContent = sa ? `Saldo Protheus: ${fmtDT(sa)} · ${nf0.format(S.saldo.length)} itens` : 'Saldo Protheus: nenhum arquivo importado';
  $('#cntList').textContent = nf0.format(S.contagens.filter(c => !isEnc(c)).length); $('#cntHist').textContent = nf0.format(S.contagens.filter(isEnc).length);
  if (full) { fillFilters(); fillConferentes(); }
  renderDash(); renderList('list'); renderList('hist');
  if (!$('#view-add').classList.contains('hidden') || full) updateItemBox();
  updateBackupUI();
}

function fillFilters() {
  // período
  const months = [...new Set(S.contagens.map(c => c.data.slice(0, 7)))].sort().reverse();
  const dp = $('#dPeriodo'), cur = dp.value;
  dp.innerHTML = '<option value="">Todos</option>' + months.map(m => `<option value="${m}">${monthLabel(m)}</option>`).join('');
  dp.value = months.includes(cur) ? cur : (cur === '' && dp.dataset.touched ? '' : (months[0] || ''));
  // armazéns
  const arms = [...new Set([...S.saldo.map(r => r.armazem), ...S.contagens.map(c => c.armazem)])].sort();
  for (const [id, label] of [['#dArm', 'Todos'], ['#fArm', 'Armazém'], ['#hArm', 'Armazém']]) {
    const el = $(id), v = el.value; el.innerHTML = `<option value="">${label}</option>` + arms.map(a => `<option>${esc(a)}</option>`).join(''); el.value = arms.includes(v) ? v : '';
  }
  const confs = [...new Set([...S.config.conferentes, ...S.contagens.map(c => c.conferente).filter(Boolean)])].sort();
  for (const id of ['#fConf', '#hConf']) { const fc = $(id), v = fc.value; fc.innerHTML = '<option value="">Conferente</option>' + confs.map(a => `<option>${esc(a)}</option>`).join(''); fc.value = confs.includes(v) ? v : ''; }
}
function fillConferentes() {
  const sel = $('#aConf'), v = sel.value || lsGet('inv_last_conf', '');
  const confs = [...new Set(S.config.conferentes)];
  sel.innerHTML = '<option value="">Selecione…</option>' + confs.map(c => `<option>${esc(c)}</option>`).join('');
  sel.value = confs.includes(v) ? v : '';
}

/* ---------- DASHBOARD ---------- */
let topMode = 'qtd';
function renderDash() {
  const per = $('#dPeriodo').value, arm = $('#dArm').value;
  const cs = S.contagens.filter(c => (!per || c.data.startsWith(per)) && (!arm || c.armazem === arm));
  const latM = latestMap(cs), lat = [...latM.values()];
  const sc = S.saldo.filter(r => !arm || r.armazem === arm);
  const body = $('#dashBody');
  if (!S.saldo.length && !S.contagens.length) {
    body.innerHTML = `<div class="card empty"><img src="coruja.png" alt=""><h3>Bem-vindo!</h3><p>Comece em <b>⚙ Configurações</b>: importe o saldo do Protheus (Consulta Saldo Estoque) e, se quiser, as contagens da planilha antiga.</p></div>`; return;
  }
  const skuCad = new Set(sc.map(r => r.cod)).size, skuCont = new Set(lat.map(c => c.cod)).size;
  const st = c => statusOf(c);
  const corretos = lat.filter(c => st(c) === 'CORRETO').length;
  const falt = lat.filter(c => st(c) === 'FALTANDO'), sobr = lat.filter(c => st(c) === 'SOBRANDO');
  const diverg = falt.length + sobr.length, acur = corretos + diverg ? corretos / (corretos + diverg) : 0;
  const unidCad = sc.reduce((s, r) => s + r.qtd, 0), unidCont = lat.reduce((s, c) => s + (considered(c) || 0), 0);
  const valEst = sc.reduce((s, r) => s + r.valor, 0), valCont = lat.reduce((s, c) => s + (considered(c) || 0) * custoOf(c), 0);
  const valDiv = lat.reduce((s, c) => s + (diffOf(c) || 0) * custoOf(c), 0);
  const abertas = lat.filter(c => c.status === 'ABERTA');
  const cob = skuCad ? skuCont / skuCad : 0;
  const armsCont = new Set(cs.map(c => c.armazem)).size;
  const KID = { 'SKUs cadastrados': 'cad', 'SKUs contados': 'cont', 'Cobertura de inventário': 'cob', 'Acuracidade geral': 'acur', 'Itens corretos': 'ok', 'Itens c/ divergência': 'div', 'Unid. cadastradas': 'unidcad', 'Unid. contadas': 'unidcont', 'Itens faltando': 'falt', 'Itens sobrando': 'sobr', 'Valor em estoque': 'valest', 'Valor contado': 'valcont', 'Divergência líquida': 'valdiv', 'Conferências': 'conf' };
  const kpi = (l, v, cls = '', extra = '') => `<button type="button" class="kpi ${cls}" data-kpi="${KID[l]}" title="Clique para ver a lista"><small>${l}</small><b>${v}</b>${extra}</button>`;

  // por armazém
  const byArm = new Map();
  lat.forEach(c => { if (!byArm.has(c.armazem)) byArm.set(c.armazem, { n: 0, ok: 0 }); const a = byArm.get(c.armazem); a.n++; if (st(c) === 'CORRETO') a.ok++; });
  const cadArm = new Map(); S.saldo.forEach(r => cadArm.set(r.armazem, (cadArm.get(r.armazem) || 0) + 1));
  const armRows = [...new Set([...byArm.keys()])].sort().map(a => {
    const x = byArm.get(a), cad = cadArm.get(a) || 0, ac = x.n ? x.ok / x.n : 0;
    const desc = (S.saldo.find(r => r.armazem === a) || {}).arm_desc || '';
    return `<tr class="click" data-kpi="arm:${esc(a)}"><td><b>${esc(a)}</b> <small>${esc(desc)}</small></td><td class="n">${nf0.format(x.n)}</td><td class="n">${nf0.format(x.ok)}</td><td>${pbar(ac, true)}</td><td class="n">${nf0.format(cad)}</td><td>${pbar(cad ? Math.min(1, x.n / cad) : 0)}</td></tr>`;
  }).join('');

  // por conferente
  const byC = new Map();
  lat.forEach(c => { const k = c.conferente || '—'; if (!byC.has(k)) byC.set(k, { n: 0, ok: 0 }); const a = byC.get(k); a.n++; if (st(c) === 'CORRETO') a.ok++; });
  const confRows = [...byC.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, x]) => `<tr class="click" data-kpi="conf:${esc(k)}"><td><b>${esc(k)}</b></td><td class="n">${nf0.format(x.n)}</td><td class="n">${nf0.format(x.ok)}</td><td>${pbar(x.n ? x.ok / x.n : 0, true)}</td></tr>`).join('');

  // ABC
  const latKeys = new Set(lat.map(keyOf)), latR = new Map(lat.map(c => [keyOf(c), c])), contCods = new Set(lat.map(c => c.cod));
  const totVal = sc.reduce((t, r) => t + r.valor, 0);
  const abcRows = ['A', 'B', 'C'].map(k => {
    const keys = sc.filter(r => S.abc.get(r.key) === k), done = keys.filter(r => latKeys.has(r.key)).length;
    const v = keys.reduce((t, r) => t + r.valor, 0), lc = lat.filter(c => S.abc.get(keyOf(c)) === k);
    const vc = lc.reduce((t, c) => t + (considered(c) || 0) * custoOf(c), 0), vd = lc.reduce((t, c) => t + (diffOf(c) || 0) * custoOf(c), 0);
    return `<tr class="click" data-kpi="abc:${k}"><td><span class="abc ${k}">${k}</span></td><td class="n">${nf0.format(keys.length)}</td><td class="n">${nf0.format(done)}</td><td>${pbar(keys.length ? done / keys.length : 0)}</td><td class="n">${nfBRL0.format(v)}</td><td class="n">${pct(totVal ? v / totVal : 0)}</td><td class="n">${nfBRL0.format(vc)}</td><td class="n" style="color:${vd < 0 ? 'var(--bad)' : 'inherit'}">${nfBRL0.format(vd)}</td></tr>`;
  }).join('');

  // top divergências
  const top = lat.filter(c => diffOf(c) !== 0 && diffOf(c) !== null)
    .sort((a, b) => topMode === 'qtd' ? Math.abs(diffOf(b)) - Math.abs(diffOf(a)) : Math.abs(diffOf(b) * custoOf(b)) - Math.abs(diffOf(a) * custoOf(a))).slice(0, 10);
  const topRows = top.map(c => { const d = diffOf(c); return `<tr><td class="mono">${esc(c.cod)}</td><td>${esc(c.descricao)}</td><td>${esc(c.armazem)}</td><td class="n">${nfN.format(c.saldo_snap)}</td><td class="n">${nfN.format(considered(c))}</td><td class="n"><b style="color:${d < 0 ? 'var(--bad)' : '#8a5a00'}">${d > 0 ? '+' : ''}${nfN.format(d)}</b></td><td class="n">${nfBRL.format(d * custoOf(c))}</td></tr>`; }).join('');

  // por dia
  const byDay = new Map();
  cs.forEach(c => { const x = byDay.get(c.data) || { n: 0, d: 0 }; x.n++; if (statusOf(c) && statusOf(c) !== 'CORRETO') x.d++; byDay.set(c.data, x); });
  const days = [...byDay.keys()].sort().slice(-31), maxD = Math.max(1, ...days.map(d => byDay.get(d).n));
  const dayBars = days.map(d => { const x = byDay.get(d); return `<div class="c" title="${fmtDate(d)}: ${x.n} contagens, ${x.d} divergentes"><b>${x.n}</b><i class="d" style="height:${x.d / maxD * 130}px"></i><i style="height:${(x.n - x.d) / maxD * 130}px"></i><span>${d.slice(8)}</span></div>`; }).join('');

  const pend = abertas.sort((a, b) => a.data.localeCompare(b.data)).slice(0, 8).map(c => `<tr><td class="mono">${esc(c.cod)}</td><td>${esc(c.descricao)}</td><td>${esc(c.armazem)}</td><td class="n"><button class="btn sm" data-recount="${esc(c.key)}">${nextN(c)}ª</button></td></tr>`).join('');

  // gráficos
  const closedN = lat.filter(c => c.status === 'CONFERIDA').length;
  const legend = (items, tot) => `<ul class="lg">${items.map(i => `<li><button type="button" data-kpi="${i.k}"><i style="background:${i.color}"></i><span>${i.label}</span><b>${nf0.format(i.v)}</b><small>${pct(tot ? i.v / tot : 0)}</small></button></li>`).join('')}</ul>`;
  const d1 = [{ label: 'Corretos', v: corretos, color: 'var(--ok)', k: 'ok' }, { label: 'Faltando', v: falt.length, color: 'var(--bad)', k: 'falt' }, { label: 'Sobrando', v: sobr.length, color: 'var(--yellow)', k: 'sobr' }];
  const d2 = [{ label: 'SKUs contados', v: skuCont, color: 'var(--navy)', k: 'cont' }, { label: 'Ainda não contados', v: Math.max(0, skuCad - skuCont), color: '#c9d3e6', k: 'cob' }];
  const d3 = [{ label: 'Conferidas 🔒', v: closedN, color: 'var(--navy)', k: 'closed' }, { label: 'Em conferência', v: abertas.length, color: 'var(--yellow)', k: 'open' }];
  const armKeys = [...byArm.keys()].sort(), cmpMax = Math.max(1, ...armKeys.map(a => cadArm.get(a) || 0), ...armKeys.map(a => byArm.get(a).n));
  const tone = p => p >= 0.95 ? 'var(--ok)' : p >= 0.85 ? 'var(--yellow)' : 'var(--bad)';
  const accCols = armKeys.map(a => { const x = byArm.get(a), p = x.n ? x.ok / x.n : 0; return `<button type="button" class="col" data-kpi="arm:${esc(a)}" title="Arm. ${esc(a)}: ${pct(p)} (${x.ok} de ${x.n})"><b>${pct(p)}</b><div class="pair"><i style="height:${Math.max(2, p * 140)}px;background:${tone(p)}"></i></div><span>${esc(a)}</span></button>`; }).join('');
  const cmpCols = armKeys.map(a => { const x = byArm.get(a), cad = cadArm.get(a) || 0; return `<button type="button" class="col" data-kpi="arm:${esc(a)}" title="Arm. ${esc(a)}: ${x.n} conferidos de ${cad} cadastrados"><b>${nf0.format(x.n)}<small>/${nf0.format(cad)}</small></b><div class="pair"><i style="height:${Math.max(2, cad / cmpMax * 140)}px;background:#c9d3e6"></i><i style="height:${Math.max(2, x.n / cmpMax * 140)}px;background:var(--navy)"></i></div><span>${esc(a)}</span></button>`; }).join('');
  const chartsHtml = `
    <div class="panel s4"><h3>Resultado das conferências</h3><div class="donutbox">${donut(d1, pct(acur), 'acurácia')}${legend(d1, corretos + diverg)}</div></div>
    <div class="panel s4"><h3>Cobertura de inventário</h3><div class="donutbox">${donut(d2, pct(cob), 'cobertura')}${legend(d2, skuCad)}</div></div>
    <div class="panel s4"><h3>Situação das linhas</h3><div class="donutbox">${donut(d3, nf0.format(lat.length), 'itens')}${legend(d3, lat.length)}</div></div>
    <div class="panel s6"><h3>Acurácia por armazém <small><span style="color:var(--yellow-d)">╌╌</span> meta 95%</small></h3><div class="cols"><div class="goal" style="bottom:${18 + 0.95 * 140}px"></div>${accCols || '<span class="muted">Sem dados.</span>'}</div></div>
    <div class="panel s6"><h3>Conferidos × cadastrados por armazém <small><span style="color:#c9d3e6">■</span> cadastrados &nbsp;<span style="color:var(--navy)">■</span> conferidos</small></h3><div class="cols">${cmpCols || '<span class="muted">Sem dados.</span>'}</div></div>`;
  D = { sc, lat, latM, latR, cs, latKeys, contCods };

  const orph = lat.filter(c => !rowOf(c)), orphArms = [...new Set(orph.map(c => c.armazem))].sort(), noArm = orphArms.filter(a => !S.saldo.some(r => r.armazem === a));
  const banner = !orph.length ? '' : noArm.length
    ? `<div class="msg warn banner">⚠ <b>${nf0.format(orph.length)}</b> itens conferidos não estão na base de saldo — o armazém <b>${noArm.map(esc).join(', ')}</b> não foi importado. Sem ele não há como calcular valores (R$) nem a curva ABC desses itens. Abra <b>⚙ Configurações</b>, inclua o armazém no <b>Escopo</b> e importe o saldo de novo. <button type="button" class="btn sm" id="btnWarnSet">Abrir configurações</button></div>`
    : `<div class="msg info banner"><b>${nf0.format(orph.length)}</b> itens conferidos não existem na base de saldo atual (código não cadastrado ou de outra filial). O valor em R$ e a curva desses itens ficam zerados.</div>`;
  body.innerHTML = `
  ${banner}
  <div class="kpis">
    ${kpi('SKUs cadastrados', nf0.format(skuCad))}
    ${kpi('SKUs contados', nf0.format(skuCont), 'b')}
    ${kpi('Cobertura de inventário', pct(cob), 'y', `<div class="meter"><i style="width:${Math.min(100, cob * 100)}%"></i></div>`)}
    ${kpi('Acuracidade geral', pct(acur), acur >= 0.95 ? 'good' : acur >= 0.85 ? 'y' : 'bad', `<em>${nf0.format(corretos)} de ${nf0.format(corretos + diverg)} itens</em>`)}
    ${kpi('Itens corretos', nf0.format(corretos), 'good')}
    ${kpi('Itens c/ divergência', nf0.format(diverg), diverg ? 'bad' : 'good')}
    ${kpi('Unid. cadastradas', nf0.format(unidCad))}
    ${kpi('Unid. contadas', nf0.format(unidCont), 'b')}
    ${kpi('Itens faltando', nf0.format(falt.length), 'bad')}
    ${kpi('Itens sobrando', nf0.format(sobr.length), 'y')}
    ${kpi('Valor em estoque', nfBRLc.format(valEst), '', `<em>${nfBRL0.format(valEst)}</em>`)}
    ${kpi('Valor contado', nfBRLc.format(valCont), 'b', `<em>${pct(valEst ? valCont / valEst : 0)} do estoque</em>`)}
    ${kpi('Divergência líquida', nfBRL0.format(valDiv), valDiv < 0 ? 'bad' : 'y')}
    ${kpi('Conferências', nf0.format(cs.length), '', `<em>${armsCont} armazém(ns) contado(s)</em>`)}
  </div>
  <div class="panels">
    ${chartsHtml}
    <div class="panel s8"><h3>Acurácia e volume por armazém</h3>
      <table class="mini"><thead><tr><th>Armazém</th><th class="n">Conferidos</th><th class="n">Corretos</th><th>Acurácia</th><th class="n">Cadastrados</th><th>Cobertura</th></tr></thead><tbody>${armRows || '<tr><td colspan="6" class="muted">Sem contagens no período.</td></tr>'}</tbody></table></div>
    <div class="panel s4"><h3>Aguardando recontagem <span class="badge open">${abertas.length}</span></h3>
      <table class="mini"><tbody>${pend || '<tr><td class="muted">Nenhuma pendência 🎉</td></tr>'}</tbody></table>
      ${abertas.length > 8 ? `<p class="muted">+ ${abertas.length - 8} na aba Contagens (filtro “Em conferência”).</p>` : ''}</div>
    <div class="panel s6"><h3>Produtividade e acurácia por conferente</h3>
      <table class="mini"><thead><tr><th>Conferente</th><th class="n">Itens</th><th class="n">Corretos</th><th>Acurácia</th></tr></thead><tbody>${confRows || '<tr><td colspan="4" class="muted">—</td></tr>'}</tbody></table></div>
    <div class="panel s6"><h3>Curva ABC — cobertura e valores</h3>
      <table class="mini"><thead><tr><th>Classe</th><th class="n">Itens</th><th class="n">Contados</th><th>Cobertura</th><th class="n">Valor em estoque</th><th class="n">% valor</th><th class="n">Valor contado</th><th class="n">Diverg. R$</th></tr></thead><tbody>${abcRows}</tbody></table></div>
    <div class="panel s7"><h3>Top 10 divergências
      <span class="seg"><button data-top="qtd" class="${topMode === 'qtd' ? 'on' : ''}">Qtd</button><button data-top="val" class="${topMode === 'val' ? 'on' : ''}">R$</button></span></h3>
      <table class="mini"><thead><tr><th>Código</th><th>Descrição</th><th>Arm.</th><th class="n">Sistema</th><th class="n">Contado</th><th class="n">Dif.</th><th class="n">R$</th></tr></thead><tbody>${topRows || '<tr><td colspan="7" class="muted">Nenhuma divergência 🎉</td></tr>'}</tbody></table></div>
    <div class="panel s5"><h3>Conferências por dia <small>■ corretas &nbsp;<span style="color:var(--yellow-d)">■</span> divergentes</small></h3>
      <div class="bars">${dayBars || '<span class="muted">Sem dados.</span>'}</div></div>
  </div>`;
}

function donut(parts, big, sub) {
  const tot = parts.reduce((t, p) => t + p.v, 0); let off = 25;
  const arcs = tot ? parts.filter(p => p.v > 0).map(p => { const l = p.v / tot * 100; const e = `<circle r="15.9155" cx="21" cy="21" fill="none" stroke-width="6" style="stroke:${p.color}" stroke-dasharray="${l} ${100 - l}" stroke-dashoffset="${off}"><title>${esc(p.label)}: ${nf0.format(p.v)}</title></circle>`; off -= l; return e; }).join('') : '';
  return `<svg class="donut" viewBox="0 0 42 42" role="img"><circle r="15.9155" cx="21" cy="21" fill="none" stroke-width="6" style="stroke:var(--line)"/>${arcs}<text x="21" y="21.6" text-anchor="middle" class="dn-big">${esc(big)}</text><text x="21" y="26.4" text-anchor="middle" class="dn-sub">${esc(sub)}</text></svg>`;
}

/* ---------- DRILL-DOWN (cartões e gráficos clicáveis) ---------- */
let D = null; const DR = { title: '', type: 'cnt', rows: [], limit: 300 };
const sortBy = (arr, f) => [...arr].sort((a, b) => f(b) - f(a));
function drillDef(kind) {
  const L = D.lat, sv = statusOf, isDiv = c => ['FALTANDO', 'SOBRANDO'].includes(sv(c));
  const impact = c => Math.abs((diffOf(c) || 0) * custoOf(c)), divL = L.filter(isDiv);
  if (kind.startsWith('abc:')) { const k = kind.slice(4); return [`Curva ${k} — itens e valores`, 'saldo', sortBy(D.sc.filter(r => S.abc.get(r.key) === k), r => r.valor)]; }
  if (kind.startsWith('arm:')) { const a = kind.slice(4); return [`Armazém ${a} — itens conferidos`, 'cnt', L.filter(c => c.armazem === a)]; }
  if (kind.startsWith('conf:')) { const a = kind.slice(5); return [`Conferente ${a} — itens conferidos`, 'cnt', L.filter(c => (c.conferente || '—') === a)]; }
  return ({
    cad: ['SKUs cadastrados', 'saldo', D.sc],
    cont: ['SKUs contados', 'cnt', L],
    cob: ['Itens ainda não contados (cobertura)', 'saldo', sortBy(D.sc.filter(r => !D.contCods.has(r.cod)), r => r.valor)],
    acur: ['Itens conferidos — divergentes primeiro', 'cnt', [...L].filter(c => sv(c)).sort((a, b) => isDiv(b) - isDiv(a) || impact(b) - impact(a))],
    ok: ['Itens corretos', 'cnt', L.filter(c => sv(c) === 'CORRETO')],
    div: ['Itens com divergência', 'cnt', sortBy(divL, impact)],
    falt: ['Itens faltando', 'cnt', sortBy(L.filter(c => sv(c) === 'FALTANDO'), impact)],
    sobr: ['Itens sobrando', 'cnt', sortBy(L.filter(c => sv(c) === 'SOBRANDO'), impact)],
    unidcad: ['Unidades cadastradas — maiores saldos', 'saldo', sortBy(D.sc, r => r.qtd)],
    unidcont: ['Unidades contadas — maiores quantidades', 'cnt', sortBy(L, c => considered(c) || 0)],
    valest: ['Valor em estoque — maiores valores', 'saldo', sortBy(D.sc, r => r.valor)],
    valcont: ['Valor contado — maiores valores', 'cnt', sortBy(L, c => (considered(c) || 0) * custoOf(c))],
    valdiv: ['Divergência líquida — maiores impactos', 'cnt', sortBy(divL, impact)],
    conf: ['Todas as conferências do período', 'cnt', [...D.cs].sort((a, b) => b.data.localeCompare(a.data))],
    closed: ['Linhas conferidas 🔒', 'cnt', L.filter(c => c.status === 'CONFERIDA')],
    open: ['Em conferência (aguardando recontagem)', 'cnt', L.filter(c => c.status === 'ABERTA')]
  })[kind];
}
function buildDrillDialog() {
  const d = document.createElement('dialog'); d.id = 'dlgDrill'; d.className = 'wide';
  d.innerHTML = `<div class="dlg-head"><h3 id="dTitle"></h3><button type="button" class="btn ghost icon" data-close>✕</button></div>
    <div class="dlg-body"><div class="drill-tools"><input type="search" id="dSearch" placeholder="Filtrar por código ou descrição…"><span id="dCount" class="muted"></span><button type="button" class="btn sm" id="dExport">⬇ Exportar Excel</button></div>
    <div class="tablewrap"><table class="grid"><thead id="dHead"></thead><tbody id="dBody"></tbody></table></div><div class="more"><button type="button" class="btn hidden" id="dMore"></button></div></div>`;
  document.body.appendChild(d);
  d.addEventListener('click', e => { if (e.target.closest('[data-close]')) d.close(); });
  $('#dSearch').addEventListener('input', () => { DR.limit = 300; drillRender(); });
  $('#dMore').onclick = () => { DR.limit += 500; drillRender(); };
  $('#dExport').onclick = drillExport;
}
function openDrill(kind) {
  if (!D) return; const def = drillDef(kind); if (!def) return;
  [DR.title, DR.type, DR.rows] = def; DR.limit = 300; $('#dSearch').value = ''; $('#dTitle').textContent = DR.title; drillRender(); $('#dlgDrill').showModal();
}
function drillFiltered() { const q = norm($('#dSearch').value.trim()); return q ? DR.rows.filter(r => norm(r.cod + ' ' + r.descricao).includes(q)) : DR.rows; }
const stBadge = c => { const s = statusOf(c); return (s ? `<span class="badge ${s}">${s}</span>` : '') + (c.status === 'ABERTA' ? ' <span class="badge open">EM CONFERÊNCIA</span>' : ' 🔒'); };
function drillRender() {
  const all = drillFiltered(), rows = all.slice(0, DR.limit), cnt = DR.type === 'cnt';
  $('#dHead').innerHTML = cnt
    ? '<tr><th>Código</th><th>Descrição</th><th>Arm.</th><th>Data</th><th>Conferente</th><th class="n">Contado</th><th class="n">Sistema</th><th class="n">Dif.</th><th class="n">Dif. R$</th><th>Status</th></tr>'
    : '<tr><th>Código</th><th>Descrição</th><th>Arm.</th><th>Filial</th><th class="n">Saldo</th><th class="n">Valor</th><th>Curva</th><th>Situação</th></tr>';
  $('#dBody').innerHTML = rows.map(r => {
    if (cnt) { const d = diffOf(r); return `<tr><td class="mono">${esc(r.cod)}</td><td class="desc" title="${esc(r.descricao)}">${esc(r.descricao)}</td><td>${esc(r.armazem)}</td><td>${fmtDate(r.data)}</td><td>${esc(r.conferente)}</td><td class="n"><b>${nfN.format(considered(r) ?? 0)}</b></td><td class="n">${nfN.format(r.saldo_snap)}</td><td class="n diff ${d < 0 ? 'neg' : d > 0 ? 'pos' : ''}">${d === null ? '' : (d > 0 ? '+' : '') + nfN.format(d)}</td><td class="n">${nfBRL.format((d || 0) * r.custo)}</td><td>${stBadge(r)}</td></tr>`; }
    const l = D.latR.get(r.key), k = S.abc.get(r.key) || 'C';
    return `<tr><td class="mono">${esc(r.cod)}</td><td class="desc" title="${esc(r.descricao)}">${esc(r.descricao)}</td><td>${esc(r.armazem)}</td><td>${esc(r.filial)}</td><td class="n">${nfN.format(r.qtd)}</td><td class="n">${nfBRL.format(r.valor)}</td><td><span class="abc ${k}">${k}</span></td><td>${l ? stBadge(l) : '<span class="muted">Não contado</span>'}</td></tr>`;
  }).join('') || `<tr><td colspan="10" class="empty">Nenhum item.</td></tr>`;
  const sum = cnt ? `Dif. líquida: <b>${nfBRL.format(all.reduce((t, c) => t + (diffOf(c) || 0) * custoOf(c), 0))}</b>` : `${new Set(all.map(r => r.cod)).size} SKUs · saldo <b>${nf0.format(all.reduce((t, r) => t + r.qtd, 0))}</b> · valor <b>${nfBRL0.format(all.reduce((t, r) => t + r.valor, 0))}</b>`;
  $('#dCount').innerHTML = `<b>${nf0.format(all.length)}</b> ${cnt ? 'linhas' : 'linhas (código × armazém)'} · ${sum}`;
  $('#dMore').classList.toggle('hidden', all.length <= DR.limit); $('#dMore').textContent = `Mostrar mais (${nf0.format(all.length - DR.limit)} restantes)`;
}
function drillExport() {
  const all = drillFiltered(), cnt = DR.type === 'cnt';
  const data = all.map(r => cnt ? { 'CÓDIGO': r.cod, 'DESCRIÇÃO': r.descricao, 'ARMAZÉM': r.armazem, 'DATA': fmtDate(r.data), 'CONFERENTE': r.conferente, 'CONTADO': considered(r), 'SISTEMA': r.saldo_snap, 'DIFERENÇA': diffOf(r), 'DIF. R$': round((diffOf(r) || 0) * r.custo, 2), 'STATUS': statusOf(r), 'SITUAÇÃO': r.status }
    : { 'CÓDIGO': r.cod, 'DESCRIÇÃO': r.descricao, 'ARMAZÉM': r.armazem, 'FILIAL': r.filial, 'SALDO': r.qtd, 'VALOR': r.valor, 'CURVA': S.abc.get(r.key) || 'C', 'SITUAÇÃO': D.latR.get(r.key) ? 'Contado' : 'Não contado' });
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), 'LISTA');
  XLSX.writeFile(wb, `${norm(DR.title).replace(/[^\w ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 50)}_${todayISO()}.xlsx`);
}

function pbar(p, tone = false) {
  const cls = tone ? (p >= 0.95 ? 'ok' : p >= 0.85 ? 'mid' : 'low') : '';
  return `<div class="pbar ${cls}"><span><i style="width:${Math.min(100, p * 100)}%"></i></span><b>${pct(p)}</b></div>`;
}

/* ---------- LISTA DE CONTAGENS ---------- */
const isEnc = c => c.encerrada === true || (c.encerrada == null && c.status === 'CONFERIDA' && statusOf(c) === 'CORRETO');
const fmtDay = iso => iso ? new Date(iso).toLocaleDateString('pt-BR') : '';
const SEL = new Set(); let LIST_ROWS = [];
const LID = {
  list: { q: '#fBusca', arm: '#fArm', conf: '#fConf', st: '#fStatus', sit: '#fSit', mes: '#fMes', sum: '#listSum', body: '#tbody', empty: '#listEmpty', more: '#btnMore' },
  hist: { q: '#hBusca', arm: '#hArm', conf: '#hConf', st: '#hStatus', sit: null, mes: '#hMes', sum: '#hSum', body: '#hBody', empty: '#hEmpty', more: '#hMore' }
};
function filteredList(kind = 'list') {
  const I = LID[kind], v = k => I[k] ? $(I[k]).value : '', hist = kind === 'hist';
  const q = norm(v('q').trim()), arm = v('arm'), conf = v('conf'), st = v('st'), sit = v('sit'), mes = v('mes');
  return S.contagens.filter(c => isEnc(c) === hist && (!arm || c.armazem === arm) && (!conf || c.conferente === conf) &&
    (!st || (st === 'DIVERGENTE' ? ['FALTANDO', 'SOBRANDO'].includes(statusOf(c)) : statusOf(c) === st)) && (!sit || c.status === sit) && (!mes || c.data.startsWith(mes)) &&
    (!q || norm(c.cod + ' ' + c.descricao).includes(q)))
    .sort(hist ? (a, b) => (b.encerrada_em || b.data).localeCompare(a.encerrada_em || a.data) : (a, b) => b.data.localeCompare(a.data) || (b.criado_em || '').localeCompare(a.criado_em || ''));
}
function rowCommon(c) {
  const d = diffOf(c), s = statusOf(c);
  return { d, s, cells: `<td class="mono">${esc(c.cod)}</td><td class="desc" title="${esc(c.descricao)}">${esc(c.descricao)}</td><td>${fmtDate(c.data)}</td><td>${esc(c.conferente)}</td><td>${esc(c.armazem)}</td>
      <td class="n">${c.c1 ?? ''}</td><td class="n">${c.c2 ?? ''}</td><td class="n">${c.c3 ?? ''}</td><td class="n"><b>${considered(c) ?? ''}</b></td>
      <td class="n">${nfN.format(c.saldo_snap)}</td><td class="n diff ${d < 0 ? 'neg' : d > 0 ? 'pos' : ''}">${d === null ? '' : (d > 0 ? '+' : '') + nfN.format(d)}</td>` };
}
function listRow(c) {
  const { s, cells } = rowCommon(c), now = rowOf(c);
  const moved = c.status === 'CONFERIDA' && now && round(now.qtd - c.saldo_snap) !== 0;
  const b = (act, label, title) => `<button class="btn sm" data-act="${act}" data-id="${c.id}" title="${title}">${label}</button>`;
  const acts = c.status === 'ABERTA'
    ? [b('recount', 'Recontar', 'Lançar a próxima contagem'), b('finish', 'Encerrar', 'Encerrar e enviar ao Histórico'), b('edit', '✎', 'Editar')].join(' ')
    : [b('finish', 'Encerrar', 'Enviar ao Histórico'), b('reopen', 'Reabrir', 'Reabrir para novas contagens')].join(' ');
  return `<tr class="${c.status === 'CONFERIDA' ? 'locked' : 'open'}${SEL.has(c.id) ? ' sel' : ''}">
      <td class="chk"><input type="checkbox" data-sel="${c.id}" ${SEL.has(c.id) ? 'checked' : ''}>${c.status === 'CONFERIDA' ? '<span title="Conferida — saldo congelado">🔒</span>' : ''}</td>${cells}
      <td>${s ? `<span class="badge ${s}">${s}</span>` : ''}${c.status === 'ABERTA' ? ' <span class="badge open">EM CONFERÊNCIA</span>' : ''}</td>
      <td class="n">${now ? nfN.format(now.qtd) : '—'}${moved ? '<span class="moved">⚠ saldo mudou</span>' : ''}</td>
      <td class="just" title="${esc(c.justificativa)}">${esc(c.justificativa)}</td><td class="act">${acts}</td></tr>`;
}
function histRow(c) {
  const { s, cells } = rowCommon(c);
  return `<tr class="locked"><td title="Encerrada — saldo congelado">🔒</td>${cells}
      <td>${s ? `<span class="badge ${s}">${s}</span>` : ''}</td><td>${c.encerrada_em ? fmtDay(c.encerrada_em) : fmtDate(c.data)}</td>
      <td class="just" title="${esc(c.justificativa)}">${esc(c.justificativa)}</td><td class="act"><button class="btn sm" data-act="reopen" data-id="${c.id}" title="Voltar para a aba Contagens">Reabrir</button></td></tr>`;
}
function renderList(kind = 'list') {
  const I = LID[kind], hist = kind === 'hist', lim = hist ? S.histLimit : S.listLimit;
  const all = filteredList(kind), rows = all.slice(0, lim);
  const open = all.filter(c => c.status === 'ABERTA').length, div = all.filter(c => ['FALTANDO', 'SOBRANDO'].includes(statusOf(c))).length;
  $(I.sum).innerHTML = hist
    ? `<span><b>${nf0.format(all.length)}</b> encerradas</span><span><b>${nf0.format(all.length - div)}</b> corretas</span><span><b>${nf0.format(div)}</b> com divergência</span>`
    : `<span><b>${nf0.format(all.length)}</b> em andamento</span><span><b>${open}</b> aguardando recontagem</span><span><b>${div}</b> com divergência (aguardando encerramento)</span>`;
  $(I.body).innerHTML = rows.map(hist ? histRow : listRow).join('');
  $(I.empty).classList.toggle('hidden', rows.length > 0);
  $(I.more).classList.toggle('hidden', all.length <= lim);
  $(I.more).textContent = `Mostrar mais (${nf0.format(all.length - lim)} restantes)`;
  if (!hist) { LIST_ROWS = rows.map(c => c.id); [...SEL].forEach(id => { if (!S.contagens.some(c => c.id === id && !isEnc(c))) SEL.delete(id); }); updateSelUI(); }
}
function updateSelUI() {
  const n = SEL.size, btn = $('#btnFinishSel'); btn.classList.toggle('hidden', !n); btn.textContent = `✔ Encerrar selecionadas (${n})`;
  $('#selAll').checked = LIST_ROWS.length > 0 && LIST_ROWS.every(id => SEL.has(id));
}
const finishObj = (c, now, just) => ({ ...c, status: 'CONFERIDA', conferido_em: c.conferido_em || now, encerrada: true, encerrada_em: now, justificativa: just ?? c.justificativa });
async function finishSelected() {
  const items = [...SEL].map(id => S.contagens.find(x => x.id === id)).filter(c => c && !isEnc(c) && considered(c) !== null);
  if (!items.length) return toast('Nenhuma linha selecionada com contagem lançada.');
  const abertas = items.filter(c => c.status === 'ABERTA').length;
  if (!confirm(`Encerrar ${items.length} linha(s) e enviar ao Histórico?${abertas ? `\n\n${abertas} ainda estão em conferência e serão fechadas com a contagem atual.` : ''}`)) return;
  try { await persist(items.map(c => finishObj(c, new Date().toISOString()))); SEL.clear(); renderAll(false); toast(`${items.length} linha(s) enviadas ao Histórico`); }
  catch (e) { alert('Erro ao salvar: ' + (e.message || e)); }
}

async function listAction(act, id) {
  const c = S.contagens.find(x => x.id === id); if (!c) return;
  if (act === 'recount') return goAdd(c.key);
  if (act === 'edit') return openEdit(c);
  try {
    if (act === 'finish') {
      if (considered(c) === null) return toast('Lance ao menos uma contagem antes de encerrar.');
      let just = c.justificativa;
      if (['FALTANDO', 'SOBRANDO'].includes(statusOf(c)) || c.status === 'ABERTA') {
        const j = prompt(`Encerrar ${c.cod} — ${c.descricao}?\nA linha vai para o Histórico${c.status === 'ABERTA' ? ' e a conferência é fechada com a contagem atual' : ''}.\n\nJustificativa (opcional):`, c.justificativa || ''); if (j === null) return; just = j;
      }
      await persist([finishObj(c, new Date().toISOString(), just)]); toast('Encerrada — enviada ao Histórico');
    } else if (act === 'reopen') {
      if (!confirm(isEnc(c) ? 'Reabrir esta linha?\nEla volta para a aba Contagens.' : 'Reabrir esta linha para novas contagens?\nO saldo continua congelado.')) return;
      await persist([{ ...c, status: 'ABERTA', conferido_em: null, encerrada: false, encerrada_em: null }]); toast('Linha reaberta');
    }
    renderAll(false);
  } catch (e) { alert('Erro ao salvar: ' + (e.message || e)); }
}

/* ---------- editar contagem ---------- */
function buildEditDialog() {
  const d = document.createElement('dialog'); d.id = 'dlgEdit';
  d.innerHTML = `<form method="dialog" id="editForm"><div class="dlg-head"><h3>Editar contagem</h3><button type="button" class="btn ghost icon" data-close>✕</button></div>
    <div class="dlg-body"><p id="eInfo" class="muted"></p>
      <div class="row2"><label>Conferente<select id="eConf"></select></label><label>Data<input type="date" id="eData"></label></div>
      <div class="row2" style="grid-template-columns:repeat(3,1fr);margin-top:12px"><label>1ª<input type="number" step="any" id="eC1"></label><label>2ª<input type="number" step="any" id="eC2"></label><label>3ª<input type="number" step="any" id="eC3"></label></div>
      <label style="margin-top:12px">Justificativa<input id="eJust"></label></div>
    <div class="dlg-foot" style="display:flex;justify-content:space-between"><button type="button" class="btn danger" id="eDel">Excluir</button><button type="submit" class="btn primary" id="eSave">Salvar</button></div></form>`;
  document.body.appendChild(d);
  let cur = null;
  d.addEventListener('click', e => { if (e.target.closest('[data-close]')) d.close(); });
  window.openEdit = c => {
    cur = c; $('#eInfo').innerHTML = `<b>${esc(c.cod)}</b> — ${esc(c.descricao)} · arm. ${esc(c.armazem)} · saldo congelado: <b>${nfN.format(c.saldo_snap)}</b>`;
    const confs = [...new Set([...S.config.conferentes, c.conferente].filter(Boolean))];
    $('#eConf').innerHTML = confs.map(x => `<option ${x === c.conferente ? 'selected' : ''}>${esc(x)}</option>`).join('');
    $('#eData').value = c.data; $('#eC1').value = c.c1 ?? ''; $('#eC2').value = c.c2 ?? ''; $('#eC3').value = c.c3 ?? ''; $('#eJust').value = c.justificativa || '';
    d.showModal();
  };
  $('#eDel', d).onclick = async () => {
    if (!confirm('Excluir esta contagem definitivamente?')) return;
    try { await DB.deleteContagem(cur.id); S.contagens = S.contagens.filter(x => x.id !== cur.id); S.latest = latestMap(S.contagens); d.close(); renderAll(false); toast('Contagem excluída'); } catch (e) { alert(e.message || e); }
  };
  $('#editForm', d).onsubmit = async e => {
    e.preventDefault();
    const c = { ...cur, conferente: $('#eConf').value, data: $('#eData').value || cur.data, c1: num($('#eC1').value), c2: num($('#eC2').value), c3: num($('#eC3').value), justificativa: $('#eJust').value };
    if (considered(c) === null) return alert('Informe ao menos uma contagem.');
    if (diffOf(c) === 0 || c.c3 !== null) { c.status = 'CONFERIDA'; c.conferido_em = new Date().toISOString(); }
    if (diffOf(c) === 0) { c.encerrada = true; c.encerrada_em = c.conferido_em; }
    try { await persist([c]); d.close(); renderAll(false); toast('Contagem atualizada'); } catch (er) { alert(er.message || er); }
  };
}

/* ---------- LANÇAR CONTAGEM ---------- */
const A = { cod: null, rows: [], hl: -1 };
function search(q) {
  q = norm(q.trim()); if (!q) return []; const toks = q.split(/\s+/), out = [];
  for (const it of S.codList) {
    let g = -1;
    if (it.cod === q) g = 0; else if (it.cod.startsWith(q)) g = 1; else if (toks.every(t => it.n.includes(t))) g = 2;
    if (g >= 0) { out.push([g, it]); if (out.length > 400) break; }
  }
  return out.sort((a, b) => a[0] - b[0] || a[1].cod.localeCompare(b[1].cod)).slice(0, 8).map(x => x[1]);
}
function showSug() {
  const list = search($('#aBusca').value), ul = $('#aSug');
  if (!list.length) { ul.classList.add('hidden'); A.hl = -1; if ($('#aBusca').value.trim() && S.saldo.length) { ul.innerHTML = '<li><small>Nenhum item encontrado na base de saldo.</small></li>'; ul.classList.remove('hidden'); } return; }
  A.hl = 0;
  ul.innerHTML = list.map((it, i) => { const n = (S.byCod.get(it.cod) || []).length; return `<li data-cod="${esc(it.cod)}" class="${i === 0 ? 'hl' : ''}"><span class="cod">${esc(it.cod)}</span><span>${esc(it.desc)}</span><small>${n} arm.</small></li>`; }).join('');
  ul.classList.remove('hidden');
}
function pickCod(cod) {
  const rows = S.byCod.get(cod) || []; if (!rows.length) return;
  A.cod = cod; A.rows = rows; $('#aBusca').value = `${cod} · ${rows[0].descricao}`; $('#aSug').classList.add('hidden');
  fillArmOptions(); $('#aMsg').classList.add('hidden'); updateItemBox();
  ($('#aArm').value ? $('#aQtd') : $('#aArm')).focus();
}
function fillArmOptions(selectKey) {
  const blind = $('#aCega').checked, sel = $('#aArm');
  sel.innerHTML = (A.rows.length > 1 ? '<option value="">Selecione…</option>' : '') + A.rows.map(r => `<option value="${esc(r.key)}">${esc(r.armazem)}${r.arm_desc ? ' — ' + esc(r.arm_desc) : ''}${r.filial ? ' · filial ' + esc(r.filial) : ''}${blind ? '' : ' · saldo ' + nfN.format(r.qtd)}</option>`).join('');
  if (selectKey) sel.value = selectKey;
  if (!A.rows.length) sel.innerHTML = '<option value="">—</option>';
}
function updateItemBox() {
  const box = $('#aItem'), key = $('#aArm').value, blind = $('#aCega').checked;
  if (!A.cod) { box.classList.add('hidden'); $('#aQtdLbl').textContent = '1ª contagem · Quantidade'; return; }
  const row = S.saldoByKey.get(key) || A.rows[0], last = key ? S.latest.get(key) : null; let n = 1, extra = '';
  if (last && last.status === 'ABERTA') {
    n = nextN(last) || 3;
    extra = `<div class="warn">Item em conferência desde ${fmtDate(last.data)} — lançando a <b>${n}ª contagem</b>.${blind ? '' : ` (1ª: ${last.c1 ?? '—'}${last.c2 !== null ? ', 2ª: ' + last.c2 : ''})`}</div>`;
  } else if (last) {
    extra = `<div class="warn">🔒 Já conferido em ${fmtDate(last.data)} (saldo congelado em ${blind ? '•••' : nfN.format(last.saldo_snap)}). Gravar cria uma <b>nova conferência</b> usando o saldo atual do Protheus.</div>`;
  }
  $('#aQtdLbl').textContent = `${n}ª contagem · Quantidade`;
  box.innerHTML = `<b>${esc(row.cod)}</b> — ${esc(row.descricao)}<br><span class="muted">Curva ${S.abc.get(row.key) || 'C'} · ${blind ? 'saldo oculto (contagem cega)' : 'saldo no sistema: <b>' + nfN.format(row.qtd) + '</b>'}</span>${extra}`;
  box.classList.remove('hidden');
}
function goAdd(key) {
  const row = S.saldoByKey.get(key); if (!row) return toast('Item não está mais na base de saldo.');
  switchTab('add'); A.cod = row.cod; A.rows = S.byCod.get(row.cod) || [row];
  $('#aBusca').value = `${row.cod} · ${row.descricao}`; fillArmOptions(key); updateItemBox(); $('#aMsg').classList.add('hidden'); $('#aQtd').focus();
}
function buildCount(row, qtd, conf, data, just) {
  const key = row.key, last = S.latest.get(key), now = new Date().toISOString(); let c, n;
  if (last && last.status === 'ABERTA') {
    n = nextN(last); if (!n) return { error: 'Esta linha já tem as 3 contagens. Use ✎ Editar na aba Contagens.' };
    c = { ...last, ['c' + n]: qtd }; if (just) c.justificativa = just;
  } else {
    n = 1; c = { id: uuid(), key, filial: row.filial, cod: row.cod, descricao: row.descricao, armazem: row.armazem, data, conferente: conf, c1: qtd, c2: null, c3: null, saldo_snap: row.qtd, custo: row.custo, status: 'ABERTA', justificativa: just || '', rodada: last ? last.rodada + 1 : 1, criado_por: S.user, criado_em: now, conferido_em: null };
  }
  const d = diffOf(c); if (d === 0 || n === 3) { c.status = 'CONFERIDA'; c.conferido_em = now; }
  if (d === 0) { c.encerrada = true; c.encerrada_em = now; } else { c.encerrada = false; c.encerrada_em = null; }
  return { c, n, d };
}
async function submitAdd(e) {
  e.preventDefault(); const msg = $('#aMsg'), btn = e.submitter;
  const key = $('#aArm').value, row = S.saldoByKey.get(key), conf = $('#aConf').value;
  const qtd = parseFloat(String($('#aQtd').value).replace(',', '.')), just = $('#aJust').value.trim();
  if (!row) return setMsg(msg, 'Escolha o item (e o armazém) na lista de busca.', 'bad');
  if (!conf) return setMsg(msg, 'Selecione o conferente.', 'bad');
  if (!isFinite(qtd) || qtd < 0) return setMsg(msg, 'Informe uma quantidade válida.', 'bad');
  const built = buildCount(row, qtd, conf, $('#aData').value || todayISO(), just); if (built.error) return setMsg(msg, built.error, 'bad');
  const { c, n, d } = built;
  btn.disabled = true;
  try { await persist([c]); } catch (er) { btn.disabled = false; return setMsg(msg, 'Erro ao salvar: ' + (er.message || er), 'bad'); }
  btn.disabled = false; lsSet('inv_last_conf', conf);
  const s = statusOf(c);
  S.recent.unshift({ c, n, s }); S.recent = S.recent.slice(0, 12);
  if (d === 0) setMsg(msg, `✔ CORRETO — contado ${nfN.format(qtd)} = sistema ${nfN.format(c.saldo_snap)}. Linha conferida e congelada 🔒`, 'ok');
  else if (c.status === 'CONFERIDA') setMsg(msg, `Conferida com divergência: contado ${nfN.format(qtd)} × sistema ${nfN.format(c.saldo_snap)} (${d > 0 ? '+' : ''}${nfN.format(d)}). Linha congelada 🔒`, 'warn');
  else setMsg(msg, `⚠ DIVERGÊNCIA — contado ${nfN.format(qtd)} × sistema ${nfN.format(c.saldo_snap)} (${d > 0 ? '+' : ''}${nfN.format(d)}). O item ficou EM CONFERÊNCIA: faça a ${n + 1}ª contagem.<br><button type="button" class="btn sm" id="btnNext">Lançar ${n + 1}ª contagem agora</button>`, 'bad', true);
  const nx = $('#btnNext'); if (nx) nx.onclick = () => goAdd(key);
  $('#aQtd').value = ''; $('#aJust').value = '';
  if (c.status === 'CONFERIDA') { A.cod = null; A.rows = []; $('#aBusca').value = ''; fillArmOptions(); $('#aArm').innerHTML = '<option value="">—</option>'; updateItemBox(); $('#aBusca').focus(); }
  else updateItemBox();
  renderAll(false); renderRecent();
}
function renderRecent() {
  $('#recentEmpty').classList.toggle('hidden', S.recent.length > 0);
  $('#recent').innerHTML = S.recent.map(({ c, n, s }) => `<li><span><b>${esc(c.cod)}</b> ${esc(c.descricao).slice(0, 38)}<br><small>arm. ${esc(c.armazem)} · ${n}ª = ${nfN.format(c['c' + n])}</small></span><span>${s ? `<span class="badge ${s}">${s}</span>` : ''}${c.status === 'CONFERIDA' ? ' 🔒' : ''}</span></li>`).join('');
}


/* ---------- LANÇAMENTO EM LOTE ---------- */
const B = { rows: [] };
const bNew = () => ({ cod: '', arm: '', qtd: '' });
function bLoad() { B.rows = lsGet('inv_batch', []); while (B.rows.length < 10) B.rows.push(bNew()); }
function bSave() { lsSet('inv_batch', B.rows.filter(r => r.cod || r.qtd)); }
function bFind(cod) { cod = String(cod).trim(); if (!cod) return []; return S.byCod.get(cod) || S.byCod.get(S.codU.get(cod.toUpperCase())) || []; }
function bAnalyze() {
  const seen = new Set();
  return B.rows.map(r => {
    const cod = r.cod.trim(), qs = String(r.qtd).trim(); if (!cod && qs === '') return { empty: true };
    const opts = bFind(cod), q = parseFloat(qs.replace(',', '.')), row = opts.length === 1 ? opts[0] : (opts.find(o => o.key === r.arm) || null);
    const a = { opts, row, valid: false, kind: 'bad', text: '' };
    if (!cod) a.text = 'Falta o código';
    else if (!opts.length) a.text = 'Código não encontrado';
    else if (!row) { a.text = 'Escolha o armazém'; a.kind = 'warn'; }
    else if (qs === '' || !isFinite(q) || q < 0) { a.text = 'Falta a quantidade'; a.kind = 'warn'; }
    else if (seen.has(row.key)) a.text = 'Repetido na lista';
    else {
      const last = S.latest.get(row.key);
      if (last && last.status === 'ABERTA' && !nextN(last)) a.text = '3 contagens já lançadas';
      else {
        seen.add(row.key); a.valid = true; a.q = q; a.kind = 'ok'; a.text = 'OK';
        if (last && last.status === 'ABERTA') { a.kind = 'info'; a.text = `${nextN(last)}ª contagem`; }
        else if (last) { a.kind = 'info'; a.text = `Nova conferência (última ${fmtDate(last.data)})`; }
      }
    }
    return a;
  });
}
function armCell(r, a) {
  if (!a.opts || !a.opts.length) return '';
  if (a.opts.length === 1) return `${esc(a.opts[0].armazem)} <small>${esc(a.opts[0].arm_desc || '')}</small>`;
  return `<select class="b-arm"><option value="">Selecione…</option>${a.opts.map(o => `<option value="${esc(o.key)}" ${o.key === r.arm ? 'selected' : ''}>${esc(o.armazem)}${o.arm_desc ? ' — ' + esc(o.arm_desc) : ''}${o.filial ? ' · fil. ' + esc(o.filial) : ''}</option>`).join('')}</select>`;
}
function bRowHtml(r, i, a) {
  return `<tr data-i="${i}"><td class="n muted">${i + 1}</td><td><input class="b-cod mono" value="${esc(r.cod)}" autocomplete="off"></td><td class="b-desc desc">${esc(a.opts && a.opts.length ? a.opts[0].descricao : '')}</td><td class="b-armc">${armCell(r, a)}</td><td><input class="b-qtd" type="number" step="any" min="0" inputmode="decimal" value="${esc(r.qtd)}"></td><td class="b-st"></td><td class="act"><button type="button" class="btn sm ghost" data-del title="Remover linha">✕</button></td></tr>`;
}
function bRenderAll() { const an = bAnalyze(); $('#bBody').innerHTML = B.rows.map((r, i) => bRowHtml(r, i, an[i])).join(''); bRefreshStatus(); }
function bAppend(n) {
  const start = B.rows.length; for (let k = 0; k < n; k++) B.rows.push(bNew());
  $('#bBody').insertAdjacentHTML('beforeend', B.rows.slice(start).map((r, k) => bRowHtml(r, start + k, { empty: true })).join(''));
}
function bRefreshRowCells(i) {
  const tr = $(`#bBody tr[data-i="${i}"]`); if (!tr) return; const a = bAnalyze()[i], r = B.rows[i];
  $('.b-desc', tr).textContent = a.opts && a.opts.length ? a.opts[0].descricao : ''; $('.b-armc', tr).innerHTML = armCell(r, a);
}
function bRefreshStatus() {
  const an = bAnalyze(); let filled = 0, ok = 0, bad = 0;
  an.forEach((a, i) => {
    const tr = $(`#bBody tr[data-i="${i}"]`); if (!tr) return; const st = $('.b-st', tr);
    if (a.empty) { st.innerHTML = ''; tr.classList.remove('inv'); return; }
    filled++; a.valid ? ok++ : bad++;
    st.innerHTML = `<span class="badge ${a.kind}">${esc(a.text)}</span>`; tr.classList.toggle('inv', !a.valid && a.kind === 'bad');
  });
  $('#bCount').textContent = filled;
  $('#bInfo').innerHTML = `<b style="color:var(--ok)">${ok}</b> prontas${bad ? ` · <b style="color:var(--bad)">${bad}</b> precisam de ajuste` : ''}`;
  $('#bSubmit').textContent = ok ? `Registrar ${ok} contagens` : 'Registrar lote'; $('#bSubmit').disabled = !ok;
  return an;
}
function parsePasted(txt) {
  const items = txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    let cols = l.split(/\t|;/); if (cols.length === 1) cols = l.split(/\s+/);
    const q = (cols[1] || '').trim();
    return { cod: (cols[0] || '').trim(), qtd: q.includes(',') ? q.replace(/\./g, '').replace(',', '.') : q, armRaw: (cols[2] || '').trim() };
  });
  if (items.length && isNaN(parseFloat(items[0].qtd)) && !bFind(items[0].cod).length) items.shift(); // cabeçalho
  return items;
}
function bPaste(txt, start) {
  const items = parsePasted(txt); if (!items.length) return toast('Nada para colar.');
  while (B.rows.length < start + items.length + 1) B.rows.push(bNew());
  items.forEach((it, k) => {
    const r = B.rows[start + k]; r.cod = it.cod; r.qtd = it.qtd; r.arm = '';
    if (it.armRaw) { const o = bFind(it.cod).find(x => x.armazem === normArm(it.armRaw)); if (o) r.arm = o.key; }
  });
  bRenderAll(); bSave(); toast(`${items.length} linhas adicionadas`);
}
async function bSubmit() {
  const msg = $('#bMsg'), conf = $('#aConf').value, data = $('#aData').value || todayISO();
  if (!conf) return setMsg(msg, 'Selecione o conferente no topo da página.', 'bad');
  const an = bRefreshStatus(), todo = [];
  an.forEach((a, i) => { if (a.valid) { const b = buildCount(a.row, a.q, conf, data, ''); if (!b.error) todo.push({ i, ...b }); } });
  if (!todo.length) return setMsg(msg, 'Nenhuma linha pronta para registrar.', 'bad');
  $('#bSubmit').disabled = true; setMsg(msg, `Gravando ${todo.length} contagens…`, 'info');
  try { await persist(todo.map(t => t.c)); } catch (er) { $('#bSubmit').disabled = false; return setMsg(msg, 'Erro ao salvar: ' + (er.message || er), 'bad'); }
  lsSet('inv_last_conf', conf);
  const done = new Set(todo.map(t => t.i)); B.rows = B.rows.filter((_, i) => !done.has(i)); while (B.rows.length < 10) B.rows.push(bNew());
  const ok = todo.filter(t => t.d === 0).length, open = todo.filter(t => t.c.status === 'ABERTA'), cd = todo.filter(t => t.c.status === 'CONFERIDA' && t.d !== 0);
  const left = B.rows.filter(r => r.cod || r.qtd).length;
  setMsg(msg, `✔ ${todo.length} contagens registradas: ${ok} corretas 🔒${open.length ? `, ${open.length} em conferência (divergentes)` : ''}${cd.length ? `, ${cd.length} fechadas com diferença` : ''}.${left ? ` ${left} linha(s) ficaram na lista para correção.` : ''}`, open.length || cd.length ? 'warn' : 'ok');
  const bad = [...open, ...cd];
  $('#bResult').innerHTML = bad.length ? `<h3>Divergências deste lote</h3><table class="mini"><thead><tr><th>Código</th><th>Descrição</th><th>Arm.</th><th class="n">Contado</th><th class="n">Sistema</th><th class="n">Dif.</th><th>Situação</th></tr></thead><tbody>${bad.map(t => `<tr><td class="mono">${esc(t.c.cod)}</td><td>${esc(t.c.descricao)}</td><td>${esc(t.c.armazem)}</td><td class="n">${nfN.format(considered(t.c))}</td><td class="n">${nfN.format(t.c.saldo_snap)}</td><td class="n"><b style="color:${t.d < 0 ? 'var(--bad)' : '#8a5a00'}">${t.d > 0 ? '+' : ''}${nfN.format(t.d)}</b></td><td><span class="badge ${t.c.status === 'ABERTA' ? 'open' : 'warn'}">${t.c.status === 'ABERTA' ? 'RECONTAR (' + (t.n + 1) + 'ª)' : 'FECHADA'}</span></td></tr>`).join('')}</tbody></table>${open.length ? '<p><button type="button" class="btn sm" id="bGoOpen">Ver itens em conferência</button></p>' : ''}` : '';
  const go = $('#bGoOpen'); if (go) go.onclick = () => { $('#fSit').value = 'ABERTA'; $('#fBusca').value = ''; S.listLimit = 200; renderList(); switchTab('list'); };
  bRenderAll(); bSave(); renderAll(false);
}
function bindBatch() {
  const bb = $('#bBody');
  bb.addEventListener('input', e => {
    const tr = e.target.closest('tr'); if (!tr) return; const i = +tr.dataset.i, r = B.rows[i], t = e.target;
    if (t.classList.contains('b-cod')) { r.cod = t.value; r.arm = ''; bRefreshRowCells(i); if (i === B.rows.length - 1 && r.cod) bAppend(5); }
    else if (t.classList.contains('b-qtd')) r.qtd = t.value;
    else if (t.classList.contains('b-arm')) r.arm = t.value;
    bRefreshStatus(); bSave();
  });
  bb.addEventListener('keydown', e => {
    const t = e.target, tr = t.closest('tr'); if (!tr) return; const i = +tr.dataset.i, f = el => { if (el) { el.focus(); if (el.select) el.select(); } };
    if (e.key === 'Enter') {
      e.preventDefault();
      if (t.classList.contains('b-cod')) { const sel = $('.b-arm', tr); f(sel && !sel.value ? sel : $('.b-qtd', tr)); }
      else if (t.classList.contains('b-arm')) f($('.b-qtd', tr));
      else { if (i >= B.rows.length - 1) bAppend(5); f($(`#bBody tr[data-i="${i + 1}"] .b-cod`)); }
    } else if (t.classList.contains('b-cod') && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); f($(`#bBody tr[data-i="${i + (e.key === 'ArrowDown' ? 1 : -1)}"] .b-cod`)); }
  });
  bb.addEventListener('paste', e => {
    const tr = e.target.closest('tr'); if (!tr) return; const txt = (e.clipboardData || window.clipboardData).getData('text');
    if (!/[\n\t;]/.test(txt.trim())) return; e.preventDefault(); bPaste(txt, +tr.dataset.i);
  });
  bb.addEventListener('click', e => {
    const d = e.target.closest('[data-del]'); if (!d) return; const i = +d.closest('tr').dataset.i;
    B.rows.splice(i, 1); while (B.rows.length < 10) B.rows.push(bNew()); bRenderAll(); bSave();
  });
  $('#bMore').onclick = () => bAppend(10);
  $('#bClear').onclick = () => { if (B.rows.some(r => r.cod || r.qtd) && !confirm('Limpar toda a lista do lote?')) return; B.rows = []; bLoadEmpty(); };
  $('#bSubmit').onclick = bSubmit;
  $('#bPasteBtn').onclick = () => { $('#pasteTxt').value = ''; $('#dlgPaste').showModal(); $('#pasteTxt').focus(); };
  $('#dlgPaste').addEventListener('click', e => { if (e.target.closest('[data-close]')) $('#dlgPaste').close(); });
  $('#pasteOk').onclick = () => {
    let start = B.rows.length; while (start > 0 && !B.rows[start - 1].cod && !B.rows[start - 1].qtd) start--;
    bPaste($('#pasteTxt').value, start); $('#dlgPaste').close();
  };
}
function bLoadEmpty() { while (B.rows.length < 10) B.rows.push(bNew()); bRenderAll(); bSave(); $('#bResult').innerHTML = ''; $('#bMsg').classList.add('hidden'); }
function setMode(m) {
  lsSet('inv_mode', m);
  $$('.modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('#modeOne').classList.toggle('hidden', m !== 'one'); $('#modeBatch').classList.toggle('hidden', m !== 'batch'); $('#blindSw').classList.toggle('hidden', m === 'batch');
  if (m === 'batch') { bRenderAll(); const f = $('#bBody .b-cod'); if (f && !B.rows.some(r => r.cod)) f.focus(); } else $('#aBusca').focus();
}

/* ---------- IMPORTAÇÕES ---------- */
const hnorm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const readWB = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => { try { res(XLSX.read(new Uint8Array(r.result), { type: 'array' })); } catch (e) { rej(e); } }; r.onerror = rej; r.readAsArrayBuffer(file); });
const csvList = s => String(s || '').split(/[,;\s]+/).map(x => x.trim().toUpperCase()).filter(Boolean);

async function importSaldo(file) {
  const out = $('#impSaldoMsg'); setMsg(out, 'Lendo planilha…', 'info');
  try {
    const wb = await readWB(file); let rows = null;
    const names = [...wb.SheetNames].sort((a, b) => (hnorm(b) === 'DADOS') - (hnorm(a) === 'DADOS'));
    for (const n of names) { const r = XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: null, raw: true }); if (r.length && Object.keys(r[0]).some(k => hnorm(k) === 'B2COD')) { rows = r; break; } }
    if (!rows) throw new Error('Não encontrei as colunas B2_COD / B2_LOCAL / B2_QATU. Envie a aba “Dados” da Consulta Saldo Estoque.');
    const col = (r, name) => { for (const k in r) if (hnorm(k) === name) return r[k]; return null; };
    const fil = csvList($('#cFiliais').value), arms0 = csvList($('#cArms').value), counted = [...new Set(S.contagens.map(c => c.armazem))];
    const arms = arms0.length ? [...new Set([...arms0, ...counted])] : [], extraArms = arms.filter(a => !arms0.includes(a));
    const m = new Map(); let lidas = 0;
    for (const r of rows) {
      let cod = col(r, 'B2COD'); if (cod === null || cod === '') continue; cod = typeof cod === 'number' ? String(cod).padStart(9, '0') : String(cod).trim();
      const filial = String(col(r, 'B2FILIAL') ?? '').trim(), arm = normArm(col(r, 'B2LOCAL'));
      if (!arm) continue; lidas++;
      if (fil.length && !fil.includes(filial)) continue; if (arms.length && !arms.includes(arm)) continue;
      const key = `${filial}|${cod}|${arm}`, q = Number(col(r, 'B2QATU')) || 0, cm = Number(col(r, 'B2CM1')) || 0, v = Number(col(r, 'B2VATU1')) || (q > 0 ? q * cm : 0);
      const x = m.get(key) || { key, filial, cod, descricao: String(col(r, 'B1DESC') ?? '').trim(), armazem: arm, arm_desc: String(col(r, 'NNRDESCRI') ?? '').trim(), tipo: String(col(r, 'B1TIPO') ?? ''), grupo: String(col(r, 'B1GRUPO') ?? ''), qtd: 0, valor: 0, cm };
      x.qtd = round(x.qtd + q); x.valor = round(x.valor + v, 4); m.set(key, x);
    }
    const novo = [...m.values()].map(x => { const { cm, ...r } = x; r.custo = r.qtd > 0 && r.valor > 0 ? round(r.valor / r.qtd, 6) : cm; return r; });
    if (!novo.length) throw new Error('Nenhuma linha dentro do escopo (filiais/armazéns). Revise o escopo abaixo.');
    const old = S.saldoByKey; let add = 0, chg = 0; novo.forEach(r => { const o = old.get(r.key); if (!o) add++; else if (o.qtd !== r.qtd) chg++; });
    const keys = new Set(novo.map(r => r.key)); const gone = [...old.keys()].filter(k => !keys.has(k)).length;
    const prot = S.contagens.filter(c => c.status === 'CONFERIDA').length;
    if (!confirm(`Importar ${nf0.format(novo.length)} itens de saldo (de ${nf0.format(lidas)} linhas lidas)?\n\n• Novos: ${add}\n• Saldo alterado: ${chg}\n• Saem da base: ${gone}\n\n🔒 ${prot} contagens conferidas permanecem com o saldo congelado.${extraArms.length ? `\n\nArmazéns incluídos por já terem contagens: ${extraArms.join(', ')}` : ''}`)) return setMsg(out, 'Importação cancelada.', 'warn');
    setMsg(out, 'Gravando…', 'info');
    await DB.replaceSaldo(novo);
    S.config = { ...S.config, saldoAtualizadoEm: new Date().toISOString(), saldoArquivo: file.name, filiais: fil, armazens: arms };
    await DB.saveConfig(S.config);
    await loadAll();
    setMsg(out, `✔ Saldo atualizado: ${nf0.format(novo.length)} itens (${add} novos, ${chg} alterados, ${gone} removidos). Contagens já conferidas não foram tocadas.`, 'ok');
  } catch (e) { console.error(e); setMsg(out, '✖ ' + (e.message || e), 'bad'); }
}

async function importHist(file) {
  const out = $('#impHistMsg'); setMsg(out, 'Lendo planilha…', 'info');
  try {
    const wb = await readWB(file); let sheet = null, hdr = -1, aoa;
    for (const n of wb.SheetNames) {
      const a = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, raw: true });
      for (let i = 0; i < Math.min(15, a.length); i++) { const h = a[i].map(hnorm); if (h.includes('CODIGO') && h.includes('CONFERENTE')) { sheet = n; hdr = i; aoa = a; break; } }
      if (sheet) break;
    }
    if (!sheet) throw new Error('Não achei a aba de contagens (colunas CÓDIGO e CONFERENTE).');
    const H = aoa[hdr].map(hnorm), ix = (...names) => { for (const n of names) { const i = H.findIndex(h => h === n || h.startsWith(n)); if (i >= 0) return i; } return -1; };
    const I = { cod: ix('CODIGO'), desc: ix('DESCRICAO'), data: ix('DATADACONTAGEM', 'DATA'), conf: ix('CONFERENTE'), arm: ix('ARMAZEM'), c1: ix('1CONTAGEM', '1'), c2: ix('2CONTAGEM', '2'), c3: ix('3CONTAGEM', '3'), sis: ix('QUANTIDADESISTEMA'), just: ix('JUSTIFICATIVA') };
    if (I.cod < 0 || I.arm < 0 || I.c1 < 0) throw new Error('Colunas esperadas não encontradas (CÓDIGO, ARMAZÉM, 1ª CONTAGEM).');
    const have = new Set(S.contagens.map(c => `${c.key}|${c.data}|${c.c1}|${c.c2}|${c.c3}`)), seen = new Map();
    const byCA = new Map(S.saldo.map(r => [r.cod + '|' + r.armazem, r]));
    const list = []; let pulados = 0, dup = 0, semArm = 0;
    for (const r of aoa.slice(hdr + 1)) {
      const cod = r[I.cod] == null ? '' : (typeof r[I.cod] === 'number' ? String(r[I.cod]).padStart(9, '0') : String(r[I.cod]).trim()); if (!cod) continue;
      const armRaw = String(r[I.arm] ?? '').trim().toUpperCase();
      if (!armRaw || /SELECION/.test(armRaw)) { semArm++; continue; }
      const arm = normArm(armRaw), c1 = num(r[I.c1]), c2 = I.c2 >= 0 ? num(r[I.c2]) : null, c3 = I.c3 >= 0 ? num(r[I.c3]) : null;
      if (c1 === null && c2 === null && c3 === null) { pulados++; continue; }
      let data = r[I.data]; if (typeof data === 'number') { const p = XLSX.SSF.parse_date_code(data); data = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; } else data = todayISO();
      const base = byCA.get(cod + '|' + arm), filial = base ? base.filial : '', key = `${filial}|${cod}|${arm}`;
      const sis = I.sis >= 0 && num(r[I.sis]) !== null ? num(r[I.sis]) : (base ? base.qtd : 0);
      const sig = `${key}|${data}|${c1}|${c2}|${c3}`; if (have.has(sig)) { dup++; continue; } have.add(sig);
      const rod = (seen.get(key) || 0) + 1 + (S.latest.get(key)?.rodada || 0); seen.set(key, (seen.get(key) || 0) + 1);
      list.push({ id: uuid(), key, filial, cod, descricao: String(r[I.desc] ?? (base ? base.descricao : '')).trim() || (base ? base.descricao : ''), armazem: arm, data, conferente: String(r[I.conf] ?? '').trim().toUpperCase(), c1, c2, c3, saldo_snap: sis, custo: base ? base.custo : 0, status: 'CONFERIDA', justificativa: I.just >= 0 ? String(r[I.just] ?? '') : '', rodada: rod, criado_por: S.user || 'importação', criado_em: new Date(data + 'T12:00:00').toISOString(), conferido_em: new Date(data + 'T12:00:00').toISOString(), encerrada: round((c3 ?? c2 ?? c1) - sis) === 0, encerrada_em: round((c3 ?? c2 ?? c1) - sis) === 0 ? new Date(data + 'T12:00:00').toISOString() : null });
    }
    if (!list.length) throw new Error(`Nada novo para importar (duplicadas: ${dup}, sem contagem: ${pulados}, armazém “SELECIONE”: ${semArm}).`);
    if (!confirm(`Importar ${nf0.format(list.length)} contagens como CONFERIDAS 🔒?\n\nPuladas: ${semArm} sem armazém selecionado, ${dup} já existentes, ${pulados} sem contagem.`)) return setMsg(out, 'Importação cancelada.', 'warn');
    setMsg(out, 'Gravando…', 'info'); await persist(list); const names = list.map(c => c.conferente).filter(Boolean);
    S.config.conferentes = [...new Set([...S.config.conferentes, ...names])]; await DB.saveConfig(S.config);
    const orf = list.filter(c => !byCA.get(c.cod + '|' + c.armazem)), orfArms = [...new Set(orf.map(c => c.armazem))].sort();
    renderAll(true); setMsg(out, `✔ ${nf0.format(list.length)} contagens importadas e congeladas. Puladas: ${semArm} sem armazém, ${dup} duplicadas.` + (orf.length ? ` ⚠ ${orf.length} linhas são de armazém sem saldo na base (${orfArms.join(', ')}): inclua esse armazém no Escopo e importe o saldo para calcular valores e curva ABC.` : ''), orf.length ? 'warn' : 'ok');
  } catch (e) { console.error(e); setMsg(out, '✖ ' + (e.message || e), 'bad'); }
}

function exportXlsx(kind = 'list') {
  const rows = filteredList(kind).map(c => ({
    'CODIGO': c.cod, 'DESCRIÇÃO': c.descricao, 'DATA DA CONTAGEM': fmtDate(c.data), 'CONFERENTE': c.conferente, 'FILIAL': c.filial, 'ARMAZÉM': c.armazem,
    '1° CONTAGEM': c.c1, '2° CONTAGEM': c.c2, '3° CONTAGEM': c.c3, 'QUANTIDADE CONSIDERADA': considered(c), 'QUANTIDADE SISTEMA': c.saldo_snap, 'DIFERENÇA': diffOf(c),
    'STATUS SALDO': statusOf(c), 'SITUAÇÃO': c.status === 'CONFERIDA' ? 'CONFERIDA' : 'EM CONFERÊNCIA', 'JUSTIFICATIVA': c.justificativa, 'ENCERRADA': isEnc(c) ? 'SIM' : 'NÃO', 'ENCERRADA EM': c.encerrada_em ? fmtDay(c.encerrada_em) : '', 'VALOR UNITÁRIO': custoOf(c), 'VALOR DA DIFERENÇA': round((diffOf(c) || 0) * custoOf(c), 2), 'RODADA': c.rodada
  }));
  const ws = XLSX.utils.json_to_sheet(rows), wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, kind === 'hist' ? 'HISTORICO' : 'CONTAGENS');
  XLSX.writeFile(wb, `${kind === 'hist' ? 'Historico' : 'Contagens'}_Inventario_Rotativo_${todayISO()}.xlsx`);
}


/* ---------- BACKUP / RESTAURAR ---------- */
const dayISO = iso => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const SALDO_FIELDS = ['key', 'filial', 'cod', 'descricao', 'armazem', 'arm_desc', 'tipo', 'grupo', 'qtd', 'valor', 'custo'];
function updateBackupUI() {
  const lb = lsGet('inv_last_backup', null);
  $('#bkLast').textContent = lb ? `Último backup neste computador: ${fmtDT(lb.at)} (${nf0.format(lb.contagens)} contagens)` : 'Nenhum backup feito neste computador ainda.';
  let later = false; try { later = sessionStorage.getItem('inv_bk_later') === '1'; } catch { }
  const need = S.contagens.length > 0 && (!lb || dayISO(lb.at) !== todayISO()) && !later;
  $('#bkBanner').classList.toggle('hidden', !need);
  $('#bkText').textContent = lb ? `💾 Seu último backup foi em ${fmtDT(lb.at)}. Faça o backup de hoje para não perder dados.` : '💾 Você ainda não fez nenhum backup. Baixe agora para garantir seus dados.';
}
async function downloadBackup() {
  try {
    const d = await DB.load();
    const b = { app: 'inventario-rotativo', versao: 1, gerado_em: new Date().toISOString(), gerado_por: S.user || 'modo local', saldo: d.saldo, contagens: d.contagens, config: d.config || S.config };
    const blob = new Blob([JSON.stringify(b)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `Backup_Inventario_Rotativo_${todayISO()}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    lsSet('inv_last_backup', { at: b.gerado_em, contagens: b.contagens.length }); updateBackupUI();
    toast(`Backup baixado: ${nf0.format(b.contagens.length)} contagens e ${nf0.format(b.saldo.length)} itens de saldo`);
  } catch (e) { alert('Não consegui gerar o backup: ' + (e.message || e)); }
}
async function restoreBackup(file) {
  const out = $('#bkMsg'); setMsg(out, 'Lendo backup…', 'info');
  try {
    const b = JSON.parse(await file.text());
    if (b.app !== 'inventario-rotativo' || !Array.isArray(b.contagens)) throw new Error('Arquivo inválido: não é um backup do Inventário Rotativo.');
    const cs = b.contagens.map(c => ({ ...c, id: c.id || uuid() })), have = new Set(S.contagens.map(c => c.id)), novas = cs.filter(c => !have.has(c.id)).length;
    const sal = Array.isArray(b.saldo) ? b.saldo : [];
    if (!confirm(`Restaurar o backup de ${fmtDT(b.gerado_em)}?\n\n• ${nf0.format(cs.length)} contagens (${nf0.format(novas)} novas; ${nf0.format(cs.length - novas)} já existem e serão atualizadas com a versão do backup)\n• ${nf0.format(sal.length)} itens de saldo\n\nContagens que existem hoje e não estão no backup NÃO são apagadas.`)) return setMsg(out, 'Restauração cancelada.', 'warn');
    setMsg(out, 'Restaurando…', 'info');
    await DB.saveContagens(cs);
    let saldoOk = false;
    if (sal.length && confirm(`Restaurar também o saldo do Protheus do backup (${nf0.format(sal.length)} itens)?\n\nIsso SUBSTITUI o saldo atual. (Cancelar mantém o saldo atual.)`)) { await DB.replaceSaldo(sal.map(r => Object.fromEntries(SALDO_FIELDS.map(k => [k, r[k] ?? (k === 'qtd' || k === 'valor' || k === 'custo' ? 0 : '')])))); saldoOk = true; }
    const bc = b.config || {}; S.config = { ...S.config, ...bc, conferentes: [...new Set([...(S.config.conferentes || []), ...(bc.conferentes || [])])] };
    await DB.saveConfig(S.config); await loadAll();
    setMsg(out, `✔ Backup restaurado: ${nf0.format(cs.length)} contagens${saldoOk ? ' e o saldo do Protheus' : ''}.`, 'ok');
  } catch (e) { console.error(e); setMsg(out, '✖ ' + (e.message || e), 'bad'); }
}

/* ---------- configurações ---------- */
function openSettings() {
  $('#cFiliais').value = S.config.filiais.join(', '); $('#cArms').value = S.config.armazens.join(', '); $('#cConf').value = S.config.conferentes.join('\n');
  ['#impSaldoMsg', '#impHistMsg'].forEach(s => $(s).classList.add('hidden')); $('#fileSaldo').value = ''; $('#fileHist').value = ''; $('#fileBackup').value = ''; $('#bkMsg').classList.add('hidden'); updateBackupUI();
  $('#dlgSet').showModal();
}
async function saveSettings() {
  S.config = { ...S.config, filiais: csvList($('#cFiliais').value), armazens: csvList($('#cArms').value), conferentes: [...new Set($('#cConf').value.split('\n').map(x => x.trim().toUpperCase()).filter(Boolean))] };
  try { await DB.saveConfig(S.config); $('#dlgSet').close(); renderAll(true); toast('Configurações salvas'); } catch (e) { alert(e.message || e); }
}

/* ---------- navegação ---------- */
function switchTab(t) {
  $$('.tab').forEach(b => { const on = b.dataset.tab === t; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'view-' + t));
  history.replaceState(null, '', '#' + t);
  if (t === 'add') { if (!$('#aData').value) $('#aData').value = todayISO(); renderRecent(); updateItemBox(); setMode(lsGet('inv_mode', 'one')); }
  if (t === 'dash') renderDash();
  if (t === 'list') renderList('list');
  if (t === 'hist') renderList('hist');
}

/* ---------- inicialização ---------- */
function bind() {
  $$('.tab').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
  $('#btnSettings').onclick = openSettings;
  $('#dlgSet').addEventListener('click', e => { if (e.target.closest('[data-close]')) $('#dlgSet').close(); });
  $('#btnSaveSet').onclick = saveSettings;
  $('#btnBackup').onclick = downloadBackup; $('#bkNow').onclick = downloadBackup;
  $('#bkLater').onclick = () => { try { sessionStorage.setItem('inv_bk_later', '1'); } catch { } updateBackupUI(); };
  $('#fileBackup').onchange = e => e.target.files[0] && restoreBackup(e.target.files[0]);
  $('#fileSaldo').onchange = e => e.target.files[0] && importSaldo(e.target.files[0]);
  $('#fileHist').onchange = e => e.target.files[0] && importHist(e.target.files[0]);
  $('#btnWipe').onclick = async () => {
    if (prompt('Isso apaga TODAS as contagens (o saldo permanece).\nDigite APAGAR para confirmar:') !== 'APAGAR') return;
    try { await DB.wipeContagens(); S.contagens = []; S.latest = new Map(); renderAll(true); toast('Contagens apagadas'); } catch (e) { alert(e.message || e); }
  };
  $('#dPeriodo').onchange = e => { e.target.dataset.touched = 1; renderDash(); }; $('#dArm').onchange = renderDash;
  $('#dashBody').addEventListener('click', e => {
    const t = e.target.closest('[data-top]'); if (t) { topMode = t.dataset.top; return renderDash(); }
    if (e.target.closest('#btnWarnSet')) return openSettings();
    const k = e.target.closest('[data-kpi]'); if (k && !e.target.closest('[data-recount]')) return openDrill(k.dataset.kpi);
    const r = e.target.closest('[data-recount]'); if (r) goAdd(r.dataset.recount);
  });
  ['fBusca', 'fArm', 'fConf', 'fStatus', 'fSit', 'fMes'].forEach(id => $('#' + id).addEventListener('input', () => { S.listLimit = 200; renderList(); }));
  ['hBusca', 'hArm', 'hConf', 'hStatus', 'hMes'].forEach(id => $('#' + id).addEventListener('input', () => { S.histLimit = 200; renderList('hist'); }));
  $('#btnMore').onclick = () => { S.listLimit += 300; renderList('list'); };
  $('#hMore').onclick = () => { S.histLimit += 300; renderList('hist'); };
  $('#btnExport').onclick = () => exportXlsx('list'); $('#hExport').onclick = () => exportXlsx('hist');
  for (const id of ['#tbody', '#hBody']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) listAction(b.dataset.act, b.dataset.id); });
  $('#tbody').addEventListener('change', e => {
    const cb = e.target.closest('[data-sel]'); if (!cb) return;
    cb.checked ? SEL.add(cb.dataset.sel) : SEL.delete(cb.dataset.sel); cb.closest('tr').classList.toggle('sel', cb.checked); updateSelUI();
  });
  $('#selAll').addEventListener('change', e => { LIST_ROWS.forEach(id => e.target.checked ? SEL.add(id) : SEL.delete(id)); renderList('list'); });
  $('#btnFinishSel').onclick = finishSelected;
  // lançar
  const bu = $('#aBusca');
  bu.addEventListener('input', () => { A.cod = null; A.rows = []; fillArmOptions(); $('#aArm').innerHTML = '<option value="">—</option>'; updateItemBox(); showSug(); });
  bu.addEventListener('focus', () => { if (bu.value && !A.cod) showSug(); });
  bu.addEventListener('keydown', e => {
    const ul = $('#aSug'), items = $$('li[data-cod]', ul);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!items.length) return; e.preventDefault(); A.hl = (A.hl + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((li, i) => li.classList.toggle('hl', i === A.hl)); }
    else if (e.key === 'Enter') { if (!ul.classList.contains('hidden') && items.length) { e.preventDefault(); pickCod(items[Math.max(0, A.hl)].dataset.cod); } else if (!A.cod) e.preventDefault(); }
    else if (e.key === 'Escape') ul.classList.add('hidden');
  });
  $('#aSug').addEventListener('mousedown', e => { const li = e.target.closest('li[data-cod]'); if (li) { e.preventDefault(); pickCod(li.dataset.cod); } });
  document.addEventListener('click', e => { if (!e.target.closest('.acwrap')) $('#aSug').classList.add('hidden'); });
  $('#aArm').onchange = () => { updateItemBox(); if ($('#aArm').value) $('#aQtd').focus(); };
  $('#aCega').onchange = () => { const k = $('#aArm').value; fillArmOptions(k); updateItemBox(); };
  $('#addForm').onsubmit = submitAdd;
  $$('.modes button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  bLoad(); bindBatch();
}

async function start() {
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  const chip = $('#modeChip'); chip.textContent = ONLINE ? '● Online · compartilhado' : 'Modo local · dados só neste navegador'; chip.classList.toggle('on', ONLINE);
  if (S.user && ONLINE) { $('#userBox').classList.remove('hidden'); $('#userEmail').textContent = S.user; }
  $('#aData').value = todayISO();
  try { await loadAll(); } catch (e) { console.error(e); alert('Não consegui carregar os dados: ' + (e.message || e) + '\nConfira se o supabase-setup.sql foi executado.'); }
  const t = (location.hash || '#dash').slice(1); switchTab(['dash', 'list', 'hist', 'add'].includes(t) ? t : 'dash');
  if (ONLINE) {
    let deb; sb.channel('rt-contagens').on('postgres_changes', { event: '*', schema: 'public', table: 'contagens' }, () => { clearTimeout(deb); deb = setTimeout(reloadContagens, 600); }).subscribe();
  }
}

async function boot() {
  buildEditDialog(); buildDrillDialog(); bind();
  if (!ONLINE) return start();
  sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
  const showLogin = () => { $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); };
  $('#loginForm').onsubmit = async e => {
    e.preventDefault(); $('#loginErr').textContent = '';
    const { data, error } = await sb.auth.signInWithPassword({ email: $('#loginEmail').value.trim(), password: $('#loginPass').value });
    if (error) { const m = String(error.message || ''); return $('#loginErr').textContent =
        /invalid login/i.test(m) ? 'E-mail ou senha inválidos — ou o usuário ainda não foi criado em Authentication → Users no Supabase.'
        : /not confirmed/i.test(m) ? 'Usuário não confirmado: no Supabase, abra o usuário e confirme o e-mail (ou recrie marcando Auto Confirm).'
        : /api key|apikey|jwt/i.test(m) ? 'Chave do Supabase inválida no config.js: ' + m
        : 'Erro: ' + m; }
    S.user = data.user.email; start();
  };
  $('#logout').onclick = async e => { e.preventDefault(); await sb.auth.signOut(); location.reload(); };
  const { data } = await sb.auth.getSession();
  if (data.session) { S.user = data.session.user.email; start(); } else showLogin();
}
boot();
})();
