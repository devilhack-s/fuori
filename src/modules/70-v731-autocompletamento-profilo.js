/* ---------- v731: suggerimenti di autocompletamento nel profilo ---------- */
(function initAutoProfilo() {
  const LAVORI = [
    "Studente", "Studente universitario", "Insegnante", "Professore", "Docente universitario",
    "Educatore", "Maestro d'asilo", "Ricercatore", "Medico", "Infermiere", "Farmacista",
    "Psicologo", "Psicoterapeuta", "Dentista", "Ostetrica", "Fisioterapista", "Logopedista",
    "Dietista", "Nutrizionista", "Veterinario", "Ottico", "Tecnico radiologo", "Assistente sanitario",
    "Operatore socio-sanitario", "Assistente sociale", "Avvocato", "Notaio", "Commercialista",
    "Consulente del lavoro", "Ragioniere", "Banchiere", "Impiegato bancario", "Assicuratore",
    "Agente immobiliare", "Ingegnere", "Ingegnere civile", "Ingegnere informatico", "Architetto",
    "Geometra", "Urbanista", "Programmatore", "Sviluppatore web", "Sviluppatore app",
    "Informatico", "Tecnico informatico", "Sistemista", "Data analyst", "Esperto di cybersecurity",
    "Grafico", "Designer", "Web designer", "Fotografo", "Videomaker", "Montatore video",
    "Giornalista", "Copywriter", "Social media manager", "Addetto stampa", "Editore",
    "Traduttore", "Interprete", "Scrittore", "Bibliotecario", "Archivista",
    "Musicista", "Cantante", "Ballerino", "Attore", "Artista", "Pittore", "Scultore",
    "Restauratore", "Fashion designer", "Sarto", "Calzolaio", "Orafo", "Falegname", "Artigiano",
    "Barista", "Cameriere", "Cuoco", "Chef", "Pasticcere", "Panettiere", "Pizzaiolo",
    "Gelataio", "Sommelier", "Barman", "Albergatore", "Gestore di ristorante", "Direttore d'albergo",
    "Receptionist", "Guida turistica", "Operatore turistico", "Hostess", "Steward",
    "Assistente di volo", "Pilota", "Marinaio", "Autista", "Autista di autobus", "Camionista",
    "Tassista", "Corriere", "Meccanico", "Carrozziere", "Elettrauto", "Elettricista", "Idraulico",
    "Muratore", "Imbianchino", "Carpentiere", "Fabbro", "Tecnico della manutenzione",
    "Operaio", "Operatore di produzione", "Magazziniere", "Carrellista", "Agricoltore",
    "Contadino", "Giardiniere", "Fioraio", "Pescatore", "Allevatore", "Forestale",
    "Commerciante", "Commesso", "Cassiere", "Store manager", "Visual merchandiser", "E-commerce manager",
    "Venditore", "Commerciale", "Agente di commercio", "Imprenditore", "Manager", "Direttore",
    "Amministratore", "Segretario", "Impiegato", "Funzionario", "Project manager",
    "Risorse umane", "Recruiter", "Event planner", "Wedding planner", "Organizzatore di eventi",
    "Personal trainer", "Allenatore", "Istruttore sportivo", "Bagnino", "Massaggiatore",
    "Estetista", "Parrucchiere", "Barbiere", "Make-up artist", "Tatuatore",
    "Poliziotto", "Carabiniere", "Finanziere", "Vigile del fuoco", "Militare", "Guardia giurata",
    "Volontario", "Operatore culturale", "Assistente alla persona", "Badante", "Colf",
    "Pensionato", "Disoccupato", "In cerca di lavoro", "Casalinga", "Casalingo", "Freelance"
  ];

  const FORMAZIONE = [
    "Liceo classico", "Liceo scientifico", "Liceo linguistico", "Liceo artistico",
    "Liceo delle scienze umane", "Liceo musicale", "Liceo sportivo",
    "Istituto tecnico", "Istituto professionale", "Istituto alberghiero", "Istituto agrario",
    "Diploma di geometra", "Diploma di ragioniere", "Diploma di perito informatico",
    "Qualifica professionale", "Corso professionale", "Apprendistato",
    "Laurea in Ingegneria", "Laurea in Informatica", "Laurea in Matematica", "Laurea in Fisica",
    "Laurea in Medicina", "Laurea in Infermieristica", "Laurea in Farmacia", "Laurea in Biologia",
    "Laurea in Chimica", "Laurea in Veterinaria", "Laurea in Architettura",
    "Laurea in Giurisprudenza", "Laurea in Economia", "Laurea in Psicologia",
    "Laurea in Scienze della comunicazione", "Laurea in Scienze politiche",
    "Laurea in Lettere", "Laurea in Filosofia", "Laurea in Storia",
    "Laurea in Lingue straniere", "Laurea in Scienze dell'educazione",
    "Laurea in Sociologia", "Laurea in Scienze motorie", "Laurea in Design",
    "Laurea in Beni culturali", "Laurea in Scienze naturali", "Laurea in Statistica",
    "Master", "Master universitario", "Dottorato di ricerca", "Specializzazione",
    "Accademia di Belle Arti", "Conservatorio", "Scuola di recitazione",
    "Autodidatta", "Ho studiato da solo", "Ho lasciato gli studi"
  ];

  const CITTA = [
    "Catania", "Palermo", "Messina", "Siracusa", "Ragusa", "Modica", "Agrigento", "Caltanissetta",
    "Enna", "Trapani", "Marsala", "Gela", "Vittoria", "Comiso", "Avola", "Noto", "Pachino",
    "Augusta", "Caltagirone", "Paternò", "Acireale", "Adrano", "Misterbianco", "Mascalucia",
    "Belpasso", "Gravina di Catania", "San Giovanni La Punta", "Tremestieri Etneo", "Aci Catena",
    "Aci Castello", "Giarre", "Riposto", "Nicolosi", "Bronte", "Randazzo", "Taormina",
    "Giardini Naxos", "Milazzo", "Barcellona Pozzo di Gotto", "Patti", "Capo d'Orlando",
    "Cefalù", "Bagheria", "Monreale", "Partinico", "Alcamo", "Mazara del Vallo", "Sciacca",
    "Favara", "Licata", "Piazza Armerina", "Ispica", "Scicli", "Pozzallo", "Lentini",
    "Floridia", "Priolo Gargallo", "Melilli", "Carlentini", "Francofonte", "Scordia",
    "Palagonia", "Militello in Val di Catania", "Vizzini", "Grammichele", "Mineo",
    "Roma", "Milano", "Napoli", "Torino", "Bologna", "Firenze", "Genova", "Venezia", "Verona",
    "Bari", "Cagliari", "Trieste", "Padova", "Brescia", "Bergamo", "Monza", "Como", "Parma",
    "Modena", "Reggio Emilia", "Reggio Calabria", "Catanzaro", "Cosenza", "Crotone", "Vibo Valentia",
    "Salerno", "Caserta", "Avellino", "Benevento", "Pescara", "L'Aquila", "Teramo", "Chieti",
    "Perugia", "Terni", "Ancona", "Pesaro", "Macerata", "Ferrara", "Ravenna", "Rimini",
    "Pisa", "Livorno", "Siena", "Arezzo", "Pistoia", "Lucca", "Prato", "Grosseto",
    "Lecce", "Taranto", "Brindisi", "Foggia", "Barletta", "Andria", "Trani", "Matera", "Potenza",
    "Udine", "Pordenone", "Gorizia", "Trento", "Bolzano", "Aosta", "Novara", "Alessandria",
    "Cuneo", "Asti", "Vercelli", "Biella", "Varese", "Lecco", "Sondrio", "Cremona", "Mantova",
    "Pavia", "Lodi", "Piacenza", "Forlì", "Cesena", "Rovigo", "Vicenza", "Treviso", "Belluno",
    "Londra", "Parigi", "Berlino", "Madrid", "Barcellona", "Amsterdam", "Bruxelles", "Vienna",
    "New York", "Los Angeles", "Buenos Aires", "San Paolo", "Tunisi", "Bucarest", "Tirana",
    "Marrakech", "Lisbona", "Praga", "Budapest", "Atene", "Istanbul", "Zurigo", "Monaco di Baviera"
  ];

  const FRASI_BIO = [
    "Sono una persona curiosa e solare, mi piace conoscere gente nuova.",
    "Amo stare all'aria aperta e scoprire posti nuovi.",
    "Mi piace la buona compagnia, le chiacchiere e le risate.",
    "Sono tranquillo/a, ma non mi tiro indietro quando c'è da divertirsi.",
    "Divido il tempo tra lavoro, amici e le mie passioni.",
    "Mi piace la musica, il cinema e le serate senza fretta.",
    "Cerco persone sincere con cui condividere momenti semplici.",
    "Sono sempre pronto/a a provare nuove attività.",
    "Amo la mia terra e mi piace farla scoprire agli altri.",
    "Preferisco le cose vere alle apparenze."
  ];

  const FRASI_LOOKING = [
    "Conoscere persone nuove",
    "Trovare amici per uscire",
    "Compagnia per i miei hobby",
    "Condividere nuove esperienze",
    "Una relazione seria",
    "Qualcuno con cui chiacchierare",
    "Uscite tranquille e buona compagnia",
    "Persone con interessi simili ai miei",
    "Amicizie sincere",
    "Riscoprire la vita sociale"
  ];

  const FRASI_DONE = [
    "Cerco qualcuno con cui ridere e stare bene.",
    "Un'amica o un amico per caffè e chiacchiere.",
    "Persone sincere, disponibili e senza troppe pretese.",
    "Qualcuno che ami la natura quanto me.",
    "Compagnia per concerti, cinema o una passeggiata.",
    "Con chi condividere una buona tavola e due risate.",
    "Persone curiose, aperte e con voglia di fare.",
    "Chi ha voglia di scoprire nuovi posti insieme.",
    "Un legame vero, fatto di piccole cose.",
    "Gente semplice e affidabile."
  ];

  function normalizza(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  }

  function filtrati(lista, q) {
    const n = normalizza(q);
    const visti = new Set();
    const inizio = [];
    const dentro = [];
    for (const v of lista) {
      const k = normalizza(v);
      if (!k || visti.has(k)) continue;
      if (!n || k.startsWith(n)) { visti.add(k); inizio.push(v); }
      else if (k.includes(n)) { visti.add(k); dentro.push(v); }
    }
    return [...inizio, ...dentro];
  }

  const tutti = [];

  function collega(idInput, idBox, lista, opts) {
    const input = document.getElementById(idInput);
    const box = document.getElementById(idBox);
    if (!input || !box) return;
    const opzioni = opts || {};
    let items = [];
    let idx = -1;
    let remoto = [];
    let remotoTimer = null;
    let seq = 0;

    function chiudi() {
      box.hidden = true;
      box.innerHTML = "";
      box.classList.remove("up");
      items = [];
      idx = -1;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    }

    function posiziona() {
      // la tendina si apre sempre verso il basso ed è scorrevole
      box.classList.remove("up");
    }

    function segna() {
      box.querySelectorAll(".sugg-i").forEach((b, i) => {
        const on = i === idx;
        b.classList.toggle("on", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
      const cur = box.querySelectorAll(".sugg-i")[idx];
      if (cur) {
        input.setAttribute("aria-activedescendant", cur.id);
        cur.scrollIntoView({ block: "nearest" });
      } else input.removeAttribute("aria-activedescendant");
    }

    function render(q) {
      const loc = filtrati(lista, q);
      const uniti = remoto.length ? [...loc, ...filtrati(remoto, q)] : loc;
      items = filtrati(uniti, q);
      idx = -1;
      if (!items.length) {
        // nessun suggerimento: la tendina resta aperta e si scrive quello che si vuole
        box.innerHTML = `<div class="sugg-none">Nessun risultato: scrivilo tu.</div>`;
        box.hidden = false;
        input.setAttribute("aria-expanded", "true");
        input.removeAttribute("aria-activedescendant");
        posiziona();
        return;
      }
      box.innerHTML = items
        .map((v, i) => `<button type="button" class="sugg-i" role="option" aria-selected="false" id="${idInput}Sug${i}" data-sugg="${i}"><b>${esc(v)}</b></button>`)
        .join("");
      box.hidden = false;
      input.setAttribute("aria-expanded", "true");
      posiziona();
      box.querySelectorAll("[data-sugg]").forEach((b) => {
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.onclick = () => scegli(Number(b.dataset.sugg));
      });
    }

    function scegli(i) {
      const v = items[i];
      if (!v) return;
      input.value = v;
      chiudi();
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function cercaRemoto(q) {
      clearTimeout(remotoTimer);
      if (!opzioni.remote || q.length < 2) return;
      const mia = ++seq;
      remotoTimer = setTimeout(async () => {
        try {
          const rows = await opzioni.remote(q);
          if (mia !== seq || document.activeElement !== input || input.value.trim() !== q) return;
          remoto = Array.isArray(rows) ? rows.filter(Boolean) : [];
          render(q);
        } catch {}
      }, 260);
    }

    input.addEventListener("focus", () => {
      remoto = [];
      render(input.value.trim());
    });
    input.addEventListener("click", () => {
      if (box.hidden) render(input.value.trim());
    });
    input.addEventListener("input", () => {
      const q = input.value.trim();
      remoto = [];
      render(q);
      cercaRemoto(q);
    });
    input.addEventListener("blur", () => {
      setTimeout(() => { if (document.activeElement !== input) chiudi(); }, 170);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        if (box.hidden) render(input.value.trim());
        if (!items.length) return;
        e.preventDefault();
        idx = (idx + 1) % items.length;
        segna();
      } else if (e.key === "ArrowUp") {
        if (box.hidden || !items.length) return;
        e.preventDefault();
        idx = (idx - 1 + items.length) % items.length;
        segna();
      } else if (e.key === "Escape") {
        if (!box.hidden) { e.preventDefault(); chiudi(); }
      } else if (e.key === "Enter" && idx >= 0) {
        e.preventDefault();
        scegli(idx);
      } else if (e.key === "Tab" && idx >= 0) {
        scegli(idx);
      }
    });
    tutti.push(chiudi);
  }

  collega("profileJob", "profileJobSugg", LAVORI);
  collega("profileEducation", "profileEducationSugg", FORMAZIONE);
  collega("profileHometown", "profileHometownSugg", CITTA, {
    remote: (q) => {
      if (typeof api !== "function") return Promise.resolve([]);
      return api("/geo?q=" + encodeURIComponent(q)).then((r) =>
        (r.results || [])
          .map((x) => String(x.name || "").split(",")[0].trim().slice(0, 40))
          .filter(Boolean)
      );
    },
  });
  collega("profileBio", "profileBioSugg", FRASI_BIO);
  collega("profileLooking", "profileLookingSugg", FRASI_LOOKING);
  collega("profileDone", "profileDoneSugg", FRASI_DONE);

  document.addEventListener("click", (e) => {
    if (!e.target.closest || !e.target.closest(".auto-field")) tutti.forEach((fn) => fn());
  });
})();
