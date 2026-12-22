'use strict';
/* J.A.R.V.I.S v8: Skydive-style extras (loads last and wraps the v7 functions). Instant commands that skip the AI, "show me where" highlight, steering a running phone job by voice or text, the Ask Jarvis tile. */
window.__v8 = 1;

/* ---------- steering: words spoken or typed while a phone job runs are handed to the job ---------- */
const phoneNotes = [], STOP_WORDS = /\b(stop|cancel|enough|abort|nillu)\b/i;
let steerBuf = '', steerTimer = 0;
function steerAdd(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!t || STOP_WORDS.test(t)) return false; // stop words are handled by the STOP logic
  phoneNotes.push(t); if (phoneNotes.length > 5) phoneNotes.shift();
  log('noted: ' + t.slice(0, 40)); return true;
}
function steerHear(chunk) {
  steerBuf += chunk; clearTimeout(steerTimer);
  steerTimer = setTimeout(() => { const t = steerBuf; steerBuf = ''; if (phoneBusy) steerAdd(t); }, 1500);
}
const onServerV7 = onServer;
onServer = m => {
  try { const t = m?.serverContent?.inputTranscription?.text; if (t && phoneBusy) steerHear(t); } catch { /* never block the audio path */ }
  return onServerV7(m);
};
const planStepV7 = planStep;
planStep = (goal, done, scr, last, unchanged, step) => planStepV7(
  phoneNotes.length ? `${goal}\nNEW WORDS FROM THE USER while you work (newest last; follow them, they win if they conflict with the goal): ${phoneNotes.join(' | ')}` : goal,
  done, scr, last, unchanged, step);
const phoneTaskV7 = phoneTask;
phoneTask = async (goal, opts) => {
  if (phoneBusy) return phoneTaskV7(goal, opts);
  phoneNotes.length = 0; steerBuf = '';
  try { return await phoneTaskV7(goal, opts); } finally { phoneNotes.length = 0; }
};

/* ---------- instant commands: simple phone commands run straight away, with no AI round trip ---------- */
const ctl = async (name, args, said) => { const r = await nat(name, args); return r.ok ? said : null; }; // null = let the AI try
const short = s => String(s).length > 140 ? String(s).slice(0, 140) : String(s);
function instantRoute(raw) {
  if (!AND) return null;
  const t = String(raw || '').trim().replace(/[\u2018\u2019]/g, "'").replace(/[.!?]+$/, '').replace(/^(?:(?:please|hey jarvis|ok jarvis|jarvis)[, ]+)+/i, '').trim();
  if (!t || t.length > 90 || /\b(?:and|then)\b/i.test(t) && !/^play\b/i.test(t)) return null;
  let m;
  const glob = a => () => ctl('global', { action: a }, 'Done.');
  if (/^(?:go\s+)?back$/i.test(t)) return glob('back');
  if (/^(?:go\s+)?home(?:\s+screen)?$/i.test(t)) return glob('home');
  if (/^(?:show\s+|open\s+)?recent(?:s|\s+apps)$/i.test(t)) return glob('recents');
  if (/^(?:show\s+|open\s+)?notifications?(?:\s+panel)?$/i.test(t)) return glob('notifications');
  if (/^(?:show\s+|open\s+)?quick\s+settings$/i.test(t)) return glob('quick_settings');
  if (/^lock(?:\s+the)?(?:\s+phone|\s+screen)?$/i.test(t)) return glob('lock');
  if (/^take\s+a\s+screenshot$/i.test(t)) return glob('screenshot');
  if ((m = t.match(/^scroll\s+(up|down)$/i))) return () => ctl('scroll', { dir: m[1].toLowerCase() }, 'Done.');
  if ((m = t.match(/^(?:turn\s+)?(on|off)\s+(?:the\s+)?(?:torch|flashlight)$|^(?:torch|flashlight)\s+(on|off)$/i))) { const on = /^on$/i.test(m[1] || m[2]); return () => TOOLS.phone_do.run({ action: 'torch', on }).then(r => /^Done/.test(r) ? 'Torch ' + (on ? 'on.' : 'off.') : null); }
  if ((m = t.match(/^(?:turn\s+)?(?:the\s+)?volume\s+(up|down|mute)$|^(mute)$/i))) { const d = (m[1] || m[2]).toLowerCase(); return () => TOOLS.phone_do.run({ action: 'volume', direction: d }).then(r => /^Done/.test(r) ? 'Done.' : null); }
  if ((m = t.match(/^(?:set\s+)?volume\s+(?:to\s+)?(\d{1,3})(?:\s*(?:percent|%))?$/i))) return () => TOOLS.phone_do.run({ action: 'volume', level: Math.min(100, Number(m[1])) }).then(r => /^Done/.test(r) ? 'Volume ' + Math.min(100, Number(m[1])) + ' percent.' : null);
  if ((m = t.match(/^(?:set\s+)?brightness\s+(?:to\s+)?(\d{1,3})(?:\s*(?:percent|%))?$/i))) return () => ctl('brightness', { level: Math.min(100, Math.max(1, Number(m[1]))) }, 'Brightness set.');
  if ((m = t.match(/^(?:set\s+)?(?:an?\s+)?alarm\s+(?:for|at)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i))) {
    let h = Number(m[1]); const mi = Number(m[2] || 0), ap = (m[3] || '').toLowerCase();
    if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
    if (h > 23 || mi > 59 || (!ap && !m[2])) return null; // "alarm at 6" is ambiguous: let the AI ask
    return () => ctl('alarm', { hour: h, minute: mi, label: 'Jarvis' }, `Alarm set for ${h}:${String(mi).padStart(2, '0')}.`);
  }
  if ((m = t.match(/^(?:set\s+)?(?:an?\s+)?(\d+)[ -]?(second|sec|minute|min|hour|hr)s?\s+timer$|^(?:set\s+)?(?:a\s+)?timer\s+(?:for\s+)?(\d+)\s*(second|sec|minute|min|hour|hr)s?$/i))) {
    const n = Number(m[1] || m[3]), u = (m[2] || m[4]).toLowerCase(), secs = n * (/^h/.test(u) ? 3600 : /^m/.test(u) ? 60 : 1);
    if (!(secs > 0)) return null;
    return () => ctl('timer', { seconds: secs, label: 'Jarvis' }, 'Timer set.');
  }
  if (/^(?:what(?:'s| is)\s+(?:the\s+)?)?time(?:\s+now)?$|^what\s+time\s+is\s+it$/i.test(t)) return async () => 'It is ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.';
  if (/^(?:what(?:'s| is)\s+(?:my\s+|the\s+)?)?battery(?:\s+level|\s+percentage)?$/i.test(t)) return async () => 'Battery ' + await battery() + '.';
  if ((m = t.match(/^(?:show\s+me\s+where|where\s+is|point\s+(?:at|to)|highlight)\s+(?:the\s+)?(.{2,40}?)(?:\s+is)?$/i))) return () => ctl('point', { text: m[1] }, 'Here it is.');
  if ((m = t.match(/^(?:tap|click|press|select)\s+(?:on\s+)?(?:the\s+)?(.{1,40})$/i)) && !DANGER.test(m[1])) return () => ctl('tap_text', { text: m[1] }, 'Done.');
  if ((m = t.match(/^play\s+(.{2,60}?)(?:\s+on\s+(youtube\s+music|youtube|spotify))?$/i)) && !/^(?:it|the|some)$/i.test(m[1])) return async () => { const r = await phonePlay(m[1], m[2] || ''); return /^Done/.test(r) ? 'Playing.' : r; };
  if ((m = t.match(/^call\s+(.{2,30})$/i))) return async () => { const r = await TOOLS.phone_call.run({ to: m[1] }); return /^(?:Calling now|The dialer is open)/.test(r) ? r : null; };
  if ((m = t.match(/^(?:open|launch|start)\s+(?:the\s+)?(.{2,40})$/i)) && !DANGER.test(m[1])) return async () => { const r = await nat('apps', { open: m[1] }); return r.ok ? 'Opened ' + (r.opened || m[1]) + '.' : null; };
  return null;
}
async function runInstant(run, label) { // true when the command was done here, false when the AI should take over
  log('instant: ' + String(label).slice(0, 40));
  let r = null;
  try { r = await run(); } catch { r = null; }
  if (r === null || r === undefined) return false;
  show('jar', short(r)); if (!ready) speak(short(r)); // while a live voice session is open, only show the text
  return true;
}
const submitV7 = submit;
submit = text => {
  const t = String(text || '').trim();
  if (!t) return submitV7(text);
  if (phoneBusy) { // a phone job is running: stop words stop it, anything else steers it
    show('you', t);
    if (STOP_WORDS.test(t)) { phoneStop = true; $('stopPhone').hidden = true; } else steerAdd(t);
    return;
  }
  const f = instantRoute(t);
  if (!f) return submitV7(text);
  show('you', t); heard = t; $('jar').textContent = '';
  return runInstant(f, t).then(done => done ? undefined : submitV7(text));
};
const wakeHeardV7 = wakeHeard;
wakeHeard = text => {
  if (!standby || !AND) return wakeHeardV7(text);
  const m = WAKE_RE.exec(String(text || '').trim()), cmd = m ? m[1].trim() : '', f = cmd ? instantRoute(cmd) : null;
  if (!f) return wakeHeardV7(text);
  heard = cmd; show('you', cmd);
  runInstant(f, cmd).then(done => { // done: keep waiting for the wake word; not done: wake the AI as before
    if (done) { if (standby) wakeListen(true); } else if (!wakeHeardV7(text) && standby) wakeListen(true);
  });
  return true;
};

/* ---------- show me where: a glowing frame on the phone screen ---------- */
if (AND) tool('phone_point', 'Show the user where something is on the phone screen by drawing a glowing frame around it for a few seconds. It does not tap anything. Use it for "where is the NFC setting", "show me the Wi-Fi switch", "point at the send button". If the item is not on the current screen, open the right page first (phone_task) and then point.', { text: S('the words on the item, as written on screen'), index: N('item number from a phone_screen read, instead of text') }, [], async a => {
  const args = {};
  if (a.index !== undefined && a.index !== null && a.index !== '') args.index = Number(a.index);
  if (a.text) args.text = String(a.text);
  if (!('text' in args) && !('index' in args)) return 'Say what to point at.';
  const r = await nat('point', args);
  return r.ok ? 'The glowing frame is on the screen for a few seconds. Say in one short sentence where it is.' : 'Failed: ' + r.error;
});

/* ---------- the Ask Jarvis Quick Settings tile ---------- */
window.__jvListen = () => {
  if (standby) return wake();
  if (!wanted) return connect();
  if (muted) { muted = false; setState('listening'); }
};

/* ---------- the model is told about the new abilities ---------- */
const systemPromptV7 = systemPrompt;
systemPrompt = () => systemPromptV7() + (AND ? '\nTo show the user where something is on the phone screen call phone_point: it draws a glowing frame and does not tap. While a phone job runs the user may speak new details or corrections; they are passed to the running job by themselves, so do not start a second job and do not repeat what they said. Plain commands such as open an app, go back, scroll, torch, volume or a timer may already have been done by the app before you hear them.' : '');

/* ---------- help card ---------- */
HELP.push(['Skydive style (v8)', ['Show me where the NFC setting is', 'Scroll down', 'Open WhatsApp', 'Turn on the torch', 'Volume 40', 'Set a 10 minute timer']]);
{
  const box = el('div', undefined, 'card'); box.append(el('h3', 'Skydive style (v8)'));
  for (const c of HELP.at(-1)[1]) { const b = el('button', c); b.onclick = () => tryIt(c); box.append(b); }
  $('helpList').append(box);
}
