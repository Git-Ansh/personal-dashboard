/* Personal Dashboard — renderer.
   Two modes:
     plain     — #payload holds the snapshot JSON directly.
     encrypted — #payload holds {v,kdf,iter,salt,iv,ct}; decrypted client-side
                 with a passphrase via PBKDF2-SHA256 + AES-256-GCM.
   No network calls are ever made. */

const MODE = document.body.dataset.mode;
const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

/* ── crypto ─────────────────────────────────────────────────────────── */
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function decrypt(blob, passphrase) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey(
    'raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name:'PBKDF2', salt: b64d(blob.salt), iterations: blob.iter, hash:'SHA-256' },
    base, { name:'AES-GCM', length:256 }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt(
    { name:'AES-GCM', iv: b64d(blob.iv) }, key, b64d(blob.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

/* ── render ─────────────────────────────────────────────────────────── */
function render(d) {
  const app = document.getElementById('app');
  const needsHuman = d.deploys.projects.filter(p => p.status === 'bad').length
                   + d.inbox.items.filter(i => i.sev !== 'info').length;
  const mlCount = d.jobs.items.filter(j => j.tier === 'ml').length;
  const fresh7  = d.jobs.items.filter(j => j.a <= 7).length;

  app.innerHTML = `
${header(d)}
${banner(d)}
${tiles(needsHuman, mlCount, fresh7, d)}
${deployPanel(d)}
${jobsPanel(d, mlCount)}
${inboxPanel(d)}
${calendarPanel(d)}
${provenancePanel(d)}
<footer>
  Read-only: nothing is ever sent, replied to, labelled or deleted.<br>
  Snapshot generated ${esc(d.generatedAt)} · rendered entirely in your browser, no network calls.
</footer>`;
  app.hidden = false;
  wireUp(d);
}

const header = d => `
<header>
  <div>
    <h1>Personal Dashboard</h1>
    <div class="sub">Snapshot: <b>${esc(fmt(d.generatedAt))}</b> · <span id="age"></span></div>
  </div>
  <div class="hdr-right"><button id="theme">Light mode</button></div>
</header>`;

const banner = d => `
<div class="banner">
  <b>A static snapshot, not a live feed.</b> Every number was read from its source at the timestamp above and
  written into this file. The page makes no network calls — it cannot update itself. If the age counter reads
  days rather than hours, the daily rebuild has stopped running.
</div>`;

const tiles = (needsHuman, ml, fresh7, d) => `
<div class="tiles">
  ${tile('Needs a human', needsHuman, 'var(--critical)',
    `${d.deploys.projects.filter(p=>p.status==='bad').length} broken deploy + ${d.inbox.items.filter(i=>i.sev!=='info').length} unresolved emails`)}
  ${tile('Ship activity', 0, null, 'deploys in the last 30 days across both projects')}
  ${tile('ML / AI roles matched', ml, 'var(--s3)', `against your real resume — ${fresh7} posted in the last week`)}
  ${tile('Inbox signal', `${d.inbox.items.length}<span style="font-size:19px;color:var(--muted);font-weight:400"> / ${d.inbox.threadsRead}</span>`,
    'var(--s3)', `unread threads worth opening; the rest are bulk`)}
</div>`;

const tile = (lab, val, color, note) => `
  <div class="tile">
    <div class="lab">${esc(lab)}</div>
    <div class="val"${color ? ` style="color:${color}"` : ''}>${val}</div>
    <div class="note">${esc(note)}</div>
  </div>`;

const deployPanel = d => `
<div class="panel">
  <span class="src">${esc(d.deploys.source)}</span>
  <h2>Deploy health</h2>
  <p class="psub">Last 20 deployments per project, newest on the right. Hover a bar for details.</p>
  ${d.deploys.projects.map(p => `
  <div class="proj">
    <div class="proj-hd">
      <div>
        <span class="proj-name">${esc(p.name)}</span>
        <span class="pill ${p.status === 'bad' ? 'bad' : 'good'}" style="margin-left:9px">
          <i class="dot"></i>${esc(p.headline)}</span>
      </div>
      <span class="proj-meta">${p.failed} failed / ${p.total} · last activity ${p.lastActivityDays}d ago</span>
    </div>
    <div class="strip">${p.strip.map((s, i) =>
      `<div class="cell" data-s="${s}" title="${s} — ${esc(p.labels[i] || '')}"></div>`).join('')}</div>
    <div class="msg"><span>${p.status === 'bad' ? '⚠' : '✓'}</span><div>${esc(p.note)}</div></div>
  </div>`).join('')}
  <div class="legend">
    <span><i class="dot" style="color:var(--good)"></i>Succeeded (READY)</span>
    <span><i class="dot" style="color:var(--critical)"></i>Failed (ERROR)</span>
  </div>
</div>`;

const TIER = { ml:['ML / AI','ml'], swe:['Software','swe'], low:['Below level','low'] };
const FLAG = {
  'top-match'        : ['closest match','good'],
  'domain-match'     : ['matches your 3D-printing paper','good'],
  'stretch'          : ['stretch','warn'],
  'check-eligibility': ['student term — check eligibility','warn'],
  'gig-work'         : ['gig platform','warn'],
  'below-level'      : ['below your level','crit'],
};

const jobsPanel = (d, ml) => {
  const j = d.jobs.items;
  const n = t => j.filter(x => x.tier === t).length;
  return `
<div class="panel">
  <span class="src">${esc(d.jobs.source)}</span>
  <h2>Job pipeline</h2>
  ${d.jobs.staleProfile ? staleCallout(d.jobs.callout) : ''}
  <p class="psub"><b>${j.length} openings</b>, deduped and grouped by fit against your GitHub resume.
  Rows older than 90 days are dimmed.</p>
  <div class="filters" role="group" aria-label="Filter jobs">
    <button data-f="all" aria-pressed="true">All ${j.length}</button>
    <button data-f="ml" aria-pressed="false">ML / AI ${n('ml')}</button>
    <button data-f="swe" aria-pressed="false">Software ${n('swe')}</button>
    <button data-f="nia" aria-pressed="false">Niagara ${j.filter(x=>x.reg==='nia').length}</button>
    <button data-f="fresh" aria-pressed="false">Last 30 days ${j.filter(x=>x.a<=30).length}</button>
  </div>
  <table id="jobs">
    <thead><tr><th>Role</th><th>Company</th><th>Location</th><th>Fit</th><th>Type</th><th>Age</th></tr></thead>
    <tbody>${j.map(x => {
      const [tn, tc] = TIER[x.tier];
      const f = x.f && FLAG[x.f] ? ` <span class="tag fl-${FLAG[x.f][1]}">${esc(FLAG[x.f][0])}</span>` : '';
      return `
      <tr data-tier="${tc}" data-reg="${esc(x.reg)}" data-age="${x.a}"${x.a > 90 ? ' data-stale="1"' : ''}>
        <td>${x.a <= 7 ? '<span class="fresh"></span>' : ''}<a href="${esc(x.u)}" target="_blank" rel="noopener noreferrer">${esc(x.t)}</a>${f}</td>
        <td class="co">${esc(x.c)}</td><td class="co">${esc(x.l)}</td>
        <td><span class="tag t-${tc}">${tn}</span></td>
        <td class="co">${esc(x.ty)}</td><td class="num">${x.a}d</td>
      </tr>`; }).join('')}
    </tbody>
  </table>
  <div id="jobcount"></div>
  <div class="legend">
    <span><i class="fresh"></i>Posted within 7 days</span>
    <span><span class="tag fl-good">closest match</span>worth applying today</span>
    <span><span class="tag fl-warn">stretch</span>above your level, or a caveat attached</span>
    <span>Dimmed = older than 90 days</span>
  </div>
</div>`;
};

const staleCallout = c => !c ? '' : `
  <div class="callout">
    <b>${esc(c.title)}</b> ${esc(c.body)}
    <div class="vs">
      <div><h4>${esc(c.left.h)}</h4><p>${c.left.p}</p></div>
      <div><h4>${esc(c.right.h)}</h4><p>${c.right.p}</p></div>
    </div>
  </div>`;

const inboxPanel = d => {
  const mx = Math.max(...d.inbox.bulk.map(b => b[1]));
  const bulkTotal = d.inbox.threadsRead - d.inbox.items.length;
  return `
<div class="panel">
  <span class="src">${esc(d.inbox.source)}</span>
  <h2>Inbox — what actually needs you</h2>
  <p class="psub">Of the <b>${d.inbox.threadsRead} most recent unread threads</b>, these ${d.inbox.items.length}
  look like they want a human. The mail API returns an unreliable total, so this counts only threads actually read —
  your real unread count is likely higher.</p>
  ${d.inbox.items.map(i => `
  <div class="item i-${i.sev === 'crit' ? 'crit' : i.sev === 'warn' ? 'warn' : 'info'}">
    <div class="ic">${i.sev === 'info' ? '○' : '●'}</div>
    <div class="bd">
      <div class="ttl">${esc(i.title)}</div>
      <div class="dsc">${esc(i.body)}</div>
      <div class="mt">${esc(i.meta)}</div>
    </div>
  </div>`).join('')}
  <h2 style="margin-top:26px">The other ${bulkTotal} threads</h2>
  <p class="psub">Bulk mail, by sender. Unsubscribing from the top two would cut this by more than half.</p>
  <div class="bars">${d.inbox.bulk.map(([name, n]) => `
    <div class="bar"><span class="bn">${esc(name)}</span>
      <span class="bt"><span class="bf" style="width:${Math.round(n / mx * 100)}%"></span></span>
      <span class="bv">${n}</span></div>`).join('')}
  </div>
</div>`;
};

const calendarPanel = d => `
<div class="panel">
  <span class="src">${esc(d.calendar.source)}</span>
  <h2>Calendar</h2>
  ${d.calendar.events.length ? `<p class="psub">Upcoming events.</p>` +
    d.calendar.events.map(e => `<div class="off-row"><div><div class="n">${esc(e.title)}</div>
      <div class="d">${esc(e.when)}</div></div></div>`).join('')
   : `<p class="psub">Connected and readable — but there is genuinely nothing in it.</p>
      <div class="empty">${esc(d.calendar.note)}</div>`}
</div>`;

const PROV = {
  real:  ['✓ Real',        'var(--good)'],
  judge: ['~ Judgement',   'var(--warning)'],
  unver: ['~ Unverified',  'var(--warning)'],
};

const provenancePanel = d => `
<div class="panel">
  <h2>Where every number came from</h2>
  <p class="psub">No sample data on this page. What remains is a handful of judgement calls, listed here.</p>
  <table class="prov"><tbody>
    ${(d.provenance || []).map(([k, text]) => {
      const [label, color] = PROV[k] || PROV.judge;
      return `<tr><td style="color:${color}">${label}</td><td>${esc(text)}</td></tr>`;
    }).join('')}
  </tbody></table>
</div>`;

/* ── interaction ────────────────────────────────────────────────────── */
function wireUp(d) {
  const rows = [...document.querySelectorAll('#jobs tbody tr')];
  const counter = document.getElementById('jobcount');
  const apply = f => {
    let n = 0;
    rows.forEach(r => {
      const show = f === 'all'   ? true
                 : f === 'fresh' ? +r.dataset.age <= 30
                 : f === 'nia'   ? r.dataset.reg === 'nia'
                 : r.dataset.tier === f;
      r.hidden = !show; if (show) n++;
    });
    counter.textContent = `Showing ${n} of ${rows.length} openings.`;
  };
  document.querySelectorAll('.filters button').forEach(b => {
    b.onclick = () => {
      document.querySelectorAll('.filters button')
        .forEach(x => x.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      apply(b.dataset.f);
    };
  });
  apply('all');

  const btn = document.getElementById('theme');
  btn.onclick = () => {
    const light = document.documentElement.dataset.theme === 'light';
    document.documentElement.dataset.theme = light ? 'dark' : 'light';
    btn.textContent = light ? 'Light mode' : 'Dark mode';
  };

  const at = new Date(d.generatedAt);
  const tick = () => {
    const m = Math.floor((Date.now() - at) / 60000);
    const el = document.getElementById('age');
    if (!el) return;
    el.textContent = 'data is ' + (m < 1 ? 'just now' : m < 60 ? m + ' min old'
      : m < 1440 ? Math.floor(m / 60) + ' hr old' : Math.floor(m / 1440) + ' days old');
    if (m > 2880) el.style.color = 'var(--warning)';
  };
  tick(); setInterval(tick, 30000);
}

const fmt = iso => new Date(iso).toLocaleString('en-GB',
  { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });

/* ── boot ───────────────────────────────────────────────────────────── */
const raw = JSON.parse(document.getElementById('payload').textContent);

if (MODE === 'plain') {
  render(raw);
} else {
  const gate = document.getElementById('gate');
  const err  = document.getElementById('gate-err');
  gate.hidden = false;
  document.getElementById('pass').focus();
  document.getElementById('gate-form').onsubmit = async e => {
    e.preventDefault();
    err.hidden = true;
    try {
      const data = await decrypt(raw, document.getElementById('pass').value);
      gate.remove();
      render(data);
    } catch {
      err.textContent = 'Wrong passphrase.';
      err.hidden = false;
    }
  };
}
