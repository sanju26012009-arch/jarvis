'use strict';
/* J.A.R.V.I.S v9 training. Jarvis cannot be retrained like a big AI model, but it can be taught:
   1. Tanglish (Tamil in English letters) for the instant phone commands, so "youtube open pannu" runs at once with no AI wait.
   2. Personal shortcuts: the user's own word for an instant command.
   3. A starter pack of taught commands, and a short "train me" interview that fills its memory.
   Loads after v9.js */
window.__train = 1;
{
  /* ---------- 1. Tanglish for the instant commands ---------- */
  const DO = String.raw`(?:pann?u(?:nga|da|ngal)?|pann?idu(?:nga)?|seiyu(?:nga)?|seyyu(?:nga)?)`;
  const PUT = String.raw`(?:vai|vaiyu(?:nga)?|vei|podu(?:nga)?|poodu)`;
  const SUF = String.raw`(?:[-\s]+(?:ah|a|ai))?`; // "youtube ah", "whatsapp-a"; only with a space or hyphen, so "camera" stays whole
  const FILL = 'da|dei|di|machan|machi|bro|pls|plz|please|jarvis|ippo|ipo|udane|konjam|seekiram|sikkiram';
  /* several steps, or risky words (send, delete, buy, pay...): leave them to the AI and its confirm step */
  const SKIP = /\b(?:and|then|appuram|apram|aprm|aprom|piragu|piragum|mudinja|mudinjadhum|mudichittu|mudichuttu|anuppu|anuppunga|azhi|azhichidu|azhichu|vaangu|vaangunga|send|delete|remove|buy|pay|order|post|publish|transfer)\b/i;
  const re = src => new RegExp(src, 'i');
  const R = {
    open1: re(String.raw`^(.{2,40}?)${SUF}\s+(?:open|thira|thirandhu|thirakka|thiranga|launch|start)(?:\s+${DO})?$`),
    open2: re(String.raw`^(?:open|launch)\s+${DO}\s+(.{2,40})$`),
    torch: re(String.raw`^(?:torch|flashlight|flash\s*light|tourch|torchlight)${SUF}\s+(on|off|podu|poodu|yethu|ethu|eththu|yeththu|anai|anaichidu|anaichu|anaiyu)(?:\s+(?:${DO}|${PUT}))?$`),
    volWord: re(String.raw`^(?:volume|sound)${SUF}\s+(kammi|kami|kuraiyu|kurai|korai|kurachu|kuraichidu|down|slow|adhigam|athigam|adhigama|athigama|ethu|eththu|yethu|yeththu|jaasthi|up|perusa|illama|illaama|mute)(?:\s+(?:${DO}|${PUT}))?$`),
    volNum: re(String.raw`^(?:volume|sound)${SUF}\s+(\d{1,3})\s*(?:percent|%)?\s*(?:ku|kku)?(?:\s+(?:${PUT}|${DO}))?$|^(\d{1,3})\s*(?:percent|%)?\s*(?:ku|kku)\s+(?:volume|sound)(?:\s+(?:${PUT}|${DO}))?$`),
    bright: re(String.raw`^brightness${SUF}\s+(\d{1,3})\s*(?:percent|%)?\s*(?:ku|kku)?(?:\s+(?:${PUT}|${DO}))?$|^(\d{1,3})\s*(?:percent|%)?\s*(?:ku|kku)\s+brightness(?:\s+(?:${PUT}|${DO}))?$`),
    back: re(String.raw`^(?:back|pinnadi|pinnaadi|pinnaala)\s*(?:ku\s+)?(?:po|poga|ponga|pogalam|pann?u|pann?unga)$`),
    home: re(String.raw`^(?:home|home\s*screen)\s*(?:ku\s+)?(?:po|poga|ponga|pogalam|pann?u)$`),
    recents: re(String.raw`^(?:recent|recents|recent\s*apps)\s+(?:kaattu|kaatu|kattu|kaaminga|paaru|show)$`),
    notif: re(String.raw`^notifications?\s+(?:kaattu|kaatu|kattu|kaaminga|paaru|open(?:\s+${DO})?)$`),
    lock: re(String.raw`^(?:phone\s+|screen\s+)?lock\s+${DO}$`),
    shot: re(String.raw`^screenshot\s+(?:edu|eduthidu|eduthu\s+kudu|eduthu|edunga|eduthukko|${DO})$`),
    scrollA: re(String.raw`^scroll\s+(keezha|keela|kila|keezhe|keezhey|kizhe|down|mela|mele|melae|mel|up)(?:\s+${DO})?$`),
    scrollB: re(String.raw`^(keezha|keela|kila|keezhe|keezhey|kizhe|down|mela|mele|melae|mel|up)\s+scroll(?:\s+${DO})?$`),
    scrollC: re(String.raw`^scroll\s+${DO}\s+(keezha|keela|kila|keezhe|kizhe|down|mela|mele|up)$`),
    time: re(String.raw`^(?:time|neram|samayam|mani)\s+(?:enna|evlo|evvalavu|ethana|enna\s+aachu|enna\s+achu|aachu|achu|sollu|solluga|sollunga)$`),
    battery: re(String.raw`^(?:battery|charge)\s+(?:evlo|evvalavu|enna|percentage|percent|sollu|solluga|sollunga)(?:\s+(?:irukku|iruku))?$|^battery\s+(?:irukku|iruku)\s+evlo$`),
    timerA: re(String.raw`^(\d{1,3})\s*(min(?:ute)?s?|nimi[sd]h?a(?:m|thukku|thuku|thirku)?|nimida(?:m|thukku)?|sec(?:ond)?s?|vinadi|vinaadi|vinaadikku|hours?|hrs?|mani\s*neram|maninerathukku)\s+timer(?:\s+(?:${PUT}|${DO}))?$`),
    timerB: re(String.raw`^timer\s+(\d{1,3})\s*(min(?:ute)?s?|nimi[sd]h?a(?:m|thukku|thuku|thirku)?|nimida(?:m|thukku)?|sec(?:ond)?s?|vinadi|vinaadi|hours?|hrs?)(?:\s+(?:${PUT}|${DO}))?$`),
    alarmA: re(String.raw`^(?:(kaalai|kalai|kaalaila|morning|maalai|malai|evening|raathiri|rathiri|iravu|night)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:mani(?:kku|ku)?|ku|kku)?\s+alarm(?:\s+(?:${PUT}|${DO}))?$`),
    alarmB: re(String.raw`^alarm\s+(?:(kaalai|kalai|kaalaila|morning|maalai|malai|evening|raathiri|rathiri|iravu|night)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:mani(?:kku|ku)?|ku|kku)?(?:\s+(?:${PUT}|${DO}))?$`),
    call1: re(String.raw`^(.{2,30}?)\s+(?:call|phone)(?:\s+${DO})?$`),
    call2: re(String.raw`^(?:call|phone)\s+${DO}\s+(.{2,30})$`),
    play1: re(String.raw`^(.{2,60}?)\s+(?:song|songs|paattu|paatu|paadal|video|music)\s+(?:podu|poodu|podunga|play\s*pann?u|play|ketkanum)(?:\s+on\s+(youtube\s+music|youtube|spotify))?$`),
    play2: re(String.raw`^(.{2,60}?)\s+play\s+${DO}(?:\s+on\s+(youtube\s+music|youtube|spotify))?$`),
    play3: re(String.raw`^(youtube|spotify)\s*(?:la|le|il)\s+(.{2,60}?)\s+(?:play\s*pann?u|play|podu)$`),
    where: re(String.raw`^(.{2,40}?)\s+(?:enga|engae|enge|yenga)\s+(?:irukku|iruku|irukkum|irukudhu)$`),
    tap: re(String.raw`^(.{1,40}?)${SUF}\s+(?:tap|click|press|touch|amukku|amuthu|amukkunga)(?:\s+${DO})?$`)
  };
  const pad = n => String(n).padStart(2, '0');
  const dirOf = w => /^(?:keezha|keela|kila|keezhe|keezhey|kizhe|down)$/i.test(w) ? 'down' : 'up';
  function cleanName(n) {
    n = n.trim().replace(/[-\s]+(?:vukku|vuku|ukku|uku|kku|ku|ah|a|ai)$/i, '').trim(); // "amma ku", "ravi-kku"
    if (/^\S+$/.test(n) && !findContact(n)) { const m = n.match(/^(.{3,}?)(?:vukku|vuku|kku|ku)$/i); if (m) n = m[1]; } // "ammavukku", "ravikku"
    return n;
  }
  function alarmText(m) {
    const w = (m[1] || '').toLowerCase(), h = Number(m[2]), mi = Number(m[3] || 0);
    let ap = (m[4] || '').toLowerCase();
    if (!ap && w) ap = /^(?:kaalai|kalai|kaalaila|morning)$/.test(w) ? 'am' : 'pm';
    if (!ap || h < 1 || h > 12 || mi > 59) return null; // no am or pm said: leave it to the AI to ask
    if (h === 12 && /^(?:raathiri|rathiri|iravu|night)$/.test(w)) ap = 'am'; // midnight
    return `alarm at ${h}:${pad(mi)} ${ap}`;
  }
  /* turns a Tanglish phrase into the plain English phrase the instant router knows; anything else comes back unchanged */
  function tanglish(raw) {
    let t = String(raw || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim();
    t = t.replace(new RegExp(`^(?:(?:${FILL})\\s+)+`), '').replace(new RegExp(`(?:\\s+(?:${FILL}))+$`), '').trim();
    if (!t || t.length > 90 || SKIP.test(t)) return raw;
    let m;
    if ((m = t.match(R.torch))) return 'torch ' + (/^(?:on|podu|poodu|yethu|ethu|eththu|yeththu)$/.test(m[1]) ? 'on' : 'off');
    if ((m = t.match(R.volWord))) { const w = m[1]; return /^(?:illama|illaama|mute)$/.test(w) ? 'mute' : /^(?:kammi|kami|kuraiyu|kurai|korai|kurachu|kuraichidu|down|slow)$/.test(w) ? 'volume down' : 'volume up'; }
    if ((m = t.match(R.volNum))) return 'volume ' + (m[1] || m[2]);
    if ((m = t.match(R.bright))) return 'brightness ' + (m[1] || m[2]);
    if (R.back.test(t)) return 'back';
    if (R.home.test(t)) return 'home';
    if (R.recents.test(t)) return 'recents';
    if (R.notif.test(t)) return 'notifications';
    if (R.lock.test(t)) return 'lock';
    if (R.shot.test(t)) return 'take a screenshot';
    if ((m = t.match(R.scrollA) || t.match(R.scrollB) || t.match(R.scrollC))) return 'scroll ' + dirOf(m[1]);
    if (R.time.test(t)) return 'time';
    if (R.battery.test(t)) return 'battery';
    if ((m = t.match(R.timerA) || t.match(R.timerB))) {
      const u = m[2].toLowerCase(), unit = /^(?:h|mani)/.test(u) ? 'hours' : /^(?:s|v)/.test(u) ? 'seconds' : 'minutes';
      return `set a timer for ${Number(m[1])} ${unit}`;
    }
    if ((m = t.match(R.alarmA) || t.match(R.alarmB))) return alarmText(m) || raw;
    if ((m = t.match(R.play3))) return `play ${m[2]} on ${m[1]}`;
    if ((m = t.match(R.play1) || t.match(R.play2))) return `play ${m[1]}` + (m[2] ? ' on ' + m[2] : '');
    if ((m = t.match(R.call1) || t.match(R.call2))) return 'call ' + cleanName(m[1]);
    if ((m = t.match(R.where))) return 'where is ' + m[1];
    if ((m = t.match(R.open1) || t.match(R.open2))) return 'open ' + m[1].replace(/[-\s]+(?:ah|a|ai)$/i, '');
    if ((m = t.match(R.tap))) return 'tap ' + m[1];
    return raw;
  }
  window.__tanglish = tanglish;

  /* ---------- 2. personal shortcuts: your own word for an instant command ---------- */
  let shortcuts = load('shortcuts', []);
  const norm = s => String(s || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[.!?,]+/g, ' ').replace(/\s+/g, ' ').trim();
  const shortcutFor = raw => { const t = norm(raw); const s = t && shortcuts.find(x => x.say === t); return s ? s.cmd : null; };
  const instantRouteV8 = instantRoute;
  instantRoute = raw => {
    if (!AND) return null;
    const s = shortcutFor(raw) || tanglish(raw); // the user's own word, then Tanglish, then plain English
    if (s && s !== raw) { const f = instantRouteV8(s); if (f) return f; }
    if (new RegExp(String.raw`^(?:open|launch|start|call|phone|play|tap|click|press)\s+${DO}$`, 'i').test(String(raw).trim())) return null; // a verb with nothing to act on
    return instantRouteV8(raw);
  };
  if (AND) {
    tool('shortcut', 'Give the user their own quick word for a simple phone command, for example "vandi" for "open maps". The command must be a plain instant command: open an app, back, home, scroll, torch, volume, brightness, a timer, an alarm with am or pm, notifications, play something, call a contact. It then runs at once with no AI wait. For anything more complex use teach instead. Only when the user asks for it.', { phrase: S('the word or short phrase the user will say'), command: S('the plain English instant command, such as open maps') }, ['phrase', 'command'], a => {
      const say = norm(a.phrase).slice(0, 40), cmd = String(a.command || '').trim().slice(0, 90);
      if (say.length < 2 || !cmd) return 'Need both the phrase and the command.';
      if (!instantRouteV8(cmd)) return 'That command is not one of the instant ones, so it cannot be a shortcut. Use teach for it instead.';
      if (instantRouteV8(say)) return 'That phrase already means something on its own. Pick another word.';
      shortcuts = [...shortcuts.filter(x => x.say !== say), { say, cmd }].slice(-40); save('shortcuts', shortcuts); drawT9(); log('shortcut: ' + say);
      return `Saved. Saying "${say}" now runs "${cmd}" at once. Confirm in one short sentence.`;
    });
    tool('forget_shortcut', 'Delete a shortcut by its phrase, or "all"', { phrase: S('phrase or all') }, ['phrase'], a => {
      const q = norm(a.phrase), n = shortcuts.length; if (!q) return 'Which one?';
      shortcuts = q === 'all' ? [] : shortcuts.filter(x => x.say !== q); save('shortcuts', shortcuts); drawT9();
      return n - shortcuts.length ? 'Forgotten.' : 'No shortcut with that phrase.';
    });
  }

  /* ---------- 3. starter commands and the "train me" interview ---------- */
  const STARTER = [
    ['good morning', 'Give a short cheerful daily briefing with the briefing tool and mention my first reminder.'],
    ['study mode', 'Set a 25 minute timer labelled study, wish me luck in one short sentence, and on the Android app switch on do not disturb with phone_setting.'],
    ['break time', 'Set a 5 minute timer labelled break and suggest one quick stretch.'],
    ['movie mode', 'On the Android app set the volume to 60 percent and switch on do not disturb with phone_setting; otherwise just wish me a good movie.'],
    ['going out', 'Tell me the weather with get_weather and whether to carry an umbrella, and give the battery level with device_status.'],
    ['good night', 'List my reminders for tomorrow with list_reminders, say good night in one short sentence, then go to standby.']
  ];
  function installStarter() {
    const added = [], kept = [];
    for (const [say, steps] of STARTER) {
      if (routines.some(r => r.say.toLowerCase() === say)) kept.push(say); // never overwrite the user's own version
      else { learn(say, steps); added.push(say); }
    }
    return { added, kept };
  }
  tool('install_starter_pack', 'Add the starter set of taught commands (good morning, study mode, break time, movie mode, going out, good night). Only when the user asks for them.', {}, [], () => {
    const r = installStarter(); drawT9();
    return `Added ${r.added.length} commands: ${r.added.join(', ') || 'none'}.${r.kept.length ? ' Kept the user\'s own version of: ' + r.kept.join(', ') + '.' : ''} They are listed under More. Confirm in one short sentence.`;
  });
  tool('train_me', 'Start a short get-to-know-you training chat so Jarvis learns the user. Use it when the user says train yourself, train me, learn about me, teach yourself or similar.', {}, [], () =>
    'Start now. Ask these questions ONE at a time, short and friendly, in the user\'s own language mix. Wait for each answer, then call remember (or save_contact for a person with a number) before the next question. 1) What should you call them? 2) Which language do they like you to speak: Tamil, Tanglish or English? 3) Which city are they in? 4) When do they usually wake up and sleep? 5) Favourite music or singers? 6) The three people they call or text most, with numbers (save_contact). 7) Which apps do they use most? 8) One thing you did that they never want repeated. The user may say skip for any question. At the end say in one sentence what you learned. Never store passwords, one-time codes, or ID and card numbers.');

  /* ---------- 4. the model is told ---------- */
  const systemPromptV9 = systemPrompt;
  systemPrompt = () => systemPromptV9() + '\nThe user usually writes and speaks Tamil in English letters (Tanglish) mixed with English. Understand it as naturally as English and answer in the same mix, short. Common words: pannu or seiyu = do, podu = play or put on, vai = set or keep, edu = take, thira = open, kammi = less, adhigam = more, enna = what, evlo = how much, enga = where, irukku = there is, illa = no, aama = yes, seri = ok, konjam = a little, appuram = then, sollu = tell. When the user corrects you ("wrong", "not that", "illa da"), ask in one short line what they wanted, do it, and if it is a lasting preference call remember; if it is a phrase for a command call teach' + (AND ? ', or shortcut for a simple phone command' : '') + '. When the user asks you to learn them or to be trained, call train_me.';

  /* ---------- 5. the Training card (More) ---------- */
  function drawT9() {
    const box = $('t9list'); if (!box) return;
    $('t9s').textContent = `${routines.length} taught commands` + (AND ? `, ${shortcuts.length} shortcuts` : '');
    box.replaceChildren(...(AND ? shortcuts : []).map((x, i) => {
      const row = el('div', undefined, 'row'); const b = el('button', '\u00d7'); b.setAttribute('aria-label', 'Delete shortcut ' + x.say);
      b.onclick = () => { shortcuts.splice(i, 1); save('shortcuts', shortcuts); drawT9(); };
      row.append(el('span', `"${x.say}" runs "${x.cmd}"`), b); return row;
    }));
  }
  {
    const anchor = $('h9') || $('m8');
    if (anchor) {
      const c = el('div', undefined, 'card'); c.id = 't9';
      const go = el('button', 'Train me: a short interview'); go.onclick = () => { sheet(''); tryIt('Train yourself on me'); };
      const pack = el('button', 'Add the starter commands'); pack.onclick = () => { const r = installStarter(); $('t9msg').textContent = r.added.length ? `Added: ${r.added.join(', ')}.` : 'You already have them all.'; drawT9(); };
      const msg = el('div', undefined, 'note'); msg.id = 't9msg';
      const st = el('div', undefined, 'note'); st.id = 't9s';
      const list = el('div'); list.id = 't9list';
      c.append(el('h3', 'Training'), el('p', 'Jarvis cannot be retrained like a big AI model, but you can teach it. The interview fills its memory about you, the starter commands give it ready-made routines, and in the Android app you can make your own quick words, such as \u201cvandi\u201d for \u201copen maps\u201d. Tanglish commands like \u201cyoutube open pannu\u201d already work.', 'note'), go, pack, msg, st, list);
      anchor.after(c); drawT9();
    }
  }
  HELP.push(['Training (v9)', ['Train yourself on me', 'Add the starter commands', 'Make \u201cvandi\u201d a shortcut for open maps', 'youtube open pannu', 'amma ku call pannu', '10 nimisham timer vai', 'torch on pannu', 'volume kammi pannu']]);
  {
    const box = el('div', undefined, 'card'); box.append(el('h3', 'Training (v9)'));
    for (const c of HELP.at(-1)[1]) { const b = el('button', c); b.onclick = () => tryIt(c); box.append(b); }
    $('helpList').append(box);
  }
}
