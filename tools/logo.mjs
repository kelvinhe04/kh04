// Escribe el logo de src/logo.ts en el icono y en la barra de la página.
import { readFileSync, writeFileSync } from 'node:fs';
import { anchoTotal, logo } from '../src/logo.ts';

// En el icono va más angosto, para que las letras salgan altas y se lean en la pestaña.
const LADO = 64, AIRE = 5, ANGOSTO = .78;
// El centro del logo cae en el centro del cuadro: el mismo espacio a la izquierda de la K y a la derecha de la H.
const icono = logo((LADO - AIRE * 2) / anchoTotal(ANGOSTO), LADO / 2, LADO / 2, ANGOSTO);
writeFileSync(new URL('../public/icono.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LADO} ${LADO}"><rect width="${LADO}" height="${LADO}" rx="14" fill="#080b11"/><path fill="#00c6ff" d="${icono}"/></svg>\n`);

const ruta = new URL('../index.html', import.meta.url), html = readFileSync(ruta, 'utf8');
const marca = /(<a class="marca"[^>]*>).*?(<\/a>)/s;
if (!marca.test(html)) throw new Error('No encuentro la marca en index.html');
const w = Math.ceil(anchoTotal());
writeFileSync(ruta, html.replace(marca, `$1<svg viewBox="0 0 ${w} 100" width="60" height="25" aria-hidden="true"><path d="${logo(1, w / 2, 50)}" /></svg>$2`));
