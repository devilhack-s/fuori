/* ---------- voce ---------- */
const LANG_TAG = { it: "it-IT", en: "en-GB", es: "es-ES", pt: "pt-BR" };
let recog = null;
let recording = false;
let mediaRec = null;
let recChunks = [];
let recStopTimer = null;
let lastWasVoice = false;
let voiceOn = localStorage.getItem("fuori.voice") === "1";

function micUi(on) {
  const mic = $("#aiMic");
  if (mic) {
    mic.classList.toggle("rec", Boolean(on));
    mic.setAttribute("aria-label", t(on ? "ai.recording" : "ai.rec"));
  }
  const big = $("#aiRecBtn");
  if (big) big.classList.toggle("on", Boolean(on));
  const rs = $("#aiRecState");
  if (rs) rs.textContent = on ? t("ai.recording") : "Tocca il microfono e parla. Tocca ancora per fermarti.";
}

function stopVoice() {
  clearTimeout(recStopTimer);
  try { recog?.stop(); } catch {}
  try { if (mediaRec && mediaRec.state !== "inactive") mediaRec.stop(); } catch {}
  recording = false;
  micUi(false);
}

function srSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

// la voce: registro sempre l'audio e lo faccio trascrivere dal server, che sente
// anche le parole dette piano. Il riconoscimento del telefono resta solo per farti
// vedere le parole mentre parli: se il server non risponde uso quello.
let srDettato = "";
let haRegistratore = false;

async function startVoice() {
  if (recording) { stopVoice(); return; }
  if (!navigator.mediaDevices?.getUserMedia) { toast(t("ai.micNo")); return; }
  lastWasVoice = true;
  recording = true;
  srDettato = "";
  haRegistratore = false;
  micUi(true);
  const input = $("#aiInput");
  input.value = "";
  input.placeholder = t("ai.recording");

  // 1) registro l'audio vero: è questo che poi diventa testo
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // se nel frattempo hai già fermato, non lascio il microfono acceso
    if (!recording) { stream.getTracks().forEach((tr) => tr.stop()); return; }
    const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
    const mime = candidates.find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || "";
    mediaRec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    recChunks = [];
    haRegistratore = true;
    mediaRec.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
    mediaRec.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop());
      const blob = new Blob(recChunks, { type: mediaRec.mimeType || "audio/webm" });
      // niente audio (troppo silenzio o permesso negato): uso quello che ha sentito il telefono
      if (blob.size < 1200) {
        if (srDettato) { input.value = srDettato; askAi(); }
        else toast(t("ai.micHeard"));
        return;
      }
      transcribe(blob, srDettato);
    };
    mediaRec.start();
  } catch {
    mediaRec = null;
    haRegistratore = false;
  }

  // 2) intanto il telefono mi mostra le parole mentre le dici
  if (srSupported()) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    recog = new SR();
    recog.lang = LANG_TAG[lang] || "it-IT";
    recog.interimResults = true;
    recog.continuous = true;
    recog.maxAlternatives = 3;
    let finalText = "";
    recog.onresult = (ev) => {
      let tmp = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const part = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finalText += part;
        else tmp += part;
      }
      srDettato = normalizzaDettato(finalText + tmp).slice(0, 300);
      input.value = srDettato;
      clearTimeout(recStopTimer);
      // silenzio lungo: chiudo io, ma lascio il tempo di pensare a una frase
      recStopTimer = setTimeout(() => { if (recording) stopVoice(); }, 25000);
    };
    recog.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        toast(t("ai.micDenied"));
        if (!haRegistratore) { recording = false; micUi(false); input.placeholder = t("ai.ph"); }
      }
      // no-speech, network, aborted: non fermo la registrazione, riparte da sola
    };
    recog.onend = () => {
      // il telefono chiude da solo dopo una pausa: riparto subito, senza perdere il resto
      if (recording) {
        setTimeout(() => { if (recording) { try { recog.start(); } catch {} } }, 120);
        return;
      }
      micUi(false);
      input.placeholder = t("ai.ph");
      if (!haRegistratore) {
        const text = normalizzaDettato(input.value);
        if (text) { input.value = text; askAi(); }
        else toast(t("ai.micHeard"));
      }
    };
    try {
      recog.start();
    } catch {}
  }

  if (!haRegistratore && !srSupported()) {
    recording = false;
    micUi(false);
    input.placeholder = t("ai.ph");
    toastErr(t("ai.micDenied"));
    return;
  }
  recStopTimer = setTimeout(() => stopVoice(), 45000);
}

// il dettato arriva tutto maiuscolo o con maiuscole a caso: lo rimetto normale.
// La maiuscola resta solo a inizio frase, così si legge come si parla.
function normalizzaDettato(t) {
  let s = String(t || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  s = s.toLowerCase();
  s = s.replace(/(^|[.!?]\s+)([a-zà-öø-ÿ])/g, (m, pre, c) => pre + c.toUpperCase());
  return s;
}

function blobToB64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = reject;
    fr.onload = () => resolve(String(fr.result).split(",")[1] || "");
    fr.readAsDataURL(blob);
  });
}

// Il telefono registra in webm/opus, che il trascrittore del server non legge:
// la trascrizione falliva e restavano le parole sbagliate del telefono.
// Qui porto l'audio a 16 kHz mono e lo impacchetto in WAV, che si trascrive sempre.
function wavDaCampioni(campioni, rate) {
  const n = campioni.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const scrivi = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  scrivi(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  scrivi(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  scrivi(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const c = Math.max(-1, Math.min(1, campioni[i]));
    v.setInt16(44 + i * 2, c < 0 ? c * 0x8000 : c * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

async function audioInWav(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  try {
    const originale = await ctx.decodeAudioData(await blob.arrayBuffer());
    const rate = 16000;
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    let dati = originale;
    if (Off) {
      const off = new Off(1, Math.max(1, Math.ceil(originale.duration * rate)), rate);
      const src = off.createBufferSource();
      src.buffer = originale;
      src.connect(off.destination);
      src.start();
      dati = await off.startRendering();
    }
    // un canale solo: due tracce raddoppiano il peso senza aiutare la trascrizione
    const canali = dati.numberOfChannels;
    const lunghi = dati.length;
    const mono = new Float32Array(lunghi);
    for (let c = 0; c < canali; c++) {
      const traccia = dati.getChannelData(c);
      for (let i = 0; i < lunghi; i++) mono[i] += traccia[i] / canali;
    }
    return wavDaCampioni(mono, dati.sampleRate);
  } catch {
    return null;
  } finally {
    try { ctx.close(); } catch {}
  }
}

async function transcribe(blob, ripiego) {
  const mic = $("#aiMic");
  const input = $("#aiInput");
  if (mic) mic.classList.add("busy");
  input.placeholder = t("ai.transcribing");
  // le parole del telefono sono meno precise: le lascio scritte nel campo,
  // così le controlli e correggi prima di mandarle (prima partivano da sole
  // e l'AI rispondeva a una frase che non era quella detta)
  const usaRipiego = () => {
    if (ripiego) {
      input.value = ripiego;
      input.focus();
      toast("Ho scritto quello che ho capito: controlla e premi invio.");
    } else toast(t("ai.micHeard"));
  };
  try {
    const wav = await audioInWav(blob);
    const invio = wav || blob;
    const b64 = await blobToB64(invio);
    const r = await Promise.race([
      api("/stt", { method: "POST", body: JSON.stringify({ audio: b64, mime: invio.type.split(";")[0], lang, device }) }),
      new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 25000)),
    ]);
    const text = normalizzaDettato(String(r.text || "")).slice(0, 300);
    if (!text) return usaRipiego();
    input.value = text;
    askAi();
  } catch (err) {
    // il server non ha capito o ci ha messo troppo: meglio le parole del telefono che niente
    usaRipiego();
  } finally {
    if (mic) mic.classList.remove("busy");
    input.placeholder = t("ai.ph");
  }
}

// voci femminili, per lingua: le prime che si trovano nel telefono
const FEMALE_NAMES = {
  it: ["alice", "elsa", "isabella", "federica", "silvia", "vittoria", "paola", "google italiano"],
  en: ["sonia", "libby", "hazel", "samantha", "karen", "moira", "tessa", "google uk english female", "google us english"],
  es: ["monica", "mónica", "paulina", "sabina", "helena", "laura", "google español"],
  pt: ["luciana", "joana", "fernanda", "ines", "inês", "maria", "google português do brasil"],
};
const MALE_NAMES = ["diego", "cosimo", "marco", "luca", "paolo", "giorgio", "roberto", "alessandro",
  "mauro", "daniel", "alex", "fred", "rishi", "oliver", "arthur", "george", "james", "jorge", "juan",
  "pablo", "enrique", "carlos", "felipe", "ricardo", "joaquim", "thiago"];

/* la voce: frasi corte, piccole pause, ritmo che cambia — è questo che la fa sembrare viva */
const FRASI_STORTE = [
  [/\bun albebero\b/gi, "un albero"],
  [/\balbebero\b/gi, "albero"],
  [/\balberbero\b/gi, "albero"],
  [/\bmetti comodo\b/gi, "mettiti comodo"],
  [/\bmetti tranquill([oa])\b/gi, "mettiti tranquill$1"],
  [/\bmetti a posto\b/gi, "mettiti a posto"],
  [/\bmetti seduto\b/gi, "mettiti seduto"],
  [/\b(niente|nulla|qualcosa) di in programma\b/gi, "$1 in programma"],
];

// una domanda senza "?" la voce la legge come un'affermazione
// una frase è una domanda solo se COMINCIA come una domanda: prima
// bastava la parola "vuoi" o "possiamo" dentro la frase e trasformavo
// anche le affermazioni ("se vuoi possiamo andare al mare" -> "?")
const APERTURE_DOMANDA = /^(cosa|che cosa|come mai|come faccio|quando|dove|chi|perché|perche|quale|quali|quanto|quanta|quanti|quante|ti va|ti piacerebbe|ti andrebbe|vuoi|preferisci|hai voglia|hai bisogno|hai tempo|sei (?:stanco|stanca|sicuro|pronto)|puoi|sai|andiamo|facciamo|ci stai|che ne dici|dimmi|mi consigli|mi dici|secondo te)\b/i;
const NON_DOMANDA = /^(come sempre|come al solito|come sai|come dicevo|quando ero|quando posso|dove possibile|chi vivrà|per quanto mi riguarda)\b/i;

function domandeGiuste(t) {
  const testo = String(t || "");
  if (!testo) return testo;
  const pezzi = testo.split(/([.!?]+\s+)/);
  for (let i = 0; i < pezzi.length; i += 2) {
    const frase = pezzi[i];
    if (!frase) continue;
    const pulita = frase.trim();
    if (!pulita || /[?!:]$/.test(pulita)) continue;
    if (NON_DOMANDA.test(pulita)) continue;
    if (!APERTURE_DOMANDA.test(pulita)) continue;
    const senzaPunto = pulita.replace(/\.+$/, "");
    const spazio = frase.length - frase.replace(/\s+$/, "").length;
    pezzi[i] = senzaPunto + "?" + (spazio ? " " : "");
    // il punto che c'era prima va tolto, se no resta "?."
    if (pezzi[i + 1]) pezzi[i + 1] = pezzi[i + 1].replace(/[.!?]+/g, "") || " ";
  }
  return pezzi.join("");
}

// i due punti a metà frase sono una pausa: al loro posto va una virgola.
// Orari (20:30) e link restano interi.
function pausaConVirgola(t) {
  let s = String(t || "");
  if (s.indexOf(":") < 0) return s;
  s = s.replace(/(\d):(\d)/g, "$1\u0001$2").replace(/(\d):(?=\D|$)/g, "$1\u0001");
  s = s.replace(/(https?):(?=\/|$)/gi, "$1\u0002").replace(/:\/\//g, "\u0002//");
  s = s.replace(/([.!?…])\s*:\s*/g, "$1 ");
  s = s.replace(/\s*:\s*/g, ", ");
  s = s.replace(/\s+,/g, ",").replace(/,\s*,/g, ", ");
  return s.replace(/\u0001/g, ":").replace(/\u0002/g, ":");
}

// solo i refusi visti davvero: niente regole larghe che rovinano parole giuste
function paroleGiuste(t) {
  let s = pausaConVirgola(t);
  for (const [cerca, metti] of FRASI_STORTE) s = s.replace(cerca, metti);
  return s;
}

// "alle20:00" capita anche nel testo scritto: lo sistemo mentre arriva
function aggiustaTestoAI(t) {
  return String(t || "").replace(/([a-zà-ù])(\d{1,2}[:.]\d{2})/gi, "$1 $2");
}

// Una risposta dell'assistente non deve sembrare un disco rotto: qui tolgo
// parole e frasi ripetute e chiudo il testo a due frasi. Serve anche mentre
// arriva (lo streaming a volte rimanda lo stesso pezzo due volte).
function rispostaPulita(t) {
  let s = String(t || "").replace(/\s+/g, " ").trim();
  if (!s) return s;
  // "ciao ciao ciao" -> "ciao"
  s = s.replace(/(^|\s)([a-zà-ÿ']+)(?:\s+\2)+(?=\s|$|[,.!?;:])/gi, "$1$2");
  // lo stesso pezzo di due o tre parole ripetuto subito dopo
  const chiave = (w) => String(w || "").toLowerCase().replace(/[^\wà-ÿ']/g, "");
  for (let giro = 0; giro < 6; giro++) {
    const w = s.split(/\s+/).map(chiave);
    let tolto = false;
    for (let n = Math.min(10, Math.floor(w.length / 2)); n >= 2 && !tolto; n--) {
      for (let i = 0; i + 2 * n <= w.length; i++) {
        let uguale = true;
        for (let k = 0; k < n; k++) {
          if (!w[i + k] || w[i + k] !== w[i + n + k]) { uguale = false; break; }
        }
        if (uguale) {
          const orig = s.split(/\s+/);
          orig.splice(i + n, n);
          s = orig.join(" ");
          tolto = true;
          break;
        }
      }
    }
    if (!tolto) break;
  }
  // frasi identiche una dopo l'altra
  const frasi = s.match(/[^.!?…]+[.!?…]*/g) || [s];
  const tenute = [];
  for (const f of frasi) {
    const testo = f.trim();
    if (!testo) continue;
    const k = testo.toLowerCase().replace(/[^\wà-ÿ ]/g, "").trim();
    const prima = tenute.length ? tenute[tenute.length - 1].toLowerCase().replace(/[^\wà-ÿ ]/g, "").trim() : "";
    if (k && k === prima) continue;
    tenute.push(testo);
  }
  s = tenute.join(" ").replace(/\s+/g, " ").trim();
  // due frasi bastano: se il modello si allunga chiudo all'ultimo punto buono
  const pezzi = s.match(/[^.!?…]+[.!?…]+/g) || [s];
  if (pezzi.length > 3) s = pezzi.slice(0, 3).join(" ").trim();
  if (s.length > 320) {
    const taglio = s.slice(0, 320);
    const punto = Math.max(taglio.lastIndexOf("."), taglio.lastIndexOf("!"), taglio.lastIndexOf("?"));
    s = (punto > 120 ? taglio.slice(0, punto + 1) : taglio.replace(/\s+\S*$/, "") + "…").trim();
  }
  return s;
}

function testoPerVoce(raw) {
  let s = domandeGiuste(paroleGiuste(String(raw || "").replace(/\r/g, "")));
  s = s.replace(/```[\s\S]*?```/g, " ");
  s = s.replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, "$1"); // [testo](link) -> testo
  s = s.replace(/https?:\/\/\S+/g, " ");
  s = s.replace(/^\s*[-*•·]\s+/gm, "");                  // elenchi puntati
  // un a capo è una fine di frase: se prima non c'è punteggiatura metto il punto,
  // così la voce fa la pausa giusta invece di attaccare tutto con una virgola
  s = s.replace(/\n+/g, (m, off, str) => {
    const prima = str.slice(0, off).trim().slice(-1);
    return /[.!?…:;,]/.test(prima) ? " " : ". ";
  });
  s = s.replace(/[*_#`>|]/g, "");
  s = s.replace(/[→➜➡–—]/g, ",");
  s = s.replace(/[•●·]/g, ",");
  s = s.replace(/…+|(\.\s*){2,}/g, ",");
  s = s.replace(/\bkm\b/g, "chilometri");
  // a volte il modello attacca l'ora alla parola ("alle20:00"): la voce la stacca
  s = s.replace(/([a-zà-ù])(\d{1,2}[:.]\d{2})/gi, "$1 $2");
  try { s = s.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, " "); } catch {}
  s = s.replace(/\s+/g, " ");
  s = s.replace(/\s+([,.;:!?])/g, "$1");   // " ," -> ","
  s = s.replace(/([,;])(?=\S)/g, "$1 ");   // virgola attaccata alla parola dopo (i due punti no: 18:30)
  s = s.replace(/([.!?])(\s*[.!?])+/g, "$1");
  s = s.replace(/\s+/g, " ").trim();
  if (s && !/[.!?…]$/.test(s)) s += ".";
  return s.slice(0, 1170);
}

function frasiDi(testo) {
  const pezzi = testo.match(/[^.!?…]+[.!?…]*/g) || [testo];
  const out = [];
  for (let p of pezzi) {
    p = p.replace(/^[\s,;:.!?]+/, "").trim();
    if (!p) continue;
    while (p.length > 170) {
      const virgola = p.lastIndexOf(",", 170);
      const taglio = virgola > 70 ? virgola + 1 : 170;
      out.push(p.slice(0, taglio).trim());
      // il pezzo appena messo va tolto: prima restava lì e la voce ricominciava da capo
      p = p.slice(taglio).replace(/^[\s,;:.!?]+/, "").trim();
    }
    if (p) out.push(p);
  }
  // pezzi cortissimi ("Peccato.") fanno la voce a scatti: si attaccano al vicino
  const fusi = [];
  for (const pezzo of out) {
    const prima = fusi[fusi.length - 1];
    if (prima && (prima.length < 28 || pezzo.length < 22) && prima.length + pezzo.length <= 180) {
      fusi[fusi.length - 1] = prima + " " + pezzo;
    } else {
      fusi.push(pezzo);
    }
  }
  return fusi.slice(0, 16);
}

let voceToken = 0;

// come deve suonare la voce: femminile (la voce naturale di Google) o maschile
// una voce sola, sempre la stessa: quella di Google Traduttore in italiano, naturale e
// senza quota. Se un giorno non risponde più, il server ripiega da solo su un'altra voce
// (sempre femminile o maschile, mai robotica). Niente più scelta: era solo un dubbio in più.
const voceSesso = "f";
const voceTimbro = new Map();   // url dell'audio -> "robot" se va abbassata di tono
const voceByte = new Map();     // url -> i byte veri dell'audio, per poterlo rielaborare
const voceGrave = new Map();    // url -> audio già abbassato di tono
let audioCtx = null;

function ctxAudio() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  if (!audioCtx) audioCtx = new C();
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
}

function paintSesso() {
  for (const b of document.querySelectorAll("#aiSesso button")) b.classList.toggle("on", b.dataset.s === voceSesso);
}

// abbassa il tono senza rallentare: allungo i campioni e poi li riaccorcio.
// Il ritmo resta quello di prima, il timbro diventa maschile.
function abbassaTono(campioni, rate, quanto) {
  const grana = Math.max(64, Math.floor(rate * 0.04));
  const passoDentro = Math.floor(grana / 2);
  const passoFuori = Math.max(1, Math.round(passoDentro / quanto));
  const lunga = Math.ceil(campioni.length / quanto) + grana;
  const out = new Float32Array(lunga);
  const pesi = new Float32Array(lunga);
  const fin = new Float32Array(grana);
  for (let i = 0; i < grana; i++) fin[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (grana - 1));
  for (let s = 0, o = 0; s + grana < campioni.length; s += passoDentro, o += passoFuori) {
    for (let i = 0; i < grana; i++) {
      out[o + i] += campioni[s + i] * fin[i];
      pesi[o + i] += fin[i];
    }
  }
  for (let i = 0; i < lunga; i++) if (pesi[i] > 0.0001) out[i] /= pesi[i];
  return out;
}

async function audioMaschile(url) {
  if (voceGrave.has(url)) return voceGrave.get(url);
  const ctx = ctxAudio();
  if (!ctx) return null;
  const byte = voceByte.get(url);
  if (!byte) return null;
  const buf = await ctx.decodeAudioData(byte.slice().buffer);
  const quanto = 0.84;                       // circa tre semitoni più in basso
  const allungato = abbassaTono(buf.getChannelData(0), buf.sampleRate, quanto);
  const finale = ctx.createBuffer(1, Math.floor(allungato.length * quanto), buf.sampleRate);
  const dst = finale.getChannelData(0);
  for (let j = 0; j < dst.length; j++) {
    const pos = j / quanto;
    const i = Math.floor(pos);
    const f = pos - i;
    dst[j] = (allungato[i] || 0) * (1 - f) + (allungato[i + 1] || 0) * f;
  }
  if (voceGrave.size > 24) voceGrave.clear();
  voceGrave.set(url, finale);
  return finale;
}

// la voce buona arriva dal server; se non c'è, si usa quella del telefono
const voceCache = new Map();
let voceAudio = null;
// dopo "ferma la voce" (o con la voce spenta) non deve più uscire un suono,
// nemmeno la risposta che stava arrivando in quel momento: si torna a parlare
// solo quando arriva una domanda nuova.
let voceZitta = false;
// tutte le sorgenti audio che possono parlare: se ne accendo una, spengo le altre
const voceFonti = new Set();

function zittisciTutto() {
  if (voceAudio) {
    try { voceAudio.pause(); } catch {}
    try { voceAudio.currentTime = 0; } catch {}
    voceAudio = null;
  }
  for (const f of voceFonti) {
    try { f.onended = null; f.stop(); } catch {}
  }
  voceFonti.clear();
  voceFine = 0;
  try { speechSynthesis.cancel(); } catch {}
}

function fermaVoce() {
  voceToken++;
  voceZitta = true;
  zittisciTutto();
}

// ferma subito quello che sta dicendo
function stopVoce() {
  voceToken++;
  voceZitta = true;
  zittisciTutto();
  if (voceSess) voceSess.fine = true;
  const b = $("#aiStop");
  if (b) b.hidden = true;
}

function spezzaPerVoce(pulito, max = 380) {
  const frasi = frasiDi(pulito);
  const pezzi = [];
  let cur = "";
  for (const f of frasi) {
    if (cur && (cur + " " + f).length > max) { pezzi.push(cur); cur = f; }
    else cur = cur ? cur + " " + f : f;
  }
  if (cur) pezzi.push(cur);
  return pezzi.slice(0, 12);
}

// la voce si accoda nel tempo: il pezzo dopo parte esattamente quando finisce quello prima
let voceFine = 0;
const bufferVoce = new Map();

async function bufferDi(url, ctx) {
  const preso = bufferVoce.get(url);
  if (preso) return preso;
  try {
    const r = await fetch(url);
    const ab = await r.arrayBuffer();
    const buf = await ctx.decodeAudioData(ab);
    if (bufferVoce.size > 30) bufferVoce.clear();
    bufferVoce.set(url, buf);
    return buf;
  } catch {
    return null;
  }
}

function playVoceElemento(url, token, velocita = 1.08) {
  return new Promise((res) => {
    let chiuso = false;
    let guardia = 0;
    const finisci = () => { if (chiuso) return; chiuso = true; clearInterval(guardia); res(); };
    const audio = new Audio(url);
    voceAudio = audio;
    const robot = voceTimbro.get(url) === "robot" && voceSesso === "m";
    try { audio.playbackRate = robot ? Math.pow(2, -250 / 1200) : velocita; } catch {}
    if (robot) {
      try { audio.preservesPitch = false; audio.mozPreservesPitch = false; audio.webkitPreservesPitch = false; } catch {}
    }

    audio.onended = finisci;
    audio.onerror = finisci;
    audio.onpause = finisci;
    // se il telefono blocca l'avvio (capita appena acceso lo schermo) la voce non parte e
    // l'attesa resterebbe appesa per sempre: la sblocco io dopo sei secondi di silenzio
    let ultimo = Date.now();
    audio.ontimeupdate = () => { ultimo = Date.now(); };
    guardia = setInterval(() => { if (Date.now() - ultimo > 6000) finisci(); }, 1500);
    audio.play().catch(finisci);
  });
}

// mette in coda il pezzo e torna subito: la voce scorre mentre il pezzo dopo si scarica
async function playVoce(url, token) {
  if (token !== voceToken) return;
  const stopBtn = $("#aiStop");
  if (stopBtn) stopBtn.hidden = false;
  // una velocità sola, svelta ma non affannata
  const velocita = voceSesso === "m" ? 1.11 : 1.16;
  const ctx = ctxAudio();
  if (ctx) {
    try { if (ctx.state !== "running") await ctx.resume(); } catch {}
    const grezzo = ctx.state === "running" ? await bufferDi(url, ctx) : null;
    const buf = grezzo ? senzaSilenzi(grezzo, ctx) : null;
    if (buf && token === voceToken && !voceZitta) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      // se la voce è quella di Google e serve maschile, abbasso il tono con il detune:
      // è come rallentare il nastro, quindi il timbro resta naturale (niente ronzio)
      const robot = voceTimbro.get(url) === "robot" && voceSesso === "m";
      const fattore = robot ? Math.pow(2, -250 / 1200) : velocita;
      if (robot) {
        src.playbackRate.value = 1;
        try { src.detune.value = -250; } catch {}
      } else {
        src.playbackRate.value = velocita;
      }
      src.connect(ctx.destination);
      // parte esattamente quando finisce il pezzo prima: nessun buco, nessun salto
      // se il pezzo prima è già finito (rete lenta) non lo faccio partire a metà
    const quando = voceFine && voceFine > ctx.currentTime ? voceFine + 0.05 : ctx.currentTime + 0.03;
    const inizio = quando;
      voceFine = inizio + (buf.duration || 0) / fattore;
      voceFonti.add(src);
      src.onended = () => voceFonti.delete(src);
      voceAudio = { pause: () => { try { src.onended = null; src.stop(); } catch {} } };
      src.start(inizio);
      return;
    }
  }
  await playVoceElemento(url, token, velocita);
}

// ogni pezzo arriva con un pezzetto di silenzio in testa e in coda: incollati
// facevano degli scalini fastidiosi. Lo taglio e lascio solo un respiro breve.
const vocePulita = new Map();

function senzaSilenzi(buf, ctx) {
  if (!buf || vocePulita.has(buf)) return vocePulita.get(buf) || buf;
  try {
    const canali = [];
    for (let c = 0; c < buf.numberOfChannels; c++) canali.push(buf.getChannelData(c));
    const soglia = 0.012;
    const forte = (i) => canali.some((ch) => Math.abs(ch[i] || 0) > soglia);
    let primo = 0;
    while (primo < canali[0].length && !forte(primo)) primo += 2;
    let ultimo = canali[0].length - 1;
    while (ultimo > 0 && !forte(ultimo)) ultimo -= 2;
    // lascio un filo di respiro ai due bordi: tagliando troppo vicino alla
    // prima consonante la parola sembrava mozzata
    const inizio = Math.max(0, primo - buf.sampleRate * 0.03);
    const fine = Math.min(canali[0].length, ultimo + buf.sampleRate * 0.06);
    if (fine - inizio < buf.sampleRate * 0.06) {
      vocePulita.set(buf, buf);
      return buf;
    }
    const out = ctx.createBuffer(buf.numberOfChannels, Math.floor(fine - inizio), buf.sampleRate);
    for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(canali[c].subarray(Math.floor(inizio), Math.floor(fine)), c);
    // 8 millesimi di dissolvenza ai due bordi: senza, al taglio si sente un tic
    const sfuma = Math.min(Math.floor(buf.sampleRate * 0.014), Math.floor(out.length / 8));
    for (let c = 0; c < out.numberOfChannels; c++) {
      const dati = out.getChannelData(c);
      for (let i = 0; i < sfuma; i++) {
        const k = i / sfuma;
        dati[i] *= k;
        dati[dati.length - 1 - i] *= k;
      }
    }
    if (vocePulita.size > 40) vocePulita.clear();
    vocePulita.set(buf, out);
    return out;
  } catch {
    return buf;
  }
}

// aspetta che la coda finisca davvero (serve per nascondere "ferma" al momento giusto)
async function attesaVoceFine(token) {
  const ctx = audioCtx;
  if (!ctx) return;
  const scadenza = Date.now() + 90000;
  while (token === voceToken && !voceZitta && ctx.currentTime < (voceFine || 0) - 0.05 && Date.now() < scadenza) {
    await attesa(120);
  }
}

// ---------- la voce: una sola sessione, poche richieste, niente voce del telefono ----------
// la voce gratuita di Google regge circa tre richieste al minuto per modello:
// quindi una risposta si legge in DUE richieste (prima frase, poi il resto), mai frase per frase.
let voceSess = null;

const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

async function prendiVoce(testo, prima) {
  const chiave = lang + "|" + voceSesso + "|" + testo;
  const preso = voceCache.get(chiave);
  if (preso) return preso;
  for (let tentativo = 0; tentativo < 2; tentativo++) {
    try {
      const r2 = await api("/speak", { method: "POST", body: JSON.stringify({ text: testo, lang, device, quota: prima, voice: voceSesso }) });
      if (r2.audio) {
        const bytes = Uint8Array.from(atob(r2.audio), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: r2.mime || "audio/wav" }));
        if (voceCache.size > 40) voceCache.clear();
        voceCache.set(chiave, url);
        voceTimbro.set(url, r2.timbro || "");
        voceByte.set(url, bytes);
        return url;
      }
    } catch (e) {
      // quota finita: insistere non serve, meglio stare zitti che far parlare il telefono
      if (e && e.status === 429) return null;
    }
    await attesa(tentativo === 0 ? 250 : 600);
    if (testo && voceToken === (voceSess && voceSess.token)) { /* riprovo sulla stessa sessione */ }
  }
  return null;
}

// quando un pezzo non arriva in tempo, la voce del telefono prende il posto
// di quello che manca: meglio un timbro diverso che un silenzio in mezzo alla frase
function parlaConTelefono(testo) {
  return new Promise((res) => {
    try {
      if (!("speechSynthesis" in window)) return res();
      const u = new SpeechSynthesisUtterance(String(testo || ""));
      u.lang = lang === "en" ? "en-GB" : lang === "es" ? "es-ES" : lang === "pt" ? "pt-PT" : "it-IT";
      u.rate = 1.0;
      u.pitch = 1.0;
      const voci = speechSynthesis.getVoices() || [];
      const fem = voci.find((v) => (FEMALE_NAMES[lang] || FEMALE_NAMES.it).some((n) => String(v.name).toLowerCase().includes(n)));
      if (fem) u.voice = fem;
      let finito = false;
      const chiudi = () => { if (!finito) { finito = true; clearTimeout(guardia); res(); } };
      const guardia = setTimeout(chiudi, 20000);
      u.onend = chiudi;
      u.onerror = chiudi;
      speechSynthesis.speak(u);
    } catch {
      res();
    }
  });
}

function voceNuova(onEnd) {
  stopVoceSilenzioso();
  voceToken++;
  const s = { token: voceToken, pezzi: [], letti: 0, pronti: 0, fine: false, onEnd, pompa: null, aria: false };
  voceSess = s;
  return s;
}

function voceAccoda(s, testo, prima) {
  const pulito = testoPerVoce(testo);
  if (!pulito) return;
  const ultimo = s.pezzi.length ? s.pezzi[s.pezzi.length - 1].testo : "";
  if (ultimo && (ultimo === pulito || ultimo.endsWith(pulito))) return;
  // pezzi da un paio di frasi: ognuno è pronto mentre il precedente suona,
  // così la voce non si ferma ad aspettare (e il server unisce comunque le parti lunghe)
  // il primo pezzo breve (la voce parte subito), quelli dopo lunghi: meno viaggi,
  // meno attese in mezzo alle frasi. Il server unisce comunque le parti.
  const frasi = frasiDi(pulito);
  let cur = "";
  const chiudi = () => {
    if (cur) { s.pezzi.push({ testo: cur, url: null }); cur = ""; }
  };
  for (const f of frasi) {
    const primo = s.pezzi.length === 0;
    // ogni pezzo resta sotto i 195 caratteri che Google legge in una volta:
    // così non taglia mai una frase a metà e la punteggiatura resta intera
    const limite = primo ? 200 : 190;
    if (cur && (cur + " " + f).length > limite) { chiudi(); cur = f; }
    else cur = cur ? cur + " " + f : f;
    // la prima frase parte da sola appena è completa: la voce comincia prima
    // e la domanda si sente come domanda, non spezzata in parole
    if (primo) chiudi();
  }
  chiudi();
}

function voceAvvia(s) {
  if (s.token !== voceToken) return Promise.resolve();
  if (!s.pompa) s.pompa = pompaVoce(s);
  return s.pompa;
}

async function pompaVoce(s) {
  const scarica = (i) => {
    const p = s.pezzi[i];
    if (!p) return Promise.resolve(null);
    if (!p.url) p.url = prendiVoce(p.testo, i === 0).catch(() => null);
    return p.url;
  };
  while (s.token === voceToken && !voceZitta) {
    // tengo già pronta la frase dopo: quando finisce una, la successiva parte subito
    for (let k = s.pronti; k < s.pezzi.length && k < s.letti + 2; k++) {
      scarica(k)
        .then((u) => {
          if (!u) return;
          const c = ctxAudio();
          if (c) bufferDi(u, c).catch(() => {});
        })
        .catch(() => {});
    }
    s.pronti = Math.min(s.pezzi.length, s.letti + 2);
    if (s.letti < s.pezzi.length) {
      const url = await scarica(s.letti);
      if (s.token !== voceToken) return;
      if (url) await playVoce(url, s.token);
      else if (s.token === voceToken && !voceZitta) {
        // la voce del telefono parla fuori dalla coda: azzero il conto,
        // se no il pezzo dopo le partiva sopra (ed era quello l'impappinamento)
        voceFine = 0;
        await parlaConTelefono(s.pezzi[s.letti].testo);
        voceFine = 0;
      }
      s.letti++;
      continue;
    }
    if (s.fine) break;
    await attesa(90);
  }
  if (s.token !== voceToken) return;
  await attesaVoceFine(s.token);
  if (s.token !== voceToken) return;
  const b = $("#aiStop");
  if (b) b.hidden = true;
  if (typeof s.onEnd === "function") s.onEnd();
}

function stopVoceSilenzioso() {
  zittisciTutto();
}

// legge un testo già completo (risposte dalla memoria, risposte locali)
function parlaTesto(testo, onEnd) {
  if (!voiceOn || voceZitta) {
    if (typeof onEnd === "function") onEnd();
    return Promise.resolve();
  }
  const s = voceNuova(onEnd);
  voceAccoda(s, String(testo || ""), true);
  s.fine = true;
  return voceAvvia(s);
}

// prende il testo che arriva mentre scrive: prima frase corta subito, poi pezzi grandi
function voceInDiretta() {
  if (!voiceOn || voceZitta) {
    const muta = () => {};
    return { mangia: muta, chiudi: () => Promise.resolve(), sessione: null };
  }
  const s = voceNuova();
  let parlato = "";
  let aperta = false;
  const mangia = (parziale) => {
    const nuovo = parziale.slice(parlato.length);
    if (!nuovo) return;
    let pezzo = "";
    if (!aperta) {
      // la prima frase: appena arriva il PRIMO punto la voce parte (frase corta = voce prima)
      // la prima frase parte appena c'è un punto o una virgola: la voce buona arriva prima
      // soglie basse di proposito: la prima frase parte appena c'è qualcosa da dire,
      // così la voce comincia mentre il testo sta ancora arrivando
      // la prima frase si chiude quando c'è davvero una fine frase, non dopo
      // due parole: così la voce non parte a metà pensiero
      const punto = nuovo.search(/[.!?…](?=\s|$)/);
      if (punto >= 20) pezzo = nuovo.slice(0, punto + 1);
      else if (nuovo.length >= 70) {
        const virgola = nuovo.lastIndexOf(", ", 90);
        if (virgola >= 45) pezzo = nuovo.slice(0, virgola + 1);
      }
      if (!pezzo && nuovo.length >= 100) {
        const spazio = nuovo.lastIndexOf(" ", 110);
        if (spazio > 0) pezzo = nuovo.slice(0, spazio);
      }
    } else if (nuovo.length > 150) {
      // taglio dove la voce può fermarsi bene: prima un punto, poi una virgola,
      // dentro i 195 caratteri che Google legge in una volta. Mai a metà frase.
      const punto = nuovo.lastIndexOf(". ", 190);
      if (punto > 40) pezzo = nuovo.slice(0, punto + 1);
      else if (nuovo.length > 190) {
        const virgola = nuovo.lastIndexOf(", ", 190);
        if (virgola > 110) pezzo = nuovo.slice(0, virgola + 1);
        else {
          const spazio = nuovo.lastIndexOf(" ", 190);
          if (spazio > 0) pezzo = nuovo.slice(0, spazio);
        }
      }
    }
    if (!pezzo.trim()) return;
    parlato += pezzo;
    aperta = true;
    voceAccoda(s, pezzo, !s.pezzi.length);
    voceAvvia(s);
  };
  const chiudi = (finale) => {
    const testo = String(finale || "");
    let i = 0;
    while (i < parlato.length && i < testo.length && parlato[i] === testo[i]) i++;
    // se il taglio cade dentro una parola, salto la parola: meglio perderla che dirla due volte
    while (i > 0 && i < testo.length && !/\s/.test(testo[i - 1])) i++;
    const resto = testo.slice(i).trim();
    if (resto) voceAccoda(s, resto, !s.pezzi.length);
    else if (!aperta) voceAccoda(s, testo, true);
    s.fine = true;
    voceAvvia(s);
    return s.pompa || Promise.resolve();
  };
  return { mangia, chiudi, sessione: s };
}



