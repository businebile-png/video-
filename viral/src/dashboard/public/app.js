/* Viral Content Machine — tableau de bord (sans dépendance). En mode instantané (window.__SNAPSHOT__), lecture seule. */
(() => {
  const SNAP = window.__SNAPSHOT__ || null;
  const RO = !!SNAP;
  if (RO) document.documentElement.classList.add('ro');

  const ICONS = {
    autopilote: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5v5.4l4 2.4-.9 1.5L11 13V7h2z"/>',
    tendances: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6" fill="none" stroke="currentColor" stroke-width="2"/>',
    bibliotheque: '<path d="M4 4h4v16H4zm6 0h4v16h-4zm6.5 1.2 3.8-1 4 15.4-3.8 1z"/>',
    campagnes: '<path d="M3 10v4h3l5 4V6L6 10H3zm13.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z"/>',
    affiliation: '<path d="M10.6 13.4a1 1 0 0 0 1.4 0l4-4a3 3 0 0 0-4.2-4.2l-1.5 1.5 1.4 1.4 1.5-1.5a1 1 0 0 1 1.4 1.4l-4 4a1 1 0 0 0 0 1.4zM7.8 20.8a3 3 0 0 1-2.1-5.1l4-4a1 1 0 0 1 1.4 1.4l-4 4a1 1 0 0 0 1.4 1.4l1.5-1.5 1.4 1.4-1.5 1.5a3 3 0 0 1-2.1.9z"/>',
    tests: '<path d="M7 2v2h1v6.4L3.3 18A2.6 2.6 0 0 0 5.5 22h13a2.6 2.6 0 0 0 2.2-4L16 10.4V4h1V2H7zm3 2h4v7l2.2 3.5H7.8L10 11V4z"/>',
    gagnantes: '<path d="M7 3h10v3a5 5 0 0 1-4 4.9V14h3v2H8v-2h3v-3.1A5 5 0 0 1 7 6V3zM4 4h2v3H4zm14 0h2v3h-2zM6 18h12v3H6z"/>',
    modeles: '<path d="M9 2h6v2h3a2 2 0 0 1 2 2v3h2v6h-2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3H2V9h2V6a2 2 0 0 1 2-2h3V2zm0 9a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm6 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/>',
    dashboard: '<path d="M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z"/>',
    comptes: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5z"/>',
    concurrence: '<path d="M3 17l6-6 4 4 8-8v4h2V3h-8v2h4l-6 6-4-4-8 8z"/>',
    base: '<path d="M12 3C7 3 4 4.6 4 6.5v11C4 19.4 7 21 12 21s8-1.6 8-3.5v-11C20 4.6 17 3 12 3zm0 2c3.9 0 6 1.1 6 1.5S15.9 8 12 8 6 6.9 6 6.5 8.1 5 12 5z"/>',
    generateur: '<path d="M11 2l2.4 6.6L20 11l-6.6 2.4L11 20l-2.4-6.6L2 11l6.6-2.4z"/>',
    templates: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    calendrier: '<path d="M7 2v2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zm-2 8h14v9H5v-9z"/>',
    publications: '<path d="M2 21l21-9L2 3v7l15 2-15 2z"/>',
    analytics: '<path d="M4 19h16v2H2V3h2v16zm3-2V9h3v8H7zm5 0V5h3v12h-3zm5 0v-6h3v6h-3z"/>',
    parametres: '<path d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3h-4l-.4 2.6c-.6.3-1.2.6-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1L11 21h4l.4-2.6c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/>',
    integrations: '<path d="M7 7h4v2H7a3 3 0 0 0 0 6h4v2H7A5 5 0 0 1 7 7zm6 0h4a5 5 0 0 1 0 10h-4v-2h4a3 3 0 0 0 0-6h-4V7zm-4 4h6v2H9z"/>',
    videos: '<path d="M4 5h11a2 2 0 0 1 2 2v2.5l4-2.5v10l-4-2.5V17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>',
    audio: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zm7 9a7 7 0 0 1-6 6.9V21h-2v-2.1A7 7 0 0 1 5 12h2a5 5 0 0 0 10 0h2z"/>',
    moteur: '<path d="M12 2l3 6 6 .9-4.5 4.3 1 6.3L12 16.6 6.5 19.5l1-6.3L3 8.9 9 8z"/>',
    classements: '<path d="M3 21h4V10H3v11zm7 0h4V3h-4v18zm7 0h4v-7h-4v7z"/>',
    'gagnantes-lib': '<path d="M4 4h4v16H4zm6 0h4v16h-4zm6.5 1.2l3.8-1 3.7 15.5-3.8.9z"/>',
  };
  const PAGES = [
    ['dashboard', 'Vue d’ensemble', 'Comptes, vidéos, vues, clics, conversions et commissions réels'],
    ['moteur', 'Moteur viral', 'Composition en 6 temps, moteurs vidéo et voix, autopilote en 13 étapes, alertes'],
    ['classements', 'Classements', 'Classement général, commercial (net des coûts) et créatif'],
    ['gagnantes-lib', 'Bibliothèque des gagnantes', 'Lecteur, script, storyboard, statistiques, historique, variantes et tests'],
    ['autopilote', 'Autopilote', '13 étapes, 12 agents, budgets, plafonds, validation manuelle et STOP global'],
    ['comptes', 'Comptes connectés', 'Un tableau de bord par compte'],
    ['concurrence', 'Veille concurrentielle', 'Ce qui marche dans la niche'],
    ['tendances', 'Tendances virales', 'Sujets, accroches et hashtags qui montent'],
    ['videos', 'Générateur vidéo', 'Production par lots, contrôle qualité et lecteur'],
    ['bibliotheque', 'Bibliothèque vidéo', 'Toutes les vidéos finies, leur palier et leur identifiant de suivi'],
    ['audio', 'Audio Studio', 'Voix, musique, effets sonores et sous-titres, par compte'],
    ['campagnes', 'Campagnes', 'Objectifs, types de contenus et résultats réels'],
    ['affiliation', 'Suivi affilié', 'Liens Systeme.io, clics, inscriptions, ventes et commissions'],
    ['tests', 'Tests A/B', 'Variantes d’un même concept, décision seulement avec assez de données'],
    ['gagnantes', 'Vidéos gagnantes', 'Classement par palier et ce qui fait leur force'],
    ['publications', 'Publication automatique', 'File d’attente, validations et historique'],
    ['calendrier', 'Calendrier', 'Programmation par compte'],
    ['analytics', 'Analytics', 'Nos résultats et ce que la machine apprend'],
    ['modeles', 'Modèles IA', 'Textes, voix et moteurs vidéo disponibles'],
    ['integrations', 'Intégrations', 'Connexions MCP et API'],
    ['parametres', 'Paramètres', 'Comptes, IA, règles'],
    ['base', 'Base de publications', 'Publications analysées et notées sur 100'],
  ];

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
  const fmt = (n) => (n === null || n === undefined || Number.isNaN(n) ? '—' : Number(n).toLocaleString('fr-FR'));
  const dt = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', {dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris'}) : '—');
  const day = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', {weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris'}) : '—');

  const STATUS = {
    draft: ['Brouillon', ''], rendered: ['Rendu', 'b-info'], qc_failed: ['Contrôle échoué', 'b-bad'], awaiting_approval: ['À valider', 'b-warn'],
    approved: ['Validé', 'b-good'], rejected: ['Refusé', ''], scheduled: ['Programmé', 'b-accent'], publishing: ['En cours', 'b-info'],
    published: ['Publié', 'b-good'], failed: ['Échec', 'b-bad'], planned: ['Planifié', 'b-accent'], queued_remote: ['Confié à la plateforme', 'b-info'],
    deferred: ['Reporté (limite)', 'b-warn'], manual_required: ['À publier à la main', 'b-warn'], cancelled: ['Annulé', ''],
  };
  const badge = (s) => {
    const [l, c] = STATUS[s] || [s, ''];
    return `<span class="badge ${c}">${esc(l)}</span>`;
  };
  const scoreBadge = (s) => (s === null || s === undefined ? '<span class="badge">—</span>' : `<span class="badge ${s >= 65 ? 'b-good' : s >= 50 ? 'b-info' : s >= 35 ? 'b-warn' : 'b-bad'}">${Number(s).toFixed(0)}</span>`);

  async function api(path, opts) {
    if (RO) {
      if (opts && opts.method && opts.method !== 'GET') throw new Error('Instantané en lecture seule : lance le tableau de bord local pour agir.');
      const key = path.replace(/^\/api\//, '').split('?')[0];
      if (key.startsWith('slideshows/')) return (SNAP.slideshows || {})[key.split('/')[1]] || null;
      return SNAP[key] ?? null;
    }
    const res = await fetch(path, opts ? {...opts, headers: {'Content-Type': 'application/json', ...(opts.headers || {})}} : undefined);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    return body;
  }
  const post = (path, data) => api(path, {method: 'POST', body: JSON.stringify(data || {})});

  function toast(msg, ms = 3800) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  function barChart(rows, key, label) {
    if (!rows || !rows.length) return '<div class="empty">Pas encore de données</div>';
    const max = Math.max(...rows.map((r) => r[key] || 0), 1);
    const w = 100 / rows.length;
    const bars = rows.map((r, i) => {
      const h = ((r[key] || 0) / max) * 150;
      return `<g><rect x="${i * w + w * 0.15}%" y="${165 - h}" width="${w * 0.7}%" height="${h}" rx="3" fill="var(--accent)"><title>${esc(r[label])} : ${fmt(r[key])}</title></rect></g>`;
    });
    return `<div class="chart"><svg viewBox="0 0 100 180" preserveAspectRatio="none" role="img">${bars.join('')}</svg><div class="row small muted" style="justify-content:space-between"><span>${esc(rows[0][label])}</span><span>${esc(rows[rows.length - 1][label])}</span></div></div>`;
  }

  function hbars(items, valueKey, labelFn, max) {
    if (!items.length) return '<div class="empty">Pas encore assez de données</div>';
    const m = max || Math.max(...items.map((i) => i[valueKey] || 0), 1);
    return `<div class="bars">${items.map((i) => `<div class="bar"><span title="${esc(labelFn(i))}">${esc(labelFn(i))}</span><div class="track"><div class="fill" style="width:${Math.max(2, ((i[valueKey] || 0) / m) * 100)}%"></div></div><span class="num">${Number(i[valueKey] || 0).toFixed(valueKey === 'lift' ? 2 : 0)}</span></div>`).join('')}</div>`;
  }

  function thumbs(list) {
    if (!list || !list.length) return '<div class="empty">Aucun carrousel pour l’instant</div>';
    return `<div class="thumbs">${list.map((s) => `<div class="thumb" data-ss="${esc(s.id)}"><div class="img" style="${s.cover ? `background-image:url('${esc(s.cover)}')` : ''}">${s.cover ? '' : 'pas encore rendu'}</div><div class="meta"><div class="t">${esc(s.hook)}</div><div class="row">${badge(s.status)}<span class="badge">${esc(s.template)}</span>${s.predicted ? `<span class="badge b-accent" title="score prévu">≈${Math.round(s.predicted)}</span>` : ''}</div><div class="small muted">${esc(s.account)} · ${s.slides} slides</div></div></div>`).join('')}</div>`;
  }

  async function openSlideshow(id) {
    const s = await api(`/api/slideshows/${id}`);
    if (!s) return toast('Carrousel indisponible dans cet instantané');
    const m = document.createElement('div');
    m.className = 'modal';
    const qc = s.qc;
    m.innerHTML = `<div class="box"><div class="row" style="justify-content:space-between"><div><h2 style="margin:0">${esc(s.hook)}</h2><div class="small muted">${esc(s.account)} · ${esc(s.template)} · ${esc(s.format)} · ${s.slides} slides · moteur ${esc(s.engine)}</div></div><button class="btn" data-close>Fermer</button></div>
      <div class="row" style="margin:14px 0">${badge(s.status)} ${qc ? `<span class="badge ${qc.ok ? 'b-good' : 'b-bad'}">Contrôle qualité ${qc.score}/100</span>` : '<span class="badge">Contrôle non fait</span>'} ${s.approvedBy ? `<span class="badge b-good">Validé par ${esc(s.approvedBy)}</span>` : ''}</div>
      <div class="slides">${(s.images || []).map((i) => `<img src="${esc(i.url)}" alt="slide ${i.slide_index + 1}">`).join('') || '<div class="empty">Pas encore rendu</div>'}</div>
      <div class="grid g2" style="margin-top:14px"><div><h3>Légende</h3><pre class="caption">${esc(s.caption)}</pre></div><div><h3>Contrôle qualité</h3>${qc ? `<ul class="list">${qc.errors.map((e) => `<li><span class="badge b-bad">Bloquant</span> ${esc(e.where)} : ${esc(e.message)}</li>`).join('')}${qc.warnings.map((e) => `<li><span class="badge b-warn">À voir</span> ${esc(e.where)} : ${esc(e.message)}</li>`).join('')}${!qc.errors.length && !qc.warnings.length ? '<li><span class="badge b-good">OK</span> Aucun problème détecté</li>' : ''}</ul><div class="small muted" style="margin-top:8px">${Object.entries(qc.checks).map(([k, v]) => `${esc(k)} : ${esc(v)}`).join(' · ')}</div>` : ''}
      <h3>Faits utilisés</h3><div class="small">${(s.facts || []).map((f) => `<span class="badge">${esc(f)}</span>`).join(' ') || '—'}</div></div></div>
      <div class="row act" style="margin-top:16px"><button class="btn primary" data-a="approve">Valider</button><button class="btn" data-a="schedule">Programmer au prochain créneau</button><button class="btn" data-a="render">Refaire le rendu + contrôle</button><button class="btn" data-a="export">Exporter (ZIP)</button><button class="btn danger" data-a="reject">Refuser</button></div></div>`;
    document.body.appendChild(m);
    m.addEventListener('click', async (e) => {
      if (e.target === m || e.target.dataset.close !== undefined) return m.remove();
      const a = e.target.dataset.a;
      if (!a) return;
      try {
        if (a === 'approve') await post(`/api/slideshows/${id}/approve`, {by: 'tableau de bord'});
        if (a === 'schedule') {
          const r = await post(`/api/slideshows/${id}/schedule`, {});
          toast(`Programmé pour ${r.at}`);
        }
        if (a === 'render') await post(`/api/slideshows/${id}/render`, {});
        if (a === 'export') {
          const r = await post(`/api/slideshows/${id}/export`, {});
          toast(`Export prêt : ${r.zip}`);
        }
        if (a === 'reject') {
          const reason = prompt('Raison du refus ?');
          if (!reason) return;
          await post(`/api/slideshows/${id}/reject`, {reason});
        }
        m.remove();
        route();
      } catch (err) {
        toast(err.message, 6000);
      }
    });
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-ss]');
    if (t) openSlideshow(t.dataset.ss);
  });

  /* ---------------- pages ---------------- */

  const views = {};
  let baseParams = new URLSearchParams('limit=100');

  views.dashboard = async () => {
    const d = await api('/api/overview');
    const k = d.kpis;
    const m = d.machine;
    const conf = m && m.sources.length ? Object.entries(m.affiliation.commissions || {}).map(([c, v]) => `${fmt(v.confirmees)} ${c}`).join(' · ') || '0' : '—';
    const machine = m ? `${m.stop && m.stop.active ? `<div class="notice warn"><b>STOP GLOBAL actif</b> depuis ${dt(m.stop.at)}. <a href="#autopilote">Reprendre</a></div>` : ''}
    <div class="grid g4" style="margin-bottom:16px">
      <div class="card kpi"><span class="l">Vidéos générées</span><span class="v">${fmt(m.videos.generees)}</span><span class="s">${fmt(m.videos.publiees)} publiées · ${fmt(m.videos.en_attente)} en attente · autopilote ${m.autopilote ? 'actif' : 'arrêté'}</span></div>
      <div class="card kpi"><span class="l">Clics affiliés</span><span class="v">${m.sources.length ? fmt(m.affiliation.clics) : '—'}</span><span class="s">${m.sources.length ? esc(m.sources.join(', ')) : 'aucun chiffre importé'}</span></div>
      <div class="card kpi"><span class="l">Conversions attribuées</span><span class="v">${m.sources.length ? fmt(m.affiliation.ventes) : '—'}</span><span class="s">${m.sources.length ? `${fmt(m.affiliation.inscriptions)} inscription(s)` : 'aucun chiffre importé'}</span></div>
      <div class="card kpi"><span class="l">Commissions confirmées</span><span class="v">${esc(conf)}</span><span class="s">tableau de bord affilié Systeme.io</span></div>
    </div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><h2>Meilleures vidéos <a href="#gagnantes" class="small">classement</a></h2>${m.meilleures_videos.length ? `<table><tr><th>Vidéo</th><th>Compte</th><th class="num">Vues</th><th class="num">Score</th></tr>${m.meilleures_videos.map((v) => `<tr><td><a href="#" data-vid="${esc(v.id)}">${esc((v.hook || v.id).slice(0, 60))}</a></td><td>${esc(v.account_id)}</td><td class="num">${fmt(v.views)}</td><td class="num">${fmt(v.perf_score)}</td></tr>`).join('')}</table>` : '<div class="empty">Pas encore de vidéo publiée avec statistiques</div>'}</div>
      <div class="card"><h2>Meilleures campagnes <a href="#campagnes" class="small">toutes</a></h2>${m.meilleures_campagnes.length ? `<table><tr><th>Campagne</th><th class="num">Vues</th><th class="num">Ventes</th></tr>${m.meilleures_campagnes.map((c) => `<tr><td>${esc(c.name)}</td><td class="num">${fmt(c.vues)}</td><td class="num">${fmt(c.affiliation ? c.affiliation.ventes : null)}</td></tr>`).join('')}</table>` : '<div class="empty">Aucune campagne avec résultats</div>'}</div>
    </div>` : '';
    return `${machine}<div class="grid g4">
      ${[['Comptes connectés', k.accounts, `${k.accountsCarousel} publient des carrousels`], ['Contenus générés', k.generated, `${k.qcFailed} bloqués par le contrôle`], ['Publications', k.published, `${fmt(k.ownPosts)} posts suivis au total`], ['Programmées', k.scheduled, `${k.failed} en échec`]]
        .map(([l, v, s]) => `<div class="card kpi"><span class="l">${l}</span><span class="v">${fmt(v)}</span><span class="s">${esc(s)}</span></div>`).join('')}
      ${[['En attente', k.pending, 'validations + publications manuelles'], ['Performance moyenne', k.ownAvgScore === null ? '—' : `${k.ownAvgScore}/100`, `${fmt(k.ownViews)} vues · ${fmt(k.ownInteractions)} interactions`], ['Veille', k.marketPosts, `${k.competitors} comptes concurrents`], ['Coûts IA (30 j)', `${(k.aiCost30d || 0).toFixed(2)} $`, `${fmt(k.aiCalls30d)} appels`]]
        .map(([l, v, s]) => `<div class="card kpi"><span class="l">${l}</span><span class="v">${typeof v === 'number' ? fmt(v) : esc(v)}</span><span class="s">${esc(s)}</span></div>`).join('')}
    </div>
    <div class="grid g2" style="margin-top:16px">
      <div class="card"><h2>Vues de nos publications (45 jours)</h2>${barChart(d.viewsByDay, 'views', 'day')}</div>
      <div class="card"><h2>Ce qui marche dans la niche</h2>${d.insights.length ? `<ul class="list">${d.insights.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '<div class="empty">Importe des publications concurrentes (Analyse concurrentielle)</div>'}</div>
    </div>
    <div class="card" style="margin-top:16px"><h2>Meilleurs contenus prêts <a href="#generateur" class="small">tout voir</a></h2>${thumbs(d.best)}</div>
    <div class="grid g2" style="margin-top:16px">
      <div class="card"><h2>Tendances détectées</h2>${d.trends.length ? `<table><tr><th>Tendance</th><th>Statut</th><th class="num">Récents</th><th class="num">Évolution</th></tr>${d.trends.map((t) => `<tr><td>${esc(t.kind === 'hook_type' ? 'Accroche' : t.kind === 'topic' ? 'Sujet' : 'Hashtag')} : <b>${esc(t.label)}</b></td><td><span class="badge ${t.status === 'emergente' || t.status === 'nouvelle' ? 'b-good' : t.status === 'en baisse' ? 'b-bad' : 'b-info'}">${esc(t.status)}</span></td><td class="num">${t.recent_n}</td><td class="num">${t.growth > 0 ? '+' : ''}${Math.round(t.growth * 100)} %</td></tr>`).join('')}</table>` : '<div class="empty">Pas assez de publications datées</div>'}</div>
      <div class="card"><h2>Nos meilleures publications</h2>${d.bestOwn.length ? `<table><tr><th>Publication</th><th class="num">Vues</th><th class="num">Score</th></tr>${d.bestOwn.map((p) => `<tr><td>${esc(p.platform)} · ${esc((p.hook || '').slice(0, 70))}</td><td class="num">${fmt(p.views)}</td><td class="num">${scoreBadge(p.score)}</td></tr>`).join('')}</table>` : '<div class="empty">Importe les statistiques (Analytics)</div>'}</div>
    </div>
    <div class="card" style="margin-top:16px"><h2>Historique</h2><div class="scroll"><table><tr><th>Quand</th><th>Type</th><th>Événement</th></tr>${d.history.map((h) => `<tr><td class="small">${dt(h.at)}</td><td><span class="badge ${h.level === 'error' ? 'b-bad' : h.level === 'warn' ? 'b-warn' : ''}">${esc(h.kind)}</span></td><td>${esc(h.message)}</td></tr>`).join('')}</table></div></div>`;
  };

  views.comptes = async () => {
    const list = await api('/api/accounts');
    return `<div class="grid g2">${list.map((a) => `<div class="card">
      <h2><span>${esc(a.platform.toUpperCase())} · @${esc(a.handle)}</span>${a.slideshows ? '<span class="badge b-good">Carrousels</span>' : '<span class="badge">Pas de carrousel</span>'}</h2>
      <div class="small muted">Niche : ${esc(a.niche)} · publication par ${esc(a.provider)}${a.fallbackProvider ? ` (secours : ${esc(a.fallbackProvider)})` : ''} · santé : ${esc(a.health?.status ?? 'non vérifiée')}</div>
      ${a.notes ? `<div class="notice warn" style="margin-top:10px">${esc(a.notes)}</div>` : ''}
      <h3>Identité visuelle</h3><div class="row"><div class="swatches">${Object.values(a.brand.palette).map((c) => `<span class="sw" style="background:${esc(c)}" title="${esc(c)}"></span>`).join('')}</div><span class="small">${esc(a.brand.fonts.heading)} / ${esc(a.brand.fonts.body)} · ${esc(a.brand.defaultFormat)}</span></div>
      <div class="small muted" style="margin-top:6px">Modèles : ${a.brand.templates.map(esc).join(', ')}</div>
      <div class="grid g4" style="margin-top:12px">${[['Générés', a.counts.generated], ['Programmés', a.counts.scheduled], ['Publiés', a.counts.published], ['À la main', a.counts.manual]].map(([l, v]) => `<div class="kpi"><span class="l">${l}</span><span class="v" style="font-size:22px">${fmt(v)}</span></div>`).join('')}</div>
      <h3>Statistiques</h3><div class="small">${fmt(a.stats?.posts)} publications suivies · ${fmt(a.stats?.avgViews)} vues en moyenne · score moyen ${a.stats?.avgScore ?? '—'}</div>
      <h3>Meilleurs contenus</h3>${a.best.length ? `<ul class="list">${a.best.map((p) => `<li>${scoreBadge(p.score)} ${esc((p.hook || '').slice(0, 80))} <span class="muted small">· ${fmt(p.views)} vues</span></li>`).join('')}</ul>` : '<div class="small muted">—</div>'}
      <h3>Prochaines publications</h3>${a.next.length ? `<ul class="list">${a.next.map((n) => `<li>${esc(n.local)} · ${esc(n.hook)}</li>`).join('')}</ul>` : '<div class="small muted">Rien de programmé</div>'}
      <h3>Réglages</h3><div class="row small"><span class="badge ${a.settings.requireApproval ? 'b-warn' : 'b-good'}">Validation humaine : ${a.settings.requireApproval ? 'oui' : 'non'}</span><span class="badge ${a.settings.autoPublish ? 'b-good' : ''}">Publication auto : ${a.settings.autoPublish ? 'oui' : 'non'}</span><span class="badge">${a.limits.maxPerDay}/jour · ${a.limits.maxPerWeek}/semaine · écart ${a.limits.minGapMinutes} min</span></div>
      <div class="row act" style="margin-top:10px"><button class="btn" data-toggle="requireApproval" data-acc="${esc(a.id)}" data-val="${!a.settings.requireApproval}">${a.settings.requireApproval ? 'Désactiver' : 'Activer'} la validation humaine</button><button class="btn" data-toggle="autoPublish" data-acc="${esc(a.id)}" data-val="${!a.settings.autoPublish}">${a.settings.autoPublish ? 'Couper' : 'Autoriser'} la publication auto</button></div>
    </div>`).join('')}</div>`;
  };

  views.concurrence = async () => {
    const d = await api('/api/competitors');
    const dims = {hook_type: 'Types d’accroche', structure: 'Structures', cta_type: 'Appels à l’action', emotion: 'Émotions et leviers', slides: 'Nombre de slides', topic: 'Sujets'};
    return `<div class="grid g4">${[['Publications analysées', d.totals.posts], ['Comptes', d.totals.authors], ['Plateformes', d.totals.platforms], ['Depuis', d.totals.since ? day(d.totals.since) : '—']].map(([l, v]) => `<div class="card kpi"><span class="l">${l}</span><span class="v">${typeof v === 'number' ? fmt(v) : esc(v)}</span></div>`).join('')}</div>
      <div class="card" style="margin-top:16px"><h2>Ajouter des publications <span class="small muted">JSON / CSV : export Firecrawl, Metricool, Zernio…</span></h2><div class="row act"><input type="file" id="imp" accept=".json,.jsonl,.csv"><button class="btn primary" id="impbtn">Importer et analyser</button></div><div class="small muted" style="margin-top:8px">Sources : ${d.sources.map((s) => `${esc(s.source)} (${esc(s.platform)}) : ${s.n}`).join(' · ') || '—'}</div></div>
      <div class="grid g2" style="margin-top:16px"><div class="card"><h2>Ce qui marche</h2>${d.insights.length ? `<ul class="list">${d.insights.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '<div class="empty">Pas encore assez de données</div>'}</div>
      <div class="card"><h2>Formats répétés chez plusieurs concurrents</h2>${d.shared.length ? `<ul class="list">${d.shared.map((s) => `<li>${esc(s.label)} <span class="muted small">· ×${s.lift} · ${s.authors} comptes</span></li>`).join('')}</ul>` : '<div class="empty">—</div>'}</div></div>
      <div class="grid g3" style="margin-top:16px">${Object.entries(dims).map(([k, label]) => `<div class="card"><h2>${label}</h2>${hbars(d.patterns.filter((p) => p.dimension === k && p.n >= 2).sort((a, b) => b.shrunk_score - a.shrunk_score).slice(0, 8), 'shrunk_score', (p) => `${p.label} (${p.n})`, 100)}</div>`).join('')}</div>
      <div class="card" style="margin-top:16px"><h2>Comptes concurrents</h2><div class="scroll"><table><tr><th>Compte</th><th>Plateforme</th><th class="num">Abonnés</th><th class="num">Posts</th><th class="num">Vues (médiane)</th><th class="num">Score moyen</th><th class="num">Meilleur</th></tr>${d.competitors.slice(0, 60).map((c) => `<tr><td>@${esc(c.handle)}${c.tracked ? ' <span class="badge b-accent">suivi</span>' : ''}</td><td>${esc(c.platform)}</td><td class="num">${fmt(c.followers)}</td><td class="num">${c.posts_count}</td><td class="num">${fmt(c.median_views)}</td><td class="num">${scoreBadge(c.avg_score)}</td><td class="num">${scoreBadge(c.top_score)}</td></tr>`).join('')}</table></div></div>
      <div class="card" style="margin-top:16px"><h2>Tendances</h2>${d.trends.length ? `<table><tr><th>Type</th><th>Libellé</th><th>Statut</th><th class="num">Récents</th><th class="num">Avant</th><th class="num">Score</th></tr>${d.trends.map((t) => `<tr><td>${esc(t.kind)}</td><td>${esc(t.label)}</td><td>${esc(t.status)}</td><td class="num">${t.recent_n}</td><td class="num">${t.previous_n}</td><td class="num">${t.mean_score}</td></tr>`).join('')}</table>` : '<div class="empty">—</div>'}</div>`;
  };

  views.base = async () => {
    const params = baseParams;
    const d = await api(`/api/posts?${params.toString() || 'limit=100'}`);
    return `<div class="card"><div class="row act" style="margin-bottom:12px"><select id="fpf"><option value="">Toutes plateformes</option>${['tiktok', 'instagram', 'threads', 'youtube'].map((p) => `<option ${params.get('platform') === p ? 'selected' : ''}>${p}</option>`).join('')}</select><select id="fown"><option value="">Tout</option><option value="0" ${params.get('own') === '0' ? 'selected' : ''}>Concurrents</option><option value="1" ${params.get('own') === '1' ? 'selected' : ''}>Nos publications</option></select><input id="fq" placeholder="Rechercher…" value="${esc(params.get('q') || '')}"><select id="fsort"><option value="score">Tri : score</option><option value="views" ${params.get('sort') === 'views' ? 'selected' : ''}>Tri : vues</option><option value="date" ${params.get('sort') === 'date' ? 'selected' : ''}>Tri : date</option></select><button class="btn" id="fgo">Filtrer</button></div>
      <div class="small muted" style="margin-bottom:8px">${fmt(d.total)} publications</div><div class="scroll"><table><tr><th class="num">Score</th><th>Plateforme</th><th>Compte</th><th>Accroche</th><th>Type</th><th>Structure</th><th>CTA</th><th class="num">Slides</th><th class="num">Vues</th><th class="num">J’aime</th><th class="num">Comm.</th><th class="num">Partages</th><th class="num">Relatif</th><th>Date</th></tr>
      ${d.items.map((p) => `<tr><td class="num">${scoreBadge(p.score)}</td><td>${esc(p.platform)}${p.is_own ? ' <span class="badge b-accent">nous</span>' : ''}</td><td>@${esc(p.author)}</td><td style="min-width:260px">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc((p.hook || '').slice(0, 90))}</a>` : esc((p.hook || '').slice(0, 90))}</td><td>${esc(p.hook_type)}</td><td>${esc(p.structure)}</td><td>${esc(p.cta_type)}</td><td class="num">${p.slide_count ?? '—'}</td><td class="num">${fmt(p.views)}</td><td class="num">${fmt(p.likes)}</td><td class="num">${fmt(p.comments)}</td><td class="num">${fmt(p.shares)}</td><td class="num">${p.relative_perf ? `×${p.relative_perf}` : '—'}</td><td class="small">${p.published_at ? day(p.published_at) : '—'}</td></tr>`).join('')}</table></div></div>`;
  };

  views.generateur = async () => {
    const m = await api('/api/generator');
    return `${RO ? '<div class="notice">Instantané en lecture seule : la génération se lance depuis le tableau de bord local ou en ligne de commande.</div>' : ''}
      <div class="card act"><h2>Nouvelle génération</h2><div class="form">
        <label>Compte<select id="g-acc">${m.accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.platform)} @${esc(a.handle)}</option>`).join('')}</select></label>
        <label>Niche<input value="${esc(m.niche.label)}" disabled></label>
        <label>Sujet<input id="g-topic" list="topics" placeholder="au choix de la machine"><datalist id="topics">${m.topics.map((t) => `<option value="${esc(t.id)}">${esc(t.label)}</option>`).join('')}</datalist></label>
        <label>Nombre de slides<select id="g-slides"><option value="">automatique</option>${[5, 6, 7, 8, 9, 10, 12].map((n) => `<option>${n}</option>`).join('')}</select></label>
        <label>Style (modèle)<select id="g-tpl"><option value="">selon le compte</option>${m.templates.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></label>
        <label>Format<select id="g-structure"><option value="">automatique</option>${m.structures.map((s) => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join('')}</select></label>
        <label>Dimensions<select id="g-format"><option value="">selon la plateforme</option>${m.formats.map((f) => `<option>${f}</option>`).join('')}</select></label>
        <label>Ton<select id="g-tone">${m.tones.map((t) => `<option>${t}</option>`).join('')}</select></label>
        <label>Langue<select id="g-lang">${m.languages.map((l) => `<option>${l}</option>`).join('')}</select></label>
        <label>Quantité<select id="g-qty">${m.quantities.map((q) => `<option ${q === 10 ? 'selected' : ''}>${q}</option>`).join('')}</select></label>
        <label>Produire<select id="g-mode"><option value="slideshows">des carrousels complets</option><option value="ideas">seulement des idées</option></select></label>
        <label>Moteur<select id="g-engine"><option value="auto">IA puis hors ligne</option><option value="ai">IA uniquement</option><option value="composer">Hors ligne (bibliothèque)</option></select></label>
      </div><div class="row" style="margin-top:14px"><button class="btn primary" id="g-go">Générer</button><span class="small muted">IA prévue pour la rédaction : ${esc(m.ai.modelId || 'aucune')}${m.ai.skipped.length ? ` (indisponibles : ${esc(m.ai.skipped.map((s) => s.split(' : ')[0]).join(', '))})` : ''}</span></div><div id="g-job" style="margin-top:12px"></div></div>
      <div class="card" style="margin-top:16px"><h2>Carrousels récents</h2>${thumbs(m.recent)}</div>
      <div class="card" style="margin-top:16px"><h2>Idées en réserve</h2>${m.ideas.length ? `<table><tr><th>Accroche</th><th>Structure</th><th>Modèle</th><th class="num">Prévu</th></tr>${m.ideas.map((i) => `<tr><td>${esc(i.hook)}</td><td>${esc(i.structure)}</td><td>${esc(i.template)}</td><td class="num">${Math.round(i.predicted)}</td></tr>`).join('')}</table>` : '<div class="empty">Aucune idée en réserve</div>'}</div>`;
  };


  /* ---------------- vidéos ---------------- */

  const VST = {en_cours: ['En production', 'b-info']};
  const vbadge = (s) => (VST[s] ? `<span class="badge ${VST[s][1]}">${VST[s][0]}</span>` : badge(s));
  let videoFilter = '';

  views.videos = async () => {
    const m = await api('/api/videos');
    if (!m) return '<div class="empty">Aucune vidéo dans cet instantané</div>';
    const c = m.counts;
    const tiles = [['generees', 'Générées', ''], ['en_cours', 'En cours', 'en_cours'], ['terminees', 'Terminées', 'ok'], ['a_verifier', 'À vérifier', 'awaiting_approval'], ['programmees', 'Programmées', 'scheduled'], ['publiees', 'Publiées', 'published'], ['echouees', 'Échouées', 'qc_failed']];
    const list = m.videos.filter((v) => !videoFilter || (videoFilter === 'ok' ? v.video && v.qc && v.qc.ok : v.status === videoFilter));
    const cost = (m.costs || []).reduce((a, r) => a + (r.cost_eur || 0), 0);
    return `<div class="grid g4">${tiles.map(([k, l, f]) => `<div class="card kpi" data-vf="${f}" style="cursor:pointer"><span class="l">${l}</span><span class="v">${fmt(c[k])}</span></div>`).join('')}<div class="card kpi"><span class="l">Coûts de génération</span><span class="v">${cost.toFixed(2)} €</span><span class="s">voix, plans et IA payants</span></div></div>
      ${RO ? '<div class="notice">Instantané en lecture seule : la production se lance depuis le tableau de bord local (npm run dashboard) ou en ligne de commande (factory:run).</div>' : ''}
      <div class="card act" style="margin-top:16px"><h2>Nouvelle production</h2><div class="form">
        <label>Compte<select id="v-acc">${m.accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
        <label>Nombre de vidéos<select id="v-qty">${[1, 5, 10, 50, 100, 500].map((q) => `<option>${q}</option>`).join('')}</select></label>
        <label>Format<select id="v-format"><option value="">mélange choisi par la machine</option>${m.formats.map((f) => `<option value="${esc(f.id)}">${esc(f.label)}</option>`).join('')}</select></label>
        <label>Durée<select id="v-dur"><option value="">selon le compte</option>${[15, 30, 45, 60, 90].map((d) => `<option value="${d}">${d} s</option>`).join('')}</select></label>
        <label>Visuels<select id="v-vis"><option value="auto">automatique</option><option value="motion">animation 3D</option><option value="stock">plans vidéo sous licence</option><option value="images">images animées</option><option value="ai">séquences IA${m.aiVideo.some((p) => p.configured) ? '' : ' (aucune clé : plans sous licence)'}</option></select></label>
        <label>Budget payant (€)<input id="v-budget" type="number" min="0" step="0.5" value="0"></label>
      </div><div class="row" style="margin-top:14px"><button class="btn primary" id="v-go">Lancer la production</button><span class="small muted">Voix, musique et sous-titres : réglages de l’Audio Studio du compte.</span></div><div id="v-job" style="margin-top:12px"></div></div>
      ${m.jobs.length ? `<div class="card" style="margin-top:16px"><h2>En cours</h2><table><tr><th>Vidéo</th><th>Format</th><th>Étape</th><th class="num">Avancement</th><th>Dernières lignes</th></tr>${m.jobs.map((j) => `<tr><td>${esc(j.slideshow_id || '—')}</td><td>${esc(j.params.format)} ${esc(j.params.duration)} s</td><td>${esc(j.step || 'en attente')}</td><td class="num">${Math.round(j.progress * 100)} %</td><td class="small">${j.log.map(esc).join('<br>')}</td></tr>`).join('')}</table></div>` : ''}
      <div class="card" style="margin-top:16px"><h2>Bibliothèque${videoFilter ? ` · filtre « ${esc(videoFilter)} » <a href="#videos" data-vf="">(tout voir)</a>` : ''}</h2>${list.length ? `<div class="thumbs">${list.map((v) => `<div class="thumb" data-vid="${esc(v.id)}"><div class="img" style="${v.poster ? `background-image:url('${esc(v.poster)}')` : ''}">${v.poster ? '' : 'pas encore montée'}</div><div class="meta"><div class="t">${esc(v.hook)}</div><div class="row">${vbadge(v.status)}${v.qc ? `<span class="badge ${v.qc.ok ? 'b-good' : 'b-bad'}">QC ${v.qc.score}</span>` : ''}</div><div class="small muted">${esc(v.formatLabel)} · ${v.duration ? `${v.duration} s` : '—'} · ${esc(v.voice)} · ${esc(v.music)}</div><div class="small muted">${esc(v.account)}${v.perf ? ` · ${fmt(v.perf.views)} vues` : ''}${v.costEur ? ` · ${v.costEur} €` : ''}</div></div></div>`).join('')}</div>` : '<div class="empty">Aucune vidéo</div>'}</div>
      ${m.batches.length ? `<div class="card" style="margin-top:16px"><h2>Lots</h2><table><tr><th>Lot</th><th>Compte</th><th class="num">Faites</th><th class="num">Échouées</th><th class="num">Quantité</th><th>Statut</th><th class="num">Dépense</th></tr>${m.batches.map((b) => `<tr><td>${esc(b.id)}</td><td>${esc(b.account_id)}</td><td class="num">${b.done}</td><td class="num">${b.failed}</td><td class="num">${b.quantity}</td><td>${esc(b.status)}</td><td class="num">${(b.spent_eur || 0).toFixed(2)} €</td></tr>`).join('')}</table></div>` : ''}`;
  };

  async function openVideo(id) {
    const v = await api(`/api/videos/${id}`);
    if (!v) return toast('Vidéo indisponible dans cet instantané');
    const f = (v.files || [])[0] || {};
    const qc = f.qc;
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = `<div class="box"><div class="row" style="justify-content:space-between"><div><h2 style="margin:0">${esc(v.hook)}</h2><div class="small muted">${esc(v.account)} · ${esc(v.spec.format)} · ${esc(v.spec.aspect)} · voix ${esc(v.spec.voice && v.spec.voice.id)} · musique ${esc(v.spec.music && v.spec.music.mood)}</div></div><button class="btn" data-close>Fermer</button></div>
      <div class="grid g2" style="margin-top:14px"><div>${f.url ? `<video controls playsinline preload="metadata" src="${esc(f.url)}" poster="${esc(f.poster || '')}" style="width:100%;max-height:70vh;background:#000;border-radius:12px"></video>` : '<div class="empty">Pas encore montée</div>'}
        <div class="small muted" style="margin-top:6px">${(v.files || []).map((x) => `${esc(x.aspect)} : ${x.duration ? x.duration.toFixed(1) : '—'} s, ${x.mo} Mo${x.srt ? ` · <a href="${esc(x.srt)}">sous-titres</a>` : ''}`).join(' · ')}</div></div>
        <div>${badge(v.status)} ${qc ? `<span class="badge ${qc.ok ? 'b-good' : 'b-bad'}">Contrôle ${qc.score}/100</span>` : ''}
        <h3>Contrôle qualité</h3>${qc ? `<div class="small">${Object.entries(qc.checks).map(([k, s]) => `<span class="badge ${s === 'ok' ? 'b-good' : s === 'échec' ? 'b-bad' : s === 'avertissement' ? 'b-warn' : ''}">${esc(k)}</span>`).join(' ')}</div><ul class="list">${qc.errors.map((e) => `<li><span class="badge b-bad">Bloquant</span> ${esc(e.message)}</li>`).join('')}${qc.warnings.map((e) => `<li><span class="badge b-warn">À voir</span> ${esc(e.message)}</li>`).join('')}</ul><div class="small muted">${Object.entries(qc.measures || {}).map(([k, x]) => `${esc(k)} : ${esc(x)}`).join(' · ')}</div>` : '<div class="empty">Non contrôlée</div>'}
        ${v.concept ? `<h3>Concept</h3><p class="small"><b>${esc(v.concept.titre)}</b><br>${esc(v.concept.promesse || '')}<br>${(v.concept.mecanismes || []).map(esc).join(' · ')}</p>` : ''}
        <h3>Script</h3><ol class="small">${v.script.map((x) => `<li><b>${esc(x.role)}</b> — ${esc(x.narration || x.title)}</li>`).join('')}</ol>
        ${v.plans && v.plans.length ? `<h3>Storyboard monté (${v.plans.length} plans)</h3><table class="small"><tr><th>Partie</th><th>De</th><th>À</th><th>Plan</th><th>Caméra</th><th>Transition</th></tr>${v.plans.map((p) => `<tr><td>${esc(p.partie)}</td><td>${n1(p.debut)}</td><td>${n1(p.fin)}</td><td>${esc(p.type)}${p.animation ? ` (${esc(p.animation)})` : ''}${p.recherche ? ` · ${esc(p.recherche)}` : ''}</td><td>${esc(p.camera)}</td><td>${esc(p.transition)}</td></tr>`).join('')}</table>` : ''}
        ${v.fiche ? `<h3>Scores (${v.fiche.global === null ? (v.fiche.avant_publication !== null && v.fiche.avant_publication !== undefined ? `qualité avant publication ${v.fiche.avant_publication}` : '—') : `${v.fiche.global}/100`}, confiance ${Math.round((v.fiche.confiance || 0) * 100)} %) ${catBadges(v.fiche.categories)}</h3><table class="small">${Object.entries(v.fiche.scores).map(([k, x]) => `<tr><td>${esc(k)}</td><td class="num">${scoreBadge(x.value)}</td><td>${esc(x.basis)}</td><td>${esc(x.detail)}</td></tr>`).join('')}</table>` : ''}
        ${v.gagnante && v.gagnante.statut ? `<p class="small">Statut : <b>${esc(v.gagnante.statut)}</b> — ${esc((v.gagnante.detail && v.gagnante.detail.reason) || '')}</p>` : ''}
        ${v.tests && v.tests.length ? `<h3>Tests A/B</h3><ul class="list small">${v.tests.map((t) => `<li>${esc(t.id)} · ${esc(t.variant)} (${esc(t.dimension)}) : ${esc(t.description || '')} — ${esc(t.status)}</li>`).join('')}</ul>` : ''}
        <h3>Droits des médias</h3><ul class="list small">${v.assets.map((a) => `<li>${esc(a.role)} : ${esc(a.provider)}${a.author ? ` (${esc(a.author)})` : ''} — ${esc(a.license)}</li>`).join('')}</ul>
        <h3>Description</h3><pre class="caption">${esc(v.caption)}</pre></div></div>
      <div class="row act" style="margin-top:16px"><button class="btn primary" data-va="approve">Valider</button><button class="btn" data-va="schedule">Programmer au prochain créneau</button><button class="btn" data-va="render">Remonter + contrôler</button><button class="btn" data-va="export">Paquet manuel (ZIP)</button><button class="btn danger" data-va="reject">Refuser</button></div></div>`;
    document.body.appendChild(m);
    m.addEventListener('click', async (e) => {
      if (e.target === m || e.target.dataset.close !== undefined) return m.remove();
      const a = e.target.dataset.va;
      if (!a) return;
      try {
        if (a === 'approve') await post(`/api/slideshows/${id}/approve`, {});
        if (a === 'reject') await post(`/api/slideshows/${id}/reject`, {reason: prompt('Raison du refus ?') || 'refusé'});
        if (a === 'schedule') toast(`Programmée : ${dt((await post(`/api/slideshows/${id}/schedule`, {})).at)}`);
        if (a === 'render') pollJob((await post(`/api/videos/${id}/render`, {})).id, m.querySelector('.act'));
        if (a === 'export') toast(`Paquet prêt : ${(await post(`/api/videos/${id}/export`, {})).zip}`, 6000);
        if (a !== 'render' && a !== 'export') (m.remove(), route());
      } catch (err) {
        toast(err.message, 6000);
      }
    });
  }

  /* ---------------- Viral Video Intelligence Engine ---------------- */

  const n1 = (x) => (x === null || x === undefined ? '—' : Number(x).toLocaleString('fr-FR', {maximumFractionDigits: 1}));
  const pct = (x) => (x === null || x === undefined ? '—' : `${(Number(x) * 100).toLocaleString('fr-FR', {maximumFractionDigits: 1})} %`);
  const eur = (x) => (x === null || x === undefined ? '—' : `${Number(x).toLocaleString('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2})} €`);
  const catBadges = (cs) => (cs || []).map((c) => `<span class="badge b-info" title="${esc({A: 'Virale', B: 'Forte rétention', C: 'Fort engagement', D: 'Commerciale', E: 'Prometteuse', F: 'Faible', G: 'À reproduire créativement'}[c] || c)}">${esc(c)}</span>`).join(' ');

  views.moteur = async () => {
    const d = await api('/api/moteur');
    if (!d) return '<div class="empty">Indisponible dans cet instantané</div>';
    const etat = (e) => `<span class="badge ${e === 'opérationnel' ? 'b-good' : e === 'refusé' ? 'b-bad' : e === 'non utilisé' ? '' : 'b-warn'}">${esc(e)}</span>`;
    const eng = (list) => `<table><tr><th>Moteur</th><th>Rôle</th><th>État</th><th>Coût</th></tr>${list.map((m) => `<tr><td><b>${esc(m.nom)}</b></td><td class="small">${esc(m.role)}</td><td>${etat(m.etat)}${m.raison ? `<div class="small muted">${esc(m.raison)}</div>` : ''}</td><td class="small">${esc(m.cout)}</td></tr>`).join('')}</table>`;
    const g = d.autopilote.generations;
    return `<div class="grid g4">
      <div class="card kpi"><span class="l">Concepts originaux disponibles</span><span class="v">${fmt(d.concepts_disponibles)}</span><span class="s">bibliothèque vérifiée × angles × accroches</span></div>
      <div class="card kpi"><span class="l">Vidéos analysées</span><span class="v">${fmt(d.analysees && d.analysees.n)}</span><span class="s">dont ${fmt(d.analysees && d.analysees.own)} à nous</span></div>
      <div class="card kpi"><span class="l">Générations aujourd’hui</span><span class="v">${fmt(g.aujourd_hui)} / ${fmt(g.plafond_jour)}</span><span class="s">ce mois : ${fmt(g.ce_mois)} / ${fmt(g.plafond_mois)}</span></div>
      <div class="card kpi"><span class="l">Alertes ouvertes</span><span class="v">${fmt(d.alertes.length)}</span><span class="s">${d.autopilote.actif ? 'autopilote actif' : 'autopilote arrêté'}</span></div></div>
    <div class="grid g2" style="margin-top:16px">
      <div class="card"><h2>Composition obligatoire de chaque vidéo (6 parties)</h2><table><tr><th>#</th><th>Partie</th><th>Rôle</th><th>Exemple</th><th>Durée indicative</th></tr>${d.composition.map((c, i) => `<tr><td>${c.numero || i + 1}</td><td><b>${esc(c.partie)}</b></td><td>${esc(c.role)}</td><td class="small">${c.exemple ? `« ${esc(c.exemple)} »` : ''}</td><td class="small">${esc(c.duree)}</td></tr>`).join('')}</table><p class="small">Accroches : ${d.accroches.map(esc).join(' · ')}. Le contrôle qualité refuse une vidéo à qui il manque une partie, dont la solution ne s’appuie sur aucun fait vérifié, dont l’appel à l’action n’invite pas à consulter le lien, ou faite seulement d’images fixes. Aucune accroche n’affirme ce que personne n’a mesuré (« personne ne te parle de… »).</p></div>
      <div class="card"><h2>Autopilote — 13 étapes</h2><ol class="small">${d.autopilote.etapes.map((e) => `<li>${esc(e.replace(/^\d+\.\s*/, ''))}</li>`).join('')}</ol><p class="small">Plafonds : ${fmt(d.autopilote.reglages.videosPerDay)} vidéo(s) par compte et par jour, ${fmt(d.autopilote.reglages.maxPublicationsPerDay)} publications par jour au total, budget ${eur(d.autopilote.reglages.budgetDailyEur)} par jour · validation manuelle : ${d.autopilote.reglages.requireValidation ? 'oui' : 'non (comptes réglés un par un)'} · STOP global sur la page Autopilote.</p></div></div>
    <div class="card" style="margin-top:16px"><h2>Moteurs vidéo</h2>${eng(d.moteurs.video)}</div>
    <div class="grid g2" style="margin-top:16px"><div class="card"><h2>Voix</h2>${eng(d.moteurs.voix)}</div><div class="card"><h2>Banques de plans vidéo</h2>${eng(d.moteurs.images)}<p class="small">${esc(d.moteurs.regle)}</p></div></div>
    <div class="grid g2" style="margin-top:16px">
      <div class="card"><h2>Opportunités détectées</h2>${d.opportunites.length ? `<ul class="list small">${d.opportunites.map((o) => `<li><b>${esc(o.dimension)} ${esc(o.value)}</b> — ${esc(o.source)}</li>`).join('')}</ul>` : '<div class="empty">Au prochain passage de l’autopilote</div>'}</div>
      <div class="card"><h2>Alertes</h2>${d.alertes.length ? `<ul class="list small">${d.alertes.map((a) => `<li><span class="badge ${a.level === 'erreur' ? 'b-bad' : 'b-warn'}">${esc(a.level)}</span> ${dt(a.at)} · ${esc(a.source)} : ${esc(a.message)}</li>`).join('')}</ul>` : '<div class="empty">Aucune alerte ouverte</div>'}</div></div>`;
  };

  views.classements = async () => {
    const d = await api('/api/classements');
    if (!d) return '<div class="empty">Indisponible dans cet instantané</div>';
    const six = Object.entries(d.six).map(([k, r]) => `<div class="card"><h2>Meilleures vidéos en ${esc({vues: 'vues', retention: 'rétention', engagement: 'engagement', clics: 'clics', ventes: 'ventes', commissions: 'commissions'}[k] || k)}</h2>${r.classement.length ? `<table>${r.classement.map((x) => `<tr><td>${x.position}</td><td><a href="#" data-vid="${esc(x.video)}">${esc((x.titre || x.video).slice(0, 60))}</a></td><td class="num">${k === 'retention' ? pct(x.valeur) : k === 'commissions' ? eur(x.valeur) : n1(x.valeur)}</td></tr>`).join('')}</table>` : '<div class="empty">Aucune donnée réelle pour l’instant</div>'}<p class="small muted">${fmt(r.sans_donnee)} vidéo(s) sans cette donnée</p></div>`).join('');
    return `<div class="notice">${esc(d.note)}</div>
    <div class="card" style="margin-top:16px"><h2>Classement général</h2><table><tr><th>#</th><th>Vidéo</th><th>Compte</th><th>Plateforme</th><th class="num">Vues</th><th class="num">Rétention</th><th class="num">Engagement</th><th class="num">Clics</th><th class="num">Conversions</th><th class="num">Score global</th><th>Statut</th><th>Catégories</th></tr>${d.general.map((v) => `<tr><td>${v.position}</td><td><a href="#" data-vid="${esc(v.video)}">${esc((v.nom || v.video).slice(0, 60))}</a></td><td>${esc(v.compte)}</td><td>${esc(v.plateforme)}</td><td class="num">${fmt(v.vues)}</td><td class="num">${pct(v.retention)}</td><td class="num">${v.engagement === null ? '—' : `${n1(v.engagement)} %`}</td><td class="num">${fmt(v.clics)}</td><td class="num">${fmt(v.conversions)}</td><td class="num">${v.score === null && v.qualite_avant_publication !== null && v.qualite_avant_publication !== undefined ? `<span class="badge" title="Qualité avant publication (contrôle et script), pas une performance">qualité ${Math.round(v.qualite_avant_publication)}</span><div class="small muted">pas encore de statistiques</div>` : `${scoreBadge(v.score)}${v.confiance !== null ? `<div class="small muted">confiance ${Math.round(v.confiance * 100)} %</div>` : ''}`}</td><td class="small">${esc(v.statut)}</td><td>${catBadges(v.categories)}</td></tr>`).join('') || '<tr><td colspan="12" class="empty">Aucune vidéo finie</td></tr>'}</table></div>
    <div class="card" style="margin-top:16px"><h2>Classement commercial (net des coûts)</h2>${d.commercial.length ? `<table><tr><th>#</th><th>Vidéo</th><th>Compte</th><th class="num">Clics affiliés</th><th class="num">Conversions</th><th class="num">Commissions confirmées</th><th class="num">Coût de production</th><th class="num">Dépenses pub</th><th class="num">Marge nette</th><th class="num">Coût par conversion</th></tr>${d.commercial.map((l) => `<tr><td>${l.position}</td><td><a href="#" data-vid="${esc(l.video)}">${esc((l.titre || l.video).slice(0, 50))}</a><div class="small muted"><code>${esc(l.sub_id || '')}</code></div></td><td>${esc(l.compte)}</td><td class="num">${fmt(l.clics)}</td><td class="num">${fmt(l.ventes === null && l.inscriptions === null ? null : (l.ventes || 0) + (l.inscriptions || 0))}</td><td class="num">${eur(l.commissions_confirmees)}</td><td class="num">${eur(l.cout_production)}</td><td class="num">${eur(l.depenses_pub)}</td><td class="num">${eur(l.marge_nette)}</td><td class="num">${eur(l.cout_par_conversion)}</td></tr>`).join('')}</table>` : '<div class="empty">Aucune donnée affiliée attribuée à une vidéo : importe l’export du tableau de bord affilié Systeme.io (Suivi affilié) ou crée des liens suivis.</div>'}</div>
    <div class="grid g3" style="margin-top:16px">${six}</div>
    <div class="card" style="margin-top:16px"><h2>Classement créatif</h2><table><tr><th>#</th><th>Vidéo</th><th>Moteur</th><th class="num">Hook</th><th class="num">Storytelling</th><th class="num">Qualité visuelle</th><th class="num">Audio</th><th class="num">Montage</th><th class="num">Rétention</th><th class="num">Moyenne</th></tr>${d.creatif.map((v) => `<tr><td>${v.position}</td><td><a href="#" data-vid="${esc(v.video)}">${esc((v.nom || v.video).slice(0, 55))}</a></td><td class="small">${esc(v.moteur)}</td><td class="num">${scoreBadge(v.hook)}</td><td class="num">${scoreBadge(v.storytelling)}</td><td class="num">${scoreBadge(v.visuel)}</td><td class="num">${scoreBadge(v.audio)}</td><td class="num">${scoreBadge(v.montage)}</td><td class="num">${scoreBadge(v.retention)}</td><td class="num">${scoreBadge(v.moyenne)}</td></tr>`).join('') || '<tr><td colspan="10" class="empty">Aucune vidéo finie</td></tr>'}</table><p class="small">Hook et storytelling sont estimés d’après le script ; qualité visuelle, audio et montage viennent du contrôle qualité ; la rétention, des statistiques réelles. Un score n’est jamais une garantie de viralité.</p></div>`;
  };

  views['gagnantes-lib'] = async () => {
    const d = await api('/api/gagnantes-lib');
    if (!d) return '<div class="empty">Indisponible dans cet instantané</div>';
    const st = (d.statuts || []).map((x) => `<span class="badge">${esc(x.statut)} : ${fmt(x.n)}</span>`).join(' ');
    return `<div class="notice">${esc(d.regle)}</div><p class="small">${st || 'Aucune vidéo classée pour l’instant.'}</p>
    ${d.bibliotheque.length ? d.bibliotheque.map((w) => `<div class="card" style="margin-top:16px"><div class="grid g2"><div>${w.lecteur ? `<video controls playsinline preload="metadata" src="${esc(w.lecteur)}" poster="${esc(w.affiche || '')}" style="width:100%;max-height:60vh;background:#000;border-radius:12px"></video>` : '<div class="empty">Fichier vidéo absent de cet instantané</div>'}</div>
      <div><h2 style="margin-top:0">${esc(w.titre)}</h2><p class="small">${esc(w.compte)} · <span class="badge b-good">${esc(w.statut)}</span> · entrée le ${dt(w.entree.le)} (${esc(w.entree.statut)}) · score ${fmt(w.score)}</p><p class="small">${esc(w.raison || '')}</p>
      <h3>Ce qui la fait gagner</h3><pre class="caption">${esc(JSON.stringify(w.caracteristiques, null, 1))}</pre>
      <h3>Statistiques</h3><pre class="caption">${esc(JSON.stringify(w.statistiques, null, 1))}</pre>
      <h3>Historique</h3><ul class="list small">${(w.historique || []).map((h) => `<li>${dt(h.at)} : ${esc(h.status)} (${fmt(h.performance)})</li>`).join('')}</ul>
      <h3>Variantes et tests</h3>${(w.variantes || []).length ? `<ul class="list small">${w.variantes.map((v) => `<li>${esc(v.test)} · ${esc(v.variant)} (${esc(v.dimension)}) : ${esc(v.description || '')} — ${esc(v.status)}${v.winner ? `, gagnante ${esc(v.winner)}` : ''}</li>`).join('')}</ul>` : '<div class="empty">Aucune variante</div>'}
      <h3>Nouveaux concepts inspirés</h3>${(w.replications || []).length ? `<ul class="list small">${w.replications.map((r) => `<li><a href="#" data-vid="${esc(r.video)}">${esc(r.concept)}</a> — ${esc(r.reason)}</li>`).join('')}</ul>` : '<div class="empty">Pas encore</div>'}
      <h3>Script</h3><ol class="small">${(w.script || []).map((x) => `<li><b>${esc(x.partie)}</b> — ${esc(x.narration)}</li>`).join('')}</ol></div></div></div>`).join('') : '<div class="card" style="margin-top:16px"><div class="empty">Aucune gagnante : une vidéo ne le devient qu’avec des statistiques réelles suffisantes (jamais sur les vues seules).</div></div>'}`;
  };

  /* ---------------- Audio Studio ---------------- */

  let audioAccount = null;
  views.audio = async () => {
    const m = await api('/api/audio');
    if (!m) return '<div class="empty">Audio Studio indisponible</div>';
    const acc = m.accounts.find((a) => a.id === audioAccount) || m.accounts[0];
    audioAccount = acc.id;
    const A = acc.audio, C = acc.captions, V = acc.voice;
    const langs = [...new Set(m.voices.flatMap((v) => v.languages))];
    const opt = (vals, cur, lab = (x) => x) => vals.map((x) => `<option value="${esc(x)}" ${String(x) === String(cur) ? 'selected' : ''}>${esc(lab(x))}</option>`).join('');
    const player = (u) => (u ? `<audio controls preload="none" src="${esc(u)}" style="width:100%;height:34px"></audio>` : '<span class="small muted">aperçu : npm run viral -- audio:previews</span>');
    return `${RO ? '<div class="notice">Instantané en lecture seule : les aperçus s’écoutent ici ; les réglages se changent depuis le tableau de bord local ou par « audio:set ».</div>' : ''}
      <div class="card act"><div class="form"><label>Compte<select id="au-acc">${m.accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === acc.id ? 'selected' : ''}>${esc(a.platform)} @${esc(a.handle)}</option>`).join('')}</select></label>
        <label>Mode<select id="au-auto"><option value="true" ${A.auto ? 'selected' : ''}>AUTOMATIQUE : la machine choisit tout selon le script</option><option value="false" ${!A.auto ? 'selected' : ''}>Manuel : mes choix ci-dessous</option></select></label></div></div>
      <div class="card" style="margin-top:16px"><h2>Voix</h2><div class="form act"><label>Voix du compte<select id="au-voice"><option value="auto">automatique (${V.gender === 'male' ? 'masculine' : 'féminine'})</option>${m.voices.map((v) => `<option value="${esc(v.id)}" ${v.id === V.id ? 'selected' : ''}>${esc(v.label)} · ${v.gender === 'male' ? 'homme' : v.gender === 'female' ? 'femme' : '—'} · ${esc(v.language)}</option>`).join('')}</select></label>
        <label>Genre (voix automatique)<select id="au-gender">${opt(['female', 'male'], V.gender, (x) => (x === 'male' ? 'masculine' : 'féminine'))}</select></label>
        <label>Langue<select id="au-lang">${opt(langs, V.language)}</select></label>
        <label>Vitesse<input id="au-speed" type="number" min="0.7" max="1.4" step="0.05" value="${V.speed}"></label>
        <label>Ton (demi-tons)<input id="au-pitch" type="number" min="-4" max="4" step="0.5" value="${A.pitch}"></label>
        <label>Intonation<select id="au-into">${opt(['neutre', 'expressive', 'calme'], V.intonation)}</select></label></div>
        <table style="margin-top:12px"><tr><th>Voix</th><th>Langue · accent</th><th>Style</th><th>Licence</th><th style="width:260px">Écouter</th></tr>${m.voices.map((v) => `<tr><td><b>${esc(v.label)}</b><div class="small muted">${v.gender === 'male' ? 'homme' : v.gender === 'female' ? 'femme' : '—'} · ${v.local ? 'locale, gratuite' : 'service en ligne'}</div></td><td>${esc(v.language)}${v.languages.length > 1 ? ` <span class="small muted">(+${v.languages.length - 1})</span>` : ''} · ${esc(v.accent)}</td><td class="small">${esc(v.style)}<div class="muted">${esc(v.speed)}</div></td><td class="small">${esc(v.license)}<div class="muted">usage commercial : ${esc(v.commercial)}</div></td><td>${player(v.preview)}</td></tr>`).join('')}</table>
        <div class="form act" style="margin-top:12px"><label style="grid-column:1/-1">Écouter une phrase à moi<input id="au-text" maxlength="400" placeholder="Tape une phrase, puis « Écouter » (voix, vitesse et ton ci-dessus)"></label></div><div class="row act"><button class="btn" id="au-try">Écouter</button><span id="au-tryout"></span></div></div>
      <div class="card" style="margin-top:16px"><h2>Musique</h2><div class="form act"><label>Ambiance<select id="au-music"><option value="auto" ${A.musicCategory === 'auto' ? 'selected' : ''}>automatique selon le sujet</option>${m.music.map((x) => `<option value="${esc(x.id)}" ${x.id === A.musicCategory ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>
        <label>Source<select id="au-msrc">${opt(['original', 'licence', 'aucune'], acc.music, (x) => ({original: 'musique originale (aucun droit tiers)', licence: 'pistes sous licence (bibliothèque)', aucune: 'pas de musique'})[x])}</select></label>
        <label>Volume sous la voix<input id="au-mvol" type="range" min="0" max="1" step="0.05" value="${A.musicVolume}"></label>
        <label>Baisse pendant la voix<select id="au-duck">${opt(['leger', 'normal', 'fort'], A.ducking, (x) => ({leger: 'légère', normal: 'normale', fort: 'forte'})[x])}</select></label>
        <label>Fondu d’entrée (s)<input id="au-fin" type="number" min="0" max="5" step="0.1" value="${A.fadeIn}"></label>
        <label>Fondu de sortie (s)<input id="au-fout" type="number" min="0" max="8" step="0.1" value="${A.fadeOut}"></label></div>
        <div class="grid g3" style="margin-top:12px">${m.music.map((x) => `<div class="card" style="padding:12px"><b>${esc(x.label)}</b><div class="small muted">${esc(x.description)}</div>${player(x.preview)}</div>`).join('')}</div>
        <h3>Pistes sous licence</h3>${m.tracks.length ? `<ul class="list small">${m.tracks.map((t) => `<li>${esc(t.title)} — ${esc(t.artist)} · ${esc(t.license)} · ${esc((t.platforms || []).join(', ') || 'tous réseaux')}${t.problems.length ? ` <span class="badge b-bad">${esc(t.problems.join(' ; '))}</span>` : ''}</li>`).join('')}</ul>` : '<div class="small muted">Aucune : ajoutez une piste avec sa preuve de licence (music:add). La musique originale est utilisée en attendant.</div>'}</div>
      <div class="card" style="margin-top:16px"><h2>Effets sonores</h2><div class="form act"><label>Effets<select id="au-sfx">${opt(['true', 'false'], String(A.sfx), (x) => (x === 'true' ? 'activés (placés automatiquement)' : 'désactivés'))}</select></label><label>Volume des effets<input id="au-sfxv" type="range" min="0" max="2" step="0.1" value="${A.sfxVolume}"></label><label>Ambiances de fond<select id="au-amb">${opt(['true', 'false'], String(A.ambience), (x) => (x === 'true' ? 'oui' : 'non'))}</select></label><label>Volume de la voix<input id="au-vvol" type="range" min="0.5" max="1.5" step="0.05" value="${A.voiceVolume}"></label></div>
        <div class="grid g3" style="margin-top:12px">${m.sfx.map((x) => `<div><div class="small">${esc(x.label)}</div>${player(x.preview)}</div>`).join('')}</div></div>
      <div class="card" style="margin-top:16px"><h2>Sous-titres</h2><div class="form act"><label>Style<select id="au-cst">${opt(m.captionStyles, C.style, (x) => ({auto: 'selon le format', mot: 'mot par mot', phrase: 'phrase par phrase', tiktok: 'style TikTok', documentaire: 'documentaire', minimal: 'minimaliste', cinematique: 'cinématique'})[x])}</select></label>
        <label>Police<select id="au-cfont"><option value="">selon le modèle</option>${opt(['Inter', 'Montserrat', 'Poppins', 'Anton', 'Archivo Black', 'Space Grotesk', 'Playfair Display', 'DM Serif Display', 'Lora', 'Caveat'], C.font || '')}</select></label>
        <label>Couleur<input id="au-ccol" type="color" value="${esc(C.color)}"></label><label>Mots importants<input id="au-chi" type="color" value="${esc(C.highlight || '#FFC857')}"></label>
        <label>Taille<input id="au-csize" type="range" min="0.6" max="1.6" step="0.05" value="${C.size}"></label><label>Position<select id="au-cpos">${opt(['haut', 'milieu', 'bas'], C.position)}</select></label>
        <label>Animation<select id="au-canim">${opt(m.animations, C.animation)}</select></label><label>Mettre en évidence<select id="au-cemph">${opt(['true', 'false'], String(C.emphasis), (x) => (x === 'true' ? 'chiffres, marque, mots clés' : 'non'))}</select></label></div></div>
      <div class="row act" style="margin-top:16px"><button class="btn primary" id="au-save">Enregistrer pour ce compte</button><span class="small muted">Synchronisation automatique : coupes calées sur la voix et le rythme, sous-titres sur chaque mot dit.</span></div>`;
  };

  views.templates = async () => {
    const list = await api('/api/templates');
    return `<div class="grid g2">${list.map((t) => `<div class="card"><h2>${esc(t.name)} <span class="badge">${esc(t.category)}</span></h2><div class="small">${esc(t.description)}</div><div class="small muted" style="margin:6px 0 10px">Polices : ${esc(t.fonts.heading)} / ${esc(t.fonts.body)} · idéal pour : ${t.bestFor.map(esc).join(', ')}</div><div class="slides">${t.previews.length ? t.previews.map((p) => `<img src="${esc(p)}" style="height:240px" alt="">`).join('') : '<div class="empty">Aperçus : npm run viral -- dashboard:previews</div>'}</div></div>`).join('')}</div>`;
  };

  views.calendrier = async () => {
    const d = await api('/api/calendar');
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const days = Array.from({length: 28}, (_, i) => new Date(start.getTime() + i * 86400000));
    const key = (x) => new Date(x).toLocaleDateString('fr-CA', {timeZone: 'Europe/Paris'});
    const today = key(new Date());
    return `<div class="row act" style="margin-bottom:14px"><button class="btn primary" id="auto-sched">Programmer automatiquement les carrousels validés</button><span class="small muted">${d.reserved ? esc(d.reserved.note) : ''}</span></div>
      <div class="cal">${['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map((w) => `<div class="small muted" style="font-weight:800;padding:0 4px">${w}</div>`).join('')}
      ${days.map((x) => {
        const k = key(x);
        const ev = d.items.filter((i) => key(i.scheduled_for) === k);
        return `<div class="day ${k === today ? 'today' : ''}"><span class="d">${x.toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'})}</span>${ev.map((e) => `<div class="ev" data-ss="${esc(e.slideshow_id)}" style="cursor:pointer"><b>${esc(e.local.slice(11, 16))}</b> ${esc(e.account_id.split('-')[0])} · ${badge(e.status)}<br>${esc((e.hook || '').slice(0, 60))}</div>`).join('')}</div>`;
      }).join('')}</div>`;
  };

  views.publications = async () => {
    const d = await api('/api/publications');
    return `<div class="row act" style="margin-bottom:14px"><button class="btn" id="pub-dry">Vérifier ce qui est dû (simulation)</button><button class="btn primary" id="pub-run">Publier ce qui est dû</button><span class="small muted">Publication réelle seulement pour les comptes où « publication auto » est autorisée ; sinon un paquet à poster à la main est préparé.</span></div>
      <div class="card"><h2>À valider et validés</h2>${thumbs(d.awaiting)}</div>
      <div class="card" style="margin-top:16px"><h2>File de publication</h2><div class="scroll"><table><tr><th>Quand (Paris)</th><th>Compte</th><th>Carrousel</th><th>Par</th><th>Statut</th><th>Détail</th><th class="act"></th></tr>${d.queue.map((q) => `<tr><td class="small">${esc(q.local)}</td><td>${esc(q.account_id)}</td><td><a href="javascript:void 0" data-ss="${esc(q.slideshow_id)}">${esc((q.hook || '').slice(0, 60))}</a></td><td>${esc(q.provider)}</td><td>${badge(q.status)}</td><td class="small">${q.permalink ? `<a href="${esc(q.permalink)}" target="_blank" rel="noopener">voir le post</a>` : esc(q.last_error || q.provider_post_id || '')}</td><td class="act">${['failed', 'deferred', 'manual_required'].includes(q.status) ? `<button class="btn" data-retry="${esc(q.id)}">Relancer</button>` : ''}${['planned', 'deferred', 'manual_required'].includes(q.status) ? `<button class="btn danger" data-cancel="${esc(q.id)}">Annuler</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">File vide</td></tr>'}</table></div></div>
      <div class="card" style="margin-top:16px"><h2>Historique des publications</h2><table>${d.log.map((l) => `<tr><td class="small">${dt(l.at)}</td><td><span class="badge ${l.level === 'error' ? 'b-bad' : l.level === 'warn' ? 'b-warn' : ''}">${esc(l.level)}</span></td><td>${esc(l.message)}</td></tr>`).join('') || '<tr><td class="muted">—</td></tr>'}</table></div>`;
  };

  views.analytics = async () => {
    const d = await api('/api/analytics');
    return `<div class="grid g4">${d.byPlatform.map((p) => `<div class="card kpi"><span class="l">${esc(p.platform)}</span><span class="v">${fmt(p.views)}</span><span class="s">${p.posts} publications · ${fmt(p.avgViews)} vues en moyenne · score ${p.avgScore}</span></div>`).join('') || '<div class="card empty">Importe les statistiques de tes comptes</div>'}</div>
      <div class="card act" style="margin-top:16px"><h2>Importer des statistiques <span class="small muted">export Zernio ou Metricool (JSON)</span></h2><div class="row"><input type="file" id="ana" accept=".json,.jsonl,.csv"><button class="btn primary" id="anabtn">Importer, noter et apprendre</button></div></div>
      <div class="grid g2" style="margin-top:16px"><div class="card"><h2>Ce qui marche chez nous</h2>${d.ownPatterns.length ? `<ul class="list">${d.ownPatterns.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '<div class="empty">Il faut quelques publications notées</div>'}</div>
      <div class="card"><h2>Apprentissage (moyenne des scores par choix)</h2><div class="scroll" style="max-height:360px"><table><tr><th>Dimension</th><th>Valeur</th><th class="num">n</th><th class="num">Score</th></tr>${d.learning.map((l) => `<tr><td>${esc(l.dimension)}</td><td>${esc(l.value)}</td><td class="num">${l.n}</td><td class="num">${scoreBadge(l.mean)}</td></tr>`).join('')}</table></div></div></div>
      <div class="card" style="margin-top:16px"><h2>Nos publications</h2><div class="scroll"><table><tr><th class="num">Score</th><th>Plateforme</th><th>Accroche</th><th>Type</th><th class="num">Vues</th><th class="num">J’aime</th><th class="num">Comm.</th><th class="num">Partages</th><th class="num">Enreg.</th><th>Date</th></tr>${d.own.map((p) => `<tr><td class="num">${scoreBadge(p.score)}</td><td>${esc(p.platform)}</td><td>${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc((p.hook || '').slice(0, 80))}</a>` : esc((p.hook || '').slice(0, 80))}</td><td>${esc(p.hook_type)}</td><td class="num">${fmt(p.views)}</td><td class="num">${fmt(p.likes)}</td><td class="num">${fmt(p.comments)}</td><td class="num">${fmt(p.shares)}</td><td class="num">${fmt(p.saves)}</td><td class="small">${day(p.published_at)}</td></tr>`).join('')}</table></div></div>`;
  };

  views.parametres = async () => {
    const d = await api('/api/settings');
    return `<div class="card"><h2>Comptes</h2><div class="scroll"><table><tr><th>Compte</th><th>Carrousels</th><th>Validation humaine</th><th>Publication auto</th><th class="num">Par jour</th><th class="num">Par semaine</th><th class="num">Écart (min)</th><th>Plage</th><th>Heures préférées</th></tr>${d.accounts.map((a) => `<tr><td>${esc(a.id)}</td><td>${a.slideshows ? 'oui' : 'non'}</td><td>${a.settings.requireApproval ? 'oui' : 'non'}</td><td>${a.settings.autoPublish ? 'oui' : 'non'}</td><td class="num">${a.limits.maxPerDay}</td><td class="num">${a.limits.maxPerWeek}</td><td class="num">${a.limits.minGapMinutes}</td><td>${esc(a.limits.window.join('–'))}</td><td>${esc(a.limits.preferredTimes.join(', '))}</td></tr>`).join('')}</table></div></div>
      <div class="card" style="margin-top:16px"><h2>Modèles d’IA <span class="small muted">budget global ${d.budget} $ / jour</span></h2><div class="scroll"><table><tr><th>Modèle</th><th>Rôles</th><th>Prêt</th><th class="num">Entrée $/M</th><th class="num">Sortie $/M</th><th class="num">Appels (jour)</th><th class="num">Coût (jour)</th><th class="act"></th></tr>${d.ai.map((m) => `<tr><td>${esc(m.id)}</td><td class="small">${m.roles.map(esc).join(', ')}</td><td>${m.reason ? `<span class="badge b-warn">${esc(m.reason)}</span>` : '<span class="badge b-good">oui</span>'}</td><td class="num">${m.inputPerMTok}</td><td class="num">${m.outputPerMTok}</td><td class="num">${m.callsToday}</td><td class="num">${Number(m.costToday).toFixed(3)}</td><td class="act"><button class="btn" data-ai="${esc(m.id)}" data-en="${!m.enabled}">${m.enabled ? 'Désactiver' : 'Activer'}</button></td></tr>`).join('')}</table></div>
      <h3>Rôles</h3><ul class="list">${Object.entries(d.roles).map(([k, r]) => `<li><b>${esc(r.label)}</b> <span class="small muted">→ ${r.order.map(esc).join(' → ')}</span></li>`).join('')}</ul></div>
      <div class="grid g2" style="margin-top:16px"><div class="card"><h2>Mentions et conformité</h2><ul class="list"><li>Mention : « ${esc(d.compliance.disclosure.badge)} » ${d.compliance.disclosure.everySlide ? 'sur chaque slide' : 'sur la première slide'}, légende commençant par « ${esc(d.compliance.disclosure.captionPrefix)} »</li><li>${esc(d.compliance.disclosure.law)}</li><li>Lien affilié : ${esc(d.compliance.affiliateUrl)}</li><li>Faits vérifiés utilisables : ${d.facts.usable}/${d.facts.total} (mis à jour le ${dt(d.facts.updatedAt)})</li></ul></div>
      <div class="card"><h2>Règles des plateformes <span class="small muted">vérifiées le ${esc(d.platforms.checkedOn)}</span></h2><ul class="list">${Object.entries(d.platforms.platforms).map(([k, p]) => `<li><b>${esc(p.label)}</b> : ${p.carousel ? `${p.minSlides}–${p.maxSlides} slides, légende ${p.captionMax} caractères, plafond ${p.dailyCap}/24 h` : 'pas de carrousel'}<div class="small muted">${p.sources.map(esc).join(' · ')}</div></li>`).join('')}</ul></div></div>`;
  };

  views.integrations = async () => {
    const d = await api('/api/integrations');
    return `<div class="card"><h2>Connecteurs MCP (audit)</h2>${d.mcp.length ? `<table><tr><th>Connecteur</th><th>État</th><th>Usage dans la machine</th><th>Constat</th></tr>${d.mcp.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td><span class="badge ${c.status === 'connecté' ? 'b-good' : c.status === 'introuvable' ? 'b-bad' : 'b-warn'}">${esc(c.status)}</span></td><td class="small">${esc(c.use)}</td><td class="small">${esc(c.note)}</td></tr>`).join('')}</table>` : '<div class="empty">Audit non enregistré</div>'}</div>
      <div class="card" style="margin-top:16px"><h2>API (exécution autonome)</h2><table><tr><th>API</th><th>Usage</th><th>Clé</th><th>Note</th></tr>${d.apis.map((a) => `<tr><td><b>${esc(a.name)}</b></td><td class="small">${esc(a.use)}</td><td>${a.configured ? '<span class="badge b-good">présente</span>' : '<span class="badge b-warn">absente</span>'}</td><td class="small">${esc(a.note)}</td></tr>`).join('')}</table></div>
      <div class="card" style="margin-top:16px"><h2>IA disponibles</h2><table><tr><th>Modèle</th><th>État</th></tr>${d.ai.map((m) => `<tr><td>${esc(m.id)}</td><td>${m.reason ? `<span class="badge b-warn">${esc(m.reason)}</span>` : '<span class="badge b-good">prêt</span>'}</td></tr>`).join('')}</table></div>`;
  };

  /* ---------------- machine : autopilote, affiliation, campagnes, tests, gagnantes ---------------- */

  const money = (c) => Object.entries(c || {}).map(([cur, v]) => `${fmt(v.confirmees)} ${esc(cur)} confirmées · ${fmt(v.en_attente)} en attente${v.remboursees ? ` · ${fmt(v.remboursees)} remboursées` : ''}${v.annulees ? ` · ${fmt(v.annulees)} annulées` : ''}`).join('<br>') || '—';
  const TIERS = {en_test: ['En test', 'b-info'], faible: ['Faible', 'b-bad'], moyenne: ['Moyenne', ''], prometteuse: ['Prometteuse', 'b-accent'], elevee: ['Élevée', 'b-good'], meilleure: ['Meilleure', 'b-good']};
  const tier = (t) => (TIERS[t] ? `<span class="badge ${TIERS[t][1]}">${TIERS[t][0]}</span>` : '<span class="badge">non classée</span>');
  const AGST = {ok: 'b-good', erreur: 'b-bad', ignore: ''};
  const jsonBrief = (x) => esc(JSON.stringify(x ?? null).slice(0, 220));

  views.autopilote = async () => {
    const d = await api('/api/brain');
    const ap = d.autopilote;
    const stopCard = d.stop.active
      ? `<div class="notice warn"><b>STOP GLOBAL actif</b> depuis ${dt(d.stop.at)}${d.stop.reason ? ` : ${esc(d.stop.reason)}` : ''}. Aucune nouvelle vidéo, aucun envoi. <button class="btn" id="resume-go" ${RO ? 'disabled' : ''}>Reprendre</button></div>`
      : `<div class="card"><h2>STOP GLOBAL</h2><p class="small">Arrête toute nouvelle tâche et suspend les publications déjà confiées à Zernio (elles reviennent à la reprise). Les posts confiés à Metricool sont listés pour être mis en brouillon.</p><input id="stop-reason" placeholder="Raison (facultatif)" style="width:60%"> <button class="btn danger" id="stop-go" ${RO ? 'disabled' : ''}>STOP GLOBAL</button></div>`;
    return `${stopCard}
    <div class="grid g2" style="margin-top:16px">
      <div class="card"><h2>Autopilote ${ap.enabled ? '<span class="badge b-good">actif</span>' : '<span class="badge">arrêté</span>'}</h2>
        <table>
          <tr><td>Actif</td><td><select id="ap-enabled"><option value="true" ${ap.enabled ? 'selected' : ''}>oui</option><option value="false" ${!ap.enabled ? 'selected' : ''}>non</option></select></td></tr>
          <tr><td>Vidéos par compte et par jour</td><td><input id="ap-per" type="number" min="0" max="20" value="${ap.videosPerDay}"></td></tr>
          <tr><td>Comptes (vide = tous)</td><td><input id="ap-acc" value="${esc(ap.accounts.join(','))}"></td></tr>
          <tr><td>Formats (vide = appris)</td><td><input id="ap-formats" value="${esc(ap.formats.join(','))}"></td></tr>
          <tr><td>Durées (s)</td><td><input id="ap-dur" value="${esc(ap.durations.join(','))}"></td></tr>
          <tr><td>Langues</td><td><input id="ap-lang" value="${esc(ap.languages.join(','))}"></td></tr>
          <tr><td>Budget par jour / par mois (€)</td><td><input id="ap-bd" type="number" min="0" step="0.5" value="${ap.budgetDailyEur}" style="width:80px"> / <input id="ap-bm" type="number" min="0" step="1" value="${ap.budgetMonthlyEur}" style="width:80px"></td></tr>
          <tr><td>Objectif</td><td><select id="ap-obj">${['ventes', 'clics', 'vues', 'abonnes'].map((o) => `<option ${o === ap.objective ? 'selected' : ''}>${o}</option>`).join('')}</select></td></tr>
          <tr><td>Tests A/B · variantes des gagnantes</td><td><select id="ap-ab"><option value="true" ${ap.abTests ? 'selected' : ''}>tests oui</option><option value="false" ${!ap.abTests ? 'selected' : ''}>tests non</option></select> <select id="ap-win"><option value="true" ${ap.winners ? 'selected' : ''}>gagnantes oui</option><option value="false" ${!ap.winners ? 'selected' : ''}>gagnantes non</option></select> <select id="ap-rep"><option value="true" ${ap.replicateWinners !== false ? 'selected' : ''}>réplication oui</option><option value="false" ${ap.replicateWinners === false ? 'selected' : ''}>réplication non</option></select></td></tr>
          <tr><td>Validation manuelle de chaque vidéo</td><td><select id="ap-val"><option value="false" ${!ap.requireValidation ? 'selected' : ''}>non (réglage de chaque compte)</option><option value="true" ${ap.requireValidation ? 'selected' : ''}>oui, toujours</option></select></td></tr>
          <tr><td>Générations max par jour / par mois</td><td><input id="ap-gd" type="number" min="0" max="250" value="${ap.maxGenerationsPerDay ?? 6}" style="width:80px"> / <input id="ap-gm" type="number" min="0" max="5000" value="${ap.maxGenerationsPerMonth ?? 120}" style="width:80px"></td></tr>
          <tr><td>Publications max par jour (tous comptes)</td><td><input id="ap-pd" type="number" min="0" max="50" value="${ap.maxPublicationsPerDay ?? 8}" style="width:80px"></td></tr>
        </table>
        <p class="small">Chaque passage suit les 13 étapes du moteur : concurrents, tendances, opportunités, concepts, production, qualité, tests, publication selon les autorisations, statistiques, classement, gagnantes, nouvelles variantes, optimisation commerciale.</p>
        <p class="small">Dépensé aujourd’hui : ${fmt(d.depenses.day)} € · ce mois : ${fmt(d.depenses.month)} € (appels enregistrés). Budget 0 € = fournisseurs gratuits uniquement.</p>
        <button class="btn" id="ap-save" ${RO ? 'disabled' : ''}>Enregistrer</button> <button class="btn" id="brain-go" ${RO || d.stop.active ? 'disabled' : ''}>Lancer un passage maintenant</button> <span id="brain-job" class="small"></span>
        <p class="small">Dernier passage du cerveau : ${dt(d.dernier_passage)}. La tâche planifiée en lance un chaque matin.</p>
      </div>
      <div class="card"><h2>Les 12 agents (13 étapes)</h2><table><tr><th>Agent</th><th>Rôle</th><th>Dernier passage</th><th class="num">7 j</th></tr>${d.agents.map((a) => `<tr><td><b>${esc(a.nom)}</b></td><td class="small">${esc(a.role)}</td><td class="small">${a.dernier_passage ? `<span class="badge ${AGST[a.dernier_passage.status] || ''}">${esc(a.dernier_passage.status)}</span> ${dt(a.dernier_passage.started_at)}` : '—'}</td><td class="num">${fmt(a.sept_jours.reussis)}/${fmt(a.sept_jours.passages)}</td></tr>`).join('')}</table></div>
    </div>
    <div class="card" style="margin-top:16px"><h2>Journal commun des agents</h2><div class="scroll"><table><tr><th>Quand</th><th>Agent</th><th>État</th><th>Résultat</th></tr>${d.journal.map((j) => `<tr><td class="small">${dt(j.started_at)}</td><td>${esc(j.agent)}</td><td><span class="badge ${AGST[j.status] || ''}">${esc(j.status)}</span></td><td class="small">${j.error ? esc(j.error) : jsonBrief(j.resume)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Aucun passage enregistré</td></tr>'}</table></div></div>`;
  };

  views.affiliation = async () => {
    const d = await api('/api/affiliate');
    const t = d.rapport.total;
    const row = (label, x) => `<tr><td>${label}</td><td class="num">${fmt(x.clics)}</td><td class="num">${fmt(x.inscriptions)}</td><td class="num">${fmt(x.ventes)}</td><td class="small">${money(x.commissions)}</td></tr>`;
    return `<div class="grid g4">
      ${[['Clics', t.clics], ['Inscriptions (filleuls)', t.inscriptions], ['Ventes attribuées', t.ventes]].map(([l, v]) => `<div class="card kpi"><span class="l">${l}</span><span class="v">${d.rapport.sources.length ? fmt(v) : '—'}</span><span class="s">${d.rapport.sources.length ? esc(d.rapport.sources.join(', ')) : 'aucune donnée importée'}</span></div>`).join('')}
      <div class="card kpi"><span class="l">Commissions</span><span class="v small">${money(t.commissions)}</span><span class="s">chiffres de ton tableau de bord Systeme.io</span></div>
    </div>
    <div class="card" style="margin-top:16px"><h2>Liens à mettre dans chaque bio</h2><p class="small">Un sub-ID par compte : ton tableau de bord affilié Systeme.io sépare alors clics et ventes par compte.</p><table><tr><th>Compte</th><th>Sub-ID</th><th>Lien</th></tr>${d.liens_bio.map((l) => `<tr><td>${esc(l.account_id)}</td><td><code>${esc(l.sub_id)}</code></td><td class="small"><code>${esc(l.short_url || l.url)}</code></td></tr>`).join('') || '<tr><td colspan="3" class="empty">Lance un passage du cerveau pour créer les liens</td></tr>'}</table></div>
    <div class="grid g2" style="margin-top:16px">
      <div class="card"><h2>Par plateforme et par compte</h2><table><tr><th></th><th class="num">Clics</th><th class="num">Inscr.</th><th class="num">Ventes</th><th>Commissions</th></tr>${Object.entries(d.rapport.par_plateforme).map(([k, v]) => row(`<b>${esc(k)}</b>`, v)).join('')}${Object.entries(d.rapport.par_compte).map(([k, v]) => row(esc(k), v)).join('') || '<tr><td colspan="5" class="empty">Aucun chiffre pour l’instant</td></tr>'}</table></div>
      <div class="card"><h2>Ajouter des chiffres réels</h2>
        <p class="small">Recopie-les depuis ton tableau de bord affilié Systeme.io (rien n’est estimé).</p>
        <table>
          <tr><td>Date</td><td><input id="aff-date" type="date" value="${new Date().toISOString().slice(0, 10)}"></td></tr>
          <tr><td>Sub-ID</td><td><select id="aff-sub"><option value="">(sans sub-ID)</option>${d.liens_bio.map((l) => `<option>${esc(l.sub_id)}</option>`).join('')}</select></td></tr>
          <tr><td>Type</td><td><select id="aff-kind"><option value="click">clics</option><option value="signup">inscriptions</option><option value="sale">ventes</option><option value="commission">commission</option></select> <input id="aff-qty" type="number" min="0" value="1" style="width:70px"></td></tr>
          <tr><td>Commission</td><td><input id="aff-amount" placeholder="10,20" style="width:80px"> <input id="aff-cur" value="EUR" style="width:50px"> <select id="aff-status"><option value="pending">en attente</option><option value="confirmed">confirmée</option><option value="cancelled">annulée</option><option value="refunded">remboursée</option></select></td></tr>
          <tr><td>Référence</td><td><input id="aff-id" placeholder="n° de la commande (évite les doublons)"></td></tr>
        </table>
        <button class="btn" id="aff-save" ${RO ? 'disabled' : ''}>Enregistrer</button>
        <p class="small" style="margin-top:10px">Ou un export CSV (colonnes : date, sub, clics, inscriptions, ventes, commission, devise, statut, id) :</p>
        <input type="file" id="aff-file" accept=".csv,text/csv"> <button class="btn" id="aff-import" ${RO ? 'disabled' : ''}>Importer</button>
      </div>
    </div>
    <div class="card" style="margin-top:16px"><h2>Règles du programme (contrat d’affiliation Systeme.io)</h2><ul class="list">${d.regles.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>
    <div class="card" style="margin-top:16px"><h2>Derniers chiffres enregistrés</h2><div class="scroll"><table><tr><th>Jour</th><th>Sub-ID</th><th>Type</th><th class="num">Qté</th><th class="num">Montant</th><th>Statut</th><th>Source</th></tr>${d.evenements.map((e) => `<tr><td>${esc(e.day)}</td><td><code>${esc(e.sub_id || '—')}</code></td><td>${esc(e.kind)}</td><td class="num">${fmt(e.quantity)}</td><td class="num">${e.amount === null ? '—' : `${fmt(e.amount)} ${esc(e.currency || '')}`}</td><td>${esc(e.status || '')}</td><td class="small">${esc(e.source)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Aucun chiffre : rien n’est inventé tant que tu n’as rien importé</td></tr>'}</table></div></div>`;
  };

  views.campagnes = async () => {
    const d = await api('/api/campaigns');
    return `<div class="grid g2">
      <div class="card"><h2>Nouvelle campagne</h2><table>
        <tr><td>Nom</td><td><input id="cmp-name" placeholder="Décembre : tunnels de vente"></td></tr>
        <tr><td>Objectif</td><td><select id="cmp-obj">${d.objectifs.map((o) => `<option>${o}</option>`).join('')}</select></td></tr>
        <tr><td>Type de contenu</td><td><select id="cmp-cat"><option value="">—</option>${d.types.map((o) => `<option>${o}</option>`).join('')}</select></td></tr>
        <tr><td>Comptes</td><td><input id="cmp-acc" placeholder="tiktok-12eure21,youtube-zzetu"></td></tr>
        <tr><td>Du / au</td><td><input id="cmp-start" type="date"> <input id="cmp-end" type="date"></td></tr>
      </table><button class="btn" id="cmp-save" ${RO ? 'disabled' : ''}>Créer</button></div>
      <div class="card"><h2>Types de contenus : ce qui attire vraiment</h2><table><tr><th>Type</th><th class="num">Vidéos</th><th class="num">Vues moy.</th><th class="num">Clics</th><th class="num">Ventes</th></tr>${d.categories.map((c) => `<tr><td>${esc(c.categorie)}</td><td class="num">${fmt(c.videos)}</td><td class="num">${fmt(c.vues_moyennes)}</td><td class="num">${fmt(c.clics_attribues)}</td><td class="num">${fmt(c.ventes_attribuees)}</td></tr>`).join('')}</table><p class="small">Clics et ventes par vidéo : seulement quand le lien propre de la vidéo a servi.</p></div>
    </div>
    <div class="card" style="margin-top:16px"><h2>Campagnes</h2><table><tr><th>Campagne</th><th>Objectif</th><th>Type</th><th class="num">Vidéos</th><th class="num">Vues</th><th class="num">Ventes</th><th>Commissions</th></tr>${d.campagnes.map((c) => `<tr><td><b>${esc(c.name)}</b><br><span class="small"><code>${esc(c.id)}</code> · ${esc(c.comptes.join(', '))}</span></td><td>${esc(c.objective)}</td><td>${esc(c.category || '—')}</td><td class="num">${fmt(c.videos.length)}</td><td class="num">${fmt(c.vues)}</td><td class="num">${fmt(c.affiliation ? c.affiliation.ventes : null)}</td><td class="small">${c.affiliation ? money(c.affiliation.commissions) : '—'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Aucune campagne</td></tr>'}</table></div>`;
  };

  views.tests = async () => {
    const d = await api('/api/experiments');
    return `<div class="card"><h2>Nouveau test</h2><p class="small">Base : une vidéo validée. Chaque variante change un seul élément (A accroche, B narration, C montage, D musique, E appel à l’action) et sera produite, contrôlée et programmée comme une nouvelle vidéo.</p>
      <input id="ab-base" placeholder="identifiant de la vidéo (ss_…)"> ${['hook', 'narration', 'montage', 'musique', 'cta'].map((x) => `<label class="small"><input type="checkbox" class="ab-dim" value="${x}" ${x === 'hook' || x === 'cta' ? 'checked' : ''}> ${x}</label>`).join(' ')} <button class="btn" id="ab-go" ${RO ? 'disabled' : ''}>Créer le test</button></div>
    ${d.tests.map((t) => `<div class="card" style="margin-top:16px"><h2>${esc(t.concept)} <span class="badge ${t.status === 'gagnant' ? 'b-good' : t.status === 'en_cours' ? 'b-accent' : ''}">${esc(t.status)}</span> <span class="small"><code>${esc(t.id)}</code> · ${esc(t.account_id)}</span> <button class="btn" data-abeval="${esc(t.id)}" ${RO ? 'disabled' : ''}>Évaluer</button></h2>
      <p class="small">${esc(t.decision ? t.decision.conclusion || t.decision.raison || '' : 'pas encore évalué')} · minimum ${fmt(t.min_views)} vues et ${fmt(t.min_hours)} h par variante</p>
      <table><tr><th>Variante</th><th>Critère</th><th>Changement</th><th>Vidéo</th><th class="num">Vues</th><th class="num">P(meilleure)</th></tr>${t.variantes.map((v) => {
        const m = t.decision && t.decision.mesures ? t.decision.mesures.find((x) => x.variant === v.variant) : null;
        const p = t.decision && t.decision.probabilites ? t.decision.probabilites[v.variant] : null;
        return `<tr><td><b>${esc(v.variant)}</b>${t.winner === v.variant ? ' 🏆' : ''}</td><td>${esc(v.dimension)}</td><td class="small">${esc(v.description || '')}</td><td>${v.slideshow_id ? `<a href="#" data-vid="${esc(v.slideshow_id)}">${esc(v.statut_video || '')}</a>` : '—'}</td><td class="num">${fmt(m ? m.views : null)}</td><td class="num">${p === null || p === undefined ? '—' : `${Math.round(p * 100)} %`}</td></tr>`;
      }).join('')}</table></div>`).join('') || '<div class="card" style="margin-top:16px"><div class="empty">Aucun test : l’autopilote en lance un quand un compte a assez de place dans son calendrier.</div></div>'}`;
  };

  views.gagnantes = async () => {
    const d = await api('/api/winners');
    return `<div class="grid g4">${d.paliers.map((p) => `<div class="card kpi"><span class="l">${esc(p.libelle)}</span><span class="v">${fmt(p.videos)}</span><span class="s">${tier(p.palier)}</span></div>`).join('') || '<div class="card"><div class="empty">Aucune vidéo classée</div></div>'}</div>
    <div class="card" style="margin-top:16px"><h2>Ce qui fait la force des meilleures vidéos</h2>${d.gagnantes.length ? `<table><tr><th>Vidéo</th><th>Accroche</th><th>Storytelling</th><th>Montage</th><th>Musique</th><th>Voix</th><th class="num">Score</th></tr>${d.gagnantes.map((g) => `<tr><td><a href="#" data-vid="${esc(g.video)}">${esc(g.compte)}</a> ${tier(g.palier)}</td><td class="small">${esc(g.accroche.type || '')} · ${esc(g.accroche.texte || '')}</td><td>${esc(g.storytelling || '')}</td><td class="small">${esc(g.montage.modele || '')} · ${esc((g.montage.transitions || []).join(', '))}</td><td>${esc(g.musique || '')}</td><td>${esc(g.voix || '')}</td><td class="num">${fmt(g.score)}</td></tr>`).join('')}</table><p class="small">L’autopilote crée de nouvelles vidéos originales avec ces formats et ces durées ; il ne republie jamais la même vidéo.</p>` : '<div class="empty">Pas encore de vidéo « élevée » ou « meilleure » : il faut 48 h, 100 vues et au moins 4 vidéos mûres par compte.</div>'}</div>
    <div class="card" style="margin-top:16px"><h2>Classement (comparé aux autres vidéos du même compte)</h2><table><tr><th>Vidéo</th><th>Compte</th><th>Palier</th><th class="num">Score</th><th class="num">Vues</th></tr>${d.classees.map((v) => `<tr><td><a href="#" data-vid="${esc(v.id)}">${esc((v.hook || v.id).slice(0, 70))}</a></td><td>${esc(v.account_id)}</td><td>${tier(v.perf_tier)}</td><td class="num">${fmt(v.perf_score)}</td><td class="num">${fmt(v.views)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Classement au prochain passage du cerveau</td></tr>'}</table><p class="small">Classé le ${dt(d.classe_le)}. Un score n’est jamais une garantie de viralité.</p></div>`;
  };

  views.bibliotheque = async () => {
    const d = await api('/api/library');
    return `<div class="card"><table><tr><th>Vidéo</th><th>Compte</th><th>État</th><th>Palier</th><th class="num">Contrôle</th><th class="num">Vues</th><th>Créneau</th><th>Suivi</th></tr>${d.videos.map((v) => `<tr><td><a href="#" data-vid="${esc(v.id)}">${esc((v.hook || v.id).slice(0, 70))}</a>${v.parent_id ? ' <span class="small">(copie ou variante)</span>' : ''}${v.lien ? ` · <a href="${esc(v.lien)}" target="_blank" rel="noopener" class="small">voir en ligne</a>` : ''}</td><td>${esc(v.account_id)}</td><td>${badge(v.status)}</td><td>${tier(v.perf_tier)}</td><td class="num">${fmt(v.qc_score)}</td><td class="num">${fmt(v.views)}</td><td class="small">${dt(v.creneau)}</td><td><code class="small">${esc(v.sub_id || '—')}</code></td></tr>`).join('') || '<tr><td colspan="8" class="empty">Aucune vidéo finie</td></tr>'}</table></div>`;
  };

  views.tendances = async () => {
    const d = await api('/api/trends');
    return `<div class="card">${d.tendances.length ? `<table><tr><th>Tendance</th><th>Statut</th><th class="num">Récents</th><th class="num">Évolution</th></tr>${d.tendances.map((t) => `<tr><td>${esc(t.kind === 'hook_type' ? 'Accroche' : t.kind === 'topic' ? 'Sujet' : t.kind === 'hashtag' ? 'Hashtag' : t.kind)} : <b>${esc(t.label)}</b></td><td>${esc(t.status || '')}</td><td class="num">${fmt(t.recent)}</td><td class="num">${t.growth === null || t.growth === undefined ? '—' : `${Math.round(t.growth * 100)} %`}</td></tr>`).join('')}</table>` : '<div class="empty">Aucune tendance : importe des publications de la niche (Veille concurrentielle)</div>'}</div>`;
  };

  views.modeles = async () => {
    const d = await api('/api/models');
    const txt = Array.isArray(d.texte) ? d.texte : d.texte && d.texte.models ? d.texte.models : [];
    return `<div class="grid g2">
      <div class="card"><h2>Textes (scripts, accroches)</h2>${txt.length ? `<table><tr><th>Modèle</th><th>État</th></tr>${txt.map((m) => `<tr><td>${esc(m.id || m.model || m.name)}</td><td>${m.reason ? `<span class="badge b-warn">${esc(m.reason)}</span>` : '<span class="badge b-good">disponible</span>'}</td></tr>`).join('')}</table>` : `<pre class="small">${jsonBrief(d.texte)}</pre>`}<p class="small">Sans IA joignable, la bibliothèque vérifiée hors ligne écrit les scripts.</p></div>
      <div class="card"><h2>Moteurs vidéo IA</h2><table><tr><th>Moteur</th><th>État</th></tr>${(d.video || []).map((v) => `<tr><td>${esc(v.label || v.id)}</td><td>${v.configured ? '<span class="badge b-info">clé présente (non testé)</span>' : '<span class="badge">clé absente</span>'}</td></tr>`).join('') || '<tr><td colspan="2" class="empty">Aucun</td></tr>'}</table><p class="small">Jamais de génération simulée : sans moteur, les scènes viennent des banques sous licence et du moteur 3D local.</p></div>
    </div>
    <div class="card" style="margin-top:16px"><h2>Voix</h2><table><tr><th>Voix</th><th>Moteur</th><th>Langue</th><th>Genre</th><th>Licence</th></tr>${d.voix.map((v) => `<tr><td><b>${esc(v.voix)}</b></td><td>${esc(v.moteur)}</td><td>${esc(v.langue)}</td><td>${esc(v.genre)}</td><td class="small">${esc(v.licence)}</td></tr>`).join('')}</table><p class="small">Aperçus d’écoute : page Audio Studio.</p></div>`;
  };

  document.addEventListener('click', async (e) => {
    const t = e.target;
    if (!t || !t.id && !(t.dataset && t.dataset.abeval)) return;
    try {
      if (t.id === 'stop-go') {
        if (!confirm('STOP GLOBAL : arrêter toutes les nouvelles tâches et suspendre les publications programmées ?')) return;
        const r = await post('/api/control/stop', {reason: $('#stop-reason').value || undefined});
        toast(`STOP actif : ${r.suspendues.filter((s) => s.suspendu).length} publication(s) suspendue(s), ${r.metricool.length} chez Metricool à mettre en brouillon`);
        return route();
      }
      if (t.id === 'resume-go') {
        const r = await post('/api/control/resume');
        toast(`Reprise : ${r.replanifiees.length} publication(s) replanifiée(s)`);
        return route();
      }
      if (t.id === 'ap-save') {
        const lst = (id) => $(id).value.split(',').map((x) => x.trim()).filter(Boolean);
        await post('/api/autopilot', {enabled: $('#ap-enabled').value === 'true', videosPerDay: Number($('#ap-per').value), accounts: lst('#ap-acc'), formats: lst('#ap-formats'), durations: lst('#ap-dur').map(Number), languages: lst('#ap-lang'), budgetDailyEur: Number($('#ap-bd').value), budgetMonthlyEur: Number($('#ap-bm').value), objective: $('#ap-obj').value, abTests: $('#ap-ab').value === 'true', winners: $('#ap-win').value === 'true', replicateWinners: $('#ap-rep').value === 'true', requireValidation: $('#ap-val').value === 'true', maxGenerationsPerDay: Number($('#ap-gd').value), maxGenerationsPerMonth: Number($('#ap-gm').value), maxPublicationsPerDay: Number($('#ap-pd').value)});
        toast('Autopilote enregistré');
        return route();
      }
      if (t.id === 'brain-go') {
        const j = await post('/api/brain', {});
        return pollJob(j.id, $('#brain-job'));
      }
      if (t.id === 'aff-save') {
        const kind = $('#aff-kind').value;
        await post('/api/affiliate/record', {day: $('#aff-date').value, subId: $('#aff-sub').value || null, kind, quantity: kind === 'commission' ? 1 : Number($('#aff-qty').value), amount: kind === 'commission' ? $('#aff-amount').value : undefined, currency: kind === 'commission' ? $('#aff-cur').value : undefined, status: kind === 'commission' ? $('#aff-status').value : undefined, externalId: $('#aff-id').value || null});
        toast('Chiffre enregistré');
        return route();
      }
      if (t.id === 'aff-import') {
        const f = await readFile($('#aff-file'));
        const r = await post('/api/affiliate/import', {content: f.content});
        toast(`${r.evenements} chiffre(s) importé(s)${r.erreurs.length ? `, ${r.erreurs.length} erreur(s) : ${r.erreurs[0]}` : ''}`, 6000);
        return route();
      }
      if (t.id === 'cmp-save') {
        await post('/api/campaigns', {name: $('#cmp-name').value, objective: $('#cmp-obj').value, category: $('#cmp-cat').value || undefined, accounts: $('#cmp-acc').value.split(',').map((x) => x.trim()).filter(Boolean), startsAt: $('#cmp-start').value || undefined, endsAt: $('#cmp-end').value || undefined});
        toast('Campagne créée');
        return route();
      }
      if (t.id === 'ab-go') {
        const dims = [...document.querySelectorAll('.ab-dim:checked')].map((x) => x.value);
        const r = await post('/api/experiments', {base: $('#ab-base').value.trim(), dimensions: dims});
        toast(`Test ${r.id} : ${r.variants.filter((v) => v.slideshowId).length} variante(s) à produire`);
        return route();
      }
      if (t.dataset && t.dataset.abeval) {
        const r = await post(`/api/experiments/${t.dataset.abeval}/evaluate`);
        toast(r.conclusion || r.raison || r.statut, 6000);
        return route();
      }
    } catch (err) {
      toast(err.message, 6000);
    }
  });

  /* ---------------- events ---------------- */

  async function readFile(input) {
    const f = input.files && input.files[0];
    if (!f) throw new Error('Choisis un fichier');
    return {filename: f.name, content: await f.text()};
  }

  async function pollJob(id, el) {
    for (;;) {
      const j = await api(`/api/jobs/${id}`);
      el.innerHTML = `<div class="small">${esc(j.progress)}</div>${j.status === 'running' ? '<div class="progress-line"><i></i></div>' : ''}`;
      if (j.status === 'done') {
        const r = j.result;
        toast(`${(r.slideshowIds || []).length || (r.ideaIds || []).length} créés (${r.engine})${r.controleKo ? ` · ${r.controleKo} bloqués par le contrôle` : ''}`, 6000);
        return route();
      }
      if (j.status === 'error') return (el.innerHTML = `<div class="notice warn">${esc(j.error)}</div>`);
      await new Promise((r) => setTimeout(r, 1200));
    }
  }

  document.addEventListener('click', async (e) => {
    const t = e.target;
    try {
      if (t.closest && t.closest('[data-vid]')) return openVideo(t.closest('[data-vid]').dataset.vid);
      if (t.closest && t.closest('[data-vf]')) {
        videoFilter = t.closest('[data-vf]').dataset.vf;
        return route();
      }
      if (t.id === 'v-go') {
        const f = $('#v-format').value, d = $('#v-dur').value;
        const job = await post('/api/factory', {accountId: $('#v-acc').value, quantity: Number($('#v-qty').value), formats: f ? [f] : undefined, durations: d ? [Number(d)] : undefined, visuals: $('#v-vis').value, budgetEur: Number($('#v-budget').value || 0)});
        toast(`Lot ${job.batchId} lancé : ${job.plan.length} vidéo(s)`);
        pollJob(job.id, $('#v-job'));
      }
      if (t.id === 'au-try') {
        const job = await post('/api/audio/preview', {voice: $('#au-voice').value === 'auto' ? undefined : $('#au-voice').value, text: $('#au-text').value, speed: $('#au-speed').value, pitch: $('#au-pitch').value, language: $('#au-lang').value});
        $('#au-tryout').textContent = 'synthèse en cours…';
        const wait = async () => {
          const j = await api(`/api/jobs/${job.id}`);
          if (j.status === 'running') return setTimeout(wait, 1500);
          $('#au-tryout').innerHTML = j.status === 'done' ? `<audio controls autoplay src="${esc(j.result.url)}?t=${Date.now()}"></audio>` : `<span class="badge b-bad">${esc(j.error)}</span>`;
        };
        wait();
      }
      if (t.id === 'au-save') {
        const v = (id) => $(id).value;
        await post(`/api/audio/settings/${encodeURIComponent(audioAccount)}`, {
          voice: {id: v('#au-voice'), gender: v('#au-gender'), language: v('#au-lang'), speed: Number(v('#au-speed')), intonation: v('#au-into')},
          audio: {auto: v('#au-auto') === 'true', musicCategory: v('#au-music'), musicVolume: Number(v('#au-mvol')), ducking: v('#au-duck'), fadeIn: Number(v('#au-fin')), fadeOut: Number(v('#au-fout')), sfx: v('#au-sfx') === 'true', sfxVolume: Number(v('#au-sfxv')), ambience: v('#au-amb') === 'true', voiceVolume: Number(v('#au-vvol')), pitch: Number(v('#au-pitch'))},
          captions: {style: v('#au-cst'), font: v('#au-cfont') || undefined, color: v('#au-ccol'), highlight: v('#au-chi'), size: Number(v('#au-csize')), position: v('#au-cpos'), animation: v('#au-canim'), emphasis: v('#au-cemph') === 'true'},
          music: v('#au-msrc'),
        });
        toast('Identité sonore enregistrée pour ce compte');
      }
      if (t.id === 'g-go') {
        const v = (id) => $(id).value || undefined;
        const job = await post('/api/generate', {accountId: v('#g-acc'), topic: v('#g-topic'), slides: v('#g-slides'), template: v('#g-tpl'), structure: v('#g-structure'), format: v('#g-format'), tone: v('#g-tone'), language: v('#g-lang'), quantity: Number(v('#g-qty')), mode: v('#g-mode'), engine: v('#g-engine')});
        pollJob(job.id, $('#g-job'));
      }
      if (t.id === 'fgo') {
        const p = new URLSearchParams();
        if ($('#fpf').value) p.set('platform', $('#fpf').value);
        if ($('#fown').value) p.set('own', $('#fown').value);
        if ($('#fq').value) p.set('q', $('#fq').value);
        p.set('sort', $('#fsort').value);
        p.set('limit', '200');
        baseParams = p;
        route();
      }
      if (t.id === 'impbtn') {
        const r = await post('/api/import', await readFile($('#imp')));
        toast(`Import ${r.kind} : ${r.saved.inserted} nouvelles publications`);
        route();
      }
      if (t.id === 'anabtn') {
        const r = await post('/api/import', await readFile($('#ana')));
        toast(`Statistiques importées : ${r.saved.inserted} nouvelles, ${r.saved.updated} mises à jour`);
        route();
      }
      if (t.id === 'auto-sched') {
        const r = await post('/api/schedule/auto', {});
        toast(`${r.length} carrousel(s) programmé(s)`);
        route();
      }
      if (t.id === 'pub-dry' || t.id === 'pub-run') {
        if (t.id === 'pub-run' && !confirm('Publier maintenant ce qui est dû sur les comptes où la publication automatique est autorisée ?')) return;
        const r = await post('/api/publish', {dryRun: t.id === 'pub-dry'});
        toast(`${r.considered} élément(s) dû(s) · publiés ${r.published} · confiés ${r.queued} · manuels ${r.manual} · reportés ${r.deferred} · échecs ${r.failed}`, 7000);
        route();
      }
      if (t.dataset.retry) {
        await post(`/api/schedule/${t.dataset.retry}/retry`);
        route();
      }
      if (t.dataset.cancel) {
        await post(`/api/schedule/${t.dataset.cancel}/cancel`);
        route();
      }
      if (t.dataset.toggle) {
        await post(`/api/accounts/${t.dataset.acc}`, {settings: {[t.dataset.toggle]: t.dataset.val === 'true'}});
        route();
      }
      if (t.dataset.ai) {
        await post(`/api/ai/${encodeURIComponent(t.dataset.ai)}`, {enabled: t.dataset.en === 'true'});
        route();
      }
    } catch (err) {
      toast(err.message, 6000);
    }
  });

  /* ---------------- router ---------------- */

  function nav(current) {
    $('#nav').innerHTML = PAGES.map(([id, label]) => `<a href="#${id}" class="${id === current ? 'on' : ''}"><svg viewBox="0 0 24 24" fill="currentColor">${ICONS[id]}</svg>${label}</a>`).join('');
  }

  async function route() {
    document.querySelectorAll('.modal').forEach((m) => m.remove());
    const id = (location.hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard').trim();
    const page = PAGES.find((p) => p[0] === id) || PAGES[0];
    nav(page[0]);
    const view = $('#view');
    try {
      const html = await views[page[0]]();
      view.innerHTML = `<div class="head"><div><h1>${page[1]}</h1><p>${page[2]}${RO ? ` · instantané du ${esc(SNAP.takenAt || '')}` : ''}</p></div></div>${html}`;
    } catch (err) {
      view.innerHTML = `<div class="notice warn">${esc(err.message)}</div>`;
    }
  }

  document.addEventListener('change', (e) => {
    if (e.target.id === 'au-acc') {
      audioAccount = e.target.value;
      route();
    }
  });

  window.addEventListener('hashchange', route);
  route();
})();
