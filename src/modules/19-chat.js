/* ---------- chat ---------- */
let chatOpen = false;
let chatId = null;
let unread = {}; // quanti messaggi nuovi, evento per evento
let msgReacts = {}; // reaction per messaggio
const STICKER_PACK = [
  { id: "love", emoji: "❤️" }, { id: "party", emoji: "🎉" }, { id: "fire", emoji: "🔥" }, { id: "lol", emoji: "😂" },
  { id: "wow", emoji: "😮" }, { id: "cry", emoji: "😢" }, { id: "clap", emoji: "👏" }, { id: "dance", emoji: "💃" },
  { id: "star", emoji: "⭐" }, { id: "think", emoji: "🤔" }, { id: "cool", emoji: "😎" }, { id: "hug", emoji: "🤗" },
  { id: "cake", emoji: "🎂" }, { id: "coffee", emoji: "☕" }, { id: "pizza", emoji: "🍕" }, { id: "wave", emoji: "👋" },
];
const REACT_EMOJI = ["❤️", "😂", "👍", "😮", "😢", "🔥"];
let unreadTimer = null;
let chatBusy = false; // una sola richiesta di chat per volta
let typingSentAt = 0; // per non tempestare il server a ogni tasto


