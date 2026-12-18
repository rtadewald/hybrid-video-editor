// Catálogo do tema escuro: Overview | Components, as amostras de cor, a linha do tempo e as escolhas dos exemplares.
const links = document.querySelectorAll('.cat-abas a');
function rota(){ const h = location.hash.startsWith('#components') || location.hash.startsWith('#g-') ? '#components' : '#overview';
  links.forEach(a => a.classList.toggle('ativo', a.getAttribute('href') === h));
  document.getElementById('overview').hidden = h !== '#overview'; document.getElementById('components').hidden = h !== '#components'; }
addEventListener('hashchange', rota); rota();

document.querySelectorAll('.amostra').forEach(a => a.style.background = `var(${a.dataset.var})`);

const DUR = 36, pct = t => (t/DUR*100)+'%', fmt = t => Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
const ds = document.getElementById('components');
const regua = ds.querySelector('.regua');
[0,5,10,15,20,25,30,36].forEach(t => { const s = document.createElement('span'); s.textContent = fmt(t); s.style.left = pct(t); regua.append(s); });
[[0,4],[4.6,12.4],[12.9,19],[19.6,27.6],[28.2,35.8]].forEach(([a,b],i) => { const d = document.createElement('div'); d.className = 'bl'+(i===3?' ativa':'');
  d.style.left = pct(a); d.style.width = `calc(${pct(b-a)} - 2px)`; d.innerHTML = `<b>${i+1}</b><img src="assets/overview/assets/c${i+1}.png" alt="">`; ds.querySelector('.f-cenas').append(d); });
[3.2,18.8,29.4].forEach(t => { const m = document.createElement('span'); m.className = 'marco'; m.style.left = pct(t); m.innerHTML = '<svg class="ic"><use href="#i-bolha"/></svg>'; ds.querySelector('.f-com').append(m); });
const fala = ds.querySelector('.f-fala'), N = 420; fala.setAttribute('viewBox', `0 0 ${N*2} 24`);
let r = 7; const rnd = () => (r = (r*9301+49297)%233280)/233280;
fala.innerHTML = Array.from({length:N}, (_,i) => { const h = Math.max(1.5, 22*(.35+.65*Math.abs(Math.sin(i/9))*Math.abs(Math.sin(i/37+1)))*(.4+.6*rnd())); return `<rect x="${i*2}" y="${12-h/2}" width="1.1" height="${h}"/>`; }).join('');
ds.querySelectorAll('.som').forEach(s => s.style.left = pct(+s.dataset.t));
ds.querySelector('.agulha').style.left = pct(17);

ds.querySelectorAll('input[type=range]').forEach(i => { const f = () => { i.style.setProperty('--v', (i.value-i.min)/(i.max-i.min)*100+'%');
  const b = i.nextElementSibling; if (b && b.tagName === 'B') b.textContent = i.value+'%'; }; i.addEventListener('input', f); f(); });
const escolher = (sel, cls) => ds.querySelectorAll(sel).forEach(el => el.addEventListener('click', () =>
  el.parentElement.querySelectorAll(':scope > *').forEach(x => x.classList.toggle(cls, x === el))));
escolher('.opcao', 'ativa'); escolher('.disp', 'ativa'); escolher('.bl', 'ativa'); escolher('.abas button', 'ativa'); escolher('.menu-item', 'ativo');
ds.querySelectorAll('.check').forEach(c => c.addEventListener('click', () => c.parentElement.classList.toggle('feito')));
ds.querySelectorAll('form').forEach(f => f.addEventListener('submit', e => e.preventDefault()));

const palco = document.getElementById('mov-palco');
function tocar(){ palco.innerHTML = '<iframe src="assets/overview/index.html' + (document.documentElement.classList.contains('clara') ? '?luz=clara' : '') + '" title="Entrada"></iframe>'; }
document.getElementById('repetir').onclick = tocar;
new IntersectionObserver((e,o) => { if (e[0].isIntersecting){ tocar(); o.disconnect(); } }).observe(palco);

// a luz: Escuro | Claro (o mesmo desenho), guardada no navegador; a Overview e a entrada recebem ?luz=clara
const overview = document.getElementById('overview');
function luz(l){ document.documentElement.classList.toggle('clara', l === 'clara'); localStorage.setItem('ds-luz', l);
  document.querySelectorAll('.cat-luz button').forEach(b => b.classList.toggle('ativo', b.dataset.luz === l));
  const q = l === 'clara' ? '?luz=clara' : '';
  overview.src = 'assets/overview/index.html' + q;
  const f = palco.querySelector('iframe'); if (f) f.src = 'assets/overview/index.html' + q;
  document.querySelectorAll('.amostra').forEach(a => { a.style.background = 'none'; a.style.background = `var(${a.dataset.var})`; }); }
document.querySelectorAll('.cat-luz button').forEach(b => b.onclick = () => luz(b.dataset.luz));
luz(localStorage.getItem('ds-luz') === 'clara' ? 'clara' : 'escuro');
