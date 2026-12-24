import gsap from 'gsap';
import { contorno } from './logo';

/* Días de carrera: cada foto va en un marco con una muesca donde se apoya su título.
   Al pasar por el centro la foto toma color y una línea celeste da la vuelta al marco. */
type Punto = [x: number, y: number, radio?: number];
const NS = 'http://www.w3.org/2000/svg';
/** Separación entre la línea del marco y la foto. */
const AIRE = 9;
const INCLINA = .3;

/** Marco de `w` por `h` con una muesca abajo a la derecha de `mw` por `mh`, metido `d` píxeles hacia adentro y medido desde ahí. */
function marco(w: number, h: number, mw: number, mh: number, d: number) {
  const r = 26 - d, techo = h - mh - d, borde = (y: number) => w - mw - (y - (h - mh)) * INCLINA - d * Math.hypot(1, INCLINA);
  const p: Punto[] = [[w - d, techo, r * .8], [borde(techo), techo, 14 + d * .5], [borde(h - d), h - d, r * .7], [d, h - d, r], [d, d, r], [w - d, d, r]];
  return contorno(p, (x, y) => [x - d, y - d]);
}

/** Ancho real del texto ya partido en renglones. El rango se crea cada vez: al fijar la sección se vacían los guardados. */
function anchoTexto(el: Element) {
  const r = document.createRange();
  r.selectNodeContents(el);
  return r.getBoundingClientRect().width;
}

export function iniciarDias(seccion: HTMLElement, tira: HTMLElement) {
  const figuras = [...tira.querySelectorAll<HTMLElement>('figure')].map((el) => {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    const lineas = ['marco-base', 'marco-vuelta'].map((c) => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('class', c); p.setAttribute('pathLength', '1'); svg.append(p);
      return p;
    });
    el.append(svg);
    return { el, foto: el.querySelector<HTMLElement>('.foto')!, titulo: el.querySelector<HTMLElement>('figcaption')!, lineas };
  });

  const enmarcar = () => {
    // El título ocupa lo que mide su texto, también cuando baja a un segundo renglón.
    figuras.forEach((f) => { f.titulo.style.width = ''; });
    const anchos = figuras.map((f) => {
      const c = getComputedStyle(f.titulo);
      return Math.max(...[...f.titulo.children].map(anchoTexto)) + parseFloat(c.paddingLeft) + parseFloat(c.paddingRight);
    });
    figuras.forEach((f, i) => { f.titulo.style.width = `${Math.ceil(anchos[i]) + 1}px`; });
    const medidas = figuras.map((f) => [f.el.offsetWidth, f.el.offsetHeight, f.titulo.offsetWidth, f.titulo.offsetHeight] as const);
    figuras.forEach((f, i) => {
      const [w, h, mw, mh] = medidas[i];
      if (!w) return;
      const d = marco(w, h, mw, mh, 0);
      f.lineas.forEach((l) => l.setAttribute('d', d));
      f.foto.style.clipPath = `path('${marco(w, h, mw, mh, AIRE)}')`;
    });
  };
  const ojo = new ResizeObserver(enmarcar);
  figuras.forEach((f) => ojo.observe(f.el));
  void document.fonts.ready.then(enmarcar);
  document.fonts.addEventListener('loadingdone', enmarcar);

  // En la franja del centro la foto se enciende.
  const centro = new IntersectionObserver((e) => e.forEach((x) => x.target.classList.toggle('viva', x.isIntersecting)), { rootMargin: '-12% -30% -12% -38%' });
  figuras.forEach((f) => centro.observe(f.el));

  gsap.matchMedia().add('(min-width: 900px) and (hover: hover) and (prefers-reduced-motion: no-preference)', () => {
    seccion.classList.add('fija');
    const largo = () => Math.max(0, tira.offsetWidth - innerWidth);
    const paso = gsap.to(tira, {
      x: () => -largo(), ease: 'none',
      scrollTrigger: { trigger: seccion, start: 'top top', end: () => `+=${largo()}`, pin: '.dias-fijo', scrub: true, invalidateOnRefresh: true },
    });
    return () => { paso.kill(); seccion.classList.remove('fija'); gsap.set(tira, { clearProps: 'transform' }); };
  });
}
