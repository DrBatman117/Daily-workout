// ---- CONFIG: paste from Supabase > Project Settings > API ----
const CFG = { url: 'https://ejyigquhxmkrvrvjwjuw.supabase.com', key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVqeWlncXVoeG1rcnZydmp3anV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1OTQyMDYsImV4cCI6MjExMjE3MDIwNn0.KkoHxHjS35RkoCODJDtEjjH8qup5_HtqIf7fJRt-gg0' };
const sb = supabase.createClient(CFG.url, CFG.key);
const app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } },
             set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

// name, regex, starting kg (null = bodyweight), step kg, no-equipment alternative
const LIB = [
  ['Back squat', /back squat/i, 40, 2.5, 'Split squats'],
  ['Front squat', /front squat/i, 30, 2.5, 'Split squats'],
  ['Overhead squat', /overhead squat/i, 20, 2.5, 'Jump squats'],
  ['Thruster', /thruster/i, 20, 2.5, 'Squat jumps'],
  ['Deadlift', /deadlift/i, 50, 2.5, 'Single-leg RDL'],
  ['Clean', /clean/i, 30, 2.5, 'Burpee broad jumps'],
  ['Snatch', /snatch/i, 20, 2.5, 'Squat jumps'],
  ['Push press', /push press/i, 25, 2.5, 'Pike push-ups'],
  ['Shoulder press', /shoulder press|strict press/i, 20, 2.5, 'Pike push-ups'],
  ['Lunge', /lunge/i, 20, 2.5, 'Walking lunges'],
  ['Kettlebell swing', /kettlebell swing|kb swing/i, 16, 2, 'Hip thrusts'],
  ['Wall ball', /wall.?ball/i, 6, 1, 'Squat jumps'],
  ['Pull-up', /pull-?ups?/i, null, 0, 'Superman pulls'],
  ['Push-up', /push-?ups?/i, null, 0, 'Push-ups'],
  ['Burpee', /burpee/i, null, 0, 'Burpees'],
  ['Air squat', /air squat/i, null, 0, 'Air squats'],
  ['Sit-up', /sit-?ups?/i, null, 0, 'Sit-ups'],
  ['Box jump', /box jump/i, null, 0, 'Squat jumps'],
  ['Double-under', /double-?unders?/i, null, 0, 'Fast jumping jacks'],
];
const WARM = ['2 min easy jog or jumping jacks', '10 air squats', '10 arm circles each way', '8 inchworms', '10 glute bridges', '5 push-ups'];

function yymmdd() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate());
}
const r25 = x => Math.round(x / 2.5) * 2.5;

function parseMovements(text) {
  const lines = text.split('\n'), found = [];
  lines.forEach((line, i) => {
    for (const [name, re, start, step, alt] of LIB) {
      if (!re.test(line) || found.some(f => f.name === name)) continue;
      const ctx = [lines[i - 2], lines[i - 1], line].filter(Boolean).join(' ');
      const m = line.match(/^\s*(\d+)\s/) || line.match(/(\d+)(?:-\d+)+/) || ctx.match(/(\d+)(?:-\d+)+/);
      let reps = m ? parseInt(m[1]) : 10;
      if (reps > 30) reps = 10; // big numbers are totals, so pace sets of 10
      found.push({ name, start, step, alt, reps });
    }
  });
  return found;
}

function suggest(m, last) {
  let w = m.start;
  if (last && w != null) {
    w = Number(last.weight);
    if (last.reps >= last.target_reps) w += m.step;          // hit every rep: go up
    else if (last.reps < last.target_reps * 0.7) w = Math.max(m.start, w - m.step); // missed a lot: back off
  }
  return { w, r: m.reps };
}

function home() {
  app.innerHTML = `<div class="pick"><h1>Who's training?</h1>
    <button data-p="Adrian">Adrian</button><button data-p="Leila">Leila</button></div>`;
  app.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { ls.set('profile', b.dataset.p); workout(b.dataset.p); });
}

async function workout(profile) {
  const nocal = ls.get('nocal') === '1';
  app.innerHTML = `<div class="bar"><h1>${profile}</h1><button class="ghost" id="sw">Switch</button></div>
    <label class="sw card"><input type="checkbox" id="nocal" ${nocal ? 'checked' : ''}> No equipment today (calisthenics)</label>
    <div id="body" class="mute">Loading today's workout…</div>`;
  document.getElementById('sw').onclick = home;
  document.getElementById('nocal').onchange = e => { ls.set('nocal', e.target.checked ? '1' : '0'); workout(profile); };
  const body = document.getElementById('body');

  let wod;
  try {
    const r = await fetch(`${CFG.url}/functions/v1/get-wod?date=${yymmdd()}`,
      { headers: { apikey: CFG.key, Authorization: 'Bearer ' + CFG.key } });
    wod = await r.json();
    if (!r.ok) throw new Error(wod.error);
  } catch (e) { body.textContent = "Couldn't load today's workout. " + e.message; return; }

  const moves = parseMovements(wod.text).map(m => nocal ? { ...m, name: m.alt, start: null, step: 0 } : m);
  const uniq = moves.filter((m, i) => moves.findIndex(x => x.name === m.name) === i);

  const { data } = await sb.from('logs').select('*').eq('profile', profile)
    .in('movement', uniq.map(m => m.name)).order('created_at', { ascending: false }).limit(300);
  const last = n => (data || []).find(l => l.movement === n);

  let html = `<div class="card"><h2>Today's workout</h2><pre>${esc(wod.text)}</pre>
    <p class="mute">From CrossFit.com (${esc(wod.date)}). Weights there are in lb; suggestions below are in kg.</p></div>`;

  const weighted = uniq.filter(m => m.start != null);
  html += `<details class="card" open><summary>Warm-up</summary><p class="mute">Go through 2 rounds:</p><ul>${WARM.map(w => `<li>${w}</li>`).join('')}</ul>`;
  weighted.forEach(m => {
    const w = suggest(m, last(m.name)).w;
    html += `<p><b>${esc(m.name)} ramp:</b> ${r25(w * .4)} kg × 8, ${r25(w * .6)} kg × 5, ${r25(w * .8)} kg × 3</p>`;
  });
  html += `</details>`;

  if (!uniq.length) html += `<div class="card mute">No loggable movements found. Use the workout above as written.</div>`;
  uniq.forEach((m, i) => {
    const s = suggest(m, last(m.name)), l = last(m.name);
    html += `<div class="card" data-i="${i}"><h2>${esc(m.name)}</h2>
      <div>Suggested: <b>${m.start != null ? s.w + ' kg × ' : ''}${s.r} reps</b></div>
      <div class="mute">${l ? 'Last time: ' + (l.weight != null ? l.weight + ' kg × ' : '') + l.reps : 'First time. Starting light.'}</div>
      <div class="row">${m.start != null ? `<input type="number" step="0.5" inputmode="decimal" placeholder="kg" value="${s.w}">` : ''}
      <input type="number" inputmode="numeric" placeholder="reps" value="${s.r}"><button>Save</button></div></div>`;
  });
  body.className = ''; body.innerHTML = html;

  body.querySelectorAll('.card[data-i]').forEach(card => {
    const m = uniq[card.dataset.i], inputs = card.querySelectorAll('input'), btn = card.querySelector('button');
    btn.onclick = async () => {
      const reps = parseInt(inputs[inputs.length - 1].value);
      const weight = m.start != null ? parseFloat(inputs[0].value) : null;
      if (!reps) return;
      btn.disabled = true;
      const { error } = await sb.from('logs').insert({ profile, movement: m.name, weight, reps,
        target_reps: suggest(m, last(m.name)).r, day: wod.date });
      btn.outerHTML = error ? `<span>Error, try again</span>` : `<span class="ok">Saved ✓</span>`;
    };
  });
}

const saved = ls.get('profile');
saved ? workout(saved) : home();
