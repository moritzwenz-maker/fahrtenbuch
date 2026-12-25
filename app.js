'use strict';
const $ = s => document.querySelector(s);
const el = (tag, eig = {}, ...kinder) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(eig)) k in e ? e[k] = v : e.setAttribute(k, v); e.append(...kinder.filter(x => x != null)); return e; };
const lade = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const merke = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const fmt = (n, s = 1) => n.toLocaleString('de-DE', { maximumFractionDigits: s });
const rund = n => Math.round(n * 100) / 100, summe = (a, f) => a.reduce((s, x) => s + f(x), 0);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const tag = (s, o) => new Date(s + 'T12:00').toLocaleDateString('de-DE', o);
const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const TYP = { CU: 'Cube Trekking', 'CU MTB': 'Cube Reaction', BU: 'Bulls', GH: 'Ghost', VIL: 'Villiger', HER: 'Herkelmann', 'div/GH': 'Ghost und andere', andere: 'Andere Räder' };

let zugang = lade('zugang'), stand = lade('stand'), warte = lade('warte', []);
let inArbeit = null, jahr = null, laeuft = false, problem = null;

/* Zugang: kommt aus dem persönlichen Link, #u=<Adresse>&k=<Schlüssel> */
function ausLink(text) {
  const p = new URLSearchParams(text.slice(text.indexOf('#') + 1)), u = p.get('u'), k = p.get('k');
  const lokal = ['localhost', '127.0.0.1'].includes(location.hostname);
  return k && u && (/^https:\/\/script\.google\.com\/[\w./-]+\/exec$/.test(u) || lokal && u === '/api') ? { u, k } : null;
}

/* Stand vom Server plus alles, was noch wartet */
function fahrten() {
  const m = new Map((stand?.fahrten ?? []).map(f => [f.id, f]));
  for (const o of warte) o.op === 'loeschen' ? m.delete(o.id) : m.set(o.fahrt.id, o.fahrt);
  return [...m.values()].sort((a, b) => b.datum.localeCompare(a.datum));
}
const rad = n => stand.raeder.find(r => r.name === n);
const hmVon = f => f.hm ?? f.km * (rad(f.rad)?.hmJeKm ?? 0);
const tachoStand = (r, ohne) => rund(r.tacho + summe(fahrten().filter(f => f.rad === r.name && f.id !== ohne), f => f.km));

function auftrag(o) { warte.push({ nr: crypto.randomUUID(), ...o }); merke('warte', warte); zeichne(); abgleich(); }

async function abgleich() {
  if (!zugang || laeuft) return;
  laeuft = true;
  const paket = warte.slice(0, 200);
  let nochmal = false;
  try {
    const r = await fetch(zugang.u, { method: 'POST', body: JSON.stringify({ k: zugang.k, ops: paket }), signal: AbortSignal.timeout(40000) });
    const a = await r.json();
    if (a.fehler) problem = a.fehler === 'zugang' ? 'Dein Link gilt nicht mehr. Du brauchst einen neuen.' : 'Die Tabelle meldet einen Fehler: ' + (a.text ?? a.fehler);
    else {
      problem = null; stand = a; merke('stand', a);
      const weg = new Set(paket.map(o => o.nr)); warte = warte.filter(o => !weg.has(o.nr)); merke('warte', warte);
      if (a.abgelehnt.length) melde(`Nicht gespeichert: ${a.abgelehnt.map(x => x.grund).join(', ')}. Bitte noch einmal eintragen.`);
      nochmal = warte.length > 0;
    }
  } catch { problem = navigator.onLine ? 'Die Tabelle ist gerade nicht erreichbar.' : 'Kein Netz.'; }
  laeuft = false; zeichne();
  if (nochmal) abgleich();
}

/* Eintragen */
const form = $('#form'), START = () => stand.start, heute = () => { const h = iso(new Date()); return h < START() ? START() : h; };
const gewaehlt = () => rad(form.elements.rad?.value);
const istTacho = () => gewaehlt()?.tacho != null && form.elements.art.value === 'tacho';
function zahl(t) { // 42,5 · 1.234 · 1.234,5 · 42.5
  t = t.trim().replace(/\s/g, '');
  if (t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
function radwahl() {
  const wahl = form.elements.rad?.value || inArbeit?.rad || lade('rad') || '';
  $('#raeder').replaceChildren(...stand.raeder.filter(r => r.zeigen || r.name === inArbeit?.rad).map(r =>
    el('label', {}, el('input', { type: 'radio', name: 'rad', value: r.name, checked: r.name === wahl }), el('b', {}, r.name), r.info ? el('small', {}, r.info) : null)));
  if (!form.elements.rad.value) $('#raeder input').checked = true;
  hinweise();
}
function hinweise() {
  const r = gewaehlt(); if (!r) return;
  $('#art').hidden = r.tacho == null;
  const t = istTacho(), h = $('#km-h');
  $('#km-l').textContent = t ? 'Tachostand' : 'Kilometer';
  h.hidden = !t;
  if (t) { const alt = tachoStand(r, inArbeit?.id), n = zahl($('#km').value); h.textContent = n > alt ? `${fmt(rund(n - alt))} km seit dem letzten Stand` : `Letzter Stand: ${fmt(alt)} km`; }
  $('#hm-h').hidden = !r.hmJeKm; $('#hm-h').textContent = `Leer lassen, dann rechnet die App mit ${fmt(r.hmJeKm)} Hm pro km.`;
}
function fehler(id, text) { const p = $(id); p.hidden = !text; p.textContent = text || ''; return text ? 1 : 0; }
const keineFehler = () => ['#km-f', '#hm-f', '#da-f'].forEach(i => fehler(i));

function lies() {
  const r = gewaehlt(), roh = zahl($('#km').value), alt = istTacho() ? tachoStand(r, inArbeit?.id) : 0, km = rund(roh - alt);
  const hmText = $('#hm').value.trim(), hm = hmText ? Math.round(zahl(hmText)) : null, d = $('#datum').value;
  const n = fehler('#km-f', isNaN(roh) ? (istTacho() ? 'Trag den Tachostand ein.' : 'Trag die Kilometer ein, zum Beispiel 42,5.') : km <= 0 ? (istTacho() ? `Der Tachostand muss über ${fmt(alt)} km liegen.` : 'Es müssen mehr als 0 km sein.') : km > 1000 ? 'Das sind mehr als 1.000 km. Bitte prüfen.' : '')
    + fehler('#hm-f', hm !== null && !(hm <= 20000) ? 'Höhenmeter bitte als ganze Zahl, höchstens 20.000.' : '')
    + fehler('#da-f', !d || d < START() || d > heute() ? d && d < START() ? `Die App zählt Fahrten ab dem ${tag(START(), {})}. Frühere Fahrten trägst du direkt in der Tabelle ein.` : heute() === START() ? `Bis zum Start geht nur der ${tag(START(), {})}.` : d ? 'Der Tag liegt in der Zukunft.' : 'Wähl ein Datum.' : '');
  if (n) { $(['#km', '#hm', '#datum'].find((_, i) => !$(['#km-f', '#hm-f', '#da-f'][i]).hidden)).focus(); return null; }
  return { id: inArbeit?.id ?? crypto.randomUUID().slice(0, 18), datum: d, rad: r.name, km, hm, tour: $('#tour').value.trim() };
}
function leere() {
  inArbeit = null; keineFehler(); for (const i of ['km', 'hm', 'tour']) $('#' + i).value = '';
  $('#datum').value = heute(); $('#t-eintragen').textContent = 'Neue Fahrt'; $('#speichern').textContent = 'Fahrt speichern'; $('#bearbeiten').hidden = true; radwahl();
}
function bearbeite(f) {
  leere(); inArbeit = f; form.elements.rad.value = ''; $('#raeder').replaceChildren(); radwahl();
  [...form.querySelectorAll('[name=rad]')].forEach(i => i.checked = i.value === f.rad);
  form.elements.art.value = 'strecke'; $('#km').value = fmt(f.km, 2); $('#hm').value = f.hm ?? ''; $('#datum').value = f.datum; $('#tour').value = f.tour;
  $('#t-eintragen').textContent = 'Fahrt bearbeiten'; $('#speichern').textContent = 'Änderung speichern'; $('#bearbeiten').hidden = false;
  $('#meldung').replaceChildren(); hinweise(); zeige('eintragen');
}
function melde(text, zurueck) {
  $('#meldung').replaceChildren(el('div', {}, el('span', {}, text), zurueck ? el('button', { type: 'button', className: 'text', onclick() { $('#meldung').replaceChildren(); zurueck(); } }, 'Rückgängig') : null));
}
form.addEventListener('input', e => { hinweise(); if (e.target.id === 'km' || e.target.name === 'art') fehler('#km-f'); if (e.target.id === 'hm') fehler('#hm-f'); if (e.target.id === 'datum') fehler('#da-f'); });
form.addEventListener('submit', e => {
  e.preventDefault(); const f = lies(); if (!f) return;
  const vorher = inArbeit; merke('rad', f.rad); auftrag({ op: 'speichern', fahrt: f }); leere(); document.activeElement?.blur();
  melde(`${f.rad}, ${fmt(f.km, 2)} km ${vorher ? 'geändert' : 'gespeichert'}`, () => auftrag(vorher ? { op: 'speichern', fahrt: vorher } : { op: 'loeschen', id: f.id })); scrollTo(0, 0);
});
$('#abbrechen').onclick = () => { leere(); zeige('fahrten'); };
$('#loeschen').onclick = () => { const f = inArbeit; auftrag({ op: 'loeschen', id: f.id }); leere(); melde(`${f.rad}, ${fmt(f.km, 2)} km gelöscht`, () => auftrag({ op: 'speichern', fahrt: f })); scrollTo(0, 0); };

/* Übersicht */
function jahre() {
  const m = new Map(stand.frueher.map(j => [j.jahr, { jahr: j.jahr, raeder: j.raeder.map(r => ({ name: TYP[r.typ] ?? r.typ, km: r.km, hm: r.hm })), monate: j.monate }]));
  const bis = Math.max(Number(heute().slice(0, 4)), Number(START().slice(0, 4)));
  for (let y = Number(START().slice(0, 4)); y <= bis; y++) {
    const fs = fahrten().filter(f => f.datum.startsWith(y)), r = new Map(), monate = Array(12).fill(0);
    for (const f of fs) { const x = r.get(f.rad) ?? { name: f.rad, km: 0, hm: 0 }; x.km += f.km; x.hm += hmVon(f); r.set(f.rad, x); monate[Number(f.datum.slice(5, 7)) - 1] += hmVon(f); }
    m.set(y, { jahr: y, raeder: [...r.values()], monate, anzahl: fs.length });
  }
  return [...m.values()].map(j => ({ ...j, km: summe(j.raeder, r => r.km), hm: summe(j.raeder, r => r.hm) })).sort((a, b) => a.jahr - b.jahr);
}
function uebersicht() {
  const alle = jahre(); jahr ??= alle.findLast(j => j.km > 0)?.jahr ?? alle.at(-1).jahr;
  const i = alle.findIndex(j => j.jahr === jahr), j = alle[i], v = alle[i - 1];
  $('#zurueck').disabled = i === 0; $('#vor').disabled = i === alle.length - 1;
  $('#zurueck').onclick = () => { jahr = alle[i - 1].jahr; uebersicht(); }; $('#vor').onclick = () => { jahr = alle[i + 1].jahr; uebersicht(); };
  $('#w-jahr').textContent = j.jahr; $('#w-km').textContent = fmt(j.km, 0) + ' km';
  $('#w-text').textContent = `${fmt(j.hm, 0)} Höhenmeter` + (j.anzahl != null ? `, ${j.anzahl} ${j.anzahl === 1 ? 'Fahrt' : 'Fahrten'}` : '') + (v ? `. Im ganzen Jahr ${v.jahr}: ${fmt(v.km, 0)} km` : '');
  const rs = [...j.raeder].sort((a, b) => b.km - a.km), max = rs[0]?.km;
  $('#d-raeder').replaceChildren(...(rs.length ? rs.map(r => { const b = el('i'); b.style.width = r.km / max * 100 + '%'; return el('div', { className: 'balken' }, el('span', {}, r.name), el('b', {}, fmt(r.km, 0) + ' km'), b); }) : [el('p', { className: 'leer' }, `Für ${j.jahr} gibt es noch keine Fahrten.`)]));
  berge(j, v);
  const mk = Math.max(...alle.map(x => x.km));
  $('#d-jahre').replaceChildren(el('div', { className: 'saeulen' }, ...alle.map(x => { const b = el('i'); b.style.height = x.km / mk * 8 + 'rem';
    const k = el('button', { type: 'button', onclick() { jahr = x.jahr; uebersicht(); } }, el('span', {}, fmt(x.km, 0)), b, el('span', {}, String(x.jahr))); k.setAttribute('aria-pressed', x.jahr === jahr); k.setAttribute('aria-label', `${x.jahr}: ${fmt(x.km, 0)} Kilometer`); return k; })));
  $('.saeulen').scrollLeft = 9999; // neueste Jahre zuerst sichtbar
  const zeile = (t, ...z) => el('tr', {}, ...z.map((x, n) => el(n ? t : 'th', { scope: t === 'th' ? 'col' : n ? '' : 'row' }, x)));
  $('#d-tab').replaceChildren(el('table', {}, zeile('th', 'Jahr', 'km', 'Hm'), ...[...alle].reverse().map(x => zeile('td', String(x.jahr), fmt(x.km), fmt(x.hm, 0)))),
    ...(j.monate ? [el('table', {}, zeile('th', 'Hm je Monat', String(j.jahr), ...(v?.monate ? [String(v.jahr)] : [])), ...MON.map((m, n) => zeile('td', m, fmt(j.monate[n], 0), ...(v?.monate ? [fmt(v.monate[n], 0)] : []))))] : []));
}
/* Höhenmeter als Bergkette: ein Gipfel je Monat, dahinter das Vorjahr */
function berge(j, v) {
  const ziel = $('#d-hm'), text = $('#hm-text'), leg = $('#hm-leg'), vor = v?.monate;
  text.textContent = leg.textContent = ''; ziel.replaceChildren();
  if (!j.monate) { text.textContent = `Für ${j.jahr} stehen in der Tabelle keine Monatswerte.`; return; }
  const B = 340, H = 170, L = 40, R = 338, U = 144, O = 14, NS = 'http://www.w3.org/2000/svg';
  const s = (t, a, x) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (x) e.textContent = x; return e; };
  const max = Math.max(1000, ...j.monate, ...(vor ?? [])), st = [500, 1000, 2000, 5000, 10000, 20000].find(x => max / x <= 3) ?? 50000, X = n => L + (n + .5) * (R - L) / 12, Y = h => U - h / max * (U - O);
  // Im laufenden Jahr endet der Kamm im aktuellen Monat
  const h = heute(), ende = j.jahr === Number(h.slice(0, 4)) ? Number(h.slice(5, 7)) : 12, pfad = (m, n = 12) => m.slice(0, n).map((x, i) => `${X(i)},${Y(x)}`).join('L');
  const svg = s('svg', { viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': `Höhenmeter pro Monat ${j.jahr}` + (vor ? ` und ${v.jahr}` : '') + '. Die Werte stehen in der Tabelle unten.' });
  for (let y = 0; y <= max; y += st) svg.append(s('path', { d: `M${L} ${Y(y)}H${R}`, stroke: 'var(--linie)', 'stroke-width': 1 }), ...(y ? [s('text', { x: L - 5, y: Y(y) + 4, 'text-anchor': 'end' }, fmt(y, 0))] : []));
  if (vor) svg.append(s('path', { d: `M${X(0)},${U}L${pfad(vor)}L${X(11)},${U}Z`, fill: 'var(--vorjahr)', 'fill-opacity': .14, stroke: 'none' }), s('path', { d: 'M' + pfad(vor), stroke: 'var(--vorjahr)' }));
  svg.append(s('path', { d: `M${X(0)},${U}L${pfad(j.monate, ende)}L${X(ende - 1)},${U}Z`, fill: 'var(--gruen)', 'fill-opacity': .2, stroke: 'none' }), s('path', { d: 'M' + pfad(j.monate, ende), stroke: 'var(--gruen)', 'stroke-width': 2.5 }));
  MON.forEach((m, n) => svg.append(s('text', { x: X(n), y: 162, 'text-anchor': 'middle' }, m[0])));
  const strich = s('path', { stroke: 'var(--leise)', 'stroke-width': 1 }), punkt = s('circle', { r: 5, fill: 'var(--gruen)', stroke: 'var(--flaeche)' }); svg.append(strich, punkt);
  const zeig = n => { strich.setAttribute('d', `M${X(n)} ${O}V${U}`); punkt.setAttribute('cx', X(n)); punkt.setAttribute('cy', Y(j.monate[n])); punkt.setAttribute('visibility', n < ende ? 'visible' : 'hidden');
    text.textContent = `${MON[n]}: ${n < ende ? fmt(j.monate[n], 0) + ' Hm' : 'noch offen'}` + (vor ? `, ${v.jahr} waren es ${fmt(vor[n], 0)}` : ''); };
  const bewegt = e => { const b = svg.getBoundingClientRect(); zeig(Math.max(0, Math.min(11, Math.floor(((e.clientX - b.left) / b.width * B - L) / (R - L) * 12)))); };
  svg.onpointermove = svg.onpointerdown = bewegt; ziel.append(svg); zeig(j.monate.slice(0, ende).reduce((a, x, n, m) => x > m[a] ? n : a, 0));
  const key = (f, t) => { const i = el('i'); i.style.background = `var(--${f})`; return el('span', {}, i, t); };
  leg.append(key('gruen', String(j.jahr)), ...(vor ? [key('vorjahr', String(v.jahr))] : []));
  if ((v?.jahr ?? j.jahr) < Number(START().slice(0, 4))) leg.append(el('small', {}, `Bis ${Number(START().slice(0, 4)) - 1} nur Räder mit Monatswerten.`));
}

/* Fahrten */
function liste() {
  const gr = new Map(); for (const f of fahrten()) { const k = f.datum.slice(0, 7); gr.set(k, [...(gr.get(k) ?? []), f]); }
  $('#liste').replaceChildren(...(gr.size ? [...gr].flatMap(([k, fs]) => [
    el('h2', {}, tag(k + '-01', { month: 'long', year: 'numeric' }), el('span', {}, fmt(summe(fs, f => f.km)) + ' km')),
    el('div', { className: 'karte' }, ...fs.map(f => el('button', { type: 'button', onclick: () => bearbeite(f) }, el('time', { dateTime: f.datum }, tag(f.datum, { weekday: 'short', day: 'numeric' })),
      el('span', {}, el('b', {}, f.rad), f.tour ? el('small', {}, f.tour) : null), el('span', {}, el('b', {}, fmt(f.km, 2) + ' km'), hmVon(f) ? el('small', {}, (f.hm == null ? 'ca. ' : '') + fmt(hmVon(f), 0) + ' Hm') : null))))])
    : [el('p', { className: 'leer' }, 'Hier stehen deine Fahrten, sobald du die erste eingetragen hast.', el('button', { className: 'text', onclick: () => zeige('eintragen') }, 'Fahrt eintragen'))]));
}

function zeige(t) {
  $('#app').dataset.t = t; document.querySelectorAll('#tabs a').forEach(a => a.dataset.t === t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); scrollTo(0, 0);
}
document.querySelectorAll('#tabs a').forEach(a => a.onclick = e => { e.preventDefault(); if (inArbeit) leere(); zeige(a.dataset.t); });

function zeichne() {
  $('#start').hidden = !!zugang; const n = $('#netz');
  $('#app').hidden = !zugang; $('#tabs').hidden = !zugang || !stand; if (!zugang) return;
  document.querySelectorAll('#app>section').forEach(s => s.hidden = !stand);
  const w = warte.length ? ` ${warte.length === 1 ? 'Eine Änderung ist' : warte.length + ' Änderungen sind'} auf dem Handy gesichert und ${warte.length === 1 ? 'wird' : 'werden'} später übertragen.` : '';
  n.textContent = problem ? problem + w : stand ? '' : 'Lade deine Tabelle …'; n.hidden = !n.textContent;
  if (!stand) return;
  if (!$('#datum').value) { leere(); zeige($('#app').dataset.t ?? 'eintragen'); } else radwahl();
  uebersicht(); liste();
}
function verbinde(z) { if (z.k !== zugang?.k) { stand = null; localStorage.removeItem('stand'); } zugang = z; merke('zugang', z); zeichne(); abgleich(); }
$('#start-form').onsubmit = e => { e.preventDefault(); const z = ausLink($('#link').value.trim()); fehler('#link-f', z ? '' : 'Das ist nicht der vollständige Link. Kopier ihn noch einmal ganz.'); if (z) verbinde(z); };
addEventListener('online', abgleich);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (stand && !inArbeit && !$('#km').value) $('#datum').value = heute(); abgleich(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); // ohne läuft alles, nur nicht offline
navigator.storage?.persist?.();
const neu = ausLink(location.hash); neu ? verbinde(neu) : (zeichne(), abgleich());
