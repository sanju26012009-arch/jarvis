'use strict';
/* secret tools and video share */
/* ---------- secret features ---------- */
let rainTimer = null;
function hacker(on) {
  document.body.classList.toggle('hacker', on); $('secretBox').hidden = !on; save('hacker', on);
  clearInterval(rainTimer);
  if (on) {
    const c = $('rain'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
    const drops = Array(Math.ceil(c.width / 14)).fill(0);
    rainTimer = setInterval(() => {
      x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#1dff5a'; x.font = '14px monospace';
      drops.forEach((y, i) => { x.fillText(String.fromCharCode(0x30A0 + Math.random() * 96), i * 14, y * 14); drops[i] = y * 14 > c.height && Math.random() > .97 ? 0 : y + 1; });
    }, 60);
    turnDone = true; show('jar', 'Access granted. Secret tools are under More.');
  }
}
/* plain arithmetic for the calculator disguise; no eval */
function solve(text) {
  let i = 0;
  const number = () => {
    if (text[i] === '-') { i++; return -number(); }
    if (text[i] === '(') { i++; const v = sum(); if (text[i] === ')') i++; return v; }
    const m = /^(\d+\.?\d*|\.\d+)/.exec(text.slice(i)); if (!m) return NaN; i += m[0].length; return Number(m[0]);
  };
  const product = () => { let v = number(); while (text[i] === '*' || text[i] === '/') v = text[i++] === '*' ? v * number() : v / number(); return v; };
  const sum = () => { let v = product(); while (text[i] === '+' || text[i] === '-') v = text[i++] === '+' ? v + product() : v - product(); return v; };
  const value = sum(); return i === text.length ? value : NaN;
}
function boss() { disconnect(); calcExpr = ''; $('calcOut').textContent = '0'; $('calc').style.display = 'block'; }
let calcExpr = '';
for (const k of ['C', '(', ')', '/', '7', '8', '9', '*', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '⌫', '=']) {
  const b = document.createElement('button'); b.textContent = k;
  b.onclick = () => {
    if (k === '=') {
      if (calcExpr === cfg.pin) { $('calc').style.display = 'none'; return; }
      const r = solve(calcExpr); calcExpr = Number.isFinite(r) ? String(+r.toFixed(10)) : '';
    } else if (k === 'C') calcExpr = ''; else if (k === '⌫') calcExpr = calcExpr.slice(0, -1); else calcExpr += k;
    $('calcOut').textContent = calcExpr || '0';
  };
  $('keys').append(b);
}
function lock() { seq = []; disconnect(); pcStop(); sheet(''); hideCard(); $('pinIn').value = ''; $('lockMsg').textContent = ''; $('lockScr').style.display = 'block'; save('locked', true); }
function unlock() { $('lockScr').style.display = 'none'; save('locked', false); show('jar', 'Welcome back.'); }
$('pinIn').oninput = e => { if (e.target.value === cfg.pin) unlock(); };
$('lockCam').onclick = () => camera(true).then(ok => { $('lockMsg').textContent = ok ? 'Camera ready. Show the gestures.' : 'No camera. Use your PIN.'; });

/* encryption: AES-256-GCM, key from password via PBKDF2 */
const sb64 = u => btoa(Array.from(u, c => String.fromCharCode(c)).join(''));
const sunb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function keyFrom(pass, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encrypt(text, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(pass, salt), new TextEncoder().encode(text)));
  return 'JRV1:' + sb64(new Uint8Array([...salt, ...iv, ...ct]));
}
async function decrypt(code, pass) {
  const d = sunb64(code.trim().replace(/^JRV1:/, ''));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(16, 28) }, await keyFrom(pass, d.slice(0, 16)), d.slice(28)));
}
$('enc').onclick = async () => { if (!$('sPass').value || !$('sText').value) return say('Type both a message and a password.'); $('sText').value = await encrypt($('sText').value, $('sPass').value); };
$('dec').onclick = async () => { try { $('sText').value = await decrypt($('sText').value, $('sPass').value); } catch { say('Wrong password, or the code is damaged.'); } };
$('sCopy').onclick = () => navigator.clipboard.writeText($('sText').value);
$('sWa').onclick = () => { if ($('sText').value.startsWith('JRV1:')) window.open('https://wa.me/?text=' + encodeURIComponent($('sText').value), '_blank'); else say('Encrypt the message first.'); };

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
  const f = $('pfile').files[0]; if (!f) return say('Choose a photo first.');
  try {
    const c = await canvasOf(f), x = c.getContext('2d');
    if ($('pMsg').value) { const d = x.getImageData(0, 0, c.width, c.height); hide(d.data, $('pMsg').value); x.putImageData(d, 0, 0); }
    c.toBlob(b => { download(b, 'ghost-photo.png'); $('pOut').textContent = 'Saved. To keep a hidden message intact, send the file as a document, not as a photo.'; }, 'image/png');
  } catch (e) { $('pOut').textContent = e.message; }
};
$('pRead').onclick = async () => {
  const f = $('pfile').files[0]; if (!f) return say('Choose a photo first.');
  const c = await canvasOf(f), msg = reveal(c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
  $('pOut').textContent = msg === null ? 'No hidden message found.' : 'Hidden: ' + msg;
};

/* ---------- password lab ---------- */
/* k-anonymity: only the first 5 characters of the SHA-1 are sent */
async function leaked(password) {
  const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password))), b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const r = await fetch('https://api.pwnedpasswords.com/range/' + hex.slice(0, 5));
  if (!r.ok) throw new Error('The leak service is not available right now.');
  const line = (await r.text()).split('\n').find(l => l.startsWith(hex.slice(5)));
  return line ? Number(line.split(':')[1]) : 0;
}
function strongPassword(length = 18) {
  const set = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?', out = [], buf = new Uint32Array(1), limit = Math.floor(2 ** 32 / set.length) * set.length;
  while (out.length < length) { crypto.getRandomValues(buf); if (buf[0] < limit) out.push(set[buf[0] % set.length]); }
  return out.join('');
}
$('lCheck').onclick = async () => {
  if (!$('lPass').value) return ($('lOut').textContent = 'Type a password of yours first.');
  $('lOut').textContent = 'Checking…';
  try { const n = await leaked($('lPass').value); $('lOut').textContent = n ? `Leaked: seen ${n.toLocaleString('en-IN')} times. Change it everywhere you use it.` : 'Not found in known leaks.'; }
  catch (e) { $('lOut').textContent = e.message; }
};
$('lGen').onclick = () => { const p = strongPassword(); $('lOut').textContent = p; navigator.clipboard?.writeText(p).then(() => $('lOut').textContent = p + '  (copied)', () => {}); };

/* ---------- video ---------- */
$('vfile').onchange = () => { const f = $('vfile').files[0]; $('vprev').hidden = !f?.type.startsWith('video'); if (f) $('vprev').src = URL.createObjectURL(f); };
const caption = () => [$('vtitle').value, $('vcap').value].filter(Boolean).join('\n');
$('vcopy').onclick = async () => { await navigator.clipboard.writeText(caption()); $('vmsg').textContent = 'Copied.'; };
$('vshare').onclick = async () => {
  const f = $('vfile').files[0]; if (!f) return ($('vmsg').textContent = 'Choose a video first.');
  if (!navigator.canShare?.({ files: [f] })) return ($('vmsg').textContent = 'This browser cannot share files. Use the upload page buttons below.');
  try { navigator.clipboard?.writeText(caption()).catch(() => {}); await navigator.share({ files: [f], title: $('vtitle').value, text: caption() }); $('vmsg').textContent = 'Caption copied. Paste it in the app.'; }
  catch (e) { if (e.name !== 'AbortError') $('vmsg').textContent = e.message; }
};
$('vai').onclick = async () => {
  if (!cfg.key) return ($('vmsg').textContent = 'Add the free Gemini key in Settings first.');
  if (!$('vtitle').value) return ($('vmsg').textContent = 'Write one line about the video in Title first.');
  $('vmsg').textContent = 'Writing...';
  try { $('vcap').value = await gemini(FINDERS, [{ text: 'Write one catchy short-video caption and 8 hashtags. Output only that. The video is about: ' + $('vtitle').value }]); $('vmsg').textContent = ''; }
  catch (e) { $('vmsg').textContent = e.message; }
};

if (load('hacker', false)) hacker(true);
if (load('locked', false)) lock();
