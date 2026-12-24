import '@fontsource-variable/anybody/standard.css';
import '@fontsource-variable/geist';
import './estilos.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { Escena } from './escena';
import { PINTURAS } from './datos';

gsap.registerPlugin(ScrollTrigger);

const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tactil = matchMedia('(hover: none)').matches;
const raiz = document.body;
const lienzo = $<HTMLCanvasElement>('#lienzo');
const portada = $<HTMLElement>('#portada');
const taller = $<HTMLElement>('#taller');
const luces = [...document.querySelectorAll<HTMLElement>('.semaforo i')];

/* ---------- desplazamiento ---------- */
let lenis: Lenis | null = null;
if (!reducido) {
  lenis = new Lenis({ lerp: .11, anchors: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis!.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

/* ---------- escena 3D ---------- */
let escena: Escena | null = null;
try { escena = new Escena(lienzo, { tactil, reducido }); } catch { escena = null; }

const espera = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function arrancar() {
  const inicio = performance.now();
  lenis?.stop();
  let encendidas = 0;
  const encender = (n: number) => { while (encendidas < n) luces[encendidas++].classList.add('on'); };
  try {
    if (!escena) throw new Error('Sin WebGL');
    await Promise.all([
      escena.cargar(import.meta.env.BASE_URL, PINTURAS[0].pintura, (v) => encender(Math.floor(v * 4))),
      document.fonts.load('900 80px "Anybody Variable"').catch(() => undefined),
    ]);
    raiz.classList.add('con-escena');
  } catch (e) {
    console.warn('La escena 3D no está disponible; se muestra la foto.', e);
    escena = null;
    raiz.classList.add('sin-escena');
  }
  // Como en una salida: cinco luces, una pausa y se apagan.
  if (!reducido) {
    for (let i = encendidas; i < 5; i++) { encender(i + 1); await espera(130); }
    await espera(Math.max(260, 1100 - (performance.now() - inicio)));
  }
  if (escena) { escena.cascoPuesto(); montarEscena(escena); }
  luces.forEach((l) => l.classList.remove('on'));
  raiz.classList.remove('cargando');
  lenis?.start();
  ScrollTrigger.refresh();
  setTimeout(() => $('#salida').remove(), 700);
  if (escena) setTimeout(() => { if (!boton.matches('[aria-pressed="true"]')) escena!.ponerCasco(false, 1.9); }, reducido ? 0 : 650);
}

const boton = $<HTMLButtonElement>('#casco');

function montarEscena(e: Escena) {
  const visible = { portada: true, taller: false };
  const decidir = () => {
    // El taller manda en cuanto ocupa la pantalla.
    const m = visible.taller ? 'taller' : visible.portada ? 'portada' : 'nada';
    e.ponerModo(m);
    lienzo.classList.toggle('oculto', m === 'nada');
  };
  ScrollTrigger.create({ trigger: portada, start: 'top bottom', end: 'bottom top', onToggle: (s) => { visible.portada = s.isActive; decidir(); } });
  ScrollTrigger.create({ trigger: taller, start: 'top bottom', end: 'bottom top', onToggle: (s) => { visible.taller = s.isActive; decidir(); } });
  document.querySelectorAll<HTMLElement>('.paso').forEach((paso) => {
    const i = Number(paso.dataset.paso);
    ScrollTrigger.create({
      trigger: paso, start: 'top 55%', end: 'bottom 55%',
      onToggle: (s) => {
        paso.classList.toggle('activo', s.isActive);
        if (!s.isActive) return;
        e.pintar(PINTURAS[i].pintura); e.girar(PINTURAS[i].giro);
        taller.style.setProperty('--acento', PINTURAS[i].pintura.s);
      },
    });
  });
  decidir();

  portada.addEventListener('pointermove', (ev) => e.mover(ev.clientX, ev.clientY));
  portada.addEventListener('pointerleave', () => e.salir());
  portada.addEventListener('pointercancel', () => e.salir());

  boton.addEventListener('click', () => {
    const puesto = boton.getAttribute('aria-pressed') !== 'true';
    boton.setAttribute('aria-pressed', String(puesto));
    boton.textContent = puesto ? 'Quitarme el casco' : 'Ponerme el casco';
    e.ponerCasco(puesto);
  });

  let previo: number | null = null;
  taller.addEventListener('pointerdown', (ev) => { if (!(ev.target as Element).closest('a, button')) { previo = ev.clientX; taller.classList.add('girando'); } });
  addEventListener('pointermove', (ev) => { if (previo === null) return; e.arrastrar(ev.clientX - previo); previo = ev.clientX; });
  const fin = () => { previo = null; e.soltar(); taller.classList.remove('girando'); };
  addEventListener('pointerup', fin); addEventListener('pointercancel', fin);

  addEventListener('resize', () => e.medir());
  gsap.ticker.add((_t, dt) => { if (!document.hidden) e.cuadro(dt / 1000); });
  if (import.meta.env.DEV) Object.assign(window, { escena: e });
}

/* ---------- barra ---------- */
const barra = $<HTMLElement>('#barra');
// Las secciones claras tienen bordes inclinados: cada enlace mira qué hay justo debajo de él.
const enlacesBarra = [...document.querySelectorAll<HTMLElement>('.barra a')];
const claros = [
  { el: $<HTMLElement>('#manifiesto'), arriba: (x: number) => 1 - x, abajo: () => 0 },
  { el: $<HTMLElement>('#calendario'), arriba: (x: number) => x, abajo: (x: number) => 1 - x },
  { el: $<HTMLElement>('.en-pista'), arriba: () => 0, abajo: () => 0 },
  { el: $<HTMLElement>('#contacto'), arriba: (x: number) => 1 - x, abajo: () => 0 },
];
const revisarBarra = () => {
  const corte = Math.min(112, Math.max(32, innerWidth * .07));
  const cajas = claros.map((c) => ({ ...c, r: c.el.getBoundingClientRect() }));
  for (const a of enlacesBarra) {
    const q = a.getBoundingClientRect();
    const x = q.left + q.width / 2, y = q.top + q.height / 2;
    a.classList.toggle('sobre-claro', cajas.some(({ r, arriba, abajo }) => {
      const u = (x - r.left) / r.width;
      return u >= 0 && u <= 1 && y > r.top + arriba(u) * corte && y < r.bottom - abajo(u) * corte;
    }));
  }
};
// Se esconde al bajar para no tapar el texto y vuelve al subir.
let yPrevia = scrollY;
addEventListener('scroll', () => {
  const y = scrollY;
  if (Math.abs(y - yPrevia) > 6) { barra.classList.toggle('escondida', y > yPrevia && y > innerHeight * .4); yPrevia = y; }
  revisarBarra();
}, { passive: true });
addEventListener('resize', revisarBarra);

/* ---------- la frase se enciende al leer ---------- */
const frase = $<HTMLElement>('#frase');
if (!reducido) {
  const texto = frase.textContent!.trim();
  frase.setAttribute('aria-label', texto);
  frase.innerHTML = texto.split(/\s+/).map((p) => `<span aria-hidden="true">${p}</span>`).join(' ');
  gsap.fromTo(frase.children, { opacity: .16 }, { opacity: 1, stagger: .5, ease: 'none', scrollTrigger: { trigger: frase, start: 'top 78%', end: 'bottom 48%', scrub: true } });
}

/* ---------- galería horizontal ---------- */
const galeria = $<HTMLElement>('#dias'), tira = $<HTMLElement>('#fotos');
gsap.matchMedia().add('(min-width: 900px) and (hover: hover) and (prefers-reduced-motion: no-preference)', () => {
  const largo = () => Math.max(0, tira.scrollWidth - innerWidth);
  galeria.classList.add('fija');
  const t = gsap.to(tira, {
    x: () => -largo(), ease: 'none',
    scrollTrigger: { trigger: galeria, start: 'top top', end: () => `+=${largo()}`, pin: '.dias-fijo', scrub: true, invalidateOnRefresh: true },
  });
  return () => { t.kill(); galeria.classList.remove('fija'); gsap.set(tira, { clearProps: 'transform' }); };
});

void arrancar();
revisarBarra();
