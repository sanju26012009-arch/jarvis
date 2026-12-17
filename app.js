'use strict';
const $ = id => document.getElementById(id);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('jv_' + k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('jv_' + k, JSON.stringify(v)); } catch {} };

const cfg = Object.assign({ name: 'Boss', lang: 'en-IN', cc: '91', auto: true, pin: '1234', key: '', model: 'gemini-3.8-flash' }, load('cfg', {}));
let contacts = load('contacts', {}), notes = load('notes', []), reminders = load('reminders', []);
let pending = null;

/* ---------- UI ---------- */
function log(text, who = 'jv') {
  const d = document.createElement('div'); d.className = who; d.textContent = text;
  $('log').prepend(d);
}
function speak(text) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.slice(0, 300));
  u.lang = cfg.lang; speechSynthesis.speak(u);
}
function say(text, aloud = text) { log(text); $('status').textContent = text.split('\n')[0].slice(0, 90); speak(aloud); }
function tab(name) {
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('active', s.id === name));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
}
/* Draft an action. Sending is always the user's final tap. */
function action(title, body, url, label = 'Open') {
  tab('home');
  pending = url;
  $('action').hidden = false; $('aTitle').textContent = title; $('aBody').textContent = body;
  $('aLink').href = url; $('aLink').textContent = label;
  if (!cfg.auto) return say(title + '. Button ah tap pannunga.');
  if (url.startsWith('http')) {
    const w = window.open(url, '_blank');
    if (w) { try { w.opener = null; } catch {} say(title); }
    else say(title + '. Button ah tap pannunga.');
  } else { say(title + '. Open aagalana button ah tap pannunga.'); location.href = url; }
}
function clearAction() { pending = null; $('action').hidden = true; }

/* ---------- helpers ---------- */
const findContact = n => contacts[n.trim().toLowerCase()];
function splitRecipient(s) {
  const known = Object.keys(contacts).sort((a, b) => b.length - a.length)
    .find(k => (s.toLowerCase() + ' ').startsWith(k + ' '));
  if (known) return [known, s.slice(known.length).trim()];
  const num = s.match(/^\+?\d[\d\s-]{5,}/);
  if (num) return [num[0].trim(), s.slice(num[0].length).trim()];
  const [first, ...rest] = s.split(/\s+/);
  return [first, rest.join(' ')];
}
function phoneOf(who) {
  const c = findContact(who);
  let p = (c ? c.phone : who) || '';
  const plus = p.trim().startsWith('+');
  p = p.replace(/\D/g, '');
  if (p.length < 6) return '';
  return !plus && p.length === 10 ? cfg.cc + p : p;
}
function message(kind, who, body) {
  const phone = phoneOf(who);
  if (kind === 'sms') {
    if (!phone) return say(`${who} number theriyala. Settings la contact save pannunga.`);
    return action(`SMS to ${who}`, body || '(empty)', `sms:+${phone}?body=${encodeURIComponent(body)}`, 'Open SMS');
  }
  const url = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(body)}` : `https://wa.me/?text=${encodeURIComponent(body)}`;
  action(phone ? `WhatsApp to ${who}` : `WhatsApp (${who} number illa, neenga select pannunga)`, body || '(empty)', url, 'Open WhatsApp');
}
function email(who, body) {
  const c = findContact(who);
  let to = c?.email || who.replace(/\s+at\s+/i, '@').replace(/\s+dot\s+/gi, '.').replace(/\s+/g, '');
  if (!to.includes('@')) to = '';
  const su = encodeURIComponent(body.split(/\s+/).slice(0, 6).join(' ')), bd = encodeURIComponent(body);
  const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
  const url = mobile ? `mailto:${to}?subject=${su}&body=${bd}` : `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${su}&body=${bd}`;
  action(to ? `Email to ${to}` : `Email (${who} address theriyala, neenga type pannunga)`, body || '(empty)', url, 'Open email');
}
function calc(expr) {
  const t = expr.match(/\d+(\.\d+)?|[-+*/()]/g) || []; let i = 0;
  const atom = () => { const x = t[i++]; if (x === '-') return -atom(); if (x === '(') { const v = add(); i++; return v; } return /^\d/.test(x) ? +x : NaN; };
  const mul = () => { let v = atom(); while (t[i] === '*' || t[i] === '/') v = t[i++] === '*' ? v * atom() : v / atom(); return v; };
  const add = () => { let v = mul(); while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + mul() : v - mul(); return v; };
  const r = add(); return i === t.length ? Math.round(r * 1e8) / 1e8 : NaN;
}
function password(n = 16) {
  const set = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*?';
  const limit = 256 - 256 % set.length; let out = '';
  while (out.length < n) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < limit && out.length < n) out += set[b % set.length];
  return out;
}
function addReminder(ms, what) {
  reminders.push({ at: Date.now() + ms, what }); save('reminders', reminders);
  if (window.Notification && Notification.permission === 'default') Notification.requestPermission();
}
setInterval(() => {
  const due = reminders.filter(r => r.at <= Date.now()); if (!due.length) return;
  reminders = reminders.filter(r => !due.includes(r)); save('reminders', reminders);
  due.forEach(r => {
    say(`⏰ ${r.what}`); navigator.vibrate?.([400, 200, 400]);
    try { if (Notification.permission === 'granted') navigator.serviceWorker?.ready.then(s => s.showNotification('Jarvis', { body: r.what })); } catch {}
  });
}, 1000);
const unitMs = u => /^(h|mani)/i.test(u) ? 36e5 : /^(m|nimi)/i.test(u) ? 6e4 : 1e3;

async function weather(city) {
  try {
    let lat, lon, label = city || 'unga idam';
    if (city) {
      const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(city)}`)).json();
      if (!g.results) return say(`${city} kandupidikka mudiyala.`);
      ({ latitude: lat, longitude: lon, name: label } = g.results[0]);
    } else {
      const p = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 10000 }));
      ({ latitude: lat, longitude: lon } = p.coords);
    }
    const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m&daily=precipitation_probability_max&forecast_days=1&timezone=auto`)).json();
    say(`${label}: ${w.current.temperature_2m}°C, humidity ${w.current.relative_humidity_2m}%, mazhai chance ${w.daily.precipitation_probability_max[0]}%.`);
  } catch { say('Weather edukka mudiyala. City name sollunga: "weather in Madurai".'); }
}
async function ai(prompt, system) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
    body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }] })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.status);
  return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
}
const AI_SYS = `You are Jarvis, a friendly assistant. Reply briefly in the user's language (Tanglish if they use it).
If the user wants one of these actions, reply with ONLY "CMD: <command>": open <site> | play <song> | search <words> | whatsapp <name> saying <text> | sms <name> saying <text> | email <name> saying <text> | call <name> | timer <n> minutes | weather in <city> | navigate to <place> | note <text> | torch on | torch off | selfie.`;

/* ---------- brain ---------- */
const SITES = { youtube: 'https://www.youtube.com', whatsapp: 'https://web.whatsapp.com', instagram: 'https://www.instagram.com', gmail: 'https://mail.google.com', google: 'https://www.google.com', facebook: 'https://www.facebook.com', maps: 'https://maps.google.com', drive: 'https://drive.google.com', chatgpt: 'https://chatgpt.com', claude: 'https://claude.ai', github: 'https://github.com', amazon: 'https://www.amazon.in', flipkart: 'https://www.flipkart.com', spotify: 'https://open.spotify.com', twitter: 'https://x.com', telegram: 'https://web.telegram.org', 'youtube studio': 'https://studio.youtube.com', calendar: 'https://calendar.google.com', photos: 'https://photos.google.com', translate: 'https://translate.google.com' };
const HELP = `• open youtube / insta open pannu
• play vijay songs / ilaiyaraja paatu podu
• search <ethavathu>
• whatsapp ravi saying naan late
• ravi ku message anuppu naan varen
• sms ravi saying hello
• email ravi@gmail.com saying ...
• call ravi / amma ku call pannu
• save contact ravi 9876543210
• timer 5 minutes / remind me to drink water in 30 minutes
• note buy milk / show notes
• time, date, weather in Chennai, 25 into 4
• navigate to marina beach
• torch on / torch off, selfie, gesture on
• video upload, generate password, system scan
• joke, coin toss, dice
🤫 Secret command onnu irukku... "wake up jarvis"`;

async function handle(raw, fromAI = false) {
  let t = String(raw).trim().replace(/[.?!]+$/, '');
  if (/^wake up( jarvis)?$|hacker mode|daddy'?s home/i.test(t)) return hacker(true);
  t = t.replace(/^(?:(?:hey|hi|ok)\s+)?(?:jarvis|jarwis|javis|ஜார்விஸ்)[,\s]*/i, '');
  if (!t) return say(`Sollunga ${cfg.name}.`);
  let m;
  const is = re => (m = t.match(re));

  if (is(/^(normal mode|exit hacker)/i)) return hacker(false);
  if (is(/^(boss mode|boss var|panic)/i)) return boss();
  if (is(/^lock( jarvis| pannu)?$/i)) return lock();
  if (is(/^(listen|kelu)$/i)) return listenOnce();
  if (is(/^(stop|niruthu|podhum|quiet|shut up)( listening| pannu| jarvis)?$/i)) { window.speechSynthesis?.cancel(); setWake(false); try { rec?.abort(); } catch {} $('status').textContent = 'Stopped'; return; }
  if (is(/^(yes|ok|okay|send|confirm|aama|seri|ok pannu|send pannu|anuppu)$/i)) {
    if (!pending) return say('Confirm panna ethuvum illa.');
    if (pending.startsWith('http')) { if (!window.open(pending, '_blank')) say('Browser block pannudhu. Screen la button ah tap pannunga.'); }
    else location.href = pending;
    return;
  }
  if (is(/^(no|cancel|venam|vendam)$/i)) { clearAction(); return say('Cancel panniten.'); }

  if (is(/remind me (?:to )?(.+?) (?:in|after) (\d+)\s*(sec|second|min|minute|hour)s?$/i)) { addReminder(m[2] * unitMs(m[3]), m[1]); return say(`Seri, ${m[2]} ${m[3]} la "${m[1]}" nyabagapaduthuren. App open la irukkanum.`); }
  if (is(/(\d+)\s*(sec|second|min|minute|hour|nimisham?|mani neram)s?\b/i) && /timer|alarm/i.test(t)) { const [, n, u] = m; addReminder(n * unitMs(u), 'Timer mudinjiduchu!'); return say(`${n} ${u} timer start.`); }
  if (is(/^save contact (.+?)\s+(\+?[\d\s-]{6,})$/i)) { putContact(m[1], m[2], ''); return say(`${m[1]} save panniten.`); }
  if (is(/^(show|read) notes?$/i)) return say(notes.length ? notes.map((n, i) => `${i + 1}. ${n}`).join('\n') : 'Notes onnum illa.');
  if (is(/^clear notes?$/i)) { notes = []; save('notes', notes); return say('Notes clear.'); }
  if (is(/^(?:note|write down|kurichu ?ko)\s+(.+)$/i)) { notes.push(m[1]); save('notes', notes); return say('Note panniten.'); }

  if (is(/^(.+?)\s*(?:ku|kku|ukku|க்கு)\s+(?:oru\s+)?(whatsapp|message|msg|sms|text|e-?mail|mail|call)(?:\s+(?:send pannu|anuppu|anupu|pannu|podu|send))?(?:\s+(.*))?$/i)) {
    const who = m[1], kind = m[2].toLowerCase(), body = (m[3] || '').replace(/^(saying|that|nu)\s+/i, '');
    if (kind === 'call') return call(who);
    if (kind.includes('mail')) return email(who, body);
    return message(/sms|text/.test(kind) ? 'sms' : 'wa', who, body);
  }
  if (is(/^(?:send\s+)?(?:an?\s+)?(?:e-?mail|mail)\s+(?:to\s+)?(.+)$/i)) {
    const p = m[1].split(/\s+(?:saying|that|message)\s+/i);
    return email(p[0], p.slice(1).join(' '));
  }
  if (is(/^(?:send\s+)?(?:an?\s+)?(whatsapp|message|msg|text|sms)\s+(?:message\s+)?(?:to\s+)?(.+)$/i)) {
    const kind = /sms|text/i.test(m[1]) ? 'sms' : 'wa';
    const p = m[2].split(/\s+(?:saying|that)\s+/i);
    const [who, body] = p.length > 1 ? [p[0], p.slice(1).join(' ')] : splitRecipient(m[2]);
    return message(kind, who, body);
  }
  if (is(/^call\s+(.+)$/i)) return call(m[1]);

  if ((is(/^play\s+(.+?)(?:\s+(?:on|in)\s+youtube)?$/i) || is(/^(.+?)\s+(?:play pann?u|podu|paadu)$/i)) && !/^(torch|flash ?light|flash)( on| off)?$/i.test(m[1])) return action(`Play: ${m[1]}`, m[1], `https://www.youtube.com/results?search_query=${encodeURIComponent(m[1])}`, 'Open YouTube');
  if (is(/^(?:search|google)(?: for)?\s+(.+)$/i) || is(/^(.+?)\s+(?:search pann?u|thedu)$/i)) return action(`Search: ${m[1]}`, m[1], `https://www.google.com/search?q=${encodeURIComponent(m[1])}`);

  if (is(/^(torch|flash ?light|flash)\b|\b(torch|flash ?light|flash)\s+(on|off|podu|pannu|anai)|turn (on|off) (the )?(torch|flash)/i)) return torch(!/off|anai|niruthu/i.test(t));
  if (is(/selfie|(take|edu).*(photo|picture)|photo edu/i)) return selfie();
  if (is(/(gesture|camera).*\b(off|stop|close)\b|\b(stop|close)\b.*(gesture|camera)/i)) { stopCam(); return say('Camera off.'); }
  if (is(/gesture|camera/i)) { tab('gesture'); return startCam(); }
  if (is(/(upload|post).*(video|reel|short)|(video|reel|short).*(upload|post)/i)) { tab('video'); return say('Video select panni Share tap pannunga.'); }

  if (is(/^(?:navigate|directions?) (?:to )?(.+)$/i) || is(/^(.+?)\s*(?:ku|kku)\s+(?:vazhi|route)\b/i)) return action(`Route: ${m[1]}`, m[1], `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(m[1])}`, 'Open Maps');
  if (is(/weather|mazhai|climate|வானிலை/i)) { const c = t.match(/(?:in|at)\s+(.+)$/i) || t.match(/^(?!(?:the|today|what|show|check)\b)([a-z]+)\s+(?:weather|climate)/i); return weather(c?.[1]); }
  if (is(/^open\s+(.+)$/i) || is(/^(.+?)\s+(?:open pann?u|thir?a|thora)$/i)) {
    const k = m[1].toLowerCase().replace(/^insta$/, 'instagram');
    if (k === 'settings') return tab('settings');
    return action(`Opening ${k}`, k, SITES[k] || `https://www.google.com/search?q=${encodeURIComponent(k)}`);
  }
  const math = t.replace(/^(calculate|what is|what's)\s+/i, '').replace(/plus/gi, '+').replace(/minus/gi, '-').replace(/multiplied by|into|times|\bx\b|×/gi, '*').replace(/divided by|÷/gi, '/').replace(/,/g, '');
  if (/^[\d\s.+\-*/()]+$/.test(math) && /\d\s*[+\-*/]\s*[\d(-]/.test(math)) { const r = calc(math); return say(Number.isFinite(r) ? `Answer: ${r}` : 'Calculate panna mudiyala.'); }

  if (is(/\btime\b|\bneram\b|mani (enna|ennachu|evlo)|நேரம்|மணி என்ன/i)) return say(`Ippo time ${new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.`);
  if (is(/\bdate\b|thethi|what day|enna naal|தேதி/i)) return say(new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  if (is(/battery/i)) { if (!navigator.getBattery) return say('Intha browser battery kaattaadhu.'); const b = await navigator.getBattery(); return say(`Battery ${Math.round(b.level * 100)}%${b.charging ? ', charging' : ''}.`); }
  if (is(/system scan|scan system/i)) return scan();
  if (is(/password/i)) { const p = password(); log(`New password:\n${p}`); try { await navigator.clipboard.writeText(p); } catch {} return speak('Strong password ready. Screen la paarunga.'); }
  if (is(/joke|mokka/i)) { const j = ['Why do programmers prefer dark mode? Because light attracts bugs.', 'Teacher: Homework enga? Student: Cloud la irukku sir. Teacher: Appo mazhai vandha kudu.', 'Wi-Fi password enna? Modhalla saapdu. Seri, "modhallasaapdu" all small ah?']; return say(j[Math.random() * j.length | 0]); }
  if (is(/coin|toss|poova thalaiya/i)) return say(Math.random() < .5 ? 'Thala! (Heads)' : 'Poo! (Tails)');
  if (is(/\bdice\b|roll/i)) return say(`Dice: ${1 + (Math.random() * 6 | 0)}`);
  if (is(/^(hi|hello|hey|vanakkam|good (morning|evening|night))\b|eppadi irukka/i)) return say(`Vanakkam ${cfg.name}! Naan ready.`);
  if (is(/help|commands|enna (ellam )?pannuva|what can you do/i)) { tab('home'); return say(HELP, 'Commands screen la irukku.'); }

  if (cfg.key && !fromAI) {
    $('status').textContent = 'Yosikkiren...';
    try {
      const a = await ai(t, AI_SYS);
      if (a.startsWith('CMD:')) return handle(a.slice(4).trim(), true);
      return say(a || 'Badhil varala.');
    } catch (e) { return say(`AI error: ${e.message}`, 'AI brain la error.'); }
  }
  action('Puriyala. Google la thedavaa?', t, `https://www.google.com/search?q=${encodeURIComponent(t)}`, 'Search');
}
function call(who) {
  const p = phoneOf(who);
  if (!p) return say(`${who} number theriyala. "save contact ${who} <number>" sollunga.`);
  action(`Call ${who}`, `+${p}`, `tel:+${p}`, 'Call now');
}
function run(text) { log(text, 'me'); handle(text).catch(e => say('Error: ' + e.message)); }

/* ---------- voice ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, wake = false, armed = 0;
function startRec() {
  if (!SR) return say('Intha browser la voice illa. Chrome use pannunga, illa type pannunga.');
  try { rec?.abort(); } catch {}
  const r = rec = new SR();
  r.lang = cfg.lang; r.continuous = wake; r.interimResults = false;
  r.onstart = () => { $('orb').classList.add('on'); $('status').textContent = wake ? 'Say "Jarvis ..."' : 'Listening...'; };
  r.onresult = e => {
    const text = e.results[e.results.length - 1][0].transcript.trim();
    if (window.speechSynthesis?.speaking) return;
    if (!wake) return run(text);
    const w = text.match(/(?:jarvis|jarwis|javis|ஜார்விஸ்)[,\s]*(.*)$/i);
    if (w && w[1]) return run(w[1]);
    if (w) { armed = Date.now() + 8000; return say('Sollunga.'); }
    if (Date.now() < armed) { armed = 0; run(text); }
  };
  r.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { setWake(false); say('Mic permission allow pannunga.'); }
    else if (e.error === 'network') { setWake(false); say('Voice ku internet venum.'); }
  };
  r.onend = () => { if (rec !== r) return; $('orb').classList.remove('on'); if (wake) setTimeout(() => { if (wake && rec === r) startRec(); }, 400); };
  try { r.start(); } catch {}
}
function listenOnce() { setWake(false); window.speechSynthesis?.cancel(); startRec(); }
function setWake(on) {
  const was = wake; wake = on;
  $('wakeBtn').textContent = 'Wake word: ' + (on ? 'ON' : 'OFF');
  if (on) { startRec(); navigator.wakeLock?.request('screen').catch(() => {}); }
  else if (was) { try { rec?.abort(); } catch {} }
}

/* ---------- camera + gestures ---------- */
const GESTURES = { Open_Palm: ['✋', 'listen'], Closed_Fist: ['✊', 'stop'], Thumb_Up: ['👍', 'yes'], Thumb_Down: ['👎', 'cancel'], Victory: ['✌️', 'selfie'], Pointing_Up: ['☝️', 'time'], ILoveYou: ['🤟', 'wake up'] };
const gmap = load('gmap', {});
const cmdFor = g => gmap[g] ?? GESTURES[g][1];
let stream = null, recognizer = null, camBusy = false, held = '', since = 0, fired = false, lastT = 0, seq = [];
async function startCam() {
  if (stream) return true;
  if (camBusy) return false;
  camBusy = true;
  try {
    $('gName').textContent = 'Loading... (first time konjam neram aagum)';
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640 }, audio: false });
    $('cam').srcObject = stream; await $('cam').play();
    $('camBtn').textContent = 'Stop camera';
    if (!recognizer) {
      const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
      const V = await import(base + '/vision_bundle.mjs');
      recognizer = await V.GestureRecognizer.createFromOptions(await V.FilesetResolver.forVisionTasks(base + '/wasm'), {
        baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task' },
        runningMode: 'VIDEO', numHands: 1
      });
    }
    $('gName').textContent = 'Kai kaattunga';
    requestAnimationFrame(loop);
    return true;
  } catch (e) {
    stopCam(); $('gName').textContent = 'Camera/gesture start aagala: ' + e.message;
    say('Camera start aagala. Permission and internet check pannunga.'); return false;
  } finally { camBusy = false; }
}
function stopCam() {
  stream?.getTracks().forEach(t => t.stop()); stream = null;
  $('cam').srcObject = null; $('camBtn').textContent = 'Start camera'; $('gName').textContent = 'Camera off';
  $('hand').getContext('2d').clearRect(0, 0, $('hand').width, $('hand').height);
}
function loop(now) {
  if (!stream || !recognizer) return;
  const v = $('cam');
  if (now - lastT > 100 && v.readyState >= 2) {
    lastT = now;
    const r = recognizer.recognizeForVideo(v, now);
    const c = $('hand'); c.width = v.videoWidth; c.height = v.videoHeight;
    const x = c.getContext('2d'); x.fillStyle = '#29d3ff';
    for (const hand of r.landmarks || []) for (const p of hand) { x.beginPath(); x.arc(p.x * c.width, p.y * c.height, 5, 0, 7); x.fill(); }
    const top = r.gestures?.[0]?.[0];
    const g = top && top.score > .6 && GESTURES[top.categoryName] ? top.categoryName : '';
    if (g !== held) { held = g; since = now; fired = false; }
    $('gName').textContent = g ? `${GESTURES[g][0]} ${g.replace('_', ' ')} → ${cmdFor(g)}` : 'Kai kaattunga';
    if (g && !fired && now - since > 700) { fired = true; onGesture(g); }
  }
  requestAnimationFrame(loop);
}
function onGesture(g) {
  navigator.vibrate?.(60);
  if ($('lockScr').style.display === 'block') {
    seq = [...seq, g].slice(-3); $('lockMsg').textContent = seq.map(s => GESTURES[s][0]).join(' ');
    if (seq.join() === 'Victory,Closed_Fist,Thumb_Up') unlock();
    return;
  }
  if ($('calc').style.display === 'block') return;
  if (cmdFor(g)) run(cmdFor(g));
}
async function selfie() {
  if (!await startCam()) return;
  tab('gesture'); say('Smile! 3 seconds.');
  setTimeout(() => {
    const v = $('cam'); if (!stream) return;
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    c.toBlob(b => { download(b, `jarvis-${Date.now()}.jpg`); say('Photo save aayiduchu.'); }, 'image/jpeg', .92);
  }, 3000);
}
let torchStream = null;
async function torch(on) {
  torchStream?.getTracks().forEach(t => t.stop()); torchStream = null;
  if (!on) return say('Torch off.');
  try {
    stopCam();
    torchStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const tr = torchStream.getVideoTracks()[0];
    if (!tr.getCapabilities?.().torch) throw new Error('no torch');
    await tr.applyConstraints({ advanced: [{ torch: true }] });
    say('Torch on.');
  } catch { torchStream?.getTracks().forEach(t => t.stop()); torchStream = null; say('Intha device or browser la torch work aagadhu.'); }
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- secret features ---------- */
let rainTimer = null;
function hacker(on) {
  document.body.classList.toggle('hacker', on); $('secretNav').hidden = !on; save('hacker', on);
  clearInterval(rainTimer);
  if (on) {
    const c = $('rain'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
    const drops = Array(Math.ceil(c.width / 14)).fill(0);
    rainTimer = setInterval(() => {
      x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#1dff5a'; x.font = '14px monospace';
      drops.forEach((y, i) => { x.fillText(String.fromCharCode(0x30A0 + Math.random() * 96), i * 14, y * 14); drops[i] = y * 14 > c.height && Math.random() > .97 ? 0 : y + 1; });
    }, 60);
    say('Access granted. Hacker mode ON. Secret tab open aayiduchu.');
  } else { if ($('secret').classList.contains('active')) tab('home'); say('Normal mode.'); }
}
async function scan() {
  const c = navigator.connection; let bat = 'n/a';
  try { const b = await navigator.getBattery(); bat = Math.round(b.level * 100) + '%'; } catch {}
  say(['[ SYSTEM SCAN: indha device mattum ]', `Platform: ${navigator.userAgentData?.platform || navigator.platform}`, `CPU cores: ${navigator.hardwareConcurrency || '?'}`, `Screen: ${screen.width}x${screen.height}`, `Network: ${navigator.onLine ? (c?.effectiveType || 'online') : 'offline'}`, `Battery: ${bat}`, `Secure connection: ${isSecureContext ? 'yes' : 'no'}`].join('\n'), 'Scan complete.');
}
function boss() { window.speechSynthesis?.cancel(); setWake(false); calcExpr = ''; $('calcOut').textContent = '0'; $('calc').style.display = 'block'; }
let calcExpr = '';
for (const k of ['C', '(', ')', '/', '7', '8', '9', '*', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '⌫', '=']) {
  const b = document.createElement('button'); b.textContent = k;
  b.onclick = () => {
    if (k === '=') {
      if (calcExpr === cfg.pin) { $('calc').style.display = 'none'; return; }
      const r = calc(calcExpr); calcExpr = Number.isFinite(r) ? String(r) : '';
    } else if (k === 'C') calcExpr = ''; else if (k === '⌫') calcExpr = calcExpr.slice(0, -1); else calcExpr += k;
    $('calcOut').textContent = calcExpr || '0';
  };
  $('keys').append(b);
}
function lock() { seq = []; setWake(false); clearAction(); $('pinIn').value = ''; $('lockMsg').textContent = ''; $('lockScr').style.display = 'block'; save('locked', true); }
function unlock() { $('lockScr').style.display = 'none'; save('locked', false); say(`Welcome back ${cfg.name}.`); }
$('pinIn').oninput = e => { if (e.target.value === cfg.pin) unlock(); };
$('lockCam').onclick = () => startCam().then(ok => { $('lockMsg').textContent = ok ? 'Camera ready. Gesture kaattunga.' : 'Camera illa. PIN use pannunga.'; });

/* encryption: AES-256-GCM, key from password via PBKDF2 */
const b64 = u => btoa(Array.from(u, c => String.fromCharCode(c)).join(''));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function keyFrom(pass, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encrypt(text, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(pass, salt), new TextEncoder().encode(text)));
  return 'JRV1:' + b64(new Uint8Array([...salt, ...iv, ...ct]));
}
async function decrypt(code, pass) {
  const d = unb64(code.trim().replace(/^JRV1:/, ''));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(16, 28) }, await keyFrom(pass, d.slice(0, 16)), d.slice(28)));
}
$('enc').onclick = async () => { if (!$('sPass').value || !$('sText').value) return say('Message and password rendum venum.'); $('sText').value = await encrypt($('sText').value, $('sPass').value); };
$('dec').onclick = async () => { try { $('sText').value = await decrypt($('sText').value, $('sPass').value); } catch { say('Password thappu, illa code sari illa.'); } };
$('sCopy').onclick = () => navigator.clipboard.writeText($('sText').value);
$('sWa').onclick = () => { if ($('sText').value.startsWith('JRV1:')) window.open('https://wa.me/?text=' + encodeURIComponent($('sText').value), '_blank'); else say('Modhalla Encrypt pannunga.'); };

/* photo: canvas re-encode drops EXIF/GPS; message hidden in lowest colour bits */
async function canvasOf(file) {
  const img = await createImageBitmap(file), c = document.createElement('canvas');
  c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); return c;
}
function hide(data, text) {
  const body = new TextEncoder().encode(text), n = body.length;
  const all = [74, 86, n >>> 8 & 255, n & 255, ...body];
  if (n > 65535 || all.length * 8 > data.length / 4 * 3) throw new Error('Message too long');
  let p = 0;
  for (const byte of all) for (let b = 7; b >= 0; b--, p++) { const i = Math.floor(p / 3) * 4 + p % 3; data[i] = data[i] & 254 | byte >> b & 1; }
}
function reveal(data) {
  let p = 0;
  const byte = () => { let v = 0; for (let b = 0; b < 8; b++, p++) v = v << 1 | data[Math.floor(p / 3) * 4 + p % 3] & 1; return v; };
  if (byte() !== 74 || byte() !== 86) return null;
  const n = byte() << 8 | byte(); return new TextDecoder().decode(Uint8Array.from({ length: n }, byte));
}
$('pClean').onclick = async () => {
  const f = $('pfile').files[0]; if (!f) return say('Photo select pannunga.');
  try {
    const c = await canvasOf(f), x = c.getContext('2d');
    if ($('pMsg').value) { const d = x.getImageData(0, 0, c.width, c.height); hide(d.data, $('pMsg').value); x.putImageData(d, 0, 0); }
    c.toBlob(b => { download(b, 'ghost-photo.png'); $('pOut').textContent = 'Done. Hidden message irundha "document" ah anuppunga, photo ah anuppina azhinjidum.'; }, 'image/png');
  } catch (e) { $('pOut').textContent = e.message; }
};
$('pRead').onclick = async () => {
  const f = $('pfile').files[0]; if (!f) return say('Photo select pannunga.');
  const c = await canvasOf(f), msg = reveal(c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
  $('pOut').textContent = msg === null ? 'Hidden message illa.' : 'Hidden: ' + msg;
};

/* ---------- video ---------- */
$('vfile').onchange = () => { const f = $('vfile').files[0]; $('vprev').hidden = !f?.type.startsWith('video'); if (f) $('vprev').src = URL.createObjectURL(f); };
const caption = () => [$('vtitle').value, $('vcap').value].filter(Boolean).join('\n');
$('vcopy').onclick = async () => { await navigator.clipboard.writeText(caption()); $('vmsg').textContent = 'Copied.'; };
$('vshare').onclick = async () => {
  const f = $('vfile').files[0]; if (!f) return ($('vmsg').textContent = 'Video select pannunga.');
  if (!navigator.canShare?.({ files: [f] })) return ($('vmsg').textContent = 'Intha browser la share illa. Keezha upload page use pannunga.');
  try { navigator.clipboard?.writeText(caption()).catch(() => {}); await navigator.share({ files: [f], title: $('vtitle').value, text: caption() }); $('vmsg').textContent = 'Caption copy aayiruku, app la paste pannunga.'; }
  catch (e) { if (e.name !== 'AbortError') $('vmsg').textContent = e.message; }
};
$('vai').onclick = async () => {
  if (!cfg.key) return ($('vmsg').textContent = 'Settings la free Gemini key podunga.');
  if (!$('vtitle').value) return ($('vmsg').textContent = 'Video pathi Title la 1 line ezhudhunga.');
  $('vmsg').textContent = 'Writing...';
  try { $('vcap').value = await ai($('vtitle').value, 'Write one catchy short-video caption and 8 hashtags. Output only that.'); $('vmsg').textContent = ''; }
  catch (e) { $('vmsg').textContent = e.message; }
};

/* ---------- settings, contacts, wiring ---------- */
for (const k of Object.keys(cfg)) {
  const el = $('set_' + k); if (!el) continue;
  if (el.type === 'checkbox') el.checked = cfg[k]; else el.value = cfg[k];
  el.onchange = () => {
    cfg[k] = el.type === 'checkbox' ? el.checked : el.value.trim();
    if (!cfg[k] && k === 'pin') cfg[k] = el.value = '1234';
    if (!cfg[k] && k === 'model') cfg[k] = el.value = 'gemini-3.8-flash';
    save('cfg', cfg);
  };
}
function putContact(name, phone, mail) {
  const k = name.trim().toLowerCase(); if (!k) return;
  contacts[k] = { phone: phone.trim() || contacts[k]?.phone || '', email: mail.trim() || contacts[k]?.email || '' };
  save('contacts', contacts); drawContacts();
}
function drawContacts() {
  $('cList').replaceChildren(...Object.entries(contacts).map(([n, c]) => {
    const d = document.createElement('div'), b = document.createElement('button');
    d.textContent = `${n}: ${c.phone} ${c.email} `; b.textContent = '✕';
    b.onclick = () => { delete contacts[n]; save('contacts', contacts); drawContacts(); };
    d.append(b); return d;
  }));
}
$('cAdd').onclick = () => { putContact($('cName').value, $('cPhone').value, $('cMail').value); $('cName').value = $('cPhone').value = $('cMail').value = ''; };
for (const [g, [icon]] of Object.entries(GESTURES)) {
  const l = document.createElement('label'), i = document.createElement('input');
  l.textContent = `${icon} ${g.replace('_', ' ')}`; i.value = cmdFor(g);
  i.onchange = () => { gmap[g] = i.value.trim(); save('gmap', gmap); };
  l.append(i); $('gmap').append(l);
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => tab(b.dataset.tab));
document.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => { tab('home'); run(b.dataset.cmd); });
$('go').onclick = () => { const v = $('txt').value.trim(); if (v) { $('txt').value = ''; run(v); } };
$('txt').onkeydown = e => { if (e.key === 'Enter') $('go').click(); };
$('orb').onclick = listenOnce;
$('wakeBtn').onclick = () => setWake(!wake);
$('camBtn').onclick = () => stream ? stopCam() : startCam();
$('aCancel').onclick = clearAction;
drawContacts();
if (load('hacker', false)) hacker(true);
if (load('locked', false)) lock();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
