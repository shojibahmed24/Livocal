'use strict';

/** Browser voice room (host + guest) for F7.1 — no translation. */

import { scriptJson } from './safe_json.js';

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ROOM_STRINGS = {
  en: {
    joinTitle: 'Join {name}',
    guestRoomTitle: 'Guest room — {name}',
    joinCall: 'Join call',
    guestRoom: 'Guest room',
    talkingWith: 'Talking with {name}',
    shareHint: 'Share the link — guests join from their browser.',
    ready: 'Ready',
    guestLink: 'Guest link',
    copyLink: 'Copy link',
    copied: 'Copied',
    startMic: 'Start microphone',
    leave: 'Leave',
    note: 'Browser rooms are voice-only. For live translation, both people need the Livocal app.',
    footer: 'Voice only · Powered by Livocal',
    connecting: 'Connecting…',
    waiting: 'Waiting for the other side…',
    connected: 'Connected',
    disconnected: 'Disconnected',
    failed: 'Failed',
    micFailed: 'Microphone access failed: {error}',
    otherLeft: 'Other side left',
    notAnswered: 'Not answered',
    hostUnavailable: 'Host is unavailable right now.',
    roomFull: 'This room already has two people.',
    left: 'Left',
    ringing: 'Ringing…',
    guestJoined: 'Guest joined',
  },
  bn: {
    joinTitle: '{name}-এ যোগ দিন',
    guestRoomTitle: 'গেস্ট রুম — {name}',
    joinCall: 'কলে যোগ দিন',
    guestRoom: 'গেস্ট রুম',
    talkingWith: '{name}-এর সাথে কথা হচ্ছে',
    shareHint: 'লিংকটি শেয়ার করুন — গেস্টরা ব্রাউজার থেকে যোগ দেবেন।',
    ready: 'প্রস্তুত',
    guestLink: 'গেস্ট লিংক',
    copyLink: 'লিংক কপি',
    copied: 'কপি হয়েছে',
    startMic: 'মাইক্রোফোন চালু করুন',
    leave: 'বেরিয়ে যান',
    note: 'ব্রাউজার রুমে শুধু ভয়েস চলে। লাইভ অনুবাদের জন্য দুজনেরই Livocal অ্যাপ দরকার।',
    footer: 'শুধু ভয়েস · Livocal দ্বারা',
    connecting: 'সংযোগ হচ্ছে…',
    waiting: 'অপর পাশের অপেক্ষায়…',
    connected: 'সংযুক্ত',
    disconnected: 'সংযোগ বিচ্ছিন্ন',
    failed: 'ব্যর্থ',
    micFailed: 'মাইক্রোফোন ব্যবহার করা যায়নি: {error}',
    otherLeft: 'অপর পাশ চলে গেছে',
    notAnswered: 'উত্তর দেওয়া হয়নি',
    hostUnavailable: 'হোস্ট এখন উপলব্ধ নন।',
    roomFull: 'এই রুমে ইতিমধ্যে দুজন আছেন।',
    left: 'বেরিয়ে গেছেন',
    ringing: 'রিং হচ্ছে…',
    guestJoined: 'গেস্ট যোগ দিয়েছেন',
  },
  hi: {
    joinTitle: '{name} से जुड़ें',
    guestRoomTitle: 'गेस्ट रूम — {name}',
    joinCall: 'कॉल से जुड़ें',
    guestRoom: 'गेस्ट रूम',
    talkingWith: '{name} से बात हो रही है',
    shareHint: 'लिंक साझा करें — गेस्ट ब्राउज़र से जुड़ेंगे।',
    ready: 'तैयार',
    guestLink: 'गेस्ट लिंक',
    copyLink: 'लिंक कॉपी करें',
    copied: 'कॉपी हो गया',
    startMic: 'माइक्रोफ़ोन शुरू करें',
    leave: 'छोड़ें',
    note: 'ब्राउज़र रूम में केवल आवाज़ होती है। लाइव अनुवाद के लिए दोनों को Livocal ऐप चाहिए।',
    footer: 'केवल आवाज़ · Livocal द्वारा',
    connecting: 'कनेक्ट हो रहा है…',
    waiting: 'दूसरी ओर की प्रतीक्षा…',
    connected: 'कनेक्टेड',
    disconnected: 'डिस्कनेक्ट',
    failed: 'विफल',
    micFailed: 'माइक्रोफ़ोन उपलब्ध नहीं: {error}',
    otherLeft: 'दूसरी ओर चली गई',
    notAnswered: 'उत्तर नहीं मिला',
    hostUnavailable: 'होस्ट अभी उपलब्ध नहीं हैं।',
    roomFull: 'इस रूम में पहले से दो लोग हैं।',
    left: 'छोड़ दिया',
    ringing: 'रिंग हो रहा है…',
    guestJoined: 'गेस्ट जुड़ गया',
  },
  ar: {
    joinTitle: 'انضم إلى {name}',
    guestRoomTitle: 'غرفة الضيف — {name}',
    joinCall: 'انضم إلى المكالمة',
    guestRoom: 'غرفة الضيف',
    talkingWith: 'تتحدث مع {name}',
    shareHint: 'شارك الرابط — ينضم الضيوف من متصفحهم.',
    ready: 'جاهز',
    guestLink: 'رابط الضيف',
    copyLink: 'نسخ الرابط',
    copied: 'تم النسخ',
    startMic: 'تشغيل الميكروفون',
    leave: 'مغادرة',
    note: 'غرف المتصفح صوتية فقط. للترجمة المباشرة يحتاج الطرفان إلى تطبيق Livocal.',
    footer: 'صوت فقط · بدعم Livocal',
    connecting: 'جارٍ الاتصال…',
    waiting: 'في انتظار الطرف الآخر…',
    connected: 'متصل',
    disconnected: 'انقطع الاتصال',
    failed: 'فشل',
    micFailed: 'تعذر الوصول إلى الميكروفون: {error}',
    otherLeft: 'غادر الطرف الآخر',
    notAnswered: 'لم يتم الرد',
    hostUnavailable: 'المضيف غير متاح الآن.',
    roomFull: 'هذه الغرفة تضم شخصين بالفعل.',
    left: 'غادر',
    ringing: 'يرن…',
    guestJoined: 'انضم الضيف',
  },
  es: {
    joinTitle: 'Unirse a {name}',
    guestRoomTitle: 'Sala de invitados — {name}',
    joinCall: 'Unirse a la llamada',
    guestRoom: 'Sala de invitados',
    talkingWith: 'Hablando con {name}',
    shareHint: 'Comparte el enlace: los invitados entran desde su navegador.',
    ready: 'Listo',
    guestLink: 'Enlace de invitado',
    copyLink: 'Copiar enlace',
    copied: 'Copiado',
    startMic: 'Iniciar micrófono',
    leave: 'Salir',
    note: 'Las salas del navegador son solo de voz. Para traducción en vivo, ambos necesitan la app Livocal.',
    footer: 'Solo voz · Con tecnología de Livocal',
    connecting: 'Conectando…',
    waiting: 'Esperando a la otra parte…',
    connected: 'Conectado',
    disconnected: 'Desconectado',
    failed: 'Error',
    micFailed: 'No se pudo acceder al micrófono: {error}',
    otherLeft: 'La otra parte se fue',
    notAnswered: 'Sin respuesta',
    hostUnavailable: 'El anfitrión no está disponible ahora.',
    roomFull: 'Esta sala ya tiene dos personas.',
    left: 'Salió',
    ringing: 'Sonando…',
    guestJoined: 'El invitado se unió',
  },
  fr: {
    joinTitle: 'Rejoindre {name}',
    guestRoomTitle: 'Salle d’invité — {name}',
    joinCall: 'Rejoindre l’appel',
    guestRoom: 'Salle d’invité',
    talkingWith: 'En conversation avec {name}',
    shareHint: 'Partagez le lien — les invités rejoignent depuis leur navigateur.',
    ready: 'Prêt',
    guestLink: 'Lien invité',
    copyLink: 'Copier le lien',
    copied: 'Copié',
    startMic: 'Démarrer le micro',
    leave: 'Quitter',
    note: 'Les salles navigateur sont vocales uniquement. Pour la traduction en direct, les deux personnes ont besoin de l’app Livocal.',
    footer: 'Voix uniquement · Propulsé par Livocal',
    connecting: 'Connexion…',
    waiting: 'En attente de l’autre côté…',
    connected: 'Connecté',
    disconnected: 'Déconnecté',
    failed: 'Échec',
    micFailed: 'Accès au micro impossible : {error}',
    otherLeft: 'L’autre côté est parti',
    notAnswered: 'Pas de réponse',
    hostUnavailable: 'L’hôte est indisponible pour le moment.',
    roomFull: 'Cette salle contient déjà deux personnes.',
    left: 'Quitté',
    ringing: 'Sonnerie…',
    guestJoined: 'L’invité a rejoint',
  },
  de: {
    joinTitle: '{name} beitreten',
    guestRoomTitle: 'Gasteraum — {name}',
    joinCall: 'Anruf beitreten',
    guestRoom: 'Gasteraum',
    talkingWith: 'Gespräch mit {name}',
    shareHint: 'Teile den Link — Gäste treten über ihren Browser bei.',
    ready: 'Bereit',
    guestLink: 'Gastlink',
    copyLink: 'Link kopieren',
    copied: 'Kopiert',
    startMic: 'Mikrofon starten',
    leave: 'Verlassen',
    note: 'Browser-Räume sind nur Sprache. Für Live-Übersetzung brauchen beide die Livocal-App.',
    footer: 'Nur Sprache · Mit Livocal',
    connecting: 'Verbinden…',
    waiting: 'Warten auf die andere Seite…',
    connected: 'Verbunden',
    disconnected: 'Getrennt',
    failed: 'Fehlgeschlagen',
    micFailed: 'Kein Mikrofonzugriff: {error}',
    otherLeft: 'Andere Seite hat verlassen',
    notAnswered: 'Keine Antwort',
    hostUnavailable: 'Der Gastgeber ist gerade nicht verfügbar.',
    roomFull: 'Dieser Raum hat bereits zwei Personen.',
    left: 'Verlassen',
    ringing: 'Klingelt…',
    guestJoined: 'Gast ist beigetreten',
  },
};

export function renderRoomPage({
  role,
  roomId,
  token,
  peerName,
  guestUrl,
  assetVersion = '',
  nonce = '',
  lang = 'en',
}) {
  const isHost = role === 'host';
  const strings = ROOM_STRINGS[lang] || ROOM_STRINGS.en;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const name = esc(peerName || 'Livocal');
  const fill = (text) => text.replace('{name}', () => name);
  const title = fill(isHost ? strings.guestRoomTitle : strings.joinTitle);
  const brandHref = `/site/brand.css${assetVersion ? `?v=${esc(assetVersion)}` : ''}`;
  const logoHref = `/site/logo.svg${assetVersion ? `?v=${esc(assetVersion)}` : ''}`;
  const shareBlock = isHost
    ? `<div class="share">
        <label for="guestUrl">${esc(strings.guestLink)}</label>
        <input id="guestUrl" readonly value="${esc(guestUrl)}">
        <button class="btn btn--ghost" id="copyBtn" type="button">${esc(strings.copyLink)}</button>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="${esc(lang)}" dir="${dir}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#04070d">
<link rel="stylesheet" href="${brandHref}">
</head>
<body class="pub room-page">
<div class="room-shell">
  <a class="pub-brand room-brand" href="/" aria-label="Livocal">
    <img src="${logoHref}" alt="" width="30" height="30">
    <span>Li<em>vocal</em></span>
  </a>
  <main class="room-card">
    <h1>${esc(isHost ? strings.guestRoom : strings.joinCall)}</h1>
    <p class="room-sub">${fill(isHost ? strings.shareHint : strings.talkingWith)}</p>
    <div class="status" id="status" role="status" aria-live="polite">${esc(strings.ready)}</div>
    ${shareBlock}
    <button class="btn btn--primary" id="startBtn" type="button">${esc(strings.startMic)}</button>
    <button class="btn btn--ghost" id="hangBtn" type="button" disabled>${esc(strings.leave)}</button>
    <audio id="remote" autoplay playsinline aria-label="Remote voice"></audio>
    <div class="room-err" id="err" role="alert"></div>
    <p class="room-note">${esc(strings.note)}</p>
    <p class="room-foot">${esc(strings.footer)}</p>
  </main>
</div>
<script nonce="${esc(nonce)}">
  var ROLE = ${scriptJson(role)};
  var ROOM = ${scriptJson(roomId)};
  var TOKEN = ${scriptJson(token)};
  var peerName = ${scriptJson(peerName || '')};
  var T = ${scriptJson(strings)};
  var ws = null, pc = null, localStream = null, started = false;
  var signalQueue = Promise.resolve();
  var statusEl = document.getElementById('status');
  var errEl = document.getElementById('err');
  var remoteAudio = document.getElementById('remote');
  var startBtn = document.getElementById('startBtn');
  var hangBtn = document.getElementById('hangBtn');

  function setStatus(text) { statusEl.textContent = text; }
  function fail(text) { errEl.textContent = text; }
  function showStartButton() {
    startBtn.style.display = '';
    startBtn.disabled = false;
  }

  async function iceServers() {
    try {
      var res = await fetch('/api/public/ice?token=' + encodeURIComponent(TOKEN));
      if (res.ok) {
        var data = await res.json();
        if (Array.isArray(data.iceServers)) return data.iceServers;
      }
    } catch (e) {}
    return [{ urls: 'stun:stun.l.google.com:19302' }];
  }

  async function start() {
    if (started) return;
    started = true;
    startBtn.disabled = true;
    setStatus(T.connecting);
    try {
      localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      pc = new RTCPeerConnection({ iceServers: await iceServers() });
      localStream.getTracks().forEach(function (track) { pc.addTrack(track, localStream); });
      pc.ontrack = function (event) {
        remoteAudio.srcObject = event.streams[0];
        setStatus(T.connected);
      };
      pc.onicecandidate = function (event) {
        if (event.candidate && ws && ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'ice', candidate: event.candidate }));
        }
      };

      var proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
      ws = new WebSocket(proto + location.host + '/ws/room?token=' + encodeURIComponent(TOKEN));
      ws.onopen = function () {
        hangBtn.disabled = false;
        startBtn.style.display = 'none';
        if (ROLE === 'guest') {
          // The host may not be online yet. Show ringing now and wait for
          // host-ready before creating/sending the offer so it is never lost.
          setStatus(T.ringing);
        } else {
          setStatus(T.waiting);
        }
      };
      ws.onmessage = function (event) {
        // Serialize signaling messages: the answer must be applied before the
        // host's trickled ICE candidates, otherwise addIceCandidate throws and
        // drops them (which made calls connect then immediately fail).
        signalQueue = signalQueue
          .then(function () { return handleSignal(JSON.parse(event.data)); })
          .catch(function (err) {
            fail(String(err && err.message ? err.message : err));
          });
      };
      ws.onclose = function () {
        started = false;
        showStartButton();
        setStatus(T.disconnected);
      };
    } catch (e) {
      fail(T.micFailed.replace('{error}', e.message));
      setStatus(T.failed);
      started = false;
      showStartButton();
    }
  }

  async function handleSignal(msg) {
    if (!pc) return;
    if (msg.type === 'peer-joined' && ROLE === 'host') {
      setStatus(T.guestJoined);
    } else if (msg.type === 'host-ready' && ROLE === 'guest') {
      await sendOffer();
    } else if (msg.type === 'offer' && ROLE === 'host') {
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      var answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      ws.send(JSON.stringify({ type: 'answer', sdp: answer }));
    } else if (msg.type === 'answer' && ROLE === 'guest') {
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
    } else if (msg.type === 'ice' && msg.candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
    } else if (msg.type === 'peer-left') {
      setStatus(T.otherLeft);
    } else if (msg.type === 'host-declined') {
      fail(msg.message || T.hostUnavailable);
      hangup();
      setStatus(T.notAnswered);
    } else if (msg.type === 'full') {
      fail(T.roomFull);
    }
  }

  async function sendOffer() {
    if (!pc || !ws || ws.readyState !== 1) return;
    var offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ws.send(JSON.stringify({ type: 'offer', sdp: offer }));
    setStatus(T.ringing);
  }

  function hangup() {
    if (pc) { try { pc.close(); } catch (e) {} pc = null; }
    if (ws) { try { ws.close(); } catch (e) {} ws = null; }
    if (localStream) { localStream.getTracks().forEach(function (t) { t.stop(); }); localStream = null; }
    remoteAudio.srcObject = null;
    started = false;
    showStartButton();
    hangBtn.disabled = true;
    setStatus(T.left);
  }

  startBtn.addEventListener('click', start);
  hangBtn.addEventListener('click', hangup);
  var autostart = new URLSearchParams(location.search).get('autostart') === '1';
  if (autostart) {
    document.body.classList.add('room-autostart');
    var autoStyle = document.createElement('style');
    autoStyle.textContent =
      '.room-autostart .share,.room-autostart .room-note,.room-autostart .room-foot{display:none}';
    document.head.appendChild(autoStyle);
    start();
  }
  var copyBtn = document.getElementById('copyBtn');
  if (copyBtn) {
    copyBtn.addEventListener('click', async function () {
      var input = document.getElementById('guestUrl');
      try {
        await navigator.clipboard.writeText(input.value);
        copyBtn.textContent = T.copied;
      } catch (e) { input.select(); }
    });
  }
</script>
</body>
</html>`;
}
