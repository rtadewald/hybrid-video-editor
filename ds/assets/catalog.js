// Catálogo: Overview | Components, as cores das amostras, as barras da linha do tempo e o movimento.
const links = document.querySelectorAll('.cat-abas a');
function rota(){ const h = location.hash.startsWith('#components') || location.hash.startsWith('#g-') ? '#components' : '#overview';
  links.forEach(a => a.classList.toggle('ativo', a.getAttribute('href') === h));
  document.getElementById('overview').hidden = h !== '#overview'; document.getElementById('components').hidden = h !== '#components'; }
addEventListener('hashchange', rota); rota();

document.querySelectorAll('.amostra').forEach(a => a.style.background = `var(${a.dataset.var})`);
document.querySelectorAll('.ds .tracos').forEach(t => { for (let i=0;i<10;i++){ const x = document.createElement('i'); if (i<2) x.className='feito'; t.append(x); } });

// linha do tempo: as mesmas barras da tela (altura = duração da cena; o marco fica acima de todas)
const alturas = [56,54,60,64,72,56,62,60,66,76,62,56,70,60,62,56,60,54], MAX = 76;
const marcos = {4:['0:22','trocar por gravação nossa'],9:['0:41','zoom demais aqui'],15:['1:02','som mais baixo']};
document.querySelectorAll('.ds .barras').forEach(box => alturas.forEach((h,i) => {
  const b = document.createElement('div'); b.className = 'barra'+(i===3?' ativa':''); b.style.left = (i/17*100)+'%'; b.style.height = h+'px';
  b.innerHTML = (marcos[i+1] ? `<span class="marco" style="bottom:calc(100% + ${MAX-h+8}px);--fio:${MAX-h+19}px"><svg class="ic bolha" viewBox="0 0 24 24"><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/></svg><b>${marcos[i+1][0]}</b><small>${marcos[i+1][1]}</small></span>` : '') + `<i></i><small>${i+1}</small>`;
  box.append(b);
}));

// itens clicáveis: a escolha muda de lugar
document.querySelectorAll('.ds .opcao, .ds .cena, .ds .seg-ctl button, .ds .barra').forEach(el => el.addEventListener('click', () =>
  el.parentElement.querySelectorAll(':scope > *').forEach(x => x.classList.toggle(x.matches('button.seg-ctl *, .seg-ctl button') ? 'ativo' : (x.classList.contains('opcao') ? 'ativa' : 'ativa'), x === el))));

// movimento: a própria tela, tocada de novo
const palco = document.getElementById('mov-palco');
function tocar(){ palco.innerHTML = '<iframe src="assets/overview/index.html" title="Entrada"></iframe>'; }
document.getElementById('repetir').onclick = tocar;
new IntersectionObserver((e,o) => { if (e[0].isIntersecting){ tocar(); o.disconnect(); } }).observe(palco);
