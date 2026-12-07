'use strict';

/** Browser voice room (host + guest) for F7.1 — no translation. */

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderRoomPage({
  role,
  roomId,
  token,
  peerName,
  guestUrl,
  assetVersion = '',
}) {
  const isHost = role === 'host';
  const name = esc(peerName || 'Livocal');
  const title = isHost ? `Guest room — ${name}` : `Join ${name}`;
  const brandHref = `/site/brand.css${assetVersion ? `?v=${esc(assetVersion)}` : ''}`;
  const logoHref = `/site/logo.svg${assetVersion ? `?v=${esc(assetVersion)}` : ''}`;
  const shareBlock = isHost
    ? `<div class="share">
        <label for="guestUrl">Guest link</label>
        <input id="guestUrl" readonly value="${esc(guestUrl)}">
        <button class="btn btn--ghost" id="copyBtn" type="button">Copy link</button>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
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
    <h1>${isHost ? 'Guest room' : 'Join call'}</h1>
    <p class="room-sub">${isHost ? 'Share the link — guests join from their browser.' : `Talking with ${name}`}</p>
    <div class="status" id="status" role="status" aria-live="polite">Ready</div>
    ${shareBlock}
    <button class="btn btn--primary" id="startBtn" type="button">Start microphone</button>
    <button class="btn btn--ghost" id="hangBtn" type="button" disabled>Leave</button>
    <audio id="remote" autoplay playsinline aria-label="Remote voice"></audio>
    <div class="room-err" id="err" role="alert"></div>
    <p class="room-note">
      Browser rooms are voice-only. For live translation, both people need the Livocal app.
    </p>
    <p class="room-foot">Voice only · Powered by Livocal</p>
  </main>
</div>
<script>
  var ROLE = ${JSON.stringify(role)};
  var ROOM = ${JSON.stringify(roomId)};
  var TOKEN = ${JSON.stringify(token)};
  var peerName = ${JSON.stringify(peerName || '')};
  var ws = null, pc = null, localStream = null, started = false;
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
      var res = await fetch('/api/public/ice');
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
    setStatus('Connecting…');
    try {
      localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      pc = new RTCPeerConnection({ iceServers: await iceServers() });
      localStream.getTracks().forEach(function (track) { pc.addTrack(track, localStream); });
      pc.ontrack = function (event) {
        remoteAudio.srcObject = event.streams[0];
        setStatus('Connected');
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
        setStatus('Waiting for the other side…');
        if (ROLE === 'guest') sendOffer();
      };
      ws.onmessage = async function (event) {
        var msg = JSON.parse(event.data);
        if (msg.type === 'peer-joined' && ROLE === 'host') {
          setStatus('Guest joined');
        } else if (msg.type === 'host-ready' && ROLE === 'guest') {
          sendOffer();
        } else if (msg.type === 'offer' && ROLE === 'host') {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          var answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.send(JSON.stringify({ type: 'answer', sdp: answer }));
        } else if (msg.type === 'answer' && ROLE === 'guest') {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        } else if (msg.type === 'ice' && msg.candidate) {
          try { await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)); } catch (e) {}
        } else if (msg.type === 'peer-left') {
          setStatus('Other side left');
        } else if (msg.type === 'host-declined') {
          fail(msg.message || 'Host is unavailable right now.');
          hangup();
          setStatus('Not answered');
        } else if (msg.type === 'full') {
          fail('This room already has two people.');
        }
      };
      ws.onclose = function () {
        started = false;
        showStartButton();
        setStatus('Disconnected');
      };
    } catch (e) {
      fail('Microphone access failed: ' + e.message);
      setStatus('Failed');
      started = false;
      showStartButton();
    }
  }

  async function sendOffer() {
    if (!pc || !ws || ws.readyState !== 1) return;
    var offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ws.send(JSON.stringify({ type: 'offer', sdp: offer }));
    setStatus('Ringing…');
  }

  function hangup() {
    if (pc) { try { pc.close(); } catch (e) {} pc = null; }
    if (ws) { try { ws.close(); } catch (e) {} ws = null; }
    if (localStream) { localStream.getTracks().forEach(function (t) { t.stop(); }); localStream = null; }
    remoteAudio.srcObject = null;
    started = false;
    showStartButton();
    hangBtn.disabled = true;
    setStatus('Left');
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
      try { await navigator.clipboard.writeText(input.value); copyBtn.textContent = 'Copied'; } catch (e) { input.select(); }
    });
  }


</script>
</body>
</html>`;
}
