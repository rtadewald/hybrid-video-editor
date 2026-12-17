// Editor 24 · A2: escala do palco, entrada em cascata, cenas, opções, comentários e linha do tempo.
const palco = document.getElementById('palco');
function escala(){ const k = Math.min(innerWidth/1536, innerHeight/864); palco.style.transform = `scale(${k})`;
  palco.style.left = (innerWidth-1536*k)/2+'px'; palco.style.top = (innerHeight-864*k)/2+'px'; }
addEventListener('resize', escala); escala();

const DUR = 76;
const fmt = t => Math.floor(t/60)+':'+String(Math.round(t%60)).padStart(2,'0');
const ini = [0,6.5,13,19.5,25, ...Array.from({length:13},(_,i)=>+(25+51/14*(i+1)).toFixed(2)), 76];
const alturas = [56,54,60,64,72,56,62,60,66,76,62,56,70,60,62,56,60,54];
const MAX = 76;
const frases = ['Esse é o Skydive.','Ele entende o que você quer editar.','Você não precisa editar linha do tempo.',
  'Basta você falar o que quer, que ela já sai usando o seu computador.','E faz o resto pra você.','Corta, ajusta e melhora seu vídeo.',
  'Tudo com rapidez e precisão.'];
const comentarios = [{t:22, txt:'trocar por gravação nossa'},{t:41, txt:'zoom demais aqui'},{t:62, txt:'som mais baixo'}];

// barras: uma por cena, a altura é a duração
const barras = document.getElementById('barras');
ini.slice(0,-1).forEach((t,i) => {
  const b = document.createElement('div'); b.className = 'barra sub-surge'; b.dataset.cena = i+1;
  b.style.left = (i/17*100)+'%'; b.style.height = alturas[i]+'px';
  b.innerHTML = `<i></i><small>${i+1}</small>`;
  const c = comentarios.find(c => c.t >= t && c.t < ini[i+1]);
  if (c) b.insertAdjacentHTML('afterbegin', `<span class="marco" style="bottom:calc(100% + ${MAX-alturas[i]+8}px);--fio:${MAX-alturas[i]+19}px"><svg class="ic bolha" viewBox="0 0 24 24"><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/></svg><b>${fmt(c.t)}</b><small>${c.txt}</small></span>`);
  barras.append(b);
});

// traços do cartão laranja: 10, preenchidos até a cena atual
const tracos = document.getElementById('tracos');
for (let i=0;i<10;i++) tracos.append(document.createElement('i'));

function ir(t){
  const n = ini.findIndex((s,i) => t >= s && t < ini[i+1]) + 1 || 18;
  document.querySelectorAll('.barra').forEach(b => b.classList.toggle('ativa', +b.dataset.cena === n));
  document.querySelectorAll('.cena').forEach(c => c.classList.toggle('ativa', +c.dataset.cena === n));
  document.querySelectorAll('.coms li').forEach(c => c.classList.toggle('ativo', +c.dataset.t === Math.round(t)));
  document.getElementById('cena-num').textContent = n;
  document.getElementById('cena-frase').textContent = frases[(n-1) % frases.length];
  document.getElementById('tempo').textContent = `${fmt(t)} / ${fmt(DUR)}`;
  tracos.querySelectorAll('i').forEach((el,i) => el.classList.toggle('feito', i < Math.round(n/18*10)));
}
document.querySelectorAll('.cena').forEach(c => c.onclick = () => ir(ini[c.dataset.cena-1]));
document.querySelectorAll('.barra').forEach(b => b.onclick = () => ir(ini[b.dataset.cena-1]));
document.querySelectorAll('.coms li').forEach(c => c.onclick = () => ir(+c.dataset.t));
document.querySelectorAll('.opcao').forEach(o => o.onclick = () => document.querySelectorAll('.opcao').forEach(x => x.classList.toggle('ativa', x === o)));
document.querySelectorAll('.seg-ctl button').forEach(b => b.onclick = () => document.querySelectorAll('.seg-ctl button').forEach(x => x.classList.toggle('ativo', x === b)));
ir(22);

// entrada: os blocos surgem um a um (na ordem de leitura); o que mora dentro deles vem logo depois, em cascata curta
const blocos = [...document.querySelectorAll('.surge')];
blocos.forEach((el,i) => {
  const d = 120 + i*110;
  el.style.animationDelay = d+'ms'; el.classList.add('entra');
  el.querySelectorAll('.menu-item, .cena, .opcao, .ajuste, .coms li, .barra').forEach((f,j) => {
    f.classList.add('sub-surge'); f.style.animationDelay = (d + 180 + j*45)+'ms'; f.classList.add('entra');
  });
});
