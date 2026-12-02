/* ---------- v594: la mascotte al posto della scritta AI ---------- */
const MASCOT_LINES = [
  "Dimmi cosa ti va di fare: ti trovo qualcosa vicino a te.",
  "Hai voglia di uscire? Ti mostro gli eventi di oggi.",
  "C'è qualcosa che fa per te, vicino a te: vuoi che te lo mostri?",
  "Cerchi compagnia per stasera? Posso cercarti qualcosa.",
  "Dimmi che tipo di giornata vuoi: ti propongo io qualcosa.",
  "Vuoi provare qualcosa di nuovo o rimettere qualcosa che ti piaceva?",
];

function mascotteOra() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "Buongiorno: oggi che tipo di giornata vuoi?";
  if (h >= 12 && h < 18) return "Buon pomeriggio: ti va di fare qualcosa oggi?";
  if (h >= 18 && h < 23) return "Stasera hai voglia di uscire o di stare tranquillo?";
  return "Ancora sveglio: domani ti va di fare qualcosa?";
}

let mascotTimer = 0;
let mascotChiusaOra = false;

