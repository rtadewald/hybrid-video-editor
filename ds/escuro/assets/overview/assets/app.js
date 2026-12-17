// Editor 24 · tema escuro (EDT-083): escala do palco, entrada em cascata, a linha do tempo e as escolhas clicáveis.
const palco = document.getElementById('palco');
function escala(){ const k = Math.min(innerWidth/1536, innerHeight/864); palco.style.transform = `scale(${k})`;
  palco.style.left = (innerWidth-1536*k)/2+'px'; palco.style.top = (innerHeight-864*k)/2+'px'; }
addEventListener('resize', escala); escala();

const DUR = 36, AGORA = 17;
const pct = t => (t/DUR*100)+'%';
const fmt = t => Math.floor(t/60)+':'+String(Math.round(t%60)).padStart(2,'0');

// régua
const regua = document.getElementById('regua');
[0,5,10,15,20,25,30,36].forEach(t => { const s = document.createElement('span'); s.textContent = fmt(t); s.style.left = pct(t); regua.append(s); });

// cenas: início, fim e a miniatura do insert
const cenas = [[0,4],[4.6,12.4],[12.9,19],[19.6,27.6],[28.2,35.8]];
const fCenas = document.getElementById('f-cenas');
cenas.forEach(([a,b],i) => { const d = document.createElement('div'); d.className = 'bl sub-surge'+(i===3?' ativa':'');
  d.style.left = pct(a); d.style.width = `calc(${pct(b-a)} - 2px)`;
  d.innerHTML = `<b>${i+1}</b><img src="assets/c${i+1}.png" alt="">`; fCenas.append(d); });

// comentários no tempo
const fCom = document.getElementById('f-com');
[3.2,18.8,29.4].forEach(t => { const m = document.createElement('span'); m.className = 'marco'; m.style.left = pct(t);
  m.innerHTML = '<svg class="ic"><use href="#i-bolha"/></svg>'; fCom.append(m); });

// a fala: uma onda desenhada (barrinhas de altura variável)
const fala = document.getElementById('f-fala'), N = 420; fala.setAttribute('viewBox', `0 0 ${N*2} 24`);
let r = 7; const rnd = () => (r = (r*9301+49297)%233280)/233280;
fala.innerHTML = Array.from({length:N}, (_,i) => { const env = .35+.65*Math.abs(Math.sin(i/9))*Math.abs(Math.sin(i/37+1));
  const h = Math.max(1.5, 22*env*(.4+.6*rnd())); return `<rect x="${i*2}" y="${12-h/2}" width="1.1" height="${h}"/>`; }).join('');

// sons e agulha
document.querySelectorAll('.som').forEach(s => s.style.left = pct(+s.dataset.t));
document.getElementById('agulha').style.left = pct(AGORA);

// deslizadores: o feito em cobre acompanha o valor
document.querySelectorAll('input[type=range]').forEach(i => { const f = () => { i.style.setProperty('--v', (i.value-i.min)/(i.max-i.min)*100+'%');
  const b = i.nextElementSibling; if (b && b.tagName === 'B') b.textContent = i.value+'%'; }; i.addEventListener('input', f); f(); });

// escolhas: a opção, a disposição e o visto do comentário
const escolher = (sel, cls) => document.querySelectorAll(sel).forEach(el => el.addEventListener('click', () =>
  el.parentElement.querySelectorAll(':scope > *').forEach(x => x.classList.toggle(cls, x === el))));
escolher('.opcao', 'ativa'); escolher('.disp', 'ativa'); escolher('.bl', 'ativa');
document.querySelectorAll('.check').forEach(c => c.addEventListener('click', () => {
  c.parentElement.classList.toggle('feito');
  const n = document.querySelectorAll('.com.feito').length; document.querySelector('.coms-b h2 small').textContent = `· ${n} de 3 aplicados`; }));
document.querySelector('.escrever').addEventListener('submit', e => e.preventDefault());

// entrada em cascata: blocos a cada 110 ms, o que mora dentro logo atrás
const blocos = [...document.querySelectorAll('.palco > .surge')];
blocos.forEach((b,i) => setTimeout(() => { b.classList.add('entra');
  b.querySelectorAll('.sub-surge').forEach((s,j) => setTimeout(() => s.classList.add('entra'), 120+j*45)); }, 80+i*110));
