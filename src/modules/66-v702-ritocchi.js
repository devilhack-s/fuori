/* ---------- v702: ritocchi (traduzioni delle scritte nuove, piccoli aiuti) ---------- */
// Le zone nuove (Incontri, Match, profilo, filtri) hanno molte scritte fisse in
// italiano dentro il codice. Qui, per le lingue diverse dall'italiano, le
// traduciamo appena compaiono: così non resta metà italiano e metà tradotto.
const T702 = {
  "Incontri": ["Meet", "Encuentros", "Encontros"],
  "Persone con i tuoi interessi, vicino a te.": ["People with your interests, close to you.", "Personas con tus intereses, cerca de ti.", "Pessoas com os seus interesses, perto de você."],
  "Chi c'è fuori": ["Who's out there", "Quién hay fuera", "Quem está fora"],
  "Chi cerco": ["Who I'm looking for", "A quién busco", "Quem procuro"],
  "I filtri, tutti qui": ["All filters, right here", "Los filtros, todos aquí", "Os filtros, todos aqui"],
  "Chi": ["Who", "Quién", "Quem"],
  "Tutti": ["Everyone", "Todos", "Todos"],
  "Donne": ["Women", "Mujeres", "Mulheres"],
  "Uomini": ["Men", "Hombres", "Homens"],
  "Età": ["Age", "Edad", "Idade"],
  "Da": ["From", "Desde", "De"],
  "A": ["To", "Hasta", "Até"],
  "Entro": ["Within", "Hasta", "Até"],
  "Interessi": ["Interests", "Intereses", "Interesses"],
  "Tutta la zona": ["Whole area", "Toda la zona", "Toda a zona"],
  "Puoi scegliere fino a 3 interessi.": ["You can pick up to 3 interests.", "Puedes elegir hasta 3 intereses.", "Pode escolher até 3 interesses."],
  "Azzera": ["Reset", "Restablecer", "Limpar"],
  "Mostra le persone": ["Show people", "Mostrar personas", "Mostrar pessoas"],
  "Cambia": ["Change", "Cambiar", "Mudar"],
  "Persone": ["People", "Personas", "Pessoas"],
  "Persone": ["People", "Personas", "Pessoas"],
  "Cerco le persone giuste…": ["Looking for the right people…", "Buscando a las personas adecuadas…", "Procurando as pessoas certas…"],
  "Riprova": ["Try again", "Reintentar", "Tentar de novo"],
  "Allarga la zona o togli un interesse: c'è sempre qualcuno che aspetta un ciao.": ["Widen the area or remove an interest: someone is always waiting for a hello.", "Amplía la zona o quita un interés: siempre hay alguien esperando un saludo.", "Amplie a zona ou tire um interesse: há sempre alguém à espera de um olá."],
  "Hai conosciuto tutti per ora": ["You've met everyone for now", "Por ahora has conocido a todos", "Por agora conheceu todos"],
  "Nessuno nuovo con questi filtri": ["Nobody new with these filters", "Nadie nuevo con estos filtros", "Ninguém novo com estes filtros"],
  "Che cosa vi va?": ["What would you like to do?", "¿Qué os apetece?", "O que vos apetece?"],
  "Scriviti": ["Message", "Escribir", "Mensagem"],
  "Scriviti": ["Message", "Escribir", "Mensagem"],
  "Organizza insieme": ["Organise together", "Organizar juntos", "Organizar juntos"],
  "È un match": ["It's a match", "Es un match", "É um match"],
  "Il vostro match": ["Your match", "Vuestro match", "O vosso match"],
  "Vi siete scelti.": ["You chose each other.", "Os habéis elegido.", "Escolheram-se um ao outro."],
  "Rompi il ghiaccio: raccontatevi l'ultima cosa bella che avete fatto.": ["Break the ice: tell each other the last nice thing you did.", "Rompe el hielo: contad la última cosa bonita que hicisteis.", "Quebra o gelo: contem a última coisa boa que fizeram."],
  "Scrivi qualcosa…": ["Write something…", "Escribe algo…", "Escreva algo…"],
  "Invia": ["Send", "Enviar", "Enviar"],
  "Carico i messaggi…": ["Loading messages…", "Cargando mensajes…", "A carregar mensagens…"],
  "Carico le chat…": ["Loading chats…", "Cargando chats…", "A carregar chats…"],
  "Ancora nessuna chat": ["No chats yet", "Aún no hay chats", "Ainda não há chats"],
  "Ditevi qualcosa": ["Say something", "Decíos algo", "Digam algo"],
  "Avete scelto la stessa idea": ["You chose the same idea", "Habéis elegido la misma idea", "Escolheram a mesma ideia"],
  "I tuoi progressi": ["Your progress", "Tus progresos", "O seu progresso"],
  "Livello, punti, trofei e statistiche": ["Level, points, trophies and stats", "Nivel, puntos, trofeos y estadísticas", "Nível, pontos, troféus e estatísticas"],
  "I vostri match": ["Your matches", "Vuestros matches", "Os vossos matches"],
  "Con chi hai già fatto match": ["People you matched with", "Con quién ya has hecho match", "Com quem já fez match"],
  "match": ["matches", "matches", "matches"],
  "Trofei": ["Trophies", "Trofeos", "Troféus"],
  "Le tue foto": ["Your photos", "Tus fotos", "As suas fotos"],
  "creati": ["created", "creados", "criados"],
  "partecipati": ["joined", "participados", "participados"],
  "foto": ["photos", "fotos", "fotos"],
  "La tua scelta:": ["Your choice:", "Tu elección:", "A sua escolha:"],
  "Aspetti la sua.": ["Waiting for theirs.", "Esperas la suya.", "À espera da dele."],
};

function traduci702(root) {
  if (typeof lang === "undefined" || lang === "it") return;
  const i = lang === "en" ? 0 : lang === "es" ? 1 : 2;
  const map = {};
  for (const k in T702) map[k] = T702[k][i];
  const base = root && root.nodeType === 1 ? root : document.body;
  if (!base) return;
  const w = document.createTreeWalker(base, NodeFilter.SHOW_TEXT);
  const nodi = [];
  while (w.nextNode()) nodi.push(w.currentNode);
  for (const n of nodi) {
    const s = n.nodeValue || "";
    const tr = s.trim();
    if (!tr || !map[tr] || /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentElement?.tagName || "")) continue;
    const a = s.indexOf(tr);
    n.nodeValue = s.slice(0, a) + map[tr] + s.slice(a + tr.length);
  }
}

(function avviaTraduci702() {
  if (typeof lang !== "undefined" && lang !== "it") {
    setTimeout(() => traduci702(), 400);
    try {
      new MutationObserver((ms) => {
        if (lang === "it") return;
        for (const m of ms) for (const n of m.addedNodes) {
          if (n.nodeType === 1) traduci702(n);
          else if (n.nodeType === 3 && n.parentElement) traduci702(n.parentElement);
        }
      }).observe(document.body, { childList: true, subtree: true });
    } catch {}
  }
})();
