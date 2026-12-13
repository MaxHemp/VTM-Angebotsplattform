#!/usr/bin/env node
/**
 * Synchronisiert Leistungen, Preise und Detailtexte aus catalog.json
 * (Version 2.0) in eine oder mehrere Konfigurator-Seiten (index.html).
 *
 * Aufruf (aus dem VTM-Repo-Root):
 *   node scripts/sync-catalog.mjs [weitere Repo-/Seitenpfade …]
 *
 * Beispiel für VTM + Insurance Monday:
 *   node scripts/sync-catalog.mjs ../inmo-angebotsplattform
 *
 * Pro Seite wird ersetzt:
 *   1. der JS-Block zwischen CATALOG:BEGIN/END
 *      (Reihenfolge der Gruppen gemäß data-catalog-order am <body>,
 *       bestimmt auch die Reihenfolge in Zusammenfassung/Anfrage)
 *   2. die statisch vorgerenderten Karten in den
 *      <div class="config-grid" data-group="…">-Grids
 *      (jede Gruppe aus data-catalog-order muss ein Grid besitzen)
 *   3. optional: Detailblöcke <div class="leistung-details" data-details="…">
 *      und Grundsätze <div class="principles" data-principles>
 *
 * Alte Preset-Marker (PRESETS:BEGIN) gelten als Fehler: Presets gibt es
 * seit Version 2.0 nicht mehr.
 */

import { readFileSync, writeFileSync, existsSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const catalog = JSON.parse(readFileSync(join(ROOT, "catalog.json"), "utf8"));

const fmt = new Intl.NumberFormat("de-DE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0
});
const nb = (s) => s.replace(/ /g, "&nbsp;");
const esc = (s) =>
  String(s).replace(/&(?!(amp|nbsp|lt|gt|quot);)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* Preisformel: unit × Produkt aller Dimensionen (bzw. × qty) */
export function itemTotal(item, val) {
  if (item.editions) return (item.editions.find(e => e.id === val?.edition) || item.editions[0]).unit;
  if (item.unit === null) return null;
  if (item.dims) {
    return item.dims.reduce((sum, d) => sum * (val && val[d.key] ? val[d.key] : d.default), item.unit);
  }
  return item.unit * (typeof val === "number" ? val : 1);
}

const CHECK_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.5l3.5 3.5 7-8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function stepperHTML(p, dim) {
  const attrs = dim ? ` data-dim="${dim.key}"` : "";
  const label = dim ? `${dim.plural} wählen` : "Menge wählen";
  const initial = dim ? `${dim.default} ${dim.default === 1 ? dim.singular : dim.plural}` : "";
  const l = [];
  l.push(`${p}<div class="stepper"${attrs} aria-label="${label}">`);
  l.push(`${p}  <button type="button" data-step="-1" aria-label="Weniger">−</button>`);
  l.push(`${p}  <output>${initial}</output>`);
  l.push(`${p}  <button type="button" data-step="1" aria-label="Mehr">+</button>`);
  l.push(`${p}</div>`);
  return l.join("\n");
}

function cardHTML(item, indent) {
  const p = " ".repeat(indent);
  const l = [];
  l.push(`${p}<article class="offer-card" data-id="${item.id}">`);
  l.push(`${p}  <div class="offer-top">`);
  l.push(`${p}    <div>`);
  l.push(`${p}      <div class="offer-format-row">`);
  l.push(`${p}        <p class="offer-format">${esc(item.format)}</p>`);
  if (item.badge) l.push(`${p}        <span class="offer-badge">${esc(item.badge)}</span>`);
  l.push(`${p}      </div>`);
  l.push(`${p}      <h4>${esc(item.name)}</h4>`);
  l.push(`${p}    </div>`);
  l.push(`${p}    <button type="button" class="offer-check" role="checkbox" aria-checked="false" aria-label="${esc(item.name)} auswählen">`);
  l.push(`${p}      <span class="box">${CHECK_SVG}</span>`);
  l.push(`${p}    </button>`);
  l.push(`${p}  </div>`);
  l.push(`${p}  <p class="offer-desc">${esc(item.desc)}</p>`);
  if (item.editions) {
    l.push(`${p}  <label class="edition-label" for="edition-${item.id}">Edition wählen</label>`);
    l.push(`${p}  <select id="edition-${item.id}" class="edition-select">${item.editions.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select>`);
  }
  if (item.includes) {
    l.push(`${p}  <ul class="offer-includes">`);
    for (const x of item.includes) l.push(`${p}    <li>${esc(x)}</li>`);
    l.push(`${p}  </ul>`);
  }
  l.push(`${p}  <div class="offer-bottom">`);
  l.push(`${p}    <div class="offer-price">`);
  l.push(`${p}      <strong>${item.unit === null ? "Individuelles Angebot" : nb(fmt.format(item.unit))}</strong><span>${esc(item.unitSuffix)}</span>`);
  if (item.priceMeta) l.push(`${p}      <small class="offer-meta">${esc(item.priceMeta)}</small>`);
  l.push(`${p}    </div>`);
  if (item.dims) {
    l.push(`${p}    <div class="stepper-group">`);
    for (const d of item.dims) l.push(stepperHTML(p + "      ", d));
    l.push(`${p}    </div>`);
  } else if (item.max !== 1 && !item.editions) {
    /* Ein-Dimensions-Stepper: Ausgabe „1 Kampagne(n)“ wird vom JS gesetzt,
       statisch steht die Einheit mit Menge 1 */
    l.push(
      stepperHTML(p + "    ", null).replace("<output></output>", `<output>1 ${esc(item.qtyLabel || "")}</output>`)
    );
  }
  l.push(`${p}  </div>`);
  l.push(`${p}</article>`);
  return l.join("\n");
}

function featuredHTML(item) {
  const primary = false;
  return `<article class="karte angebot ${primary ? "is-hero" : ""} reveal" aria-labelledby="angebot-${item.id}">
    <p class="format">${esc(item.format)}</p>
    <h3 id="angebot-${item.id}">${esc(item.name)}</h3>
    <p class="beschreibung">${esc(item.desc)}</p>
    <div class="preis"><span class="betrag">${item.unit === null ? "Auf Anfrage" : nb(fmt.format(item.unit))}<small>${esc(item.unitSuffix)}</small></span><p class="meta">${esc(item.priceMeta)}</p></div>
    <ul class="chevrons">${item.includes.map(t=>`<li>${esc(t)}</li>`).join("")}</ul>
    <div class="btn-row"><a class="btn ${primary ? "btn-primary" : "btn-secondary"}" href="#konfigurator" data-add="${item.id}">${item.editions ? "Edition auswählen und anfragen" : "In den Konfigurator"}</a>
    ${catalog.details[item.id] ? `<a class="btn detail-link" href="#detail-${item.id}" data-open="detail-${item.id}">Leistungsumfang im Detail</a>` : ""}</div>
  </article>`;
}

/* Same source for overview and configurator. Recurring services always use
   monthly rates; no aggregate contract prices are presented. */
// Short buying paths share the catalogue prices and the same request state.
const highlights = [
  ['spotlight','spotlight','Einfach ausprobieren','Stellen Sie einen konkreten Einsatz Ihrer Lösung vor.','format-article',['Kurzbeitrag bis 300 Wörter','Newsletter und LinkedIn','Grafik für Ihren Vertrieb']],
  ['einzelartikel','einzelartikel','Unsere Empfehlung','Zeigen Sie, wie Ihr Team ein Problem bei Versicherern löst.','example-adesso',['Redaktionelle Aufbereitung','Newsletter und Social Media','Veröffentlichung im VTM']],
  ['themenkampagne','kampagne','In 6–8 Wochen ins Gespräch','Laden Sie Leser Ihrer Fachbeiträge zum Webinar ein.','format-webinar',['Fachbeiträge und Verbreitung','Moderiertes Webinar','Newsletter und LinkedIn']],
  ['themenpartnerschaft','partnerschaft','Dauerhaft sichtbar bleiben','Besetzen Sie ein Thema mit einer eigenen Fachserie.','example-bsi',['Themendossier und Webinare','Quartalsweise kündbar','Redaktionsplan für ein Jahr']]
];
function highlightsHTML(){
  return highlights.map(([id,path,label,benefit,image,points])=>{
    const item=catalog.items.find(i=>i.id===id);
    const title=item.name;
    return `<article class="product ${id==='einzelartikel'?'featured':''}">
      <div class="preview preview-${path}" aria-hidden="true">
        <img src="assets/${image}.webp" alt="" loading="lazy">
${id==='themenpartnerschaft'?'<img src="assets/example-vobapay.webp" alt="" loading="lazy"><img src="assets/example-adesso.webp" alt="" loading="lazy">':''}
${id==='spotlight'?'<div class="phone"><b>VTM</b><small>Insurance Spotlight</small><strong>KI in der Schadenprüfung</strong><i></i><i></i><i></i></div>':''}
      </div>
      <div class="product-info">
        <p class="product-label">${label}</p><h3>${title}</h3>
        <p class="benefit-line">${benefit}</p>
        <ul>${points.map(t=>`<li>${t}</li>`).join('')}</ul>
        <p class="rate">${nb(fmt.format(item.unit))} <small>${item.billing?'pro Monat':'einmalig'}</small></p>
        <div class="product-actions">
          <a class="btn btn-primary" href="#anfrage" data-add="${id}" data-go="anfrage" aria-label="${title} anfragen">Anfragen</a>
          <a href="#finder-results" data-path="${path}" aria-label="Details für ${title}">Details →</a>
        </div>
      </div>
    </article>`;
  }).join('\n');
}

function discoveryHTML(item) {
  const channel = item.group === 'podcast' ? 'Insurance Monday' : item.group === 'experts' ? '25 EXPERTS' : 'VTM';
  const note = [item.unitSuffix,item.priceMeta].filter(Boolean).map(esc).join(" · ");
  const destination = ({'podcast-ads':'format-ads','podcast-episode':'format-episode','quartalssponsoring':'format-sponsoring','strategische-partnerschaft':'strategie'})[item.id] || (item.group === 'extras' ? 'ergaenzungen' : `angebot-${item.id}`);
  return `<article class="discovery-card" data-offer="${item.id}" data-channel="${item.group}">
    <details>
    <summary><span class="catalog-channel">${channel}</span><div class="catalog-title"><h3>${esc(item.name)}</h3><span>${esc(item.format)}</span></div><div class="catalog-price${item.unit === null ? ' is-custom' : ''}"><strong>${item.unit === null ? 'Individuelles Angebot' : nb(fmt.format(item.unit))}</strong><small>${esc(item.unitSuffix)}</small></div><span class="catalog-toggle" aria-hidden="true">+</span></summary>
    <div class="discovery-content">
    <p class="discovery-description">${esc(item.desc)}</p>
    <ul class="catalog-includes">${item.includes.map(i=>`<li>${esc(i)}</li>`).join('')}</ul>
    <p class="customer-input"><strong>Ihr Beitrag</strong> ${esc(item.input)}</p>
    <p class="discovery-unit">${note}</p>
    <div class="product-actions"><a class="btn btn-primary" href="#anfrage" data-go="anfrage" data-add="${item.id}">Direkt anfragen</a>
    <a class="save-item js-only" href="#konfigurator" data-add="${item.id}" aria-label="${esc(item.name)} zur Auswahl hinzufügen">Merken / kombinieren</a></div>
    ${item.id==='einzelartikel' ? '<a class="discovery-details" href="https://www.versicherungstech-magazin.de/was-mussen-versicherer-jetzt-tun-um-beim-altersvorsorgedepot-zu-punkten/" target="_blank" rel="noopener">Beispielartikel lesen</a>' : item.group==='einzel' ? '<a class="discovery-details" href="#anfrage">Fragen zum Ablauf stellen</a>' : `<a class="discovery-details" href="#${destination}">Details zum Format</a>`}
    </div></details>
  </article>`;
}

function detailsHTML(id, indent) {
  const d = catalog.details[id];
  const p = " ".repeat(indent);
  const l = [];
  l.push(`${p}<p class="detail-priceline">${esc(d.priceLine)}</p>`);
  l.push(`${p}<div class="detail-grid">`);
  l.push(`${p}  <dl class="detail-blocks">`);
  for (const b of d.blocks) {
    l.push(`${p}    <div class="detail-block">`);
    l.push(`${p}      <dt>${esc(b.title)}</dt>`);
    l.push(`${p}      <dd>${esc(b.text)}</dd>`);
    l.push(`${p}    </div>`);
  }
  l.push(`${p}  </dl>`);
  l.push(`${p}  <aside class="detail-benefits" aria-label="Nutzen">`);
  for (const b of d.benefits) {
    l.push(`${p}    <div class="benefit">`);
    l.push(`${p}      <p class="benefit-for">${esc(b.for)}</p>`);
    l.push(`${p}      <p>${esc(b.text)}</p>`);
    l.push(`${p}    </div>`);
  }
  l.push(`${p}  </aside>`);
  l.push(`${p}</div>`);
  return l.join("\n");
}

function principlesHTML(indent) {
  const p = " ".repeat(indent);
  const l = [];
  for (const pr of catalog.principles) {
    l.push(`${p}<div class="principle">`);
    l.push(`${p}  <p class="principle-label">${esc(pr.label)}</p>`);
    l.push(`${p}  <h3>${esc(pr.title)}</h3>`);
    l.push(`${p}  <p>${esc(pr.text)}</p>`);
    l.push(`${p}</div>`);
  }
  return l.join("\n");
}

function jsLiteral(value) {
  /* JSON ist gültiges JS – mit Einrückung passend zum Skriptblock */
  return JSON.stringify(value, null, 2).replace(/\n/g, "\n    ");
}

/* Container-Inhalt per <div>-Klammerzählung ersetzen (Karten enthalten
   verschachtelte divs – Regex bis zum ersten </div> würde zu früh enden) */
function replaceContainer(file, source, openTag, newInner, required = true) {
  const start = source.indexOf(openTag);
  if (start < 0) {
    if (required) throw new Error(file + ": Container fehlt: " + openTag);
    return { src: source, done: false };
  }
  let depth = 1;
  const re = /<div\b|<\/div>/g;
  re.lastIndex = start + openTag.length;
  let m;
  while ((m = re.exec(source))) {
    depth += m[0] === "</div>" ? -1 : 1;
    if (depth === 0) break;
  }
  if (depth !== 0) throw new Error(file + ": Container nicht geschlossen: " + openTag);
  return {
    src:
      source.slice(0, start + openTag.length) +
      "\n" + newInner + "\n              " +
      source.slice(m.index),
    done: true
  };
}

function syncFile(file) {
  let src = readFileSync(file, "utf8");

  if (/PRESETS:BEGIN/.test(src) || /id="preset-grid"/.test(src)) {
    throw new Error(file + ": enthält noch Preset-Reste (PRESETS:BEGIN oder preset-grid-ID), Version 2.0 kennt keine Presets");
  }
  if (!/\/\* CATALOG:BEGIN[\s\S]*?CATALOG:END \*\//.test(src)) {
    throw new Error(file + ": CATALOG:BEGIN/END-Marker fehlen");
  }
  const orderMatch = src.match(/data-catalog-order="([^"]+)"/);
  if (!orderMatch) throw new Error(file + ": data-catalog-order-Attribut am <body> fehlt");
  const order = orderMatch[1].split(",").map((s) => s.trim());
  const known = catalog.groups.map((g) => g.id);
  for (const g of order) if (!known.includes(g)) throw new Error(file + ": unbekannte Gruppe in data-catalog-order: " + g);
  for (const g of known) if (!order.includes(g)) throw new Error(file + ": Gruppe fehlt in data-catalog-order: " + g);

  const sorted = [...catalog.items].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  // Ascending configured totals; custom quotes follow the fixed-price offers.
  const initialTotal = item => itemTotal(item, item.dims ? Object.fromEntries(item.dims.map(d=>[d.key,d.default])) : 1);
  const rank = item => item.unit === null ? 2 : item.billing === 'monthly' ? 1 : 0;
  const discovery = [...sorted].sort((a,b)=>rank(a)-rank(b) || (initialTotal(a) ?? Infinity)-(initialTotal(b) ?? Infinity));
  src = replaceContainer(file,src,'<div class="entry-paths" aria-label="Vier Möglichkeiten für die Zusammenarbeit">',highlightsHTML(),false).src;
  src = replaceContainer(file, src, '<div class="discovery-grid" id="finder-results" tabindex="-1" aria-label="Passende Angebote">', discovery.map(discoveryHTML).join('\n'), false).src;

  /* 1. JS-Block */
  src = src.replace(
    /\/\* CATALOG:BEGIN[\s\S]*?CATALOG:END \*\//,
    "/* CATALOG:BEGIN (generiert aus catalog.json – nicht von Hand ändern) */\n    const CATALOG = " +
      jsLiteral(sorted) + ";\n    /* CATALOG:END */"
  );

  /* 2. Karten-Grids */
  for (const group of order) {
    const items = sorted.filter((i) => i.group === group);
    src = replaceContainer(file, src, '<div class="config-grid" data-group="' + group + '">',
      items.map((i) => cardHTML(i, 16)).join("\n")).src;
    src = replaceContainer(file, src, '<div class="leistungen-grid" data-featured="' + group + '">',
      items.map(featuredHTML).join("\n"), false).src;
  }

  /* 3. Detailblöcke + Grundsätze (optional je Seite) */
  let details = 0;
  for (const id of Object.keys(catalog.details)) {
    const r = replaceContainer(file, src, '<div class="leistung-details" data-details="' + id + '">', detailsHTML(id, 16), false);
    src = r.src; if (r.done) details++;
  }
  const pr = replaceContainer(file, src, '<div class="principles" data-principles>', principlesHTML(14), false);
  src = pr.src;

  writeFileSync(file, src);
  console.log("✓", file, "— Reihenfolge:", order.join(" → "), "· Karten:", sorted.length,
    "· Detailblöcke:", details, "· Grundsätze:", pr.done ? "ja" : "nein");
}

/* Nur bei direktem Aufruf synchronisieren (Import für Tests möglich) */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const targets = [join(ROOT, "index.html")];
  for (const arg of process.argv.slice(2)) {
    const p = resolve(arg.endsWith(".html") ? arg : join(arg, "index.html"));
    if (!existsSync(p)) throw new Error("Ziel nicht gefunden: " + p);
    targets.push(p);
  }
  targets.forEach(syncFile);
  console.log("Fertig:", targets.length, "Seite(n) synchronisiert.");
}
