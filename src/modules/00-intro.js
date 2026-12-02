/* FUORI — client. Nessuna dipendenza esterna.
   Il codice vive qui, nei moduli di src/modules: build.sh li unisce in src/app.js
   (che è un file generato) e poi lo minifica. Le modifiche si fanno nei moduli. */
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const VERSION = "678";
// se arrivi da un link d'invito, il codice resta con te fino all'iscrizione
const inviteFromUrl = (new URLSearchParams(location.search).get("invite") || "").trim();
const LOCALES = { it: "it-IT", en: "en-GB", es: "es-ES", pt: "pt-BR" };
const K = { person: "fuori.person", saved: "fuori.saved", onb: "fuori.onb", consent: "fuori.consent", lang: "fuori.lang", device: "fuori.device", taste: "fuori.taste", seen: "fuori.seen", evitati: "fuori.evitati" };

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let person = load(K.person, null);
let savedIds = load(K.saved, []);
// gusti: quello che apri, salvi e a cui ti iscrivi pesa. Più usi l'app, più si affina.
let taste = load(K.taste, { c: {}, a: {}, n: 0 });
let seenIds = load(K.seen, {});
let onlyForYou = false;
const favCache = {};
let lang = localStorage.getItem(K.lang) || guessLang();
let L = {};
let events = [];
let cursor = null;
let cat = "";
let q = "";
let ideaPick = "";
let loading = false;
let taxonomy = null;
let active = null;
let chatTimer = null;
let chatLast = 0;
let onb = load(K.onb, { goals: [], meet: [], outings: [], interests: [], categories: [], step: 0 });
let deferredPrompt = null;

// com'è il telefono e la rete: su quelli modesti si carica meno roba
const RETE = (() => { try { return navigator.connection || {}; } catch { return {}; } })();
const TELEFONO_LENTO =
  Boolean(RETE.saveData) ||
  /(^|-)2g$|^3g$/.test(String(RETE.effectiveType || "")) ||
  (Number(navigator.deviceMemory) || 4) <= 2;

const device = (() => {
  let d = localStorage.getItem(K.device);
  if (!d) { d = crypto.randomUUID(); localStorage.setItem(K.device, d); }
  return d;
})();

function guessLang() {
  const l = (navigator.language || "it").slice(0, 2).toLowerCase();
  return ["it", "en", "es", "pt"].includes(l) ? l : "en";
}

