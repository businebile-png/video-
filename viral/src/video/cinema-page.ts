import {fontFaceCss} from '../render/fonts.js';
import type {CinemaTimeline} from './cinema.js';

/**
 * The page the cinema engine films frame by frame (Web Animations, paused and seeked to each frame: deterministic).
 * Layers, bottom to top: the shots (full-screen footage with a camera move, animated diagrams, the product capture
 * in a browser frame), the transitions between them, part overlays (story lower third, numbered item card, split
 * comparison, product name), kinetic titles (hook, reveal, call to action), dynamic captions, the colour grade
 * (look), grain and vignette, then the HUD (« Publicité », handle, progress).
 */

export const CINEMA_LOOKS: Record<string, {label: string; grade: string; tint: string; accent: string}> = {
  nuit: {label: 'Nuit cinéma (contrasté, froid)', grade: 'contrast(1.12) saturate(1.06) brightness(0.86)', tint: 'rgba(10,30,45,.22)', accent: '#FFFFFF'},
  chaud: {label: 'Chaud documentaire', grade: 'contrast(1.06) saturate(1.14) brightness(0.92) sepia(0.12)', tint: 'rgba(60,30,0,.16)', accent: '#FFFFFF'},
  clair: {label: 'Clair éditorial', grade: 'contrast(1.05) saturate(1.08) brightness(0.98)', tint: 'rgba(255,255,255,.04)', accent: '#FFFFFF'},
  froid: {label: 'Froid technologique', grade: 'contrast(1.1) saturate(0.92) brightness(0.9) hue-rotate(-6deg)', tint: 'rgba(0,25,60,.2)', accent: '#FFFFFF'},
  contraste: {label: 'Contraste fort', grade: 'contrast(1.22) saturate(1.18) brightness(0.88)', tint: 'rgba(0,0,0,.12)', accent: '#FFFFFF'},
};

export interface CinemaPageInput {
  timeline: CinemaTimeline;
  safe: {top: number; bottom: number; left: number; right: number};
  disclosure: string;
  handle: string;
  seed: number;
  /** Plan the demo zooms on; « aucun » when the video talks about a paid feature (no 0 € ring next to it). */
  productFocus: 'gratuit' | 'startup' | 'aucun';
}

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:var(--W);height:var(--H);overflow:hidden;background:#000}
#stage{position:absolute;left:0;top:0;width:var(--W);height:var(--H);overflow:hidden;background:#000;color:#fff;font-family:'Montserrat','DejaVu Sans',sans-serif;-webkit-font-smoothing:antialiased}
.shot{position:absolute;inset:0;overflow:hidden;will-change:transform,opacity,filter}
.cam{position:absolute;inset:-6%;will-change:transform}
.cam img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;filter:var(--grade)}
.tint{position:absolute;inset:0;background:var(--tint);mix-blend-mode:multiply;pointer-events:none}
.legib{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.55) 0%,rgba(0,0,0,0) 22%,rgba(0,0,0,0) 40%,rgba(0,0,0,.5) 56%,rgba(0,0,0,.55) 72%,rgba(0,0,0,.72) 100%);pointer-events:none}
.gfx{position:absolute;inset:0;background:radial-gradient(120% 70% at 20% 0%,#1b2330 0%,transparent 60%),radial-gradient(100% 70% at 100% 100%,#22202a 0%,transparent 60%),#0c0d10;overflow:hidden}
.gfx .grid{position:absolute;left:-40%;right:-40%;bottom:-25%;height:70%;transform:perspective(calc(var(--u)*900)) rotateX(72deg);transform-origin:50% 100%;background-image:linear-gradient(rgba(255,255,255,.09) 2px,transparent 2px),linear-gradient(90deg,rgba(255,255,255,.09) 2px,transparent 2px);background-size:calc(var(--u)*120) calc(var(--u)*120);mask-image:linear-gradient(to top,#000 10%,transparent 90%)}
.gfx .dot{position:absolute;border-radius:50%;background:#fff}
.gtitle{position:absolute;left:var(--sl);right:var(--sr);top:calc(var(--st) + var(--u)*120);text-align:center;font-family:'Anton','Montserrat',sans-serif;font-size:calc(var(--u)*64);letter-spacing:.02em;text-transform:uppercase;color:#fff;opacity:.95}
.node{position:absolute;display:flex;align-items:center;justify-content:center;text-align:center;border-radius:calc(var(--u)*28);background:rgba(255,255,255,.1);border:calc(var(--u)*3) solid rgba(255,255,255,.55);font-weight:800;font-size:calc(var(--u)*40);line-height:1.15;padding:calc(var(--u)*18) calc(var(--u)*26);color:#fff;box-shadow:0 calc(var(--u)*20) calc(var(--u)*60) rgba(0,0,0,.45);backdrop-filter:blur(6px)}
.node.on{background:#fff;color:#0c0d10;border-color:#fff}
.wire{position:absolute;background:rgba(255,255,255,.55);transform-origin:0 50%;height:calc(var(--u)*6);border-radius:99px}
.pulse{position:absolute;width:calc(var(--u)*30);height:calc(var(--u)*30);border-radius:50%;background:#fff;box-shadow:0 0 calc(var(--u)*30) #fff}
.funnel{position:absolute;left:50%;transform:translateX(-50%);height:calc(var(--u)*150);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:calc(var(--u)*42);color:#0c0d10;background:#fff;clip-path:polygon(0 0,100% 0,92% 100%,8% 100%);border-radius:calc(var(--u)*10)}
.check{position:absolute;left:calc(var(--sl) + var(--u)*20);right:calc(var(--sr) + var(--u)*20);display:flex;align-items:center;gap:calc(var(--u)*30);font-weight:800;font-size:calc(var(--u)*50);line-height:1.12;padding:calc(var(--u)*30) calc(var(--u)*34);border-radius:calc(var(--u)*30);background:rgba(255,255,255,.08);border:calc(var(--u)*3) solid rgba(255,255,255,.25)}
.check i{flex:none;width:calc(var(--u)*78);height:calc(var(--u)*78);border-radius:calc(var(--u)*20);border:calc(var(--u)*5) solid #fff;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:calc(var(--u)*54);color:#0c0d10}
.check.on{background:#fff;color:#0c0d10;border-color:#fff}
.check.on i{background:#0c0d10;color:#fff;border-color:#0c0d10}
.mail{position:absolute;left:calc(var(--sl) + var(--u)*30);right:calc(var(--sr) + var(--u)*30);height:calc(var(--u)*150);border-radius:calc(var(--u)*28);background:#fff;color:#0c0d10;display:flex;align-items:center;gap:calc(var(--u)*28);padding:0 calc(var(--u)*34);box-shadow:0 calc(var(--u)*24) calc(var(--u)*60) rgba(0,0,0,.5)}
.mail b{display:block;font-size:calc(var(--u)*40)}
.mail span{display:block;font-size:calc(var(--u)*30);color:#555;font-weight:600}
.mail .av{flex:none;width:calc(var(--u)*86);height:calc(var(--u)*86);border-radius:50%;background:#0c0d10;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:calc(var(--u)*40)}
.win{position:absolute;left:calc(var(--sl) + var(--u)*10);right:calc(var(--sr) + var(--u)*10);top:24%;height:44%;border-radius:calc(var(--u)*30);background:#fff;overflow:hidden;box-shadow:0 calc(var(--u)*40) calc(var(--u)*90) rgba(0,0,0,.6)}
.win .bar{height:calc(var(--u)*74);background:#eceef1;display:flex;align-items:center;gap:calc(var(--u)*14);padding:0 calc(var(--u)*26)}
.win .bar i{width:calc(var(--u)*20);height:calc(var(--u)*20);border-radius:50%;background:#c9ccd2;display:block}
.win .bar u{flex:1;margin-left:calc(var(--u)*20);height:calc(var(--u)*44);border-radius:99px;background:#fff;text-decoration:none;font-size:calc(var(--u)*26);color:#555;display:flex;align-items:center;padding:0 calc(var(--u)*22);font-weight:600}
.win .view{position:absolute;left:0;right:0;top:calc(var(--u)*74);bottom:0;overflow:hidden;background:#fff}
.win .view img{position:absolute;left:0;top:0;width:100%;transform-origin:0 0}
.blk{position:absolute;border-radius:calc(var(--u)*16);background:#e6e8ec}
.blk.dark{background:#0c0d10}
.cursor{position:absolute;width:calc(var(--u)*56);height:calc(var(--u)*56);z-index:5;filter:drop-shadow(0 4px 8px rgba(0,0,0,.5))}
.ring{position:absolute;border:calc(var(--u)*7) solid #ff3b30;border-radius:calc(var(--u)*26);box-shadow:0 0 0 calc(var(--u)*2000) rgba(0,0,0,.28)}
.ripple{position:absolute;width:calc(var(--u)*120);height:calc(var(--u)*120);border-radius:50%;border:calc(var(--u)*6) solid #ff3b30}
.src{position:absolute;left:0;right:0;top:69%;text-align:center;font-size:calc(var(--u)*24);color:rgba(255,255,255,.75);font-weight:600}
.split{position:absolute;inset:0;display:flex;flex-direction:column}
.split .half{flex:1;position:relative;display:flex;flex-direction:column;justify-content:center;padding:0 calc(var(--sr) + var(--u)*170) 0 calc(var(--sl) + var(--u)*20);overflow:hidden}
.split .half.a{background:#17181c}
.split .half.b{background:#f4f4f2;color:#0c0d10}
.split .tag{font-weight:900;font-size:calc(var(--u)*34);letter-spacing:.12em;text-transform:uppercase;opacity:.7;margin-bottom:calc(var(--u)*18)}
.split .txt{font-family:'Montserrat';font-weight:800;font-size:calc(var(--u)*54);line-height:1.15;text-wrap:balance}
.split .x{position:absolute;right:calc(var(--sr) + var(--u)*30);top:50%;margin-top:calc(var(--u)*-60);width:calc(var(--u)*120);height:calc(var(--u)*120);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:calc(var(--u)*70);font-weight:900}
.split .a .x{background:rgba(255,255,255,.12);color:#fff}
.split .b .x{background:#0c0d10;color:#fff}
.mod{position:absolute;width:calc(var(--u)*270);height:calc(var(--u)*200);border-radius:calc(var(--u)*24);background:rgba(255,255,255,.1);border:calc(var(--u)*3) solid rgba(255,255,255,.4);display:flex;flex-direction:column;justify-content:flex-end;padding:calc(var(--u)*20);font-weight:800;font-size:calc(var(--u)*30)}
.mod .play{position:absolute;left:calc(var(--u)*20);top:calc(var(--u)*20);width:calc(var(--u)*60);height:calc(var(--u)*60);border-radius:50%;background:#fff;color:#0c0d10;display:flex;align-items:center;justify-content:center;font-size:calc(var(--u)*30)}
.hub{position:absolute;left:50%;top:47%;width:calc(var(--u)*300);height:calc(var(--u)*300);margin:calc(var(--u)*-150) 0 0 calc(var(--u)*-150);border-radius:50%;background:#fff;color:#0c0d10;display:flex;align-items:center;justify-content:center;text-align:center;font-family:'Anton';font-size:calc(var(--u)*58);line-height:1;box-shadow:0 0 calc(var(--u)*90) rgba(255,255,255,.35)}
.end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*30);background:rgba(0,0,0,.45);backdrop-filter:blur(calc(var(--u)*14))}
.end .big{font-family:'Anton';font-size:calc(var(--u)*170);line-height:.95;text-transform:uppercase;text-align:center;letter-spacing:.01em}
.end .arrow{font-size:calc(var(--u)*150);line-height:1}
.end .who{font-weight:800;font-size:calc(var(--u)*44);padding:calc(var(--u)*14) calc(var(--u)*34);border-radius:99px;background:#fff;color:#0c0d10}
.lower{position:absolute;left:var(--sl);top:calc(var(--st) + var(--u)*110);display:flex;flex-direction:column;align-items:flex-start;gap:calc(var(--u)*10)}
.lower b{font-weight:900;font-size:calc(var(--u)*34);letter-spacing:.1em;text-transform:uppercase;padding:calc(var(--u)*10) calc(var(--u)*22);background:#fff;color:#0c0d10;border-radius:calc(var(--u)*10)}
.lower span{font-weight:700;font-size:calc(var(--u)*30);padding:calc(var(--u)*8) calc(var(--u)*20);background:rgba(0,0,0,.55);border-radius:calc(var(--u)*10)}
.item{position:absolute;left:var(--sl);right:var(--sr);top:calc(var(--st) + var(--u)*110);display:flex;align-items:center;gap:calc(var(--u)*30)}
.item .n{flex:none;width:calc(var(--u)*150);height:calc(var(--u)*150);border-radius:calc(var(--u)*36);background:#fff;color:#0c0d10;font-family:'Anton';font-size:calc(var(--u)*110);display:flex;align-items:center;justify-content:center;box-shadow:0 calc(var(--u)*20) calc(var(--u)*50) rgba(0,0,0,.45)}
.item .t{font-family:'Montserrat';font-weight:900;font-size:calc(var(--u)*58);line-height:1.08;text-shadow:0 calc(var(--u)*6) calc(var(--u)*24) rgba(0,0,0,.75);text-wrap:balance}
.item .l{display:block;font-size:calc(var(--u)*30);letter-spacing:.14em;text-transform:uppercase;opacity:.85;margin-bottom:calc(var(--u)*8)}
.vs{position:absolute;left:var(--sl);right:var(--sr);top:calc(var(--st) + var(--u)*110);display:flex;flex-direction:column;gap:calc(var(--u)*22)}
.vs div{border-radius:calc(var(--u)*30);padding:calc(var(--u)*26) calc(var(--u)*32);font-weight:800;font-size:calc(var(--u)*44);line-height:1.15}
.vs .a{background:rgba(0,0,0,.6);border:calc(var(--u)*3) solid rgba(255,255,255,.35)}
.vs .b{background:#fff;color:#0c0d10}
.vs small{display:block;font-size:calc(var(--u)*26);letter-spacing:.12em;text-transform:uppercase;opacity:.7;margin-bottom:calc(var(--u)*6);font-weight:900}
.prod{position:absolute;left:var(--sl);right:var(--sr);top:calc(var(--st) + var(--u)*90);text-align:center}
.prod b{font-family:'Anton';font-size:calc(var(--u)*96);letter-spacing:.01em;display:block;text-shadow:0 calc(var(--u)*8) calc(var(--u)*30) rgba(0,0,0,.6)}
.prod span{display:inline-block;margin-top:calc(var(--u)*6);font-weight:800;font-size:calc(var(--u)*26);letter-spacing:.12em;text-transform:uppercase;padding:calc(var(--u)*8) calc(var(--u)*18);border-radius:99px;background:rgba(0,0,0,.6)}
.teaser{position:absolute;left:50%;top:calc(var(--st) + var(--u)*110);transform:translateX(-50%);display:flex;align-items:center;gap:calc(var(--u)*16);padding:calc(var(--u)*14) calc(var(--u)*30);border-radius:99px;background:#fff;color:#0c0d10;font-weight:900;font-size:calc(var(--u)*36);white-space:nowrap}
.teaser i{font-style:normal;display:inline-block;width:calc(var(--u)*46);height:calc(var(--u)*46);border-radius:50%;background:#0c0d10;color:#fff;text-align:center;line-height:calc(var(--u)*46)}
#titles{position:absolute;left:var(--sl);right:var(--sr);top:0;bottom:0;pointer-events:none;z-index:6}
.kt{position:absolute;left:0;right:0;top:var(--ty);display:flex;flex-wrap:wrap;justify-content:center;align-content:center;gap:calc(var(--u)*6) calc(var(--u)*22);text-align:center}
.kt span{display:inline-block;font-family:'Anton','Montserrat',sans-serif;font-size:calc(var(--u)*var(--ks));line-height:1.02;text-transform:uppercase;color:#fff;letter-spacing:.005em;text-shadow:0 calc(var(--u)*8) calc(var(--u)*34) rgba(0,0,0,.85),0 0 calc(var(--u)*3) rgba(0,0,0,.9);will-change:transform,opacity,filter}
.kt span.hi{background:#fff;color:#0c0d10;padding:0 calc(var(--u)*14);border-radius:calc(var(--u)*12);text-shadow:none}
.kt.lab{top:calc(var(--ty) - var(--u)*96)}
.kt.lab span{font-family:'Montserrat';font-weight:900;font-size:calc(var(--u)*40);letter-spacing:.14em;background:rgba(0,0,0,.6);padding:calc(var(--u)*8) calc(var(--u)*20);border-radius:calc(var(--u)*10);text-shadow:none}
#captions{position:absolute;z-index:7;left:var(--sl);right:var(--sr);top:var(--cy);display:flex;justify-content:center;pointer-events:none}
.cap{position:absolute;max-width:100%;text-align:center;font-family:'Montserrat',sans-serif;font-weight:900;font-size:calc(var(--u)*70);line-height:1.18;color:#fff;text-wrap:balance}
.cap .cw{display:inline-block;margin:0 calc(var(--u)*3);padding:calc(var(--u)*2) calc(var(--u)*12);border-radius:calc(var(--u)*14);transform-origin:50% 70%;text-shadow:calc(var(--u)*4) 0 0 #000,calc(var(--u)*-4) 0 0 #000,0 calc(var(--u)*4) 0 #000,0 calc(var(--u)*-4) 0 #000,calc(var(--u)*3) calc(var(--u)*3) 0 #000,calc(var(--u)*-3) calc(var(--u)*3) 0 #000,calc(var(--u)*3) calc(var(--u)*-3) 0 #000,calc(var(--u)*-3) calc(var(--u)*-3) 0 #000,0 0 calc(var(--u)*16) rgba(0,0,0,.95),0 calc(var(--u)*6) calc(var(--u)*22) rgba(0,0,0,.8)}
#titles.low .kt{top:69%!important}
#titles.mid .kt{top:39%!important}
#titles.low .kt span{font-size:calc(var(--u)*92)!important}
.fx{position:absolute;inset:0;pointer-events:none;z-index:8}
.vignette{background:radial-gradient(ellipse at 50% 45%,transparent 52%,rgba(0,0,0,.55) 100%)}
.grain{inset:-50%;opacity:.12;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.9'/%3E%3C/svg%3E");mix-blend-mode:overlay}
.flash{background:#fff;opacity:0}
.leakfx{inset:-30%;opacity:0;background:radial-gradient(40% 30% at 30% 40%,rgba(255,190,120,.75),transparent 70%),radial-gradient(35% 25% at 70% 60%,rgba(255,120,80,.5),transparent 70%);mix-blend-mode:screen;filter:blur(calc(var(--u)*30))}
#hud{position:absolute;inset:0;pointer-events:none;z-index:9}
.badge{position:absolute;left:var(--sl);top:var(--st);font-weight:800;font-size:calc(var(--u)*30);letter-spacing:.04em;padding:calc(var(--u)*10) calc(var(--u)*22);border-radius:calc(var(--u)*12);background:rgba(255,255,255,.94);color:#111;box-shadow:0 calc(var(--u)*6) calc(var(--u)*20) rgba(0,0,0,.25)}
.handle{position:absolute;right:var(--sr);top:var(--st);font-weight:700;font-size:calc(var(--u)*30);color:#fff;text-shadow:0 2px 10px rgba(0,0,0,.6);opacity:.92}
.progress{position:absolute;left:var(--sl);right:var(--sr);top:calc(var(--st) - var(--u)*26);height:calc(var(--u)*8);border-radius:99px;background:rgba(255,255,255,.22);overflow:hidden}
.progress i{display:block;height:100%;width:0;background:#fff;border-radius:99px}
`;

const JS = String.raw`
window.__video = (tl, opt) => {
  const $ = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  let seed = opt.seed >>> 0;
  const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const E_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)', E_INOUT = 'cubic-bezier(0.65, 0, 0.35, 1)', E_BACK = 'cubic-bezier(0.34, 1.56, 0.64, 1)', E_IN = 'cubic-bezier(0.55, 0, 1, 0.45)';
  const anim = (el, kf, start, dur, easing = E_OUT, extra = {}) => el.animate(kf, {delay: Math.max(0, start) * 1000, duration: Math.max(1, dur * 1000), easing, fill: 'both', ...extra});
  const vis = new Map();
  const show = (el, from, to) => { if (!vis.has(el)) vis.set(el, []); vis.get(el).push([from, to === undefined ? Infinity : to]); el.style.visibility = 'hidden'; };
  const stage = document.getElementById('stage');
  const layer = $('div', '', stage); layer.style.cssText = 'position:absolute;inset:0;z-index:1';
  const over = $('div', '', stage); over.style.cssText = 'position:absolute;inset:0;z-index:4;pointer-events:none';
  const D = tl.duration;
  const TS = {cut: 0, whip: 0.32, zoom: 0.36, flash: 0.24, glitch: 0.26, slide: 0.34, dissolve: 0.5, leak: 0.55};
  const u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 1;
  const frameSets = [];
  const flash = document.querySelector('.flash');
  const leak = document.querySelector('.leakfx');
  const shots = tl.shots;
  // ── Shots ───────────────────────────────────────────────────────────────────────────────────────────────
  shots.forEach((s, k) => {
    const next = shots[k + 1];
    const tin = TS[s.transition] || 0;
    const tout = next ? (next.transition === 'flash' ? 0 : TS[next.transition] || 0) : 0;
    const from = k === 0 ? 0 : s.transition === 'flash' ? s.start : s.start - tin;
    const to = next ? next.start + tout : D;
    const el = $('div', 'shot', layer);
    el.style.zIndex = String(10 + k);
    show(el, from, to + 0.001);
    const len = to - from;
    if (s.kind === 'footage' && s.media) {
      const cam = $('div', 'cam', el);
      const img = $('img', '', cam);
      frameSets.push({img, start: s.start - (TS[s.transition] || 0), dir: s.media.dir, count: s.media.count, fps: s.media.fps});
      const mv = {
        'push-in': [{transform: 'scale(1.0)'}, {transform: 'scale(1.13)'}],
        'pull-out': [{transform: 'scale(1.14)'}, {transform: 'scale(1.01)'}],
        'pan-left': [{transform: 'scale(1.1) translateX(3.2%)'}, {transform: 'scale(1.1) translateX(-3.2%)'}],
        'pan-right': [{transform: 'scale(1.1) translateX(-3.2%)'}, {transform: 'scale(1.1) translateX(3.2%)'}],
        'tilt-up': [{transform: 'scale(1.1) translateY(3%)'}, {transform: 'scale(1.1) translateY(-3%)'}],
        'tilt-down': [{transform: 'scale(1.1) translateY(-3%)'}, {transform: 'scale(1.1) translateY(3%)'}],
        'drift': [{transform: 'scale(1.08) translate(-1.5%,1%) rotate(-0.6deg)'}, {transform: 'scale(1.12) translate(1.5%,-1%) rotate(0.6deg)'}],
        'static': [{transform: 'scale(1.04)'}, {transform: 'scale(1.06)'}],
      }[s.camera] || [{transform: 'scale(1.04)'}, {transform: 'scale(1.1)'}];
      anim(cam, mv, from, len, tl.pace === 'dynamique' ? E_INOUT : 'linear');
      $('div', 'tint', el); $('div', 'legib', el);
    } else if (s.kind === 'product') {
      productShot(el, s, from, len);
    } else {
      graphicShot(el, s, from, len, k);
    }
    // Transition into this shot (the previous one keeps playing underneath until the cut).
    const t0 = s.start - tin;
    if (k > 0) {
      const prev = layer.children[k - 1];
      switch (s.transition) {
        case 'whip':
          anim(prev, [{transform: 'translateX(0)', filter: 'blur(0px)'}, {transform: 'translateX(-38%)', filter: 'blur(26px)'}], t0, tin, E_IN, {fill: 'none'});
          anim(el, [{transform: 'translateX(42%)', filter: 'blur(26px)'}, {transform: 'translateX(0)', filter: 'blur(0px)'}], t0, tin, E_OUT); break;
        case 'zoom':
          anim(prev, [{transform: 'scale(1)', filter: 'blur(0px)', opacity: 1}, {transform: 'scale(1.7)', filter: 'blur(22px)', opacity: 0}], t0, tin, E_IN, {fill: 'none'});
          anim(el, [{transform: 'scale(0.72)', filter: 'blur(18px)', opacity: 0}, {transform: 'scale(1)', filter: 'blur(0px)', opacity: 1}], t0 + tin * 0.25, tin * 0.75, E_OUT); break;
        case 'slide':
          anim(prev, [{transform: 'translateY(0)'}, {transform: 'translateY(-100%)'}], t0, tin, E_INOUT, {fill: 'none'});
          anim(el, [{transform: 'translateY(100%)'}, {transform: 'translateY(0)'}], t0, tin, E_INOUT); break;
        case 'glitch':
          anim(el, [{transform: 'translateX(-6%) skewX(8deg)', filter: 'hue-rotate(90deg) saturate(3)', clipPath: 'inset(20% 0 40% 0)'}, {transform: 'translateX(5%)', filter: 'hue-rotate(-60deg) saturate(2)', clipPath: 'inset(0 0 0 0)', offset: 0.35}, {transform: 'translateX(-3%) skewX(-5deg)', filter: 'hue-rotate(30deg)', clipPath: 'inset(45% 0 10% 0)', offset: 0.6}, {transform: 'translateX(0)', filter: 'none', clipPath: 'inset(0 0 0 0)'}], t0, tin, 'steps(6)'); break;
        case 'dissolve':
          anim(el, [{opacity: 0}, {opacity: 1}], t0, tin, 'linear'); break;
        case 'leak':
          anim(el, [{opacity: 0, filter: 'brightness(1.8)'}, {opacity: 1, filter: 'brightness(1)'}], t0, tin, E_OUT);
          if (leak) anim(leak, [{opacity: 0}, {opacity: 0.9}, {opacity: 0}], t0 - 0.1, tin + 0.5, 'ease-in-out', {fill: 'none'}); break;
        case 'flash':
          if (flash) anim(flash, [{opacity: 0}, {opacity: 0.95}, {opacity: 0}], s.start - tin / 2, tin, 'linear', {fill: 'none'}); break;
        default: break;
      }
    }
  });
  // ── Animated diagrams ─────────────────────────────────────────────────────────────────────────────────────
  function graphicShot(el, s, from, len, k) {
    const g = $('div', 'gfx', el);
    const grid = $('div', 'grid', g);
    anim(grid, [{backgroundPosition: '0 0'}, {backgroundPosition: '0 ' + (len * 90) + 'px'}], from, len, 'linear');
    for (let i = 0; i < 18; i++) { const d = $('div', 'dot', g); const sz = (4 + rnd() * 8) * u; d.style.width = d.style.height = sz + 'px'; d.style.left = (rnd() * 100) + '%'; d.style.top = (rnd() * 100) + '%'; d.style.opacity = (0.08 + rnd() * 0.2).toFixed(2); anim(d, [{transform: 'translateY(0)'}, {transform: 'translateY(' + (-60 - rnd() * 160) * u + 'px)'}], from, len, 'linear'); }
    const W = tl.width, H = tl.height;
    const items = (tl.items || []).map((x) => x.title).filter(Boolean);
    const sc = tl.scenes[s.scene] || {};
    const at = (p) => from + 0.15 + p * Math.max(0.6, len - 0.6);
    const kind = s.graphic || 'checklist';
    if (kind === 'funnel') {
      const t = $('div', 'gtitle', g, 'Le chemin d’un visiteur');
      anim(t, [{opacity: 0, transform: 'translateY(30px)'}, {opacity: 1, transform: 'none'}], at(0), 0.4);
      const steps = ['Visiteur', 'Page de capture', 'E-mails', 'Page de vente', 'Client'];
      steps.forEach((label, i) => {
        const f = $('div', 'funnel', g, label);
        const w = (0.86 - i * 0.12) * W;
        f.style.width = w + 'px'; f.style.top = (H * 0.25 + i * 140 * u) + 'px'; f.style.height = (120 * u) + 'px';
        anim(f, [{opacity: 0, transform: 'translateX(-50%) translateY(-40px) scaleY(0.4)'}, {opacity: 1, transform: 'translateX(-50%) translateY(0) scaleY(1)'}], at(i * 0.14), 0.45, E_BACK);
      });
      for (let i = 0; i < 6; i++) { const p = $('div', 'pulse', g); p.style.left = (W / 2 - 15 * u) + 'px'; anim(p, [{top: (H * 0.24) + 'px', opacity: 0}, {opacity: 1, offset: 0.1}, {top: (H * 0.25 + 4.6 * 140 * u) + 'px', opacity: 0.9}], at(0.5) + i * 0.28, 1.2, 'ease-in', {fill: 'none'}); }
    } else if (kind === 'flow' || kind === 'inbox') {
      if (kind === 'flow') {
        const labels = ['Inscription', 'E-mail de bienvenue', 'Cadeau envoyé', 'Conseils suivants'];
        labels.forEach((label, i) => {
          const n = $('div', 'node', g, label); const y = H * 0.24 + i * 200 * u; n.style.left = (W * 0.16) + 'px'; n.style.width = (W * 0.68) + 'px'; n.style.top = y + 'px';
          anim(n, [{opacity: 0, transform: 'scale(0.7)'}, {opacity: 1, transform: 'scale(1)'}], at(i * 0.2), 0.4, E_BACK);
          anim(n, [{background: 'rgba(255,255,255,.1)', color: '#fff'}, {background: '#ffffff', color: '#0c0d10'}], at(i * 0.2) + 0.35, 0.25, 'linear');
          if (i < labels.length - 1) { const w = $('div', 'wire', g); w.style.left = (W / 2 - 3 * u) + 'px'; w.style.top = (y + 110 * u) + 'px'; w.style.width = (90 * u) + 'px'; w.style.transform = 'rotate(90deg)'; anim(w, [{transform: 'rotate(90deg) scaleX(0)'}, {transform: 'rotate(90deg) scaleX(1)'}], at(i * 0.2) + 0.3, 0.3); }
        });
        const t = $('div', 'gtitle', g, 'Automatique'); anim(t, [{opacity: 0}, {opacity: 1}], at(0), 0.3);
      } else {
        const t = $('div', 'gtitle', g, 'Boîte de réception'); anim(t, [{opacity: 0}, {opacity: 1}], at(0), 0.3);
        const mails = [['Bienvenue !', 'Ton cadeau est là'], ['Conseil n°1', 'Le premier pas, pour cette semaine'], ['Conseil n°2', 'Une erreur à éviter'], ['Une question ?', 'Réponds à cet e-mail']];
        mails.forEach((m, i) => {
          const c = $('div', 'mail', g); c.style.top = (H * 0.26 + i * 190 * u) + 'px';
          $('div', 'av', c, 'S'); const tx = $('div', '', c); $('b', '', tx, m[0]); $('span', '', tx, m[1]);
          anim(c, [{opacity: 0, transform: 'translateX(60%)'}, {opacity: 1, transform: 'none'}], at(i * 0.2), 0.45, E_OUT);
        });
      }
    } else if (kind === 'split') {
      // Each comparison shows its own scene's pair (the 2nd item's card used to repeat the 1st item's text).
      const own = sc.text && sc.text.left && sc.text.right ? sc.text : null;
      const it = own || (tl.items || []).find((x) => x.left && x.right) || {left: 'Avant', right: 'Après'};
      const sp = $('div', 'split', g);
      const a = $('div', 'half a', sp); $('div', 'tag', a, it.leftLabel || 'Avant'); $('div', 'txt', a, it.left); $('div', 'x', a, '✕');
      const b = $('div', 'half b', sp); $('div', 'tag', b, it.rightLabel || 'Après'); $('div', 'txt', b, it.right); $('div', 'x', b, '✓');
      anim(a, [{transform: 'translateX(-100%)'}, {transform: 'none'}], at(0), 0.45, E_OUT);
      anim(b, [{transform: 'translateX(100%)'}, {transform: 'none'}], at(0.3), 0.45, E_OUT);
    } else if (kind === 'browser') {
      const w = $('div', 'win', g); const bar = $('div', 'bar', w); $('i', '', bar); $('i', '', bar); $('i', '', bar); $('u', '', bar, 'ta-page.exemple');
      const v = $('div', 'view', w);
      const blocks = [[8, 6, 60, 7, 'dark'], [8, 17, 84, 4], [8, 24, 70, 4], [8, 33, 84, 26], [8, 64, 84, 9], [20, 77, 60, 10, 'dark']];
      blocks.forEach((bk, i) => { const e = $('div', 'blk' + (bk[4] ? ' ' + bk[4] : ''), v); e.style.left = bk[0] + '%'; e.style.top = bk[1] + '%'; e.style.width = bk[2] + '%'; e.style.height = bk[3] + '%'; anim(e, [{opacity: 0, transform: 'translateY(30px) scale(.96)'}, {opacity: 1, transform: 'none'}], at(0.1 + i * 0.1), 0.35, E_BACK); });
      anim(w, [{transform: 'translateY(30%) scale(.9)', opacity: 0}, {transform: 'none', opacity: 1}], from, 0.5, E_OUT);
      const t = $('div', 'gtitle', g, 'Titre · formulaire · bouton'); anim(t, [{opacity: 0}, {opacity: 1}], at(0), 0.3);
    } else if (kind === 'modules') {
      const t = $('div', 'gtitle', g, 'Ta formation, module par module'); anim(t, [{opacity: 0}, {opacity: 1}], at(0), 0.3);
      for (let i = 0; i < 6; i++) { const m = $('div', 'mod', g, 'Module ' + (i + 1)); $('div', 'play', m, '▶'); m.style.left = ((i % 2) * 300 * u + W / 2 - 285 * u) + 'px'; m.style.top = (H * 0.28 + Math.floor(i / 2) * 240 * u) + 'px'; anim(m, [{opacity: 0, transform: 'rotateX(70deg) translateY(40px)'}, {opacity: 1, transform: 'none'}], at(i * 0.1), 0.4, E_BACK); }
    } else if (kind === 'network') {
      const hub = $('div', 'hub', g, 'Systeme.io'); anim(hub, [{transform: 'scale(.4)', opacity: 0}, {transform: 'scale(1)', opacity: 1}], at(0), 0.5, E_BACK);
      const labels = ['Tunnels', 'E-mails', 'Formations', 'Automatisations', 'Blog', 'Affiliation'];
      labels.forEach((label, i) => { const ang = (i / labels.length) * Math.PI * 2 - Math.PI / 2; const r = 330 * u; const n = $('div', 'node', g, label); n.style.left = (W / 2 + Math.cos(ang) * r - 150 * u) + 'px'; n.style.top = (H * 0.47 + Math.sin(ang) * r - 50 * u) + 'px'; n.style.width = (300 * u) + 'px'; n.style.fontSize = (32 * u) + 'px'; anim(n, [{opacity: 0, transform: 'scale(.5)'}, {opacity: 1, transform: 'scale(1)'}], at(0.15 + i * 0.08), 0.35, E_BACK); });
    } else if (kind === 'endcard') {
      // Drawn in the call-to-action overlay (over the footage): nothing here but a dark base.
      g.style.background = '#000';
    } else {
      // A list of errors or of myths is marked ✕ under an explicit title: a ✓ would read as advice to follow.
      const avoid = tl.angle === 'erreurs' || tl.angle === 'mythe';
      const t = $('div', 'gtitle', g, avoid ? (tl.angle === 'mythe' ? 'Idées reçues' : 'Erreurs à éviter') : (tl.topicLabel || '')); anim(t, [{opacity: 0}, {opacity: 1}], at(0), 0.3);
      const list = items.length ? items.slice(0, 4) : ['Un objectif', 'Une étape', 'Un résultat'];
      const current = Math.max(0, (tl.scenes[s.scene] && tl.scenes[s.scene].text && tl.scenes[s.scene].text.number ? tl.scenes[s.scene].text.number - 1 : list.length - 1));
      list.forEach((label, i) => {
        const c = $('div', 'check', g); c.style.top = (H * 0.27 + i * 215 * u) + 'px';
        const box = $('i', '', c, ''); $('span', '', c, label);
        anim(c, [{opacity: 0, transform: 'translateX(-30%)'}, {opacity: i <= current ? 1 : 0.45, transform: 'none'}], at(i * 0.12), 0.4, E_OUT);
        if (i <= current) { anim(c, [{background: 'rgba(255,255,255,.08)', color: '#fff'}, {background: '#ffffff', color: '#0c0d10'}], at(0.35 + i * 0.12), 0.2, 'linear'); anim(box, [{background: 'transparent', color: 'transparent'}, {background: '#0c0d10', color: '#ffffff'}], at(0.35 + i * 0.12), 0.2, 'linear'); box.textContent = avoid ? '✕' : '✓'; }
      });
    }
    void k; void sc;
  }
  // ── Product demo: the official capture in a browser frame, zoom on the plan, highlight, cursor click ──────────
  function productShot(el, s, from, len) {
    const g = $('div', 'gfx', el);
    const w = $('div', 'win', g); w.style.top = '27%'; w.style.height = '41%';
    const bar = $('div', 'bar', w); $('i', '', bar); $('i', '', bar); $('i', '', bar); $('u', '', bar, 'systeme.io/fr/pricing');
    const v = $('div', 'view', w);
    const img = $('img', '', v); img.src = s.image;
    anim(w, [{transform: 'translateY(40%) rotateX(18deg) scale(.86)', opacity: 0}, {transform: 'none', opacity: 1}], from, 0.6, E_OUT);
    // Geometry of the official capture (fractions of the picture): the plan's price block and its button.
    const iw = s.iw || 1280, ih = s.ih || 1100;
    const F = opt.productFocus === 'startup'
      ? {cx: 0.383, cy: 0.75, ring: [0.29, 0.70, 0.2, 0.1], btn: [0.382, 0.869]}
      : {cx: 0.145, cy: 0.77, ring: [0.055, 0.705, 0.2, 0.11], btn: [0.146, 0.869]};
    const box = v.getBoundingClientRect();
    const vw = box.width || tl.width * 0.82, vh = box.height || tl.height * 0.4;
    const imgH = vw * ih / iw;
    const S = 2.2;
    const tx = vw / 2 - S * F.cx * vw, ty = vh / 2 - S * F.cy * imgH;
    const z0 = from + 0.7, z1 = Math.min(from + len - 0.5, z0 + 1.1);
    if (opt.productFocus === 'aucun') {
      // A paid feature is mentioned: the page scrolls slowly, no price is circled (the viewer must not read « 0 € » as its price).
      anim(img, [{transform: 'translate(0px,' + (-(imgH - vh) * 0.1) + 'px) scale(1)'}, {transform: 'translate(0px,' + (-(imgH - vh) * 0.55) + 'px) scale(1.06)'}], from + 0.1, Math.max(0.6, len - 0.2), E_INOUT);
      const src0 = $('div', 'src', g, 'Capture de la page officielle systeme.io/fr/pricing');
      anim(src0, [{opacity: 0}, {opacity: 1}], from + 0.6, 0.4);
      return;
    }
    // Slow scroll first (the whole grid), then the camera dives on the plan.
    anim(img, [{transform: 'translate(0px,' + (-(imgH - vh) * 0.15) + 'px) scale(1)'}, {transform: 'translate(0px,' + (-(imgH - vh) * 0.35) + 'px) scale(1)', offset: 0.3}, {transform: 'translate(' + tx + 'px,' + ty + 'px) scale(' + S + ')'}], from + 0.1, Math.max(0.6, z1 - from - 0.1), E_INOUT);
    const ring = $('div', 'ring', v);
    ring.style.left = (tx + S * F.ring[0] * vw) + 'px'; ring.style.top = (ty + S * F.ring[1] * imgH) + 'px';
    ring.style.width = (S * F.ring[2] * vw) + 'px'; ring.style.height = (S * F.ring[3] * imgH) + 'px';
    anim(ring, [{opacity: 0, transform: 'scale(1.25)'}, {opacity: 1, transform: 'scale(1)'}], z1 + 0.05, 0.3, E_BACK);
    const bx = Math.max(20, Math.min(vw - 40, tx + S * F.btn[0] * vw)), by = Math.max(20, Math.min(vh - 40, ty + S * F.btn[1] * imgH));
    const cur = $('div', 'cursor', v);
    cur.innerHTML = '<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M3 2l7 19 2.5-7.5L20 11z" fill="#fff" stroke="#000" stroke-width="1.5"/></svg>';
    const tClick = Math.max(z1 + 0.35, from + len - 0.55);
    anim(cur, [{left: (vw * 0.85) + 'px', top: (vh * 0.9) + 'px', opacity: 0}, {left: (vw * 0.85) + 'px', top: (vh * 0.9) + 'px', opacity: 1, offset: 0.25}, {left: bx + 'px', top: by + 'px', opacity: 1}], from + 0.5, Math.max(0.5, tClick - from - 0.5), E_INOUT);
    const rip = $('div', 'ripple', v); rip.style.left = (bx - 60 * u) + 'px'; rip.style.top = (by - 60 * u) + 'px';
    anim(rip, [{transform: 'scale(.2)', opacity: 1}, {transform: 'scale(1.3)', opacity: 0}], tClick, 0.45, 'ease-out', {fill: 'none'});
    const src = $('div', 'src', g, 'Capture de la page officielle systeme.io/fr/pricing');
    anim(src, [{opacity: 0}, {opacity: 1}], from + 0.6, 0.4);
  }
  // ── Part overlays (above the shots) ──────────────────────────────────────────────────────────────────────
  const graphicAt = (t) => shots.some((s) => (s.kind !== 'footage') && t >= s.start && t < (s.end));
  // The split screen has its texts in the middle of each half: captions and titles go to the dark half, above its card.
  const splitAt = (t) => shots.some((s) => s.kind === 'graphic' && s.graphic === 'split' && t >= s.start && t < (s.end));
  // Visibility of an overlay limited to the footage shots of [t0, t1).
  const showOnFootage = (el, t0, t1) => {
    let any = false;
    for (const s of shots) {
      if (s.kind !== 'footage') continue;
      const a = Math.max(t0, s.start), b = Math.min(t1, s.end);
      if (b - a > 0.05) { show(el, a, b); any = true; }
    }
    if (!any) { show(el, -1, -0.5); }
  };
  tl.scenes.forEach((sc, i) => {
    const t0 = sc.start + 0.08, t1 = sc.end;
    const tx = sc.text || {};
    if (sc.beat === 'curiosity') {
      const c = $('div', 'teaser', over); $('i', '', c, '?'); $('span', '', c, 'La réponse arrive');
      showOnFootage(c, t0, t1); anim(c, [{transform: 'translateX(-50%) translateY(-40px) scale(.8)', opacity: 0}, {transform: 'translateX(-50%)', opacity: 1}], t0, 0.4, E_BACK);
    } else if ((sc.part === 'story' || sc.beat === 'story') && (tx.label || tx.note)) {
      const c = $('div', 'lower', over); $('b', '', c, tx.label || 'Exemple'); if (tx.note) $('span', '', c, tx.note);
      showOnFootage(c, t0, t1); anim(c, [{transform: 'translateX(-40px)', opacity: 0}, {transform: 'none', opacity: 1}], t0, 0.45, E_OUT);
    } else if (sc.beat === 'value' && sc.part !== 'story') {
      if (tx.left !== undefined && tx.right !== undefined) {
        const c = $('div', 'vs', over); const a = $('div', 'a', c); $('small', '', a, tx.leftLabel || 'Avant'); a.appendChild(document.createTextNode(tx.left));
        const b = $('div', 'b', c); $('small', '', b, tx.rightLabel || 'Après'); b.appendChild(document.createTextNode(tx.right));
        showOnFootage(c, t0, t1); anim(a, [{transform: 'translateX(-60px)', opacity: 0}, {transform: 'none', opacity: 1}], t0, 0.4, E_OUT);
        anim(b, [{transform: 'translateX(60px)', opacity: 0}, {transform: 'none', opacity: 1}], Math.max(t0 + 0.5, sc.speechStart + (t1 - sc.speechStart) * 0.45), 0.45, E_BACK);
      } else if (tx.title) {
        const c = $('div', 'item', over);
        if (tx.number !== undefined && tx.number !== null) $('div', 'n', c, String(tx.number));
        const t = $('div', 't', c); if (tx.label) $('span', 'l', t, tx.label); t.appendChild(document.createTextNode(tx.title));
        showOnFootage(c, t0, t1); anim(c, [{transform: 'translateY(-30px) scale(.92)', opacity: 0}, {transform: 'none', opacity: 1}], t0, 0.45, E_BACK);
      }
    } else if (sc.beat === 'solution' || sc.beat === 'bridge') {
      const c = $('div', 'prod', over); $('b', '', c, 'Systeme.io'); $('span', '', c, 'Lien affilié');
      show(c, t0, t1); anim(c, [{transform: 'translateY(-30px)', opacity: 0}, {transform: 'none', opacity: 1}], t0 + 0.1, 0.45, E_BACK);
    } else if (sc.beat === 'cta') {
      const c = $('div', 'end', over); const big = $('div', 'big', c, tx.title || 'Lien en bio'); const ar = $('div', 'arrow', c, '↓'); $('div', 'who', c, opt.handle);
      show(c, t0, Infinity); anim(c, [{opacity: 0}, {opacity: 1}], t0, 0.4, 'linear');
      anim(big, [{transform: 'scale(1.6)', opacity: 0, filter: 'blur(12px)'}, {transform: 'scale(1)', opacity: 1, filter: 'blur(0px)'}], t0 + 0.1, 0.45, E_OUT);
      anim(ar, [{transform: 'translateY(-24px)'}, {transform: 'translateY(24px)'}], t0 + 0.4, 0.45, 'ease-in-out', {iterations: Math.max(1, Math.ceil((D - t0) / 0.45)), direction: 'alternate'});
    }
    void i;
  });
  // ── Kinetic titles (hook, reveal, CTA lines) and dynamic captions ───────────────────────────────────────────
  const titles = document.getElementById('titles');
  const capBox = document.getElementById('captions');
  (tl.captions || []).forEach((cap) => {
    const sc = tl.scenes.find((s) => cap.start >= s.start - 0.05 && cap.start < s.end) || tl.scenes[0];
    if (cap.mode === 'title') {
      if (sc.beat === 'cta') return; // the end card shows it
      const box = $('div', 'kt', titles);
      box.style.setProperty('--ty', sc.beat === 'hook' ? '30%' : '34%');
      const n = cap.words.length; const longest = Math.max(...cap.words.map((w) => w.text.length));
      box.style.setProperty('--ks', String(longest > 11 ? 104 : n > 3 ? 116 : 132));
      // The first line of the hook is readable from the very first frame (most viewers decide within one second):
      // its words are already there, then pulse when they are said. The other lines enter word by word.
      const opening = sc.beat === 'hook' && cap === tl.captions[0];
      show(box, opening ? 0 : cap.start - 0.02, cap.end + 0.05);
      cap.words.forEach((w, j) => {
        const sp = $('span', '', box, w.text);
        if (/\d/.test(w.text) || /^systeme/i.test(w.text) || (j === n - 1 && n > 1 && sc.beat === 'hook')) sp.classList.add('hi');
        if (opening) anim(sp, [{transform: 'scale(1)'}, {transform: 'scale(1.1)', offset: 0.35}, {transform: 'scale(1)'}], w.start, 0.26, E_OUT, {fill: 'none'});
        else anim(sp, [{transform: 'scale(1.7) translateY(-10px)', opacity: 0, filter: 'blur(10px)'}, {transform: 'scale(0.96)', opacity: 1, filter: 'blur(0px)', offset: 0.7}, {transform: 'scale(1)', opacity: 1, filter: 'blur(0px)'}], w.start - 0.03, 0.22, E_OUT);
      });
      // Impact: a short shake of the picture on the first word of the hook.
      if (sc.beat === 'hook' && cap === tl.captions[0]) anim(layer, [{transform: 'translate(0,0)'}, {transform: 'translate(-8px,6px)'}, {transform: 'translate(7px,-5px)'}, {transform: 'translate(-4px,3px)'}, {transform: 'translate(0,0)'}], cap.start, 0.24, 'linear', {fill: 'none'});
      return;
    }
    const line = $('div', 'cap', capBox);
    show(line, cap.start, cap.end);
    anim(line, [{transform: 'translateY(16px) scale(.92)', opacity: 0}, {transform: 'none', opacity: 1}], cap.start, 0.14, E_OUT);
    cap.words.forEach((w, k) => {
      if (k) line.appendChild(document.createTextNode(' '));
      const s = $('span', 'cw', line, w.text);
      // The spoken word: white pill, dark letters (white theme), for the time it is said.
      const sh = getComputedStyle(s).textShadow;
      anim(s, [{background: 'rgba(255,255,255,0)', color: '#ffffff', textShadow: sh, transform: 'scale(1)'}, {background: 'rgba(255,255,255,1)', color: '#0c0d10', textShadow: 'none', transform: 'scale(1.06)', offset: 0.15}, {background: 'rgba(255,255,255,1)', color: '#0c0d10', textShadow: 'none', transform: 'scale(1.03)'}], w.start, Math.max(0.12, w.end - w.start + 0.04), 'linear', {fill: 'none'});
    });
  });
  // Captions move up while a diagram or the product demo fills the lower half.
  const pr = document.querySelector('.progress i'); if (pr) anim(pr, [{width: '0%'}, {width: '100%'}], 0, D, 'linear');
  const grain = document.querySelector('.grain'); if (grain) anim(grain, Array.from({length: 8}, (_, k) => ({transform: 'translate(' + ((k * 37) % 100 - 50) + 'px,' + ((k * 61) % 100 - 50) + 'px)'})), 0, 0.33, 'steps(8)', {iterations: Math.ceil(D / 0.33)});
  const all = document.getAnimations();
  all.forEach((a) => a.pause());
  const pad = (n) => String(n).padStart(5, '0');
  window.__seek = (t) => {
    const ms = t * 1000;
    for (const a of all) a.currentTime = ms;
    for (const [el, ranges] of vis) el.style.visibility = ranges.some((r) => t >= r[0] && t < r[1]) ? 'visible' : 'hidden';
    const g = graphicAt(t);
    const sp = splitAt(t);
    capBox.style.top = sp ? 'var(--cy3)' : g ? 'var(--cy2)' : '';
    titles.classList.toggle('low', g && !sp);
    titles.classList.toggle('mid', sp);
    const waits = [];
    for (const fs of frameSets) {
      if (t < fs.start - 0.05 || t > fs.start + fs.count / fs.fps + 0.6) continue;
      const idx = Math.max(0, Math.min(fs.count - 1, Math.floor((t - fs.start) * fs.fps)));
      const src = fs.dir + '/f' + pad(idx + 1) + '.jpg';
      if (fs.img.getAttribute('src') !== src) { fs.img.setAttribute('src', src); waits.push(fs.img.decode().catch(() => {})); }
    }
    return Promise.all(waits);
  };
  return window.__seek(0).then(() => D);
};
`;

export function buildCinemaPage(p: CinemaPageInput): string {
  const tl = p.timeline;
  const u = Math.min(tl.width, tl.height) / 1080;
  const look = CINEMA_LOOKS[tl.look] ?? CINEMA_LOOKS.nuit;
  const vars = [
    `--W:${tl.width}px`,
    `--H:${tl.height}px`,
    `--u:${u}px`,
    `--st:${p.safe.top}px`,
    `--sb:${p.safe.bottom}px`,
    `--sl:${p.safe.left}px`,
    `--sr:${p.safe.right}px`,
    `--cy:${Math.round(tl.height * 0.62)}px`,
    `--cy2:${Math.round(tl.height * 0.72)}px`,
    `--cy3:${Math.round(tl.height * 0.4)}px`,
    `--grade:${look.grade}`,
    `--tint:${look.tint}`,
  ].join(';');
  const opt = {seed: p.seed, handle: p.handle, productFocus: p.productFocus};
  const css = CSS;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${fontFaceCss(['Anton', 'Montserrat'])}</style><style>:root{${vars}}${css}</style><script>${JS}</script></head>
<body><div id="stage">
<div id="titles"></div>
<div id="captions"></div>
<div class="fx vignette"></div><div class="fx grain"></div><div class="fx flash"></div><div class="fx leakfx"></div>
<div id="hud"><div class="progress"><i></i></div><div class="badge">${escapeHtml(p.disclosure)}</div><div class="handle">${escapeHtml(p.handle)}</div></div>
</div><script>window.__TL = ${JSON.stringify(tl)}; window.__OPT = ${JSON.stringify(opt)};</script></body></html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (ch) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[ch]!);
}
