// Editor do app 24: escala do palco, abas, cenas, opções e linha do tempo.
const palco = document.getElementById('palco');
function escala(){ const k = Math.min(innerWidth/1536, innerHeight/864); palco.style.transform = `scale(${k})`;
  palco.style.left = (innerWidth-1536*k)/2+'px'; palco.style.top = (innerHeight-864*k)/2+'px'; }
addEventListener('resize', escala); escala();

const DUR = 76;
const pct = t => (t/DUR*100)+'%';
const fmt = t => Math.floor(t/60)+':'+String(Math.round(t%60)).padStart(2,'0');

// régua
const regua = document.getElementById('regua');
[0,10,20,30,40,50,60,70,76].forEach(t => { const s = document.createElement('span'); s.textContent = fmt(t); s.style.left = pct(t); regua.append(s); });

// cenas: 18 segmentos
const ini = [0,6.5,13,19.5,25, ...Array.from({length:13},(_,i)=>+(25+51/14*(i+1)).toFixed(2)), 76];
const fCenas = document.getElementById('f-cenas');
ini.slice(0,-1).forEach((t,i) => { const d = document.createElement('div'); d.className = 'seg'+(i===3?' ativa':''); d.textContent = i+1;
  d.style.left = pct(t); d.style.width = `calc(${pct(ini[i+1]-t)} - 2px)`; d.dataset.t = t; d.dataset.cena = i+1; fCenas.append(d); });

// sons, trilha e legenda
function tracos(id, lista, cls){ const f = document.getElementById(id);
  lista.forEach(([a,b,forte]) => { const d = document.createElement('div'); d.className = 'traco '+(cls||'')+(forte?' forte':''); d.style.left = pct(a); d.style.width = pct(b-a); f.append(d); }); }
tracos('f-sons', [[0,1.6,1],[1.8,4],[4.6,9.2,1],[10.2,13,1],[13.6,16],[16.6,19],[20.4,24.4],[24.8,26.6],[27,30,1],[30.6,36],[38.6,42,1],[42.6,45],[45.4,53],[53.6,55],[55.4,60,1],[60.6,67],[68.6,72,1],[72.6,76]]);
tracos('f-trilha', [[0,76]], 'cheia');
const leg = []; for(let t=0;t<76;){ const w = 1.2+((t*7)%5)*0.55; leg.push([t, Math.min(76,t+w), t>14&&t<19]); t += w+0.5; }
tracos('f-leg', leg);

// comentários presos ao tempo
const fCom = document.getElementById('f-com');
[[22,'trocar por gravação nossa'],[41,'zoom demais aqui'],[62,'som mais baixo']].forEach(([t,tx]) => {
  const n = document.createElement('div'); n.className = 'nota'; n.style.left = pct(t); n.dataset.t = t;
  n.innerHTML = `<span><b>${fmt(t)}</b>${tx}</span>`; fCom.append(n); });

// agulha
const agulha = document.getElementById('agulha'), agora = document.getElementById('agora');
const tempo = document.querySelector('.p-tempo');
function ir(t){ const f = fCenas.getBoundingClientRect(), p = tempo.getBoundingClientRect(), k = p.width/tempo.offsetWidth;
  agulha.style.left = ((f.left-p.left)/k + f.width/k*t/DUR)+'px'; agora.textContent = fmt(t);
  let c = ini.findIndex((x,i) => t>=x && t<ini[i+1]); if(c<0) c = 17; marcar(c+1); }
function marcar(n){ document.querySelectorAll('.seg').forEach(s => s.classList.toggle('ativa', +s.dataset.cena===n));
  document.querySelectorAll('.cena').forEach(s => s.classList.toggle('ativa', +s.dataset.cena===n)); }
ir(22);
document.addEventListener('click', e => {
  const alvo = e.target.closest('[data-t]'); if(alvo) ir(+alvo.dataset.t);
  const cena = e.target.closest('.cena'); if(cena) ir(ini[+cena.dataset.cena-1]);
  const aba = e.target.closest('.aba'); if(aba){ document.querySelectorAll('.aba').forEach(a => a.classList.toggle('ativa', a===aba));
    document.querySelectorAll('.folha').forEach(f => f.classList.toggle('ativa', f.dataset.folha===aba.dataset.aba)); }
  const op = e.target.closest('.opcao'); if(op) document.querySelectorAll('.opcao').forEach(o => o.classList.toggle('ativa', o===op));
});

// controles deslizantes: o trecho preenchido acompanha o valor
document.querySelectorAll('input[type=range]').forEach(r => { const p = () => r.style.setProperty('--v', r.value+'%'); r.addEventListener('input', p); p(); });
