# kh04

Página personal de Kelvin He: https://kelvinhe04.github.io/kh04/

La malla del casco se dibuja sobre la foto de arriba hacia abajo, y unos trazos que cruzan la cara (solos o con el cursor) descubren el casco en 3D. Más abajo, el casco cambia de pintura con cada proyecto.

Hecha con Vite, TypeScript, Three.js, GSAP y Lenis.

## Uso

```
npm install
npm run dev      # servidor local
npm run build    # revisa tipos y compila en dist/
npm run deploy   # publica dist/ en la rama gh-pages
```

## Dónde cambiar cada cosa

- Textos y secciones: `index.html`
- Colores del casco por proyecto: `src/datos.ts`
- Efecto, líneas del fondo y casco 3D: `src/escena.ts`
- Entrada con el logo: `src/entrada.ts`
- Dibujo del logo KH: `src/logo.ts`, y después `npm run logo` para rehacer el icono y la marca de la barra
- Cursor: `src/cursor.ts`
- Barra de scroll: `src/riel.ts`
- Estilos: `src/estilos.css`

## Licencia del casco

`public/modelos/casco.glb`, `public/modelos/casco-malla.glb`, `public/fotos/casco-lado.webp`, `public/fotos/casco-atras.webp` y `public/fotos/casco-giros.webp` son obra derivada de
[F1 Helmet Austrian GP 2018](https://sketchfab.com/3d-models/f1-helmet-austrian-gp-2018-4c655f55a60a4600a21a90f47edae638)
de VTX. Se cambiaron los colores, se quitaron los patrocinadores y se añadieron el nombre y el número.
Se comparten con la misma licencia, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.es): con crédito y sin uso comercial.
