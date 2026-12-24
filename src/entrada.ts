import gsap from 'gsap';
import { ESCRITURA, PIEZAS, PUERTA, anchoTotal, contorno, linea, logo, mapa } from './logo';

/* Entrada: el logo KH se escribe mientras carga la página. Después las letras se vuelven
   una ventana que crece, y se entra por el travesaño de la H. */
const NS = 'http://www.w3.org/2000/svg';
const ESCRIBIR = 1.35;

export function iniciarEntrada(caja: HTMLElement, reducido: boolean) {
  const nuevo = (tipo: string, atributos: Record<string, string>, en: Element) => {
    const e = document.createElementNS(NS, tipo);
    for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
    en.append(e);
    return e;
  };
  const svg = nuevo('svg', { 'aria-hidden': 'true' }, caja), telon = nuevo('path', { class: 'salida-telon', 'fill-rule': 'evenodd' }, svg), tinta = nuevo('path', { class: 'salida-tinta' }, svg);
  const mano = nuevo('g', { class: 'salida-logo' }, svg), m = mapa(1, 0, 0);
  PIEZAS.forEach((p, i) => nuevo('path', { d: contorno(p, m) }, nuevo('clipPath', { id: `kh-${i}` }, mano)));
  const trazos = ESCRITURA.map(([pieza, grosor, puntos]) => {
    const g = nuevo('g', { 'clip-path': `url(#kh-${pieza})` }, mano);
    const p = nuevo('path', { d: linea(puntos, m), 'stroke-width': String(grosor) }, g) as SVGPathElement;
    const largo = p.getTotalLength();
    p.style.strokeDasharray = `${largo} ${largo + 10}`;
    return { p, largo };
  });
  const total = trazos.reduce((a, t) => a + t.largo, 0);

  const unidad = () => Math.min(280, Math.max(170, innerWidth * .18)) / anchoTotal();
  const centrar = () => mano.setAttribute('transform', `translate(${innerWidth / 2} ${innerHeight / 2}) scale(${unidad()})`);
  const escribir = (v: number) => {
    let queda = v * total;
    for (const { p, largo } of trazos) {
      const hecho = Math.min(largo, Math.max(0, queda));
      p.style.visibility = hecho > 0 ? 'visible' : 'hidden';
      p.style.strokeDashoffset = String(largo - hecho);
      queda -= largo;
    }
  };

  // La mano avanza a su ritmo, pero nunca más allá de lo que ya cargó.
  let cargado = 0, t = 0, v = 0, avisar = () => {};
  const escrita = new Promise<void>((r) => { avisar = r; });
  const paso = (_t: number, ms: number) => {
    centrar();
    t = Math.min(1, t + Math.min(ms, 50) / 1000 / ESCRIBIR);
    const meta = Math.min(t * t * (3 - 2 * t) * .5 + t * .5, .12 + cargado * .88);
    v += (meta - v) * (1 - Math.exp(-ms / 45));
    if (meta >= 1 && v > .998) { v = 1; gsap.ticker.remove(paso); avisar(); }
    escribir(v);
  };
  centrar();
  escribir(reducido ? 1 : 0);
  if (reducido) avisar();
  else gsap.ticker.add(paso);

  return {
    avance(n: number) { cargado = Math.max(cargado, n); },
    escrita,
    /** Agranda el logo hasta que el travesaño de la H cubre la pantalla. `cara` es la altura a la que queda el centro. */
    async abrir(cara: () => number, alCrecer: () => void) {
      if (reducido || document.hidden) { alCrecer(); return; }
      const inicio = unidad(), z = { v: 0, encoge: 0 };
      const pintar = () => {
        const w = innerWidth, h = innerHeight, y = cara();
        const fin = Math.max(Math.max(y, h - y) / PUERTA.alto, w / 2 / PUERTA.ancho) * 1.06;
        const s = inicio * (1 - z.encoge * .12) * (fin / inicio) ** z.v;
        const k = Math.min(1, z.v * 1.9), q = k * k * (3 - 2 * k);
        const px = w / 2 + PUERTA.x * inicio * (1 - q), py = h / 2 + (y - h / 2) * q;
        const d = logo(s, px - PUERTA.x * s, py);
        telon.setAttribute('d', `M0 0H${w}V${h}H0Z${d}`);
        // Las letras siguen oscuras al empezar a crecer y se aclaran cuando ya son una ventana.
        const claro = Math.min(1, Math.max(0, (z.v - .12) / .3));
        tinta.setAttribute('d', claro < 1 ? d : ''); tinta.setAttribute('opacity', String(1 - claro));
      };
      pintar();
      mano.remove();
      caja.classList.add('abierta');
      const linea = gsap.timeline({ onUpdate: pintar });
      linea.to(z, { encoge: 1, duration: .24, ease: 'power2.out' }).call(alCrecer).to(z, { v: 1, encoge: 0, duration: .8, ease: 'power1.inOut' });
      // Si la pestaña queda en segundo plano la animación se detiene: no se espera por ella.
      await Promise.race([linea.then(), new Promise((r) => setTimeout(r, 2500))]);
      linea.kill();
    },
  };
}
