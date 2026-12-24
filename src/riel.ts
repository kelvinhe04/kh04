import { esClaro, tramosClaros } from './claros';

/* Barra de scroll: el casco baja por la pista y gira con la página. Se puede arrastrar,
   o hacer clic en cualquier punto. El teclado y la rueda siguen usando el scroll del navegador. */
const GIROS = 24;
const VUELTAS = 3;
const PARADAS: [string, string][] = [
  ['#portada', 'Inicio'], ['#manifiesto', 'Sobre mí'], ['#dias', 'Días de carrera'], ['#taller', 'Proyectos'],
  ['#calendario', 'Pasantías'], ['.mitades', 'En pista'], ['#palmares', 'Palmarés'], ['#contacto', 'Contacto'],
];

export function iniciarRiel(ir: (y: number, inmediato: boolean) => void) {
  const crear = (clase: string, en: HTMLElement) => { const e = document.createElement('div'); e.className = clase; en.append(e); return e; };
  const riel = crear('riel', document.body);
  riel.setAttribute('aria-hidden', 'true');
  const linea = crear('riel-linea', riel), hecho = crear('riel-hecho', riel);
  const paradas = PARADAS.map(([s, nombre]) => ({ el: document.querySelector<HTMLElement>(s)!, nombre, marca: crear('riel-marca', riel), y: 0 }));
  const casco = crear('riel-casco', riel), nombre = crear('riel-nombre', riel);
  document.documentElement.classList.add('con-riel');

  let alto = 1, maximo = 1, arriba = 0, agarre: number | null = null;

  const pintar = () => {
    const p = Math.min(1, Math.max(0, scrollY / maximo)), y = p * alto;
    casco.style.transform = `translate(-50%, -50%) translateY(${y}px)`;
    casco.style.backgroundPositionX = `${((Math.round(p * GIROS * VUELTAS) % GIROS) / (GIROS - 1)) * 100}%`;
    hecho.style.clipPath = `inset(0 0 ${alto - y}px)`;

    // La pista cambia de color justo donde cambia el fondo.
    const x = riel.offsetLeft + riel.offsetWidth / 2, tramos = tramosClaros(x).sort((a, b) => a[0] - b[0]);
    const degradado = (oscuro: string, claro: string) => {
      const pasos: string[] = [];
      let desde = 0;
      for (const [a, b] of tramos) {
        const i = Math.min(alto, Math.max(0, a - arriba)), f = Math.min(alto, Math.max(0, b - arriba));
        if (f <= i) continue;
        pasos.push(`${oscuro} ${desde}px ${i}px`, `${claro} ${i}px ${f}px`);
        desde = f;
      }
      pasos.push(`${oscuro} ${desde}px ${alto}px`);
      return `linear-gradient(${pasos.join(',')})`;
    };
    linea.style.background = degradado('rgb(124 138 160 / .5)', 'rgb(4 20 28 / .32)');
    hecho.style.background = degradado('#00c6ff', '#04141c');
    for (const q of paradas) {
      q.marca.classList.toggle('clara', esClaro(tramos, arriba + q.y));
      q.marca.classList.toggle('pasada', q.y <= y + 1);
    }
  };

  const medir = () => {
    maximo = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    alto = riel.clientHeight; arriba = riel.offsetTop;
    for (const q of paradas) {
      q.y = Math.min(1, (q.el.getBoundingClientRect().top + scrollY) / maximo) * alto;
      q.marca.style.top = `${q.y}px`;
    }
    pintar();
  };

  /** Escribe el nombre de la sección que corresponde a una altura de la pista. */
  const nombrar = (y: number) => {
    let actual = paradas[0];
    for (const q of paradas) if (q.y <= y + 6) actual = q;
    nombre.textContent = actual.nombre;
    nombre.style.top = `${Math.min(alto, Math.max(0, y))}px`;
  };

  riel.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const y = e.clientY - arriba, centro = (scrollY / maximo) * alto;
    const sobreCasco = Math.abs(y - centro) < casco.offsetHeight / 2 + 4;
    agarre = sobreCasco ? y - centro : 0;
    if (!sobreCasco) ir((y / alto) * maximo, false);
    riel.setPointerCapture(e.pointerId);
    riel.classList.add('agarrado');
  });
  riel.addEventListener('pointermove', (e) => {
    const y = e.clientY - arriba;
    if (agarre !== null && e.buttons) ir(Math.min(1, Math.max(0, (y - agarre) / alto)) * maximo, true);
    nombrar(agarre === null ? y : y - agarre);
  });
  const soltar = () => { agarre = null; riel.classList.remove('agarrado'); };
  riel.addEventListener('pointerup', soltar);
  riel.addEventListener('pointercancel', soltar);
  // Con la rueda encima de la pista, la página también baja.
  addEventListener('scroll', pintar, { passive: true });
  addEventListener('resize', medir);
  medir();
  return { medir };
}
