/* ---------- collegamenti ---------- */
function bind() {
  document.addEventListener("click", (e) => {
    const close = e.target.closest("[data-close]");
    if (close) {
      const sheet = close.closest(".sheet");
      if (sheet) {
        // v702: chiudere "Come ti senti oggi?" vuol dire "non me lo chiedere più"
        if (sheet.id === "moodDaily") { try { localStorage.setItem("fuori.moodOff", "1"); } catch {} }
        hide(sheet.id);
      }
    }
  });

  $("#installBtn").onclick = onInstall;
  const vaiA = (el) => {
    if (!el) return;
    // mi fermo con il titolo appena sotto la testata, non dietro
    const bar = document.querySelector("header.bar");
    const off = (bar ? bar.getBoundingClientRect().height : 0) + 14;
    window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - off), behavior: "smooth" });
  };
  const heroFind = $("#heroFind");
  if (heroFind) heroFind.onclick = () => vaiA(document.querySelector(".matrix-wrap"));
  const heroCreate = $("#heroCreate");
  if (heroCreate) heroCreate.onclick = () => {
    // prima come si sente, una volta al giorno: poi il modulo.
    // v702: se l'ha già chiuso una volta, si va dritti alla creazione.
    if (moodPick || (typeof moodDismesso === "function" && moodDismesso())) { if (possoFareEventi()) openCreate(); return; }
    moodPerCreare = true;
    openMoodDaily();
  };
  const moodSkip = $("#moodSkip");
  if (moodSkip) moodSkip.onclick = () => {
    try {
      localStorage.setItem("fuori.moodDay", moodDayKey());
      // v702: non chiederlo più, nemmeno nei prossimi accessi
      localStorage.setItem("fuori.moodOff", "1");
      // oggi non ho scelto: niente emozione in home e niente filtro
      localStorage.removeItem("fuori.mood");
      localStorage.setItem("fuori.moodOnly", "0");
    } catch {}
    moodPick = "";
    onlyMood = false;
    moodPerCreare = false;
    hide("moodDaily");
    paintMood();
    renderList();
  };
  const moodCreate = $("#moodCreate");
  if (moodCreate) moodCreate.onclick = () => { if (possoFareEventi()) openCreate(); };
  const moodRefresh = $("#moodRefresh");
  if (moodRefresh) moodRefresh.onclick = () => {
    // altre cinque, subito: non aspetto il quarto d'ora
    moodKick = Math.floor(Math.random() * 900) + 1;
    try {
      const m = leggiIdee();
      if (m.m) delete m.m[moodPick];
      salvaIdee(m);
    } catch {}
    buildIdeas();
    const box = $("#moodIdeas");
    if (box) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const moodOther = $("#moodOther");
  if (moodOther) moodOther.onclick = () => {
    // nessun umore va bene: tolgo la scelta e porto direttamente alle attività
    moodPick = "";
    try { localStorage.removeItem("fuori.mood"); } catch {}
    paintMood();
    vaiA(document.querySelector(".matrix-wrap"));
  };
  const matrixCreate = $("#matrixCreate");
  if (matrixCreate) matrixCreate.onclick = () => { if (possoFareEventi()) openCreate(); };
  const actJump = $("#actJump");
  if (actJump) actJump.onclick = () => {
    const wrap = $("#actIndexWrap");
    if (wrap) wrap.hidden = false;
    attivaActIndex();
    vaiA(wrap);
  };
  // l'elenco completo resta chiuso in fondo: non si costruisce né si apre
  // scorrendo la home. Si apre solo dal pulsante "Vuoi qualche idea?".
  const actWrap = $("#actIndexWrap");
  if (actWrap) actWrap.hidden = true;
  const actIndex = $("#actIndex");
  if (actIndex) actIndex.onclick = (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    // non filtro gli eventi: apro subito la creazione con questa attività già scelta
    apriCreaCon(b.dataset.act, b.dataset.cat);
  };
  document.querySelectorAll("#share [data-share]").forEach((b) => {
    b.onclick = () => condividiCon(b.dataset.share);
  });
  const heroShare = $("#heroShareBtn");
  if (heroShare) heroShare.onclick = onShare;
  const shareBtnHome = $("#shareHomeBtn");
  if (shareBtnHome) shareBtnHome.onclick = onShare;
  paintInstall();
  try {
    window.matchMedia("(display-mode: standalone)").addEventListener("change", paintInstall);
  } catch {}
  $("#feedbackBtn").onclick = () => show("feedback");
  $("#privacyBtn").onclick = () => show("privacy");
  $("#privacyFeedback").onclick = () => { hide("privacy"); show("feedback"); };
  $("#privacyFromReg").onclick = () => show("privacy");
  $("#meBtn").onclick = () => (person ? openProfile() : openRegister());
  // toccare una foto la apre grande: vale per tutte le foto dell'app
  document.addEventListener(
    "click",
    (e) => {
      let img = e.target.closest && e.target.closest("img");
      if (!img || img.closest("#fotoBig")) return;
      // dopo una pressione prolungata sulle foto del profilo il click non apre altro
      if (window.__pfPhotoNoClick) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // il tap sulla foto del bottone profilo: la prima volta apre il profilo, la seconda la foto
      const bottoneMe = img.closest("#meBtn");
      if (bottoneMe && person && !openSheets.has("profile")) {
        e.preventDefault();
        e.stopPropagation();
        openProfile();
        return;
      }
      // le foto di scena (le mani della home) non si aprono: non sono contenuti
      if (img.hasAttribute("data-nozoom")) return;
      // in modifica delle foto del profilo, toccare un'altra foto la seleziona
      if (img.closest(".pf-photos-grid.editing")) {
        e.preventDefault();
        e.stopPropagation();
        const scelta = img.currentSrc || img.src;
        if (typeof window.__pfSelectPhoto === "function") window.__pfSelectPhoto(scelta);
        return;
      }
      // l'album è già grande: lì il tocco serve solo a scorrere, non apre un altro pannello
      if (img.closest("#photoAlbum")) return;
      // la foto tonda in alto apre tutte le foto del profilo
      if (img.closest("#photoPick") && person && openSheets.has("profile")) {
        const prima = document.querySelector("#profilePhotosGrid img");
        if (prima) img = prima;
      }
      const url = img.currentSrc || img.src;
      if (!url) return;
      e.preventDefault();
      e.stopPropagation();
      vediFoto(url, img.alt || "", img);
    },
    true
  );
  const fotoBox = $("#fotoBig");
  if (fotoBox) {
    // toccare fuori chiude, le frecce e il dito invece cambiano foto
    fotoBox.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target.closest(".fb-nav")) return;
      if (fotoScorsa) return;
      chiudiFoto();
    });
    const fotoPrima = fotoBox.querySelector(".fb-prev");
    const fotoDopo = fotoBox.querySelector(".fb-next");
    if (fotoPrima) fotoPrima.addEventListener("click", (e) => { e.stopPropagation(); mostraFoto(fotoIndice - 1); });
    if (fotoDopo) fotoDopo.addEventListener("click", (e) => { e.stopPropagation(); mostraFoto(fotoIndice + 1); });
    fotoBox.addEventListener(
      "touchstart",
      (e) => {
        const t = e.touches[0];
        if (!t) return;
        fotoToccoX = t.clientX;
        fotoToccoY = t.clientY;
        fotoScorsa = false;
      },
      { passive: true }
    );
    fotoBox.addEventListener(
      "touchmove",
      (e) => {
        const t = e.touches[0];
        if (!t || fotoLista.length < 2) return;
        const dx = t.clientX - fotoToccoX;
        const dy = t.clientY - fotoToccoY;
        if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        mostraFoto(fotoIndice + (dx < 0 ? 1 : -1));
        fotoToccoX = t.clientX;
        fotoToccoY = t.clientY;
        fotoScorsa = true;
        setTimeout(() => { fotoScorsa = false; }, 400);
      },
      { passive: true }
    );
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") return chiudiFoto();
      if (fotoBox.hidden || fotoLista.length < 2) return;
      if (e.key === "ArrowRight") mostraFoto(fotoIndice + 1);
      if (e.key === "ArrowLeft") mostraFoto(fotoIndice - 1);
    });
  }
  $("#createBtn").onclick = () => { if (possoFareEventi()) openCreate(); };
  // sotto gli eventi: il modo per crearne uno, scritto in chiaro
  const creaCta = $("#creaCta");
  if (creaCta) creaCta.onclick = () => { if (possoFareEventi()) openCreate(); };
  // v639: toccarla non la mette a tacere per sempre, apre solo la chat
  $("#aiBtn").onclick = () => { chiudiBolla(); openAi(); };
  mascotteTrascina();
  // v689: reazioni al tocco (salto, ballo, coccole)
  mascotViva();
  const mascotX = $("#mascotClose");
  if (mascotX) mascotX.onclick = (e) => { e.stopPropagation(); nascondiMascotte(true); };
  const mascotB = $("#mascotBubble");
  // v631b: Sì apre la chat e le mostra gli eventi vicini; No chiude e basta
  const mascotSi = $("#mascotSi");
  if (mascotSi) mascotSi.onclick = (e) => { e.stopPropagation(); mascotteRispondi(true); };
  const mascotNo = $("#mascotNo");
  if (mascotNo) mascotNo.onclick = (e) => { e.stopPropagation(); mascotteRispondi(false); };
  const delOk = $("#delOk");
  if (delOk) delOk.onclick = confermaAnnulla;
  mascotteAvvia();
  mascotteUmore("");
  // v639: la mascotte viaggia per l'app e dietro le pillole scorre la pioggia di caratteri
  mfAvvia();
  pioggiaPillole();
  // v702: in basso il posto dei preferiti è diventato Match; i preferiti si aprono dal profilo
  const favB = $("#favBtn"); if (favB) favB.onclick = openFav;
  const matchB = $("#matchBtn");
  if (matchB) matchB.onclick = () => { if (typeof meetOpen === "function") meetOpen(); else openFav(); };
  const favProf = $("#favFromProfile");
  if (favProf) favProf.onclick = () => { openFav(); };
  wireNav();
  $("#moreBtn").onclick = () => loadEvents(false);
  const pickLang = (e) => {
    const b = e.target.closest("[data-lang]");
    if (!b) return;
    const code = b.dataset.lang;
    hide("lang");
    if (code !== lang) setLang(code);
  };
  $("#langBtn").onclick = openLang;
  $("#langs").onclick = pickLang;
  const fl = $("#flags");
  if (fl) fl.onclick = pickLang;
  $("#helpBtn").onclick = () => show("help");
  $("#helpLang").onclick = () => { hide("help"); openLang(); };
  $("#helpAccount").onclick = () => { hide("help"); person ? openProfile() : openLogin(); };

  let searchTimer;
  // i due campi hanno il loro ritardo: scrivere in uno non ferma l'altro
  let sugTimer;
  let sugTimerPassati;
  const ordineSel = $("#ordineSel");
  if (ordineSel) {
    ordineSel.value = ordine;
    ordineSel.onchange = () => {
      ordine = ["nuovi", "prima"].includes(ordineSel.value) ? ordineSel.value : "prima";
      localStorage.setItem("fuori.ordine", ordine);
      renderList();
    };
  }

  // la ricerca della home: filtra la lista e intanto suggerisce gli eventi per nome
  const searchEl = $("#search");
  const searchSug = $("#searchSug");
  const searchX = $("#searchX");
  if (searchEl) {
    const aggiorna = () => {
      q = searchEl.value;
      ideaPick = "";
      if (searchX) searchX.hidden = !searchEl.value;
      renderList();
    };
    searchEl.oninput = () => {
      aggiorna();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { if (!q.trim()) loadEvents(true); }, 400);
      clearTimeout(sugTimer);
      sugTimer = setTimeout(() => cercaSuggerimenti(searchEl.value, searchSug, searchEl, (x) => apriSuggerimento(x, false)), 180);
    };
    searchEl.onkeydown = (e) => sugTasti(e, searchSug, searchEl, (x) => apriSuggerimento(x, false));
    searchEl.onfocus = () => {
      if (searchEl.value.trim().length >= 2 && (!searchSug || searchSug.hidden))
        cercaSuggerimenti(searchEl.value, searchSug, searchEl, (x) => apriSuggerimento(x, false));
    };
    if (searchX) {
      searchX.onmousedown = (e) => e.preventDefault();
      searchX.onclick = () => {
        searchEl.value = "";
        aggiorna();
        chiudiSug(searchSug, searchEl);
        loadEvents(true);
        searchEl.focus();
      };
    }
  }

  // la stessa ricerca dentro i ricordi: il campo assottiglia la lista e suggerisce
  const pastIn = $("#pastSearchIn");
  const pastSug = $("#pastSug");
  const pastX = $("#pastSearchX");
  if (pastIn) {
    pastIn.oninput = () => {
      passatiQ = pastIn.value;
      if (pastX) pastX.hidden = !passatiQ;
      renderPassati();
      clearTimeout(sugTimerPassati);
      sugTimerPassati = setTimeout(() => cercaSuggerimenti(pastIn.value, pastSug, pastIn, (x) => apriSuggerimento(x, true)), 180);
    };
    pastIn.onkeydown = (e) => sugTasti(e, pastSug, pastIn, (x) => apriSuggerimento(x, true));
    pastIn.onfocus = () => {
      if (pastIn.value.trim().length >= 2 && (!pastSug || pastSug.hidden))
        cercaSuggerimenti(pastIn.value, pastSug, pastIn, (x) => apriSuggerimento(x, true));
    };
    if (pastX) {
      pastX.onmousedown = (e) => e.preventDefault();
      pastX.onclick = () => {
        pastIn.value = "";
        passatiQ = "";
        pastX.hidden = true;
        chiudiSug(pastSug, pastIn);
        renderPassati();
        pastIn.focus();
      };
    }
  }

  // toccare fuori dal campo chiude i suggerimenti
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#homeSearch")) chiudiSug(searchSug, searchEl);
    if (!e.target.closest("#pastSearch")) chiudiSug(pastSug, pastIn);
  });

  // la matrice: macro = categoria, micro = attività dentro. Si tocca per filtrare,
  // si tocca di nuovo per togliere. I preferiti sono una tessera come le altre.
  const matrix = $("#catMatrix");
  if (matrix) {
    const apri = (c, a) => {
      const nuovoCat = c || "";
      const nuovoAct = a || "";
      // lo stesso filtro toccato di nuovo si toglie, come gli umori
      const era = cat === nuovoCat && actFilter === nuovoAct;
      cat = era ? "" : nuovoCat;
      actFilter = era ? "" : nuovoAct;
      segnaVisto(cat, actFilter);
      renderCats();
      renderList();
      loadEvents(true);
    };
    matrix.onclick = (e) => {
      const crea = e.target.closest("[data-create]");
      if (crea) { if (possoFareEventi()) openCreate(); return; }
      const act = e.target.closest("[data-act]");
      if (act) { apri(act.dataset.cat, act.dataset.act); return; }
      const fav = e.target.closest("[data-saved]");
      if (fav) { openFav(); return; }
      const macro = e.target.closest("[data-cat]");
      if (!macro) return;
      segnaVisto(macro.dataset.cat);
      renderCats();
      openCatSheet(macro.dataset.cat);
    };
  }

  $("#list").onclick = (e) => {
    const crea = e.target.closest("[data-crea-att]");
    if (crea) { apriCreaCon(crea.dataset.creaAtt, crea.dataset.creaCat); return; }
    const b = e.target.closest("[data-id]");
    if (b) openDetail(b.dataset.id);
  };

  $("#loginBtn").onclick = () => (person ? openProfile() : openLogin());
  $("#loginForm").onsubmit = submitLogin;
  $("#toForgot").onclick = () => {
    const mail = $("#loginForm").email.value.trim();
    hide("login");
    openForgot(mail);
  };
  $("#forgotForm").onsubmit = submitForgot;
  $("#resetForm").onsubmit = submitReset;
  $("#toRegister").onclick = () => { hide("login"); openRegister(); };
  $("#toLogin").onclick = () => { hide("register"); openLogin($("#regForm").email.value); };
  $("#logoutBtn").onclick = logout;
  $("#interestsBtn").onclick = () => { apriHobby(); };
  if ($("#permsBtn")) $("#permsBtn").onclick = () => { openPerms(); };
  if ($("#verifyBtn")) $("#verifyBtn").onclick = () => { openVerify(); };
  if ($("#vOpen")) $("#vOpen").onclick = () => vStart();
  if ($("#vDone")) $("#vDone").onclick = () => vSend();
  if ($("#vPick"))
    $("#vPick").onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (f) vFromFile(f);
    };
  if ($("#statsBtn")) $("#statsBtn").onclick = () => { openStats(); };
  // il tasto "aggiorna" rifaceva tutto il pannello a ogni tocco, senza dire
  // niente: si toccava tre volte perché sembrava non rispondere
  const ric = $("#statsRefresh");
  if (ric)
    ric.onclick = () => {
      if (ric.dataset.busy === "1") return;
      ric.dataset.busy = "1";
      ric.classList.add("busy");
      Promise.all([loadLive(), loadPeople(), loadSegnalazioni(), loadPushStato()])
        .catch(() => {})
        .finally(() => {
          ric.dataset.busy = "";
          ric.classList.remove("busy");
          toast("Aggiornato");
        });
    };
  if ($("#fotoDaVerificare")) $("#fotoDaVerificare").onclick = openFoto;
  for (const kind of ["geo", "mic", "cam", "gallery", "push"]) {
    const b = $("#perm-" + kind + "-btn");
    if (b) b.onclick = () => askPerm(kind);
  }
  if ($("#permsDone")) $("#permsDone").onclick = () => hide("perms");
  document.querySelectorAll("#verify [data-close]").forEach((b) => b.addEventListener("click", vStopCam));
  $("#createForm").onsubmit = submitCreate;
  const repMode = $("#repMode");
  if (repMode) repMode.onchange = paintRipetizione;
  const vary = $("#repVaryTimes");
  if (vary) vary.onchange = paintOrariDiversi;
  const formCrea = $("#createForm");
  if (formCrea) {
    formCrea.when.addEventListener("change", paintOrariDiversi);
    if (formCrea.endWhen) formCrea.endWhen.addEventListener("change", paintOrariDiversi);
  }
  const weekdayAdd = $("#weekdayAdd");
  if (weekdayAdd) {
    weekdayAdd.onclick = () => {
      const d = Number($("#weekdaySel").value);
      const t = $("#weekdayTime").value || "";
      if (weekdaysList.some((g) => g.d === d)) {
        toastErr("Quel giorno c'è già: toglilo dalle pastiglie se vuoi cambiarlo.");
        return;
      }
      weekdaysList = weekdaysList.concat({ d, t }).sort((a, b) => ((a.d || 7) - (b.d || 7)));
      $("#weekdayTime").value = "";
      paintGiorniScelti();
    };
  }
  const weekdayChips = $("#weekdayChips");
  if (weekdayChips) {
    weekdayChips.onclick = (e) => {
      const b = e.target.closest("[data-toglig]");
      if (!b) return;
      weekdaysList = weekdaysList.filter((_, i) => i !== Number(b.dataset.toglig));
      paintGiorniScelti();
    };
  }
  const dayAdd = $("#dayAdd");
  if (dayAdd) {
    dayAdd.onclick = () => {
      const pick = $("#dayPick");
      const oraScelta = $("#timePick")?.value || "";
      const quando = giornoConOra(pick ? pick.value : "", oraScelta);
      if (!quando) {
        toastErr("Scegli prima la data e l'ora dell'evento, poi aggiungi gli altri giorni.");
        return;
      }
      if (!dayList.includes(quando)) dayList = dayList.concat(quando).sort((a, b) => a - b);
      if (pick) pick.value = "";
      paintGiorniScelti();
    };
  }
  const dayChips = $("#dayChips");
  if (dayChips) {
    dayChips.onclick = (e) => {
      const b = e.target.closest("[data-togli]");
      if (!b) return;
      dayList = dayList.filter((_, i) => i !== Number(b.dataset.togli));
      paintGiorniScelti();
    };
  }
  const ageLoEl = $("#ageMin"), ageHiEl = $("#ageMax");
  if (ageLoEl && ageHiEl) {
    ageLoEl.oninput = () => paintAge(false);
    ageHiEl.oninput = () => paintAge(false);
    ageLoEl.onchange = () => paintAge(true);
    ageHiEl.onchange = () => paintAge(true);
    ageLoEl.onblur = () => paintAge(true);
    ageHiEl.onblur = () => paintAge(true);
    paintAge();
  }
  $("#regForm").onsubmit = submitRegister;
  $("#fbForm").onsubmit = submitFeedback;
  const pushBtn = $("#pushAskBtn");
  if (pushBtn) pushBtn.onclick = () => enablePush();
  const pushNo = $("#pushAskNo");
  if (pushNo)
    pushNo.onclick = () => {
      sessionStorage.setItem("fuori.pushBarOff", "1");
      const bar = $("#pushAsk");
      if (bar) bar.hidden = true;
    };

  $("#chatForm").onsubmit = sendChat;
  buildStickers();
  const stickerBtn = $("#stickerBtn");
  if (stickerBtn)
    stickerBtn.onclick = () => {
      const pad = $("#stickerPad");
      if (!pad) return;
      pad.hidden = !pad.hidden;
      if (!pad.hidden) pad.scrollIntoView({ block: "nearest" });
    };
  const stickerGrid = $("#stickerGrid");
  if (stickerGrid)
    stickerGrid.onclick = (ev) => {
      const b = ev.target.closest("[data-sticker]");
      if (b) sendMedia("sticker", { sticker: b.dataset.sticker });
    };
  // tocco su un messaggio: si apre la fila di emoji per la reaction
  const chatListEl = $("#chatList");
  if (chatListEl)
    chatListEl.onclick = (ev) => {
      const chip = ev.target.closest(".react-chip");
      if (chip) {
        ev.stopPropagation();
        sendReact(chip.dataset.msg, chip.dataset.emoji);
        return;
      }
      const pickBtn = ev.target.closest(".react-pick button");
      if (pickBtn) {
        const holder = pickBtn.closest(".react-pick");
        const msgEl = holder?.previousElementSibling;
        if (msgEl?.dataset.id) sendReact(msgEl.dataset.id, pickBtn.dataset.emoji);
        return;
      }
      const msgEl = ev.target.closest(".msg");
      if (!msgEl) return;
      if (msgEl.nextElementSibling?.classList?.contains("react-pick")) {
        closePicker();
        return;
      }
      openPicker(msgEl);
    };
  const bellBtn = $("#muteBtn");
  if (bellBtn) bellBtn.onclick = () => openMute(chatId || "all");

  $$("[data-mute]").forEach((b) => {
    b.onclick = () => saveMute(b.dataset.mute);
  });
  const chatIn = $("#chatInput");
  if (chatIn) chatIn.addEventListener("input", pingTyping);
  $("#aiForm").onsubmit = askAi;
  $("#mapBtn").onclick = openMap;
  $("#mapShare").onchange = (e) => toggleMapShare(e.target.checked);

  // quali eventi sulla mappa: tutti, i preferiti, o quelli scelti a mano
  const mf = $("#mapFiltro");
  if (mf) {
    mf.onclick = (e) => {
      const b = e.target.closest("[data-mf]");
      if (!b) return;
      if (b.dataset.mf === "scelti") return void apriSceltaMappa();
      // toccare il filtro già scelto lo toglie: si torna a "tutti"
      cambiaFiltroMappa(b.dataset.mf === mapFiltro ? "tutti" : b.dataset.mf);
    };
  }
  const mscelta = $("#mapSceltaOk");
  if (mscelta) {
    mscelta.onclick = () => {
      const ids = [...document.querySelectorAll("#mapSceltaList input:checked")].map((x) => x.value);
      mapScelti = ids;
      localStorage.setItem("fuori.mapScelti", JSON.stringify(mapScelti));
      hide("mapScelta");
      if (!ids.length) {
        toast(t("map.noScelti"));
        return cambiaFiltroMappa("tutti", true);
      }
      cambiaFiltroMappa("scelti", true);
    };
  }
  $("#rosterOpen").onclick = () => {
    const id = mapRosterId;
    hide("roster");
    if (id) openDetail(id);
  };
  $("#mapCanvas").addEventListener("click", (e) => {
    const dir = e.target.closest("[data-dir]");
    if (dir) {
      const ev = mapEvents.find((x) => x.id === dir.dataset.dir);
      if (ev) openDirections(ev);
      return;
    }
    const b = e.target.closest("[data-roster]");
    if (!b) return;
    openRoster(b.dataset.roster);
  });

  if ($("#aiMic")) $("#aiMic").onclick = startVoice;
  $("#aiModes").onclick = (e) => {
    const b = e.target.closest("[data-m]");
    if (b) setAiMode(b.dataset.m);
  };
  if ($("#aiRecBtn")) $("#aiRecBtn").onclick = startVoice;
  if ($("#aiConvBtn")) {
    $("#aiConvBtn").onclick = () => {
      if (!dialogOn) return startDialog();        // primo tocco: comincia la conversazione
      if (dialogAscolto) return fermaTurno();      // rosso: mi fermo e rispondo io
      listenTurn();                                // verde: torna a parlare lui
    };
  }
  $("#aiVoice").onclick = () => {
    voiceOn = !voiceOn;
    localStorage.setItem("fuori.voice", voiceOn ? "1" : "0");
    renderVoice();
    if (!voiceOn) {
      try { fermaVoce(); } catch {}
      try { if (dialogOn) stopDialog(); } catch {}
    }
  };



  $("#profileSave").onclick = saveProfile;
  // il nome e i distintivi non fanno niente: solo la foto si ingrandisce e
  // solo il "+" apre la scelta tra scatto e galleria
  const photoPick = $("#photoPick");
  if (photoPick) {
    photoPick.onclick = (e) => {
      if (e.target.closest("#photoCamBtn") || e.target.closest("#photoInput") || e.target.closest("#photoCamInput")) return;
      if (person?.photo) {
        const first = $("#profilePhotosGrid img");
        vediFoto(person.photo, "La tua foto", first || $("#profilePhoto"));
      }
    };
  }
  const albumBtn = $("#profileAlbumBtn");
  if (albumBtn) albumBtn.onclick = (e) => { e.preventDefault(); openPhotoAlbum(); };
  const camBtn = $("#photoCamBtn");
  if (camBtn) camBtn.onclick = (e) => { e.stopPropagation(); openPhotoAsk("main"); };
  const fromCam = $("#photoFromCam");
  if (fromCam) fromCam.onclick = () => { hide("photoAsk"); $("#photoCamInput").click(); };
  const fromGal = $("#photoFromGallery");
  if (fromGal) fromGal.onclick = () => { hide("photoAsk"); $("#photoInput").click(); };
  const camInp = $("#photoCamInput");
  if (camInp) camInp.onchange = (e) => { const f = e.target.files?.[0]; if (f) openCrop(f, photoAskPer); e.target.value = ""; };
  // se ruoti o cambi schermo, il nome si riproporziona (un solo ascoltatore)
  if (!window.__fuoriNomeFit) {
    window.__fuoriNomeFit = true;
    window.addEventListener("resize", () => { const p = $("#profile"); if (p && !p.hidden) fitProfileName(); });
  }
  $("#photoInput").onchange = (e) => { const f = e.target.files?.[0]; if (f) openCrop(f, typeof photoAskPer !== "undefined" ? photoAskPer : "main"); e.target.value = ""; };
  $("#cropOk").onclick = confirmCrop;
  $("#cropCancel").onclick = () => hide("crop");
  $("#cropZoom").oninput = (e) => { if (!cropState) return; cropState.z = Number(e.target.value); drawCrop(); };

  $("#catSelect").onchange = () => fillActivityOptions();

  // città in registrazione: suggerimenti mentre scrivi
  const regCity = $("#regCity");
  if (regCity) {
    let rt = null;
    regCity.addEventListener("input", () => {
      const box = $("#regCitySugg");
      const q = regCity.value.trim();
      clearTimeout(rt);
      if (!box) return;
      if (q.length < 2) {
        box.hidden = true;
        return;
      }
      rt = setTimeout(async () => {
        try {
          const r = await api("/geo?q=" + encodeURIComponent(q));
          const rows = (r.results || []).slice(0, 5);
          if (!rows.length) {
            box.hidden = true;
            return;
          }
          box.innerHTML = rows
            .map(
              (p, i) =>
                `<button type="button" class="sugg-i" data-g="${i}"><b>${esc(String(p.name).split(",")[0])}</b><span>${esc(p.full || "")}</span></button>`
            )
            .join("");
          box.hidden = false;
          box.querySelectorAll("[data-g]").forEach((b) => {
            b.onclick = () => {
              regCity.value = String(rows[Number(b.dataset.g)].name).split(",")[0].trim();
              box.hidden = true;
            };
          });
        } catch {
          box.hidden = true;
        }
      }, 250);
    });
    regCity.addEventListener("blur", () => setTimeout(() => { const b = $("#regCitySugg"); if (b) b.hidden = true; }, 150));
  }

  $("#placeInput").oninput = (e) => {
    const q = e.target.value.trim();
    placeGeo = null;
    placeCity = "";
    clearTimeout(placeTimer);
    const box = $("#placeSugg");
    if (q.length < 3) { box.hidden = true; return; }
    placeTimer = setTimeout(async () => {
      box.hidden = false;
      box.innerHTML = `<div class="none">${esc(t("place.searching"))}</div>`;
      try {
        const r = await api("/geo?q=" + encodeURIComponent(q));
        const rows = r.results || [];
        if (!rows.length) {
          box.innerHTML = `<div class="none">${esc(t("place.none"))}</div>`;
          return;
        }
        box.innerHTML = rows
          .map((p, i) => `<button type="button" data-ix="${i}">${esc(p.name)}<br><span class="tiny">${esc(p.full)}</span></button>`)
          .join("");
        box.querySelectorAll("[data-ix]").forEach((b) => {
          b.onclick = () => {
            const p2 = rows[Number(b.dataset.ix)];
            // se la persona ha scritto un civico, non lo perdiamo scegliendo il suggerimento
            let nome = p2.name || "";
            const scritto = $("#placeInput").value.trim();
            const civico = (scritto.match(/(\d{1,4})\s*([a-zA-Z])?\s*$/) || [])[0];
            if (civico && !/\d/.test(nome)) nome = `${nome}, ${civico.replace(/\s+/g, "")}`;
            // la città nel posto scelto: senza, "Via Roma 5" non dice dove
            const citta = String(p2.city || "").trim();
            if (citta && !nome.toLowerCase().includes(citta.toLowerCase())) nome = `${nome}, ${citta}`;
            $("#placeInput").value = nome;
            placeGeo = { lat: p2.lat, lng: p2.lng };
            placeCity = citta || "";
            box.hidden = true;
          };
        });
      } catch {
        box.innerHTML = `<div class="none">${esc(t("place.none"))}</div>`;
      }
    }, 350);
  };

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".pos")) { const b = $("#placeSugg"); if (b) b.hidden = true; }
  });

  $("#createNearBtn").onclick = async () => {
    const p = await locate();
    if (!p) { toast(t("place.nearErr")); return; }
    placeGeo = p;
    useMyPosition(p, { force: true });
    startGeoWatch();
    toast(t("place.nearOk"));
    if (!$("#placeInput").value.trim()) $("#placeInput").focus();
  };

  const range = $("#radiusRange");
  if (range) {
    range.value = String(radiusKm || 0);
    // mentre trascini vedi già i km, senza aspettare che lasci il dito
    range.oninput = () => {
      radiusKm = Number(range.value) || 0;
      updateRadiusLabel();
    };
    range.onchange = applyRadius;
    updateRadiusLabel();
  }

  const cityInp = $("#cityInput");
  if (cityInp) {
    cityInp.value = cityTerm;
    let cityTimer = null;
    cityInp.oninput = (e) => {
      cityTerm = e.target.value.slice(0, 40);
      localStorage.setItem("fuori.city", cityTerm);
      cityCenter = null;
      updateRadiusLabel();
      renderList();
      clearTimeout(cityTimer);
      // suggerimenti mentre scrivi
      clearTimeout(suggTimer);
      const typed = cityTerm;
      suggTimer = setTimeout(() => citySuggest(typed), 220);
      if (cityTerm.trim().length < 3 || radiusKm <= 0) return;
      cityTimer = setTimeout(async () => {
        await findCityCenter();
        updateRadiusLabel();
        renderList();
      }, 450);
    };
    cityInp.onkeydown = (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); moveSugg(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); moveSugg(-1); }
      else if (e.key === "Escape") hideSugg();
      else if (e.key === "Enter" && suggIdx >= 0) { e.preventDefault(); pickSugg(suggIdx); }
    };
    cityInp.onblur = () => setTimeout(hideSugg, 120);
  }

  const cropBox = $("#cropBox");
  let cropDrag = null;
  cropBox.onpointerdown = (e) => {
    if (!cropState) return;
    cropDrag = { x: e.clientX, y: e.clientY, ox: cropState.ox || 0, oy: cropState.oy || 0 };
    cropBox.setPointerCapture?.(e.pointerId);
    cropBox.style.cursor = "grabbing";
  };
  cropBox.onpointermove = (e) => {
    if (!cropDrag || !cropState) return;
    const c = $("#cropCanvas");
    const k = c.width / (cropBox.clientWidth || 1);
    cropState.ox = cropDrag.ox + (e.clientX - cropDrag.x) * k;
    cropState.oy = cropDrag.oy + (e.clientY - cropDrag.y) * k;
    drawCrop();
  };
  const endCropDrag = () => { cropDrag = null; if (cropBox) cropBox.style.cursor = "grab"; };
  cropBox.onpointerup = endCropDrag;
  cropBox.onpointercancel = endCropDrag;

  $("#cookieOnly").onclick = () => chooseConsent("only");
  $("#cookieAll").onclick = () => chooseConsent("all");
  if ($("#welAll")) $("#welAll").onclick = () => welcomeAll();

  $("#onbNext").onclick = () => {
    // primo pezzo del quarto passo: le categorie
    if (onbStep === 3 && !onbCatStep) {
      // nessun minimo: ognuno sceglie quello che gli pare, anche niente
      onbCatStep = true;
      onbTerm = "";
      renderOnboarding();
      return;
    }
    if (onbEdit) { saveInterests(); return; }
    if (onbStep === 3) {
      // nemmeno qui: si va avanti con quante cose si vogliono
      finishOnboarding();
      return;
    }
    onbStep++;
    renderOnboarding();
  };
  $("#onbBack").onclick = () => {
    if (onbEdit) return;
    // dal dettaglio si torna alle categorie
    if (onbStep === 3 && onbCatStep) { onbCatStep = false; renderOnboarding(); return; }
    if (onbStep > 0) { onbStep--; renderOnboarding(); }
  };
  $("#onbSkip").onclick = () => {
    if (onbEdit) { onbEdit = false; onboardingOpen = false; hide("onboarding"); return; }
    onboardingOpen = false;
    localStorage.setItem("fuori.onbDone", "1");
    hide("onboarding");
    openRegister();
  };

  $("#onbBody").onclick = (e) => {
    const cat = e.target.closest("[data-cat]");
    if (cat) {
      const id = cat.dataset.cat;
      if (onbCats.has(id)) onbCats.delete(id); else onbCats.add(id);
      renderOnbCats();
      return;
    }
    const cats = e.target.closest("[data-cats]");
    if (cats) { onbCatStep = false; renderOnboarding(); return; }
    const more = e.target.closest("[data-more]");
    if (more) {
      const id = more.dataset.more;
      if (onbOpen.has(id)) onbOpen.delete(id); else onbOpen.add(id);
      renderTaxonomy();
      return;
    }
    const chip = e.target.closest("[data-chip]");
    if (chip) { toggleOnb(chip.dataset.chip, ONB[onbStep].field); return; }
    const act = e.target.closest("[data-act]");
    if (act) { toggleOnb(act.dataset.act, "interests"); }
  };

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && (!wx || Date.now() - (wx.at || 0) > 30 * 60 * 1000)) loadWeather();
  });

  window.addEventListener("online", () => loadEvents(true));
  window.addEventListener("offline", () => toast(t("toast.offline")));
}

