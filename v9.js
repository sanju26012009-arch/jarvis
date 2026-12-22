'use strict';
/* J.A.R.V.I.S v9: echo guard (Jarvis no longer answers its own voice), health check, friendlier error notes, and texts and calls that open the phone's own apps (no SMS or call permission needed). Loads after mem.js */
window.__v9 = 1;

/* ---------- echo guard ----------
   While Jarvis talks, its own voice leaks from the speaker into the microphone and Gemini answers itself.
   So the mic is held back while Jarvis talks (and for a moment after), unless the user clearly talks over it.
   Frames are 100 ms. The last three are kept so no start of a word is lost when the user does break in. */
const guard = { on: false, open: false, until: 0, t0: 0, floor: 0, loud: 0, ring: [] };
window.__echoGuard = guard;
const rmsOf = pcm => { let s = 0; for (let i = 0; i < pcm.length; i++) s += pcm[i] * pcm[i]; return Math.sqrt(s / (pcm.length || 1)); };
/* three modes: strict (default) = nothing leaves the mic while Jarvis talks, smart = a clearly louder voice may break in, off = earphones */
const echoMode = () => cfg.echo === 'off' ? 'off' : cfg.echo === 'smart' || cfg.echo === 'on' ? 'smart' : 'strict';
function micFrames(pcm, now = Date.now()) {
  const mode = echoMode();
  if (mode === 'off') return [pcm];
  const talking = playing.size > 0;
  if (mode === 'strict') {
    if (talking) guard.until = now + 600;
    if (talking || now < guard.until) { guard.on = true; guard.ring.push(pcm); if (guard.ring.length > 3) guard.ring.shift(); return []; }
    if (!guard.on) return [pcm];
    const out = [...guard.ring, pcm]; guard.on = false; guard.open = false; guard.ring = []; guard.loud = 0; guard.floor = 0; // the voice has been quiet for a moment: send the last 300 ms so no start of a word is lost
    return out;
  }
  if (talking) guard.until = now + 700;
  if (!talking && now >= guard.until) { guard.on = false; guard.open = false; guard.ring = []; guard.loud = 0; return [pcm]; }
  if (!guard.on) { guard.on = true; guard.open = false; guard.t0 = now; guard.floor = 0; guard.loud = 0; guard.ring = []; }
  if (guard.open) return [pcm];
  const r = rmsOf(pcm), keep = () => { guard.ring.push(pcm); if (guard.ring.length > 3) guard.ring.shift(); };
  if (!talking) guard.floor *= .6; // the speaker has stopped: the echo fades fast
  if (now - guard.t0 < 800) { guard.floor = Math.max(guard.floor * .98, r); keep(); return []; } // first moments: learn how loud the echo is
  const loud = r > Math.max(talking ? 2500 : 1200, guard.floor * 1.8);
  keep();
  if (!loud) { guard.floor = Math.max(guard.floor * .98, r); guard.loud = 0; return []; }
  if (++guard.loud < 2) return [];
  guard.open = true; const out = guard.ring; guard.ring = [];
  if (talking) hush(); // the user is talking over Jarvis: stop the voice at once
  return out;
}
const frameMsg = f => ({ realtimeInput: { audio: { data: b64(new Uint8Array(f.buffer)), mimeType: 'audio/pcm;rate=16000' } } });

/* same as live.js, but every mic frame goes through the echo guard first */
startAudio = async function () {
  outCtx ||= new AudioContext(); await outCtx.resume();
  if (micStream) return;
  micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  micCtx = new AudioContext({ sampleRate: 16000 });
  const code = `class P extends AudioWorkletProcessor{constructor(){super();this.b=new Int16Array(1600);this.n=0}process(i){const c=i[0][0];if(c)for(let k=0;k<c.length;k++){this.b[this.n++]=Math.max(-1,Math.min(1,c[k]))*32767;if(this.n===1600){this.port.postMessage(this.b.slice());this.n=0}}return true}}registerProcessor('pcm',P)`;
  await micCtx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  const node = new AudioWorkletNode(micCtx, 'pcm');
  node.port.onmessage = e => {
    if (standby) return hearClap(e.data); // nothing leaves the device in standby
    if (!ready || muted) return;
    let sum = 0; for (const v of e.data) sum += v * v;
    if (!playing.size) level = Math.max(level, Math.min(1, Math.sqrt(sum / e.data.length) / 6000));
    for (const f of micFrames(e.data)) send(frameMsg(f));
  };
  micCtx.createMediaStreamSource(micStream).connect(node); await micCtx.resume();
};

/* ---------- friendly error notes ---------- */
const hiccups = [];
let lastHiccup = 0;
function hiccup(msg) {
  msg = String(msg || '').replace(/\s+/g, ' ').slice(0, 140);
  if (!msg || /ResizeObserver|Script error|AbortError|aborted/i.test(msg)) return;
  hiccups.push(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + ' ' + msg);
  if (hiccups.length > 5) hiccups.shift();
  if (Date.now() - lastHiccup > 20000) { lastHiccup = Date.now(); log('Hiccup: ' + msg.slice(0, 70) + ' (More, Health check)'); }
}
addEventListener('error', e => hiccup(e.message));
addEventListener('unhandledrejection', e => hiccup(e.reason?.message || e.reason));

/* ---------- health check ---------- */
async function healthCheck() {
  const out = [], add = (ok, label, fix = '') => out.push({ ok, label, fix }); // ok: true, false, or null for a warning
  if (!cfg.key) add(false, 'No Gemini key saved', 'Paste your free key under More. Get one at aistudio.google.com/apikey');
  else {
    try {
      const r = await fetch(REST.slice(0, -1) + '?pageSize=1', { headers: { 'x-goog-api-key': cfg.key }, signal: AbortSignal.timeout(10000) });
      if (r.ok) add(true, 'Gemini key works');
      else if (r.status === 429) add(null, 'Free limit reached for now', 'Wait a few minutes and try again');
      else if ([400, 401, 403].includes(r.status)) add(false, 'Gemini rejected the key', 'Make a new free key at aistudio.google.com/apikey and paste it under More');
      else add(null, 'Gemini answered with error ' + r.status, 'Try again in a minute');
    } catch { add(false, 'Cannot reach Google', 'Check your internet connection'); }
  }
  try {
    const p = await navigator.permissions?.query({ name: 'microphone' });
    if (!p) add(null, 'Cannot check the microphone here');
    else if (p.state === 'granted') add(true, 'Microphone allowed');
    else if (p.state === 'denied') add(false, 'Microphone is blocked', AND ? 'Phone Settings, Apps, Jarvis, Permissions, Microphone: Allow' : 'Tap the icon left of the web address and allow the microphone');
    else add(null, 'Microphone not asked yet', 'Tap the orb and choose Allow');
  } catch { add(null, 'Cannot check the microphone here'); }
  if (ready) add(true, 'Voice link is connected');
  else add(null, wanted ? 'Voice link is still connecting' : 'Voice is off', wanted ? 'Wait a few seconds' : 'Tap the orb to start');
  add(echoMode() === 'off' ? null : true, 'Echo guard is ' + echoMode(), echoMode() === 'off' ? 'Switch it on unless you use earphones, or Jarvis may answer itself' : echoMode() === 'smart' ? 'If Jarvis still answers itself, set it to strict' : '');
  if (AND) {
    const r = await nat('info', {}, 8000);
    if (!r.ok) add(false, 'The phone did not answer', 'Close Jarvis fully and open it again');
    else {
      add(r.screenControlService ? true : null, r.screenControlService ? 'Screen control is on' : 'Screen control is off', r.screenControlService ? '' : 'Tap Allow screen control under More');
      add(r.contactsPermission ? true : null, r.contactsPermission ? 'Contacts allowed' : 'Contacts not allowed', r.contactsPermission ? '' : 'Needed to call or text by name. Allow it when asked');
      if (!r.notificationAccess) add(null, 'Notification access is off', 'Optional. Needed only to read your notifications aloud');
      if (!r.wakeAvailable) add(null, 'No speech service for Hey Jarvis', 'Install or enable the Google app, then try again');
    }
  }
  add(updateReady ? null : true, updateReady ? 'A newer version is ready' : `Version ${VERSION}`, updateReady ? 'Say Update yourself' : '');
  for (const h of hiccups.slice(-3)) add(null, 'Earlier hiccup: ' + h);
  return out;
}
const healthText = list => list.map(x => `${x.ok === true ? 'OK' : x.ok === false ? 'PROBLEM' : 'NOTE'}: ${x.label}${x.fix ? '. Fix: ' + x.fix : ''}`).join('\n');
tool('self_check', 'Check that Jarvis itself is healthy: the Gemini key, microphone, voice link, echo guard and phone permissions. Use it when the user says something is broken, not working, giving an error or answering itself.', {}, [], async () => {
  const list = await healthCheck();
  panel('Health check', list.map(x => `- **${x.ok === true ? 'OK' : x.ok === false ? 'Problem' : 'Note'}:** ${x.label}${x.fix ? '. ' + x.fix : ''}`).join('\n'));
  return 'The results are on screen. Say in two sentences what is wrong and the first fix, or that all is well. ' + healthText(list);
});

/* ---------- texts and calls open the phone's own apps ---------- */
tool('phone_sms', 'Write a text message. In the Android app the phone shows an Allow pop-up, then the Messages app opens with the text ready and the user taps Send. Never say it was sent. On the web it only prepares a draft.', { to: S('contact name or phone number'), text: S('message') }, ['to', 'text'], async a => {
  if (!AND) return (await TOOLS.send_message.run({ channel: 'sms', to: a.to, text: a.text })) + ' It is only a draft; the user taps Send.';
  const saved = phoneOf(a.to), r = await nat('sms', { to: saved ? '+' + saved : String(a.to), text: String(a.text) });
  if (!r.ok) return 'Failed: ' + r.error;
  return r.sent_to ? `SMS sent to ${r.sent_to}.` : `The Messages app is open with the text for ${r.ready_for || a.to} ready. It is NOT sent yet: tell the user to tap Send.`;
});
tool('phone_call', 'Start a phone call. In the Android app the user taps Allow, then the dialer opens with the number and the user taps the green call button.', { to: S('contact name or phone number') }, ['to'], async a => {
  if (!AND) return TOOLS.call_contact.run({ to: a.to });
  const saved = phoneOf(a.to), r = await nat('call', { to: saved ? '+' + saved : String(a.to) });
  if (!r.ok) return 'Failed: ' + r.error;
  return r.ready_for ? `The dialer is open with ${r.ready_for}. Tap the green call button.` : 'Calling now.';
});
{
  const dpc = drawPhoneCard;
  drawPhoneCard = async function () {
    await dpc();
    if (!AND && $('phoneNote')) $('phoneNote').textContent = 'Install the Jarvis Android app and I can write texts, start calls, open apps, read notifications and operate the screen for you, always with your permission. iPhone cannot allow this; the web version still works there.';
  };
}

/* ---------- the model is told ---------- */
const systemPromptV8 = systemPrompt;
systemPrompt = () => systemPromptV8() + '\nYour own voice can leak back into the microphone. Never reply to words that only repeat or echo what you just said, or to faint noise; if input sounds like your own sentence, say nothing. When the user says something is broken, not working, shows an error or that you answer yourself, call self_check. Texts and calls only open the phone\'s Messages app or dialer: the user taps Send or Call, so never say a text was sent or a call was placed unless the tool result says so.';

/* ---------- the Voice and health card (More) ---------- */
const ECHO_NEXT = { strict: 'smart', smart: 'off', off: 'strict' };
function drawH9() {
  if (!$('h9echo')) return;
  const m = echoMode();
  $('h9echo').textContent = 'Echo guard: ' + (m === 'strict' ? 'STRICT (recommended)' : m === 'smart' ? 'SMART (speak loudly to interrupt)' : 'OFF (earphones only)');
}
{
  const anchor = $('m8') || $('mList')?.closest('.card');
  if (anchor) {
    const c = el('div', undefined, 'card'); c.id = 'h9';
    const echo = el('button'); echo.id = 'h9echo'; echo.onclick = () => { cfg.echo = ECHO_NEXT[echoMode()]; saveCfg(); drawH9(); };
    const res = el('div'); res.id = 'h9res';
    const run = el('button', 'Run health check');
    run.onclick = async () => {
      run.disabled = true; res.replaceChildren(el('div', 'Checking\u2026', 'note'));
      let list; try { list = await healthCheck(); } catch (e) { list = [{ ok: false, label: 'The check itself failed: ' + (e?.message || 'error'), fix: '' }]; }
      run.disabled = false;
      res.replaceChildren(...list.flatMap(x => [el('div', `${x.ok === true ? '\u2713' : x.ok === false ? '\u2717' : '!'} ${x.label}`), ...(x.fix ? [el('div', x.fix, 'note')] : [])]));
    };
    c.append(el('h3', 'Voice and health check'), el('p', 'While Jarvis talks, the phone\u2019s own speaker can leak into the microphone and Jarvis answers itself. Strict mode never listens while Jarvis talks: tap the orb to interrupt. Smart mode also lets a clearly louder voice break in. Off is for earphones only.', 'note'), echo, run, res);
    anchor.after(c); drawH9();
  }
}

HELP.push(['Health (v9)', ['Check yourself', 'Is everything working?', 'Why are you not answering?']]);
{
  const box = el('div', undefined, 'card'); box.append(el('h3', 'Health (v9)'));
  for (const c of HELP.at(-1)[1]) { const b = el('button', c); b.onclick = () => tryIt(c); box.append(b); }
  $('helpList').append(box);
}
