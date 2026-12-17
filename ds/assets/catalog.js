// Catálogo: Overview | Components (Components só depois da aprovação do Overview).
const abas = document.querySelectorAll('.cat-nav .aba');
function rota(){ const h = location.hash === '#components' && !document.querySelector('[href="#components"]').classList.contains('desligada') ? '#components' : '#overview';
  abas.forEach(a => a.classList.toggle('ativa', a.getAttribute('href') === h));
  document.querySelectorAll('.cat-area > *').forEach(v => v.hidden = '#'+v.id !== h); }
addEventListener('hashchange', rota); rota();

document.querySelectorAll('.ds input[type=range]').forEach(r => { const p = () => r.style.setProperty('--v', r.value+'%'); r.addEventListener('input', p); p(); });
