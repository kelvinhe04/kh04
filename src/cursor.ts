import gsap from 'gsap';

/* Cursor: un punto exacto y, a su alrededor, una curva de nivel viva.
   Sobre un enlace, la curva se estira hasta tomar el corte inclinado de los botones. */
const N = 72;
const RADIO = 19;
const NS = 'http://www.w3.org/2000/svg';

export function iniciarCursor(reducido: boolean) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(forced-colors: active)').matches) return;

  const raiz = document.documentElement;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'cursor'); svg.setAttribute('aria-hidden', 'true');
  const pieza = (tipo: string, clase: string) => { const e = document.createElementNS(NS, tipo); e.setAttribute('class', clase); svg.append(e); return e; };
  const eco = pieza('path', 'cursor-eco'), anillo = pieza('path', 'cursor-anillo'), flechas = pieza('path', 'cursor-flechas'), punto = pieza('circle', 'cursor-punto');
  punto.setAttribute('r', '4');
  document.body.append(svg);

  const taller = document.querySelector<HTMLElement>('#taller')!;
  let x = 0, y = 0, ax = 0, ay = 0, visible = false, apretado = false, t = 0;
  let enlace: Element | null = null, girable = false;
  // Todo lo que se anima persigue su meta.
  const v = { radio: RADIO, forma: 0, flecha: 0, cx: 0, cy: 0, w: 60, h: 30 };

  /** Decide el color y la forma según lo que hay justo debajo. */
  const mirar = (el: Element | null) => {
    const nuevo = el?.closest('a, button') ?? null;
    if (nuevo && nuevo !== enlace && v.forma < .05) { v.cx = ax; v.cy = ay; v.w = v.h = RADIO * 2; }
    enlace = nuevo;
    const enTaller = !!el?.closest('.taller');
    girable = enTaller && !enlace && x > innerWidth * .42;
    const riel = el?.closest('.riel');
    svg.dataset.tono = el?.closest('.panel-blanco, .en-pista, .contacto, .salida') ? 'claro' : enTaller ? 'taller' : 'oscuro';
    svg.classList.toggle('en-boton', !!enlace?.classList.contains('boton'));
    svg.classList.toggle('en-riel', !!riel);
  };

  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') { visible = false; raiz.classList.remove('cursor-propio'); return; }
    x = e.clientX; y = e.clientY;
    if (!visible) { visible = true; ax = x; ay = y; raiz.classList.add('cursor-propio'); }
    mirar(e.target as Element);
  }, { passive: true });
  // Al bajar la página cambia lo que hay debajo aunque el mouse no se mueva.
  addEventListener('scroll', () => { if (visible) mirar(document.elementFromPoint(x, y)); }, { passive: true });
  addEventListener('pointerdown', () => { apretado = true; });
  addEventListener('pointerup', () => { apretado = false; });
  addEventListener('pointercancel', () => { apretado = false; });
  raiz.addEventListener('pointerleave', () => { visible = false; });

  /** La caja del enlace; si ocupa dos renglones, la del renglón que toca el cursor. */
  const cajaDe = (el: Element) => {
    const rs = [...el.getClientRects()];
    return rs.find((r) => x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) ?? rs[0] ?? el.getBoundingClientRect();
  };

  const trazar = (margen: number, fase: number, vx: number, vy: number) => {
    const vel = Math.hypot(vx, vy), estira = Math.min(.42, vel * .011), c = vel > .01 ? vx / vel : 1, s = vel > .01 ? vy / vel : 0;
    const r = v.radio + margen, w = v.w / 2 + margen, h = v.h / 2 + margen, corte = h * 2 * .117;
    const esquinas = [[-w + corte, -h], [w + corte, -h], [w - corte, h], [-w - corte, h]];
    let d = '';
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 - Math.PI * .75;
      const k = r * (1 + .13 * Math.sin(2 * a + t * .9 + fase) + .08 * Math.sin(3 * a - t * 1.4 + fase * 2) + .035 * Math.sin(5 * a + t * 1.1));
      const px = Math.cos(a) * k, py = Math.sin(a) * k;
      const largo = (px * c + py * s) * (1 + estira), ancho = (-px * s + py * c) * (1 - estira * .6);
      const bx = ax + largo * c - ancho * s, by = ay + largo * s + ancho * c;
      const lado = Math.floor(i / (N / 4)), u = (i % (N / 4)) / (N / 4), p = esquinas[lado], q = esquinas[(lado + 1) % 4];
      const ex = v.cx + p[0] + (q[0] - p[0]) * u, ey = v.cy + p[1] + (q[1] - p[1]) * u;
      d += `${i ? 'L' : 'M'}${(bx + (ex - bx) * v.forma).toFixed(1)} ${(by + (ey - by) * v.forma).toFixed(1)}`;
    }
    return d + 'Z';
  };

  gsap.ticker.add((_t, ms) => {
    svg.classList.toggle('visible', visible);
    if (!visible || document.hidden) return;
    const dt = Math.min(ms / 1000, .05);
    const hacia = (a: number, b: number, k: number) => (reducido ? b : a + (b - a) * (1 - Math.exp(-dt * k)));
    if (!reducido) t += dt;
    if (enlace && !enlace.isConnected) enlace = null;

    const px = ax, py = ay;
    ax = hacia(ax, x, 17); ay = hacia(ay, y, 17);
    v.radio = hacia(v.radio, (girable ? 28 : RADIO) * (apretado ? .68 : 1), 14);
    v.flecha = hacia(v.flecha, girable ? 1 : 0, 12);
    v.forma = hacia(v.forma, enlace ? 1 : 0, 13);
    if (enlace) {
      const r = cajaDe(enlace), aire = apretado ? 3 : 7;
      v.cx = hacia(v.cx, r.left + r.width / 2, 18); v.cy = hacia(v.cy, r.top + r.height / 2, 18);
      v.w = hacia(v.w, r.width + aire * 2, 18); v.h = hacia(v.h, r.height + aire * 2, 18);
    }
    const f = dt * 60 || 1, vx = (ax - px) / f, vy = (ay - py) / f;
    anillo.setAttribute('d', trazar(0, 0, vx, vy));
    eco.setAttribute('d', trazar(7 * (1 - v.forma), .9, vx, vy));
    punto.setAttribute('cx', String(x)); punto.setAttribute('cy', String(y));
    const g = v.radio + 9 + (apretado ? 9 : 0);
    flechas.setAttribute('d', `M${ax - g} ${ay - 6}l-6 6l6 6M${ax + g} ${ay - 6}l6 6l-6 6`);
    flechas.setAttribute('opacity', v.flecha.toFixed(2));
    eco.setAttribute('opacity', (.45 * (1 - v.forma) * (1 - v.flecha)).toFixed(2));
    if (svg.dataset.tono === 'taller') svg.style.setProperty('--acento', taller.style.getPropertyValue('--acento') || '#00c6ff');
  });
}
