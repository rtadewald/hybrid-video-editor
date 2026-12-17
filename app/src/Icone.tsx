// Os ícones do design system (ds/): SVG em linha, traço 1.5.
const CAMINHOS: Record<string, string> = {
  "projetos": "<path d=\"M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2h9A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z\"/>",
  "editor": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"3\"/><path d=\"M10.5 9.5v5l4-2.5z\"/>",
  "banco": "<ellipse cx=\"12\" cy=\"7\" rx=\"7.5\" ry=\"3\"/><path d=\"M4.5 7v5c0 1.700 3.400 3 7.5 3s7.5-1.300 7.5-3V7M4.5 12v5c0 1.700 3.400 3 7.5 3s7.5-1.300 7.5-3v-5\"/>",
  "presets": "<rect x=\"3.5\" y=\"3.5\" width=\"17\" height=\"17\" rx=\"3\"/><path d=\"M8 15l3-4 2 2.5 3-4\"/>",
  "motions": "<rect x=\"3.5\" y=\"5\" width=\"6\" height=\"14\" rx=\"1.5\"/><rect x=\"14.5\" y=\"5\" width=\"6\" height=\"14\" rx=\"1.5\"/>",
  "transicoes": "<rect x=\"3.5\" y=\"4.5\" width=\"17\" height=\"15\" rx=\"3\"/><path d=\"M12 4.5v15M15 10l2 2-2 2\"/>",
  "sons": "<path d=\"M5 9v6M9 5v14M13 8v8M17 10.5v3\"/>",
  "calibragem": "<path d=\"M4 7h10M18 7h2M4 12h3M11 12h9M4 17h8M16 17h4\"/><circle cx=\"16\" cy=\"7\" r=\"2\"/><circle cx=\"9\" cy=\"12\" r=\"2\"/><circle cx=\"14\" cy=\"17\" r=\"2\"/>",
  "lixeira": "<path d=\"M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5\"/>",
  "desfazer": "<path d=\"M8 6L4 10l4 4\"/><path d=\"M4 10h10a5 5 0 0 1 0 10h-3\"/>",
  "exportar": "<path d=\"M12 15V4M8 8l4-4 4 4M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13\"/>",
  "tocar": "<path d=\"M7 5l12 7-12 7z\" fill=\"currentColor\" stroke=\"none\"/>",
  "volume": "<path d=\"M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11\"/>",
  "cheia": "<path d=\"M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5\"/>",
  "seta": "<path d=\"M6 9l6 6 6-6\"/>",
  "marca": "<path d=\"M12 2.5l2.300 7.200 7.200 2.300-7.200 2.300L12 21.5l-2.300-7.200L2.5 12l7.200-2.300z\"/>",
  "busca": "<circle cx=\"11\" cy=\"11\" r=\"6.5\"/><path d=\"M16 16l4.5 4.5\"/>",
  "formato": "<rect x=\"7\" y=\"3\" width=\"10\" height=\"18\" rx=\"2.5\"/>",
  "versao": "<path d=\"M3.5 12.5V5a1.5 1.5 0 0 1 1.5-1.5h7.5l8 8-9 9z\"/><circle cx=\"8\" cy=\"8\" r=\"1.200\"/>",
  "cenas": "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2.5\"/><path d=\"M3.5 9.5h17M8 3v4M16 3v4\"/>",
  "relogio": "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 7.5V12l3 2\"/>",
  "comentario": "<path d=\"M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z\"/>",
  "chat": "<path d=\"M12 4c4.4 0 8 3 8 7s-3.6 7-8 7c-1 0-2-.1-2.9-.4L5 19l1.2-3.3C5 14.4 4 12.8 4 11c0-4 3.6-7 8-7z\"/><path d=\"M8.5 11h.01M12 11h.01M15.5 11h.01\"/>",
  "layout": "<rect x=\"4\" y=\"5\" width=\"16\" height=\"14\" rx=\"2\"/><path d=\"M4 12h16M12 12v7\"/>",
  "ajuste": "<path d=\"M4 8h9M17 8h3M4 16h3M11 16h9\"/><circle cx=\"15\" cy=\"8\" r=\"2\"/><circle cx=\"9\" cy=\"16\" r=\"2\"/>",
  "check": "<path d=\"M6 12.5l4 4 8-9\"/>"
}

export default function Icone({ nome, className = '' }: { nome: string; className?: string }) {
  return <svg className={`ic ${className}`} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CAMINHOS[nome] ?? '' }} />
}
