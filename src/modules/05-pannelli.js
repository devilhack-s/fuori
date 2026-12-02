/* ---------- pannelli ---------- */
const openSheets = new Set();
// i pannelli aperti, dal più in basso al più in alto: "indietro" chiude sempre l'ultimo
let strati = [];
let segnaleStoria = false;   // nella storia c'è un segnale pronto per il tasto indietro
let ignoraIndietro = 0;      // quando tolgo io il segnale, il ritorno non deve chiudere altro

