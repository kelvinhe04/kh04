import type { Pintura } from './escena';

/* Pinturas del casco: la primera es la de Kelvin; las demás, una por proyecto. */
export const PINTURAS: { pintura: Pintura; giro: number }[] = [
  { pintura: { s: '#00c6ff', k: '#0a0d13', w: '#eaf0f7' }, giro: -.62 },
  { pintura: { s: '#48d57a', k: '#0b1a14', w: '#eef5e9' }, giro: .85 },
  { pintura: { s: '#dcef4b', k: '#164531', w: '#f8f5ea' }, giro: -1.35 },
  { pintura: { s: '#f0952e', k: '#0d2117', w: '#f0dcb8' }, giro: 2.75 },
  { pintura: { s: '#f4513d', k: '#1a1c3c', w: '#4bb4ea' }, giro: .5 },
  { pintura: { s: '#f6f6f0', k: '#0a0a0a', w: '#c9c9c1' }, giro: -.95 },
  { pintura: { s: '#2ad4ee', k: '#121a45', w: '#7f97ff' }, giro: -2.5 },
];
