/* Logo KH: ancho, inclinado y de esquinas suaves, como el nombre de la portada.
   Todo sale de estas medidas: la entrada, la marca de la barra y el icono (npm run logo). */
type Punto = [x: number, y: number, radio?: number];

export const ANCHO = 216;
export const ALTO = 100;
const SESGO = Math.tan((13 * Math.PI) / 180);
/** Ancho real, contando lo que sobresale por la inclinación. */
export const anchoTotal = (angosto = 1) => ANCHO * angosto + ALTO * SESGO;

export const PIEZAS: Punto[][] = [
  // Poste de la K
  [[0, 0, 4], [28, 0, 4], [28, 100, 4], [0, 100, 4]],
  // Brazo y pierna de la K
  [[34, 40, 5], [80, 0, 5], [114, 0, 3], [114, 10, 3], [67, 50, 4], [114, 90, 3], [114, 100, 3], [80, 100, 5], [34, 60, 5]],
  // H
  [[120, 0, 4], [148, 0, 4], [148, 38, 6], [188, 38, 6], [188, 0, 4], [216, 0, 4], [216, 100, 4], [188, 100, 4], [188, 62, 6], [148, 62, 6], [148, 100, 4], [120, 100, 4]],
];

/** Recorrido de la mano al escribirlo: [pieza, grosor, puntos]. El travesaño va al final porque por ahí se entra. */
export const ESCRITURA: [pieza: number, grosor: number, puntos: Punto[]][] = [
  [0, 46, [[14, -8], [14, 108]]],
  [1, 48, [[126, -20], [44.7, 50], [126, 120]]],
  [2, 29, [[134, -8], [134, 108]]],
  [2, 29, [[202, -8], [202, 108]]],
  [2, 44, [[147, 50], [189, 50]]],
];
/** Centro del travesaño de la H y la mitad de lo que abarca, medidos desde el centro del logo. */
export const PUERTA = { x: 168 - ANCHO / 2, ancho: 44, alto: 12 };

type Mapa = (x: number, y: number) => [number, number];
/** Coloca el logo inclinado, con su centro en (cx, cy). `angosto` lo aprieta a lo ancho sin cambiar la inclinación. */
export const mapa = (escala: number, cx: number, cy: number, angosto = 1): Mapa =>
  (x, y) => [cx + ((x - ANCHO / 2) * angosto - (y - ALTO / 2) * SESGO) * escala, cy + (y - ALTO / 2) * escala];

const n = (v: number) => String(Math.round(v * 100) / 100);

export function contorno(puntos: Punto[], m: Mapa) {
  let d = '';
  puntos.forEach(([x, y, radio = 0], i) => {
    const antes = puntos[(i + puntos.length - 1) % puntos.length], despues = puntos[(i + 1) % puntos.length];
    const hacia = ([a, b]: Punto) => { const l = Math.hypot(a - x, b - y), k = Math.min(radio, l / 2) / l; return m(x + (a - x) * k, y + (b - y) * k); };
    const e = hacia(antes), s = hacia(despues), p = m(x, y);
    d += `${i ? 'L' : 'M'}${n(e[0])} ${n(e[1])}Q${n(p[0])} ${n(p[1])} ${n(s[0])} ${n(s[1])}`;
  });
  return `${d}Z`;
}

export const linea = (puntos: Punto[], m: Mapa) => puntos.map(([x, y], i) => { const p = m(x, y); return `${i ? 'L' : 'M'}${n(p[0])} ${n(p[1])}`; }).join('');

export const logo = (escala: number, cx: number, cy: number, angosto = 1) => { const m = mapa(escala, cx, cy, angosto); return PIEZAS.map((p) => contorno(p, m)).join(''); };
