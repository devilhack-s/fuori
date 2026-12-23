/* ---------- v724: hobby, generi musicali e lingue, tanti e senza limite ---------- */
// Nel profilo ognuno sceglie quanti hobby vuole, divisi per categorie comode.
// Si salvano in "interests": così li vedono anche le persone quando fai match
// e i gusti in comune funzionano davvero.
function pulisciGruppi(gruppi) {
  const visti = new Set();
  return gruppi.map((g) => ({
    n: g.n,
    items: g.items.filter(([e, nome]) => {
      const k = String(nome || "").trim();
      if (!k || visti.has(k)) return false;
      visti.add(k);
      return true;
    }).map(([e, nome]) => [e, String(nome).trim()]),
  })).filter((g) => g.items.length);
}

const HOBBY_GRUPPI = pulisciGruppi([
  { n: "Benessere e lifestyle", items: [
    ["💖", "Self love"],     ["🔮", "Astrologia"],     ["🔮", "Tarocchi"],     ["🌼", "Cura di sé"],     ["🧘", "Meditazione"],     ["💄", "Make up"],     ["🧘", "Mindfulness"],     ["🧖", "Sauna"],     ["📈", "Crescita personale"],     ["🧴", "Skincare"],     ["🕯", "Spa"],     ["🦋", "Provare cose nuove"],     ["🧘", "Yoga"],     ["🏃", "Vita attiva"]
  ] },
  { n: "Cibo e bevande", items: [
    ["🍢", "Tour gastronomici"],     ["🍴", "Cibo"],     ["☕", "Caffè"],     ["🥞", "Brunch"],     ["🍺", "Birre artigianali"],     ["🍵", "Tè"],     ["🍷", "Enogastronomia"],     ["🍣", "Sushi"],     ["🧋", "Bubble tea"],     ["🌮", "Street Food"],     ["🫐", "Açaí"],     ["🍗", "BBQ"],     ["🍜", "Pho"],     ["🥗", "Dieta vegana"],     ["🍦", "Gelato"],     ["🍱", "Cibo coreano"],     ["🍜", "Ramen"],     ["🍹", "Cocktail"],     ["🍰", "Dolci"],     ["🍸", "Mocktail"]
  ] },
  { n: "Creatività", items: [
    ["💻", "Freelancer"],     ["🗿", "Tatuaggi"],     ["🖼", "Arte"],     ["💃", "Ballare"],     ["📝", "Poesia"],     ["👟", "Sneakers"],     ["♻️", "Upcycling"],     ["👗", "Moda vintage"],     ["🎤", "A cappella"],     ["🎶", "Coro"],     ["🪄", "Content Creation"],     ["🦸", "Cosplay"],     ["🖍", "Disegnare"],     ["💼", "Imprenditoria"],     ["✈️", "Scambi culturali"],     ["📈", "Investimenti"],     ["📚", "Letteratura"],     ["🎻", "Suonare uno strumento"],     ["🎼", "Scrivere musica"],     ["🖼", "NFT"],     ["🎨", "Pittura"],     ["🏠", "Mercato immobiliare"],     ["🎤", "Cantare"],     ["✍️", "Scrittura"],     ["📷", "Fotografia"],     ["🛠", "Fai da te"],     ["🗣", "Tandem linguistico"],     ["👠", "Moda"],     ["💻", "Blogging"]
  ] },
  { n: "Fandom", items: [
    ["📼", "Cresciute negli anni '90"],     ["🏀", "NBA"],     ["⚾", "MLB"],     ["🎲", "Dungeons & Dragons"],     ["⚡", "Harry Potter"],     ["📖", "Manga"],     ["🦸", "Marvel"],     ["🏰", "Disney"],     ["🦸", "Comic-con"]
  ] },
  { n: "Gaming", items: [
    ["🎮", "Esport"],     ["🎮", "Among Us"],     ["🕹", "Atari"],     ["🎮", "Fortnite"],     ["🏆", "League of Legends"],     ["🕹", "Nintendo"],     ["🎮", "Playstation"],     ["🎮", "Roblox"],     ["🎮", "Xbox"]
  ] },
  { n: "Musica", items: [
    ["🎸", "Band musicali"],     ["🙏", "Musica gospel"],     ["🎸", "Musica rock"],     ["🇯🇵", "J-Pop"],     ["🎤", "Hip hop"],     ["🤠", "Musica country"],     ["🎸", "Musica funk"],     ["🎤", "Grime"],     ["🇬🇧", "Britpop anni '90"],     ["🪘", "Reggaeton"],     ["💻", "Musica elettronica"],     ["🤘", "Heavy metal"],     ["🎤", "Musica trap"],     ["🇰🇷", "K-Pop"],     ["🎵", "Musica"],     ["🎭", "Opera"],     ["💃", "Musica latina"],     ["🪕", "Musica folk"],     ["🔊", "Musica house"],     ["⚡", "EDM"],     ["🎵", "R&B"],     ["🎷", "Jazz"],     ["🔊", "Techno"],     ["🎤", "Musica indie"],     ["🎸", "Musica alternativa"],     ["🎤", "Musica pop"],     ["🎸", "Punk rock"],     ["🎤", "Musica rap"],     ["🎵", "Musica soul"]
  ] },
  { n: "Natura e avventure", items: [
    ["⛵", "Vela"],     ["⛷", "Sci"],     ["🏂", "Snowboarding"],     ["🍹", "Beach bar"],     ["🚤", "Moto d'acqua"],     ["🚶", "Passeggiate"],     ["🤿", "Tuffi"],     ["🚣", "Canottaggio"],     ["🌳", "Natura"],     ["🏄", "Surf"],     ["🐕", "Portare a spasso il cane"],     ["🚗", "Viaggi in auto"],     ["🛋", "Couchsurfing"],     ["🎒", "Backpacking"],     ["🤿", "Immersioni in apnea"],     ["🏔", "Montagna"],     ["🏄", "Paddle Boarding"],     ["🪂", "Parapendio"],     ["🧗", "Arrampicata su roccia"],     ["🧖", "Sauna e terme"],     ["🧺", "Picnic"],     ["✈️", "Viaggiare"],     ["⛺", "Campeggio"],     ["🎣", "Pesca"],     ["🥾", "Trekking"]
  ] },
  { n: "Passatempi da casa", items: [
    ["🎲", "Giochi da tavolo"],     ["💡", "Quiz"],     ["🍳", "Cucina"],     ["🪴", "Giardinaggio"],     ["📺", "Maratona di serie TV"],     ["🏋️", "Allenamento a casa"],     ["🎮", "Videogiochi online"],     ["🛒", "Shopping online"],     ["📚", "Leggere"],     ["🧁", "Pasticceria"]
  ] },
  { n: "Social e contenuti", items: [
    ["🎙", "Podcast"],     ["🎥", "Vlogging"],     ["😂", "Meme"],     ["🌐", "Metaverso"],     ["📌", "Pinterest"],     ["📱", "Social media"],     ["☁️", "SoundCloud"],     ["🎧", "Spotify"],     ["📱", "TikTok"],     ["📺", "Twitch"],     ["🕶", "Realtà virtuale"],     ["▶️", "YouTube"],     ["📸", "Instagram"],     ["🎬", "Netflix"],     ["✖️", "X"],     ["📝", "Scrivere un blog"]
  ] },
  { n: "Sport e fitness", items: [
    ["🏎", "Motorsport"],     ["🏋️", "Crossfit"],     ["🏃", "Atletica"],     ["🎯", "Tiro sportivo"],     ["🏒", "Hockey su ghiaccio"],     ["⚽", "Calcio"],     ["🏏", "Cricket"],     ["🏈", "Football"],     ["🏸", "Badminton"],     ["🥊", "Boxe"],     ["🏉", "Rugby"],     ["🏀", "Pallacanestro"],     ["🎾", "Tennis"],     ["🏹", "Tiro con l'arco"],     ["⚾", "Baseball"],     ["🏎", "Corse automobilistiche"],     ["📣", "Cheerleading"],     ["🐎", "Equitazione"],     ["🏋️", "Palestra"],     ["🤸", "Ginnastica"],     ["🏑", "Hockey"],     ["🏃", "Jogging"],     ["⚽", "Sport"],     ["🏃", "Maratona"],     ["🥋", "Arti marziali"],     ["🎾", "Padel"],     ["🧘", "Pilates"],     ["💃", "Pole dance"],     ["🛹", "Skateboard"],     ["🏓", "Ping Pong"],     ["🏐", "Pallavolo"],     ["🏋️", "Sollevamento pesi"],     ["🤼", "Wrestling"],     ["🚶", "Passeggiare"],     ["🏃", "Corsa"],     ["🤸", "Attività fisica"],     ["🏊", "Nuoto"],     ["🚴", "Ciclismo"],     ["🏐", "Sport da spiaggia"],     ["🏋️", "Lezioni di fitness"],     ["⛸", "Pattinaggio"],     ["🧗", "Arrampicata"]
  ] },
  { n: "TV e film", items: [
    ["🇮🇳", "Bollywood"],     ["👻", "Film Horror"],     ["👽", "Sci-Fi"],     ["😂", "Commedia"],     ["⛩", "Anime"],     ["💥", "Film d'azione"],     ["🎬", "Film d'animazione"],     ["🕵", "Polizieschi"],     ["🎥", "Documentari"],     ["🎭", "Serie drammatiche"],     ["🧙", "Film fantasy"],     ["📻", "Film indipendenti"],     ["📺", "Reality show"],     ["❤️", "Commedie romantiche"],     ["🏀", "Programmi sportivi"],     ["😱", "Thriller"],     ["🇰🇷", "Serie K-drama"],     ["🎬", "Film"]
  ] },
  { n: "Uscire la sera", items: [
    ["🎪", "Festival"],     ["🖼", "Mostre"],     ["🪩", "Discoteca"],     ["🏍", "Moto"],     ["🔑", "Escape room"],     ["🏛", "Musei"],     ["👜", "Acquisti di seconda mano"],     ["🍺", "Bar"],     ["🚗", "Cinema drive-in"],     ["🕺", "Rave"],     ["🎉", "Party"],     ["🛍", "Shopping"],     ["🤣", "Cabaret"],     ["🏠", "Feste in casa"],     ["🚗", "Macchine"],     ["📝", "Serate quiz al pub"],     ["🍻", "Pub"],     ["🎭", "Teatro"],     ["🍹", "Aperitivo"],     ["🖼", "Gallerie d'arte"],     ["🍺", "Tour dei pub"],     ["🎳", "Bowling"],     ["🎬", "Festival cinematografici"],     ["🎸", "Musica dal vivo"],     ["🛼", "Pattinaggio a rotelle"],     ["💨", "Shisha"],     ["🏘", "Sagre di paese"],     ["🎤", "Karaoke"],     ["☕", "Bar hopping"],     ["🐠", "Acquario"],     ["🎭", "Musical"],     ["🎸", "Concerti"],     ["🌃", "Vita notturna"]
  ] },
  { n: "Valori e attivismo", items: [
    ["🤝", "Volontariato"],     ["🌿", "Ambientalismo"],     ["✊", "Attivismo"],     ["⚖️", "Politica"],     ["✊", "Black Lives Matter"],     ["🗳", "Diritti degli elettori"],     ["🌍", "Cambiamento climatico"],     ["🧠", "Sensibilizzazione sulla salute mentale"],     ["🏳️‍🌈", "Diritti LGBTQIA+"],     ["♀️", "Femminismo"],     ["♿", "Diritti delle persone con disabilità"],     ["⚖️", "Parità dei diritti"],     ["⚖️", "Diritti umani"],     ["🧩", "Inclusione sociale"],     ["👥", "Attivismo sociale"],     ["🕊", "Pace nel mondo"],     ["🌱", "Attivismo giovanile"],     ["🏳️‍🌈", "Pride"]
  ] },
  { n: "Animali", items: [
    ["🐶", "Cani"],     ["🐱", "Gatti"],     ["🐴", "Cavalli"],     ["🦎", "Animali esotici"],     ["🐦", "Birdwatching"],     ["🐠", "Acquariofilia"],     ["🐾", "Volontariato al canile"],     ["🐕", "Pet therapy"],     ["🐐", "Fattoria didattica"],     ["🐇", "Conigli e roditori"],     ["🦜", "Pappagalli"],     ["🐢", "Tartarughe"]
  ] },
  { n: "Collezionismo", items: [
    ["📮", "Francobolli"],     ["🪙", "Monete"],     ["🃏", "Carte da collezione"],     ["💿", "Vinili"],     ["📚", "Fumetti"],     ["🧸", "Action figure"],     ["🪨", "Minerali"],     ["✈️", "Modellismo"],     ["📷", "Macchine fotografiche vintage"],     ["⌚", "Orologi"],     ["🎴", "Giochi di carte collezionabili"],     ["🪀", "Oggetti vintage"]
  ] },
  { n: "Lettura e scrittura", items: [
    ["📖", "Romanzi"],     ["🕵️", "Gialli e thriller"],     ["🚀", "Fantascienza"],     ["🐉", "Fantasy"],     ["📝", "Scrittura creativa"],     ["✍️", "Racconti brevi"],     ["📰", "Giornalismo"],     ["🎙️", "Storytelling"],     ["📚", "Libri usati"],     ["🧠", "Saggistica"],     ["💌", "Lettere e diari"],     ["📓", "Bullet journal"]
  ] },
  { n: "Mente e spiritualità", items: [
    ["🧘", "Yoga e meditazione"],     ["🔮", "Cristalli"],     ["🕉️", "Spiritualità orientale"],     ["🌿", "Erboristeria"],     ["🃏", "Tarocchi"],     ["✨", "Manifestazione"],     ["📔", "Diario"],     ["🧠", "Filosofia"],     ["🏛️", "Storia"],     ["🔭", "Astronomia"],     ["🌙", "Rituali e luna"],     ["💫", "Legge dell'attrazione"]
  ] },
  { n: "Casa e fai da te", items: [
    ["🔨", "Falegnameria"],     ["🧵", "Sartoria"],     ["🧶", "Maglia e uncinetto"],     ["🪴", "Piante d'appartamento"],     ["🎨", "Restauro"],     ["💡", "Elettronica fai da te"],     ["🛋️", "Arredamento"],     ["🧹", "Organizzazione casa"],     ["🍳", "Cucina casalinga"],     ["🕯️", "Candele fai da te"],     ["🪟", "Bricolage"],     ["📦", "Riutilizzo creativo"]
  ] },
  { n: "Auto, moto e motori", items: [
    ["🏎️", "Auto sportive"],     ["🏍️", "Moto"],     ["🛵", "Scooter"],     ["🚗", "Auto d'epoca"],     ["🔧", "Meccanica"],     ["🚙", "Fuoristrada"],     ["🏁", "Kart"],     ["🚲", "Cicloturismo"],     ["⛵", "Nautica"],     ["🚤", "Motoscafi"],     ["🛠️", "Tuning"],     ["🚐", "Camper e van"]
  ] }
]);

const MUSICA_GRUPPI = pulisciGruppi([
  { n: "Pop, indie e rock", items: [
    ["🎤", "Pop"],     ["🎤", "Musica pop"],     ["🇮🇹", "Musica italiana"],     ["🎶", "Cantautorato"],     ["🎸", "Indie"],     ["🎸", "Alternative"],     ["🎸", "Rock"],     ["🎸", "Classic rock"],     ["🤘", "Hard rock"],     ["🎸", "Punk"],     ["🎸", "Punk rock"],     ["🤘", "Metal"],     ["🤘", "Heavy metal"],     ["🎸", "Grunge"],     ["🌀", "Psichedelia"],     ["🎹", "Prog"],     ["🎺", "Ska"],     ["🖤", "Emo"],     ["🌫️", "Shoegaze"],     ["🎸", "Math rock"],     ["🌃", "Post-punk"],     ["🎹", "New wave"],     ["🚗", "Garage rock"],     ["🏄", "Surf rock"],     ["✨", "Hyperpop"],     ["🇬🇧", "Britpop"]
  ] },
  { n: "Urban e black", items: [
    ["🎧", "Hip hop"],     ["🎤", "Rap"],     ["🎤", "Trap"],     ["🎤", "Drill"],     ["🎵", "R&B"],     ["🎵", "Soul"],     ["🕺", "Funk"],     ["🪩", "Disco"],     ["✨", "Nu-disco"],     ["🙏", "Gospel"],     ["🎤", "Grime"],     ["🇬🇧", "UK garage"],     ["🎛️", "Boom bap"],     ["📼", "Old school hip hop"],     ["✊", "Conscious rap"],     ["🌙", "Neo soul"],     ["🌊", "Quiet storm"],     ["🔊", "Jersey club"]
  ] },
  { n: "Elettronica e dance", items: [
    ["⚡", "EDM"],     ["🔊", "House"],     ["🔊", "Deep house"],     ["🔊", "Tech house"],     ["🎹", "Techno"],     ["🌌", "Trance"],     ["💥", "Dubstep"],     ["🥁", "Drum and bass"],     ["🎛️", "Breakbeat"],     ["🔊", "Bass house"],     ["⚡", "Hardstyle"],     ["🌆", "Synthwave"],     ["📼", "Vaporwave"],     ["🌌", "Ambient"],     ["🌙", "Lo-fi"],     ["🌊", "Chillout"],     ["🌃", "Downtempo"],     ["🎷", "Trip hop"],     ["🧪", "IDM"],     ["🎛️", "Elettronica"],     ["💃", "Electro swing"],     ["🪩", "Rave"]
  ] },
  { n: "Latino e caraibico", items: [
    ["🪘", "Reggaeton"],     ["💃", "Musica latina"],     ["💃", "Salsa"],     ["💃", "Bachata"],     ["🎺", "Merengue"],     ["🪗", "Cumbia"],     ["💃", "Tango"],     ["🥁", "Samba"],     ["🎸", "Bossa nova"],     ["💃", "Mambo"],     ["🪘", "Rumba"],     ["💃", "Flamenco"],     ["🪗", "Regional Mexicano"],     ["🍑", "Perreo"],     ["🪘", "Dembow"],     ["🪗", "Champeta"],     ["🪗", "Vallenato"],     ["❤️", "Bolero"],     ["🪘", "Son cubano"],     ["🌴", "Reggae"],     ["🔊", "Dub"],     ["🪩", "Dancehall"]
  ] },
  { n: "Jazz, blues e soul", items: [
    ["🎷", "Jazz"],     ["🎺", "Swing"],     ["🎹", "Bebop"],     ["🎸", "Jazz fusion"],     ["🎷", "Smooth jazz"],     ["🎺", "Blues"],     ["🎸", "Delta blues"],     ["🎷", "Chicago blues"],     ["🎹", "Boogie woogie"],     ["🎵", "Rhythm and blues"],     ["🙏", "Gospel choir"],     ["🎤", "Doo-wop"]
  ] },
  { n: "Classica e teatro", items: [
    ["🎻", "Classica"],     ["🎭", "Opera"],     ["🎭", "Lirica"],     ["🎼", "Musica sinfonica"],     ["🎻", "Musica da camera"],     ["🎶", "Corale"],     ["🎬", "Colonne sonore"],     ["🎭", "Musical"],     ["🎼", "Avanguardia"],     ["🎹", "Neoclassica"],     ["🎸", "Opera rock"],     ["⛪", "Musica sacra"]
  ] },
  { n: "Mondo e tradizionale", items: [
    ["🪕", "Folk"],     ["🤠", "Country"],     ["🪕", "Bluegrass"],     ["🎸", "Americana"],     ["🌿", "Celtic"],     ["🎵", "Musica popolare"],     ["🌋", "Musica siciliana"],     ["🎤", "Musica napoletana"],     ["💃", "Tarantella"],     ["🏝️", "Musica sarda"],     ["🌍", "World music"],     ["🪘", "Afrobeats"],     ["🌍", "Afropop"],     ["🎸", "Highlife"],     ["🔊", "Amapiano"],     ["🇰🇷", "K-Pop"],     ["🇯🇵", "J-Pop"],     ["🇨🇳", "C-Pop"],     ["🇮🇳", "Bollywood"],     ["🕌", "Musica araba"],     ["🏛️", "Musica greca"],     ["🇹🇷", "Musica turca"],     ["🪗", "Balcanica"]
  ] },
  { n: "Anni e revival", items: [
    ["🎸", "Anni 60"],     ["🕺", "Anni 70"],     ["🕹️", "Anni 80"],     ["📼", "Anni 90"],     ["💿", "Anni 2000"],     ["🎧", "Anni 2010"],     ["💿", "Vinili"],     ["🔁", "Revival"],     ["🎤", "Cover band"]
  ] }
]);
const LINGUE_GRUPPI = pulisciGruppi([
  { n: "Le più parlate", items: [
    ["🇮🇹", "Italiano"],     ["🇬🇧", "Inglese"],     ["🇪🇸", "Spagnolo"],     ["🇫🇷", "Francese"],     ["🇩🇪", "Tedesco"],     ["🇵🇹", "Portoghese"],     ["🇷🇺", "Russo"],     ["🇨🇳", "Cinese mandarino"],     ["🇸🇦", "Arabo"],     ["🇮🇳", "Hindi"],     ["🇯🇵", "Giapponese"],     ["🇰🇷", "Coreano"],     ["🇧🇩", "Bengalese"],     ["🇮🇩", "Indonesiano"],     ["🇵🇰", "Urdu"],     ["🇹🇷", "Turco"],     ["🇻🇳", "Vietnamita"],     ["🇹🇭", "Thailandese"],     ["🇮🇷", "Persiano"],     ["🇰🇪", "Swahili"]
  ] },
  { n: "Europa", items: [
    ["🇦🇱", "Albanese"],     ["🇳🇱", "Olandese"],     ["🇵🇱", "Polacco"],     ["🇷🇴", "Rumeno"],     ["🇬🇷", "Greco"],     ["🇺🇦", "Ucraino"],     ["🇨🇿", "Ceco"],     ["🇸🇰", "Slovacco"],     ["🇭🇺", "Ungherese"],     ["🇧🇬", "Bulgaro"],     ["🇭🇷", "Croato"],     ["🇷🇸", "Serbo"],     ["🇧🇦", "Bosniaco"],     ["🇸🇮", "Sloveno"],     ["🇱🇹", "Lituano"],     ["🇱🇻", "Lettone"],     ["🇪🇪", "Estone"],     ["🇫🇮", "Finlandese"],     ["🇸🇪", "Svedese"],     ["🇳🇴", "Norvegese"],     ["🇩🇰", "Danese"],     ["🇮🇸", "Islandese"],     ["🇮🇪", "Irlandese"],     ["🏴", "Gallese"],     ["🏴", "Scozzese gaelico"],     ["🇪🇸", "Catalano"],     ["🇪🇸", "Basco"],     ["🇪🇸", "Galiziano"],     ["🇲🇹", "Maltese"],     ["🇱🇺", "Lussemburghese"],     ["🇧🇾", "Bielorusso"],     ["🇲🇰", "Macedone"],     ["🇲🇩", "Moldavo"],     ["🇲🇪", "Montenegrino"],     ["🇬🇪", "Georgiano"],     ["🇦🇲", "Armeno"],     ["🇦🇿", "Azero"],     ["🇹🇷", "Curdo"],     ["🗣️", "Yiddish"],     ["🗣️", "Romani"],     ["🗣️", "Tedesco svizzero"],     ["🗣️", "Alsaziano"],     ["🗣️", "Bretone"],     ["🗣️", "Corso"],     ["🗣️", "Occitano"]
  ] },
  { n: "Regionali italiane", items: [
    ["🇮🇹", "Sardo"],     ["🇮🇹", "Friulano"],     ["🇮🇹", "Ladino"],     ["🇮🇹", "Napoletano"],     ["🇮🇹", "Siciliano"],     ["🇮🇹", "Veneto"],     ["🇮🇹", "Lombardo"],     ["🇮🇹", "Piemontese"],     ["🇮🇹", "Ligure"],     ["🇮🇹", "Emiliano-romagnolo"],     ["🇮🇹", "Toscano"],     ["🇮🇹", "Calabrese"],     ["🇮🇹", "Pugliese"]
  ] },
  { n: "Asia e Pacifico", items: [
    ["🇨🇳", "Cinese cantonese"],     ["🇹🇼", "Cinese taiwanese"],     ["🇲🇳", "Mongolo"],     ["🇳🇵", "Nepalese"],     ["🇱🇰", "Singalese"],     ["🇮🇳", "Tamil"],     ["🇮🇳", "Telugu"],     ["🇮🇳", "Marathi"],     ["🇮🇳", "Gujarati"],     ["🇮🇳", "Punjabi"],     ["🇮🇳", "Kannada"],     ["🇮🇳", "Malayalam"],     ["🇲🇲", "Birmano"],     ["🇰🇭", "Khmer"],     ["🇱🇦", "Lao"],     ["🇲🇾", "Malese"],     ["🇵🇭", "Tagalog"],     ["🇮🇩", "Giavanese"],     ["🇰🇿", "Kazako"],     ["🇺🇿", "Uzbeco"],     ["🇰🇬", "Kirghiso"],     ["🇹🇯", "Tagico"],     ["🇹🇲", "Turkmeno"],     ["🇦🇫", "Pashto"],     ["🇵🇰", "Sindhi"],     ["🇧🇹", "Dzongkha"],     ["🇸🇬", "Hokkien"]
  ] },
  { n: "Africa e Medio Oriente", items: [
    ["🇮🇱", "Ebraico"],     ["🇪🇹", "Amarico"],     ["🇪🇹", "Tigrino"],     ["🇸🇴", "Somalo"],     ["🇳🇬", "Hausa"],     ["🇳🇬", "Yoruba"],     ["🇳🇬", "Igbo"],     ["🇿🇦", "Zulu"],     ["🇿🇦", "Xhosa"],     ["🇿🇦", "Afrikaans"],     ["🇬🇭", "Twi"],     ["🇸🇳", "Wolof"],     ["🇲🇱", "Bambara"],     ["🇷🇼", "Kinyarwanda"],     ["🇿🇼", "Shona"],     ["🇪🇹", "Oromo"],     ["🇩🇿", "Berbero"],     ["🇲🇦", "Tamazight"],     ["🇪🇬", "Arabo egiziano"],     ["🇱🇧", "Arabo levantino"],     ["🇸🇦", "Arabo del Golfo"],     ["🇮🇶", "Arabo iracheno"],     ["🇲🇦", "Darija"],     ["🇮🇷", "Dari"]
  ] },
  { n: "Americhe e Oceania", items: [
    ["🇵🇪", "Quechua"],     ["🇵🇾", "Guarani"],     ["🇲🇽", "Nahuatl"],     ["🇲🇽", "Maya"],     ["🇭🇹", "Creolo haitiano"],     ["🇦🇼", "Papiamento"],     ["🇳🇿", "Maori"],     ["🇺🇸", "Hawaiano"],     ["🇫🇯", "Figiano"],     ["🇼🇸", "Samoano"],     ["🇹🇴", "Tongano"],     ["🇦🇺", "Aborigeno australiano"],     ["🇺🇸", "Lingua dei segni americana"]
  ] },
  { n: "Segni e altre", items: [
    ["🤟", "Lingua dei segni italiana (LIS)"],     ["🤟", "Lingua dei segni francese"],     ["🤟", "Lingua dei segni spagnola"],     ["🤟", "Lingua dei segni tedesca"],     ["🤟", "Lingua dei segni internazionale"],     ["⠿", "Braille"],     ["🌐", "Esperanto"],     ["🏛️", "Latino"],     ["🏛️", "Greco antico"],     ["🕉️", "Sanscrito"],     ["🌍", "Interlingua"],     ["🧏", "Lingua dei segni"],     ["🤲", "Lingua dei segni tattile"]
  ] }
]);

const MUSICA_GENERI = MUSICA_GRUPPI.flatMap((g) => g.items);
const LINGUE = LINGUE_GRUPPI.flatMap((g) => g.items);
function mappaEmoji(gruppi) {
  const m = {};
  for (const g of gruppi) for (const [e, n] of g.items) if (!m[n]) m[n] = e;
  return m;
}
const HOBBY_EMOJI = mappaEmoji(HOBBY_GRUPPI);
const MUSICA_EMOJI = mappaEmoji(MUSICA_GRUPPI);
const LINGUE_EMOJI = mappaEmoji(LINGUE_GRUPPI);

let hobbySel = [];
let hobbyTerm = "";
let hobbyCat = "all";
let musicSel = [];
let lingueSel = [];
const SCELTA_CAT = { music: "all", lingue: "all" };

function paintProfileHobby() {
  const box = $("#profileHobbyChips");
  if (!box) return;
  const list = (person && person.interests) || [];
  const count = $("#profileHobbyCount");
  if (count) count.textContent = String(list.length);
  box.innerHTML = list.length
    ? list.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")
    : `<p class="pf-hobby-empty">Scegli quello che ti piace: così trovi persone con i tuoi stessi gusti.</p>`;
}

function paintProfileMusica() {
  const box = $("#profileMusicChips");
  if (!box) return;
  const list = (person && person.music) || [];
  const c = $("#profileMusicCount");
  if (c) c.textContent = String(list.length);
  box.innerHTML = list.length
    ? list.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")
    : `<p class="pf-hobby-empty">Nessun genere scelto: aggiungi quelli che ascolti di più.</p>`;
}

function paintProfileLingue() {
  const box = $("#profileLingueChips");
  if (!box) return;
  const list = (person && person.languages) || [];
  const c = $("#profileLingueCount");
  if (c) c.textContent = String(list.length);
  box.innerHTML = list.length
    ? list.map((x) => `<span class="mp-chip">${esc(x)}</span>`).join("")
    : `<p class="pf-hobby-empty">Aggiungi le lingue che parli.</p>`;
}

function paintProfileScelte() {
  paintProfileMusica();
  paintProfileLingue();
  paintProfileHobby();
}

// ---------- hobby: nessun limite, categorie compatte e righe che scorrono di lato ----------
function apriHobby() {
  if (!person) { openRegister(); return; }
  hobbySel = [...(person.interests || [])];
  hobbyTerm = "";
  hobbyCat = (HOBBY_GRUPPI[0] && HOBBY_GRUPPI[0].n) || "all";
  const inp = $("#hobbySearch");
  if (inp) inp.value = "";
  disegnaHobby();
  show("hobby");
}

function paintHobbyScelti() {
  const count = $("#hobbyCount");
  if (count) count.textContent = String(hobbySel.length);
  const chosen = $("#hobbyChosen");
  if (chosen) {
    chosen.innerHTML = hobbySel.length
      ? hobbySel.map((x) => `<button type="button" class="hb-ch" data-hb-rm="${esc(x)}"><span aria-hidden="true">${HOBBY_EMOJI[x] || "✨"}</span>${esc(x)} <i>×</i></button>`).join("")
      : `<span class="hb-none">Ancora nessun hobby scelto</span>`;
    chosen.querySelectorAll("[data-hb-rm]").forEach((b) => { b.onclick = () => toggleHobby(b.dataset.hbRm); });
  }
}

function aggiornaHobbyBottoni() {
  document.querySelectorAll("#hobbyGroups [data-hb]").forEach((b) => {
    b.classList.toggle("on", hobbySel.includes(b.dataset.hb));
  });
  paintHobbyScelti();
}

function disegnaHobby() {
  paintHobbyScelti();
  const term = piega(hobbyTerm).trim();
  const attiva = term ? "all" : hobbyCat;
  const cbox = $("#hobbyCats");
  if (cbox) {
    cbox.innerHTML = `<button type="button" class="hb-cat${attiva === "all" ? " on" : ""}" data-hb-cat="all">Tutte</button>` +
      HOBBY_GRUPPI.map((g) => `<button type="button" class="hb-cat${attiva === g.n ? " on" : ""}" data-hb-cat="${esc(g.n)}">${esc(g.n)}</button>`).join("");
    cbox.querySelectorAll("[data-hb-cat]").forEach((b) => {
      b.onclick = () => { hobbyCat = b.dataset.hbCat; disegnaHobby(); };
    });
  }
  const box = $("#hobbyGroups");
  if (!box) return;
  const parti = [];
  for (const g of HOBBY_GRUPPI) {
    if (attiva !== "all" && g.n !== attiva) continue;
    const items = g.items.filter(([, nome]) => !term || piega(nome).includes(term));
    if (!items.length) continue;
    parti.push(`<section class="hb-group">
      <h3>${esc(g.n)}</h3>
      <div class="hb-items hb-rail">${items.map(([e, n]) => `<button type="button" class="hb-item${hobbySel.includes(n) ? " on" : ""}" data-hb="${esc(n)}"><span aria-hidden="true">${e}</span>${esc(n)}</button>`).join("")}</div>
    </section>`);
  }
  box.innerHTML = parti.join("") || `<p class="muted">Nessun hobby trovato. Prova con un'altra parola.</p>`;
  box.querySelectorAll("[data-hb]").forEach((b) => { b.onclick = () => toggleHobby(b.dataset.hb); });
}

let hobbyBusy = false;
async function toggleHobby(nome) {
  if (!nome || !person || hobbyBusy) return;
  const prima = [...hobbySel];
  if (hobbySel.includes(nome)) hobbySel = hobbySel.filter((x) => x !== nome);
  else hobbySel = hobbySel.concat(nome);
  hobbyBusy = true;
  person.interests = [...hobbySel];
  save(K.person, person);
  aggiornaHobbyBottoni();
  paintProfileHobby();
  try {
    await api("/profile", { method: "POST", body: JSON.stringify({ email: person.email, device, interests: hobbySel }) });
  } catch (err) {
    hobbySel = prima;
    person.interests = [...prima];
    save(K.person, person);
    paintProfileHobby();
    aggiornaHobbyBottoni();
    toastErr((err && err.data && err.data.error) || t("toast.error"));
  } finally {
    hobbyBusy = false;
  }
}

/* ---------- generi musicali e lingue: categorie compatte e righe orizzontali ---------- */
function sceltaDati(tipo) {
  if (tipo === "music") {
    return { gruppi: MUSICA_GRUPPI, sel: musicSel, box: "#musicGroups", cats: "#musicCats", chosen: "#musicChosen", count: "#musicCount", key: "music", emoji: MUSICA_EMOJI, paint: paintProfileMusica, catKey: "music", tipo: "music" };
  }
  return { gruppi: LINGUE_GRUPPI, sel: lingueSel, box: "#lingueGroups", cats: "#lingueCats", chosen: "#lingueChosen", count: "#lingueCount", key: "languages", emoji: LINGUE_EMOJI, paint: paintProfileLingue, catKey: "lingue", tipo: "lingue" };
}

function apriScelta(tipo) {
  if (!person) { openRegister(); return; }
  if (tipo === "music") musicSel = [...(person.music || [])];
  else lingueSel = [...(person.languages || [])];
  const primo = tipo === "music" ? MUSICA_GRUPPI[0] : LINGUE_GRUPPI[0];
  SCELTA_CAT[tipo === "music" ? "music" : "lingue"] = (primo && primo.n) || "all";
  disegnaScelta(tipo);
  show(tipo === "music" ? "music" : "lingue");
}

function paintSceltaScelti(tipo) {
  const d = sceltaDati(tipo);
  const count = $(d.count);
  if (count) count.textContent = String(d.sel.length);
  const chosen = $(d.chosen);
  if (!chosen) return;
  chosen.innerHTML = d.sel.length
    ? d.sel.map((x) => `<button type="button" class="hb-ch" data-sc-rm="${esc(x)}" data-sc-tipo="${tipo}"><span aria-hidden="true">${d.emoji[x] || "✨"}</span>${esc(x)} <i>×</i></button>`).join("")
    : `<span class="hb-none">${tipo === "music" ? "Nessun genere scelto" : "Nessuna lingua scelta"}</span>`;
  chosen.querySelectorAll("[data-sc-rm]").forEach((b) => { b.onclick = () => toggleScelta(tipo, b.dataset.scRm); });
}

function aggiornaSceltaBottoni(tipo) {
  const d = sceltaDati(tipo);
  document.querySelectorAll(`${d.box} [data-sc-item]`).forEach((b) => {
    b.classList.toggle("on", d.sel.includes(b.dataset.scItem));
  });
  paintSceltaScelti(tipo);
}

function disegnaScelta(tipo) {
  const d = sceltaDati(tipo);
  paintSceltaScelti(tipo);
  const attiva = SCELTA_CAT[d.catKey] || "all";
  const cbox = $(d.cats);
  if (cbox) {
    cbox.innerHTML = `<button type="button" class="hb-cat${attiva === "all" ? " on" : ""}" data-sc-cat="all">Tutte</button>` +
      d.gruppi.map((g) => `<button type="button" class="hb-cat${attiva === g.n ? " on" : ""}" data-sc-cat="${esc(g.n)}">${esc(g.n)}</button>`).join("");
    cbox.querySelectorAll("[data-sc-cat]").forEach((b) => {
      b.onclick = () => { SCELTA_CAT[d.catKey] = b.dataset.scCat; disegnaScelta(tipo); };
    });
  }
  const box = $(d.box);
  if (!box) return;
  const parti = [];
  for (const g of d.gruppi) {
    if (attiva !== "all" && g.n !== attiva) continue;
    parti.push(`<section class="hb-group">
      <h3>${esc(g.n)}</h3>
      <div class="hb-items hb-rail">${g.items.map(([e, n]) => `<button type="button" class="hb-item${d.sel.includes(n) ? " on" : ""}" data-sc-item="${esc(n)}" data-sc-tipo="${tipo}"><span aria-hidden="true">${e}</span>${esc(n)}</button>`).join("")}</div>
    </section>`);
  }
  box.innerHTML = parti.join("");
  box.querySelectorAll("[data-sc-item]").forEach((b) => { b.onclick = () => toggleScelta(tipo, b.dataset.scItem); });
}

let sceltaBusy = false;
async function toggleScelta(tipo, nome) {
  if (!nome || !person || sceltaBusy) return;
  const d = sceltaDati(tipo);
  const prima = [...d.sel];
  const i = d.sel.indexOf(nome);
  if (i >= 0) d.sel.splice(i, 1); else d.sel.push(nome);
  if (tipo === "music") musicSel = d.sel; else lingueSel = d.sel;
  sceltaBusy = true;
  person[d.key] = [...d.sel];
  save(K.person, person);
  d.paint();
  aggiornaSceltaBottoni(tipo);
  try {
    await api("/profile", { method: "POST", body: JSON.stringify({ email: person.email, device, music: musicSel, languages: lingueSel }) });
  } catch (err) {
    if (tipo === "music") musicSel = prima; else lingueSel = prima;
    person[d.key] = [...prima];
    save(K.person, person);
    d.paint();
    aggiornaSceltaBottoni(tipo);
    toastErr((err && err.data && err.data.error) || t("toast.error"));
  } finally {
    sceltaBusy = false;
  }
}

(function init708() {
  const ib = $("#interestsBtn");
  if (ib) ib.onclick = apriHobby;
  const hs = $("#hobbySearch");
  if (hs) hs.oninput = () => { hobbyTerm = hs.value; disegnaHobby(); };
  const mb = $("#musicBtn");
  if (mb) mb.onclick = () => apriScelta("music");
  const lb = $("#lingueBtn");
  if (lb) lb.onclick = () => apriScelta("lingue");
  if (person) paintProfileScelte();
})();
