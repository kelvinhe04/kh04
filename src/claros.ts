/* Las secciones claras tienen bordes inclinados. Aquí se calcula, para una x de la pantalla,
   entre qué alturas hay fondo claro, y así la barra, el cursor y el scroll eligen su color. */
type Borde = (u: number) => number;
const nada: Borde = () => 0, sube: Borde = (u) => 1 - u, baja: Borde = (u) => u;

const secciones = ([
  ['#manifiesto', sube, nada],
  ['#calendario', baja, sube],
  ['.en-pista', nada, nada],
  ['#contacto', sube, nada],
] as [string, Borde, Borde][]).map(([s, arriba, abajo]) => ({ el: document.querySelector<HTMLElement>(s)!, arriba, abajo }));

export function tramosClaros(x: number): [number, number][] {
  const corte = Math.min(112, Math.max(32, innerWidth * .07));
  const tramos: [number, number][] = [];
  for (const { el, arriba, abajo } of secciones) {
    const r = el.getBoundingClientRect(), u = (x - r.left) / r.width;
    if (u >= 0 && u <= 1) tramos.push([r.top + arriba(u) * corte, r.bottom - abajo(u) * corte]);
  }
  return tramos;
}

export const esClaro = (tramos: [number, number][], y: number) => tramos.some(([a, b]) => y > a && y < b);
