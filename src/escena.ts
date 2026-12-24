import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import gsap from 'gsap';

export type Pintura = { s: string; k: string; w: string };
export type Modo = 'portada' | 'taller' | 'nada';

const FONDO = '#080b11';
const CELESTE = '#00c6ff';

/* Medidas del retrato, en píxeles de la foto original. */
const FOTO = { ancho: 1122, alto: 1402, cabezaX: 562, cabezaY: 512, altoCasco: 700 };
/* Alto del casco en unidades del modelo y margen del cuadro donde se dibuja. */
const ALTO_CASCO = 1.12;
const MARGEN = 1.62;
const FOV = 22;

const RUIDO = /* glsl */ `
  float azar(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float suave(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
    return mix(mix(azar(i), azar(i+vec2(1,0)), f.x), mix(azar(i+vec2(0,1)), azar(i+vec2(1,1)), f.x), f.y);
  }
  float terreno(vec2 p){ return suave(p)*.62 + suave(p*2.03+7.1)*.27 + suave(p*4.1+3.7)*.11; }
`;

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

const FRAG_RASTRO = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tPrevio;
  uniform vec2 uRes, uA, uB, uPaso;
  uniform float uRadio, uFuerza, uDecae;
  float segmento(vec2 p, vec2 a, vec2 b){
    vec2 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/max(dot(ba,ba), 1e-4), 0., 1.); return length(pa-ba*h);
  }
  void main(){
    float c = texture2D(tPrevio, vUv).r;
    float v = (texture2D(tPrevio, vUv+vec2(uPaso.x,0)).r + texture2D(tPrevio, vUv-vec2(uPaso.x,0)).r
             + texture2D(tPrevio, vUv+vec2(0,uPaso.y)).r + texture2D(tPrevio, vUv-vec2(0,uPaso.y)).r)*.25;
    float h = mix(c, v, .3)*uDecae;
    vec2 p = vec2(vUv.x, 1.-vUv.y)*uRes;
    float d = segmento(p, uA, uB)/uRadio;
    h = max(h, exp(-d*d*1.5)*uFuerza);
    gl_FragColor = vec4(h, 0., 0., 1.);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tFoto, tCasco, tRastro;
  uniform vec2 uRes, uPar, uCabeza;
  uniform vec4 uFoto, uCuadro;
  uniform vec3 uFondo, uTinta;
  uniform float uT, uTaller, uForzar, uRadio, uEscala;
  ${RUIDO}
  float curvas(float h, float n, float grosor){
    float v = h*n; float f = abs(fract(v-.5)-.5); return 1.-smoothstep(0., fwidth(v)*grosor, f);
  }
  /* Tone mapping neutro de Khronos: conserva el celeste sin lavarlo. */
  vec3 neutro(vec3 c){
    float x = min(c.r, min(c.g, c.b)); float o = x < .08 ? x-6.25*x*x : .04; c -= o;
    float p = max(c.r, max(c.g, c.b)); if (p < .76) return c;
    float d = .24; float n = 1.-d*d/(p+d-.76); c *= n/p; float g = 1.-1./(.15*(p-n)+1.); return mix(c, vec3(n), g);
  }
  vec3 aSrgb(vec3 c){ c = clamp(c, 0., 1.); return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-.055, step(.0031308, c)); }
  void main(){
    vec2 p = vec2(vUv.x, 1.-vUv.y)*uRes;
    vec2 q = p/uEscala;
    float rastro = texture2D(tRastro, vUv).r*(1.-uTaller);
    float base = terreno(q*2.1+vec2(uT*.018, -uT*.012));
    vec3 col = uFondo, persona = vec3(0.); float cuerpo = 0.;
    float lejos = length((p-uCabeza)*vec2(1., .82))/uRadio;

    if (uTaller < .5) {
      vec2 f = (p-uFoto.xy)/uFoto.zw-uPar*.011;
      vec4 foto = f.x > 0. && f.x < 1. && f.y > 0. && f.y < 1. ? texture2D(tFoto, vec2(f.x, 1.-f.y)) : vec4(0.);
      persona = foto.rgb; cuerpo = foto.a;
      col += vec3(.004, .036, .066)*exp(-lejos*lejos*.42);
    }

    /* El cursor levanta el terreno: las curvas de nivel se aprietan a su alrededor. */
    float altura = base + rastro*.85;
    float fina = curvas(altura, 13., 1.25), gruesa = curvas(altura, 13./5., 1.9);
    float tinta = (fina*.55+gruesa*.75)*mix(.2+rastro*.75, .3, uTaller);
    col += uTinta*tinta;

    /* Máscara del casco */
    float d = length(p-uCabeza)/uRadio;
    float forzado = pow(uForzar, 1.5)*5.5-d+(base-.5)*.9;
    float m = max(rastro+(base-.5)*.42, uForzar > .001 ? smoothstep(-.25, .85, forzado) : 0.);
    float aa = fwidth(m)+1e-5;
    float dentro = mix(smoothstep(.41-aa, .41+aa, m), 1., uTaller);
    float filo = 1.-smoothstep(aa*.9, aa*2.1, abs(m-.41));
    float eco = (1.-smoothstep(0., aa*1.3, abs(m-.335)))*.5+(1.-smoothstep(0., aa*1.3, abs(m-.27)))*.28;
    filo *= 1.-uTaller; eco *= 1.-uTaller;

    vec2 c = (p-uCuadro.xy)/uCuadro.zw; vec4 casco = vec4(0.);
    if (c.x > 0. && c.x < 1. && c.y > 0. && c.y < 1.) casco = texture2D(tCasco, vec2(c.x, 1.-c.y));
    vec3 solido = casco.a > .001 ? neutro(casco.rgb/casco.a) : vec3(0.);

    col = mix(col, col*.6, dentro*(1.-uTaller));
    col = mix(col, persona, cuerpo);
    col = mix(col, solido, casco.a*dentro);
    col = mix(col, uTinta, clamp(filo+eco, 0., 1.)*.95);
    gl_FragColor = vec4(aSrgb(col)+(azar(p+uT)-.5)/255., 1.);
  }
`;

export class Escena {
  readonly renderer: THREE.WebGLRenderer;
  private escena3d = new THREE.Scene();
  private camara = new THREE.PerspectiveCamera(FOV, 1, 1.5, 12);
  private casco = new THREE.Group();
  private plano = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private rtCasco: THREE.WebGLRenderTarget;
  private rastros: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private mRastro: THREE.ShaderMaterial;
  private mFinal: THREE.ShaderMaterial;
  private pintura = {
    uDe: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
    uA: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
    uAvance: { value: 1 },
  };
  private modo: Modo = 'nada';
  private ancho = 1;
  private alto = 1;
  private lado = 1;
  private cabeza = new THREE.Vector2();
  private puntero = { x: 0, y: 0, ax: 0, ay: 0, dentro: false, ultimo: -1e9, nx: 0, ny: 0 };
  private energia = 0;
  private giro = { yaw: 0, pitch: 0, roll: 0, meta: 0, arrastre: 0, inercia: 0, pitchMeta: 0 };
  private arrastrando = false;
  private tiempo = 0;
  private tinta = new THREE.Color(CELESTE);
  private listo = false;
  private forzar = { v: 0 };

  constructor(private lienzo: HTMLCanvasElement, private op: { tactil: boolean; reducido: boolean }) {
    this.renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    const half = { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
    this.rtCasco = new THREE.WebGLRenderTarget(16, 16, { ...half, samples: 4 });
    const rt = () => new THREE.WebGLRenderTarget(16, 16, { ...half, depthBuffer: false });
    this.rastros = [rt(), rt()];
    this.mRastro = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG_RASTRO, depthTest: false, depthWrite: false,
      uniforms: {
        tPrevio: { value: null }, uRes: { value: new THREE.Vector2() }, uPaso: { value: new THREE.Vector2() },
        uA: { value: new THREE.Vector2() }, uB: { value: new THREE.Vector2() },
        uRadio: { value: 100 }, uFuerza: { value: 0 }, uDecae: { value: 1 },
      },
    });
    this.mFinal = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        tFoto: { value: null }, tCasco: { value: this.rtCasco.texture }, tRastro: { value: null },
        uRes: { value: new THREE.Vector2() }, uPar: { value: new THREE.Vector2() }, uCabeza: { value: this.cabeza },
        uFoto: { value: new THREE.Vector4() }, uCuadro: { value: new THREE.Vector4() },
        uFondo: { value: new THREE.Color(FONDO) }, uTinta: { value: this.tinta },
        uT: { value: 0 }, uTaller: { value: 0 }, uForzar: { value: 0 }, uRadio: { value: 1 }, uEscala: { value: 1 },
      },
    });
    this.plano.frustumCulled = false;
    this.camara.position.set(0, 0, (ALTO_CASCO * MARGEN) / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    this.escena3d.add(this.casco);
    this.luces();
  }

  /** Estudio de luces: la principal llega desde la izquierda, como en el retrato. */
  private luces() {
    const s = new THREE.Scene();
    const luz = (color: string, fuerza: number, x: number, y: number, z: number, w: number, h: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(fuerza), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    s.background = new THREE.Color('#0b0f16');
    luz('#fff4e6', 11, -5, 3.2, 4, 2.4, 3.6);
    luz('#dfeaff', 6, 0, 6, 1, 5, 1.4);
    luz('#8fdcff', 8, 5.6, 1.5, -1.5, 1, 5);
    luz('#e6efff', 5, -5.5, .5, -3.5, .8, 4);
    luz('#dfe8f5', 1.5, 2.6, .4, 6, 5, 3.4);
    luz('#cfe0f2', 1.25, -1.2, -3.6, 5, 7, 3);
    luz('#5b6c86', 1, 0, -5, 0, 8, 8);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.escena3d.environment = pm.fromScene(s, .025).texture;
    pm.dispose();
    // Luz directa para que la pintura conserve su color aunque el estudio sea oscuro.
    const principal = new THREE.DirectionalLight('#fff6ea', 2.1); principal.position.set(-2.4, 2.6, 5);
    const relleno = new THREE.DirectionalLight('#dcecff', 1.05); relleno.position.set(2.5, -1.4, 5);
    this.escena3d.add(principal, relleno, new THREE.HemisphereLight('#e8f2ff', '#5a6a80', .75));
  }

  private laca(canal: number) {
    const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: canal === 1 ? .34 : .42, metalness: 0, clearcoat: 1, clearcoatRoughness: .035, side: THREE.DoubleSide });
    const local = { value: new THREE.Matrix4() };
    m.userData.local = local;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.pintura, { uLocal: local });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uLocal; varying vec3 vLugar;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLugar = (uLocal*vec4(position, 1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uDe[3], uA[3]; uniform float uAvance; varying vec3 vLugar; float gFilo;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          { float b = vLugar.y*.55+vLugar.z*.83; float f = mix(-1.05, 1.05, uAvance);
            diffuseColor.rgb = mix(uDe[${canal}], uA[${canal}], 1.-smoothstep(f-.02, f, b));
            gFilo = (1.-smoothstep(0., .05, abs(b-f)))*step(.001, uAvance)*step(uAvance, .999); }`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uA[0]*gFilo*2.2;');
    };
    m.customProgramCacheKey = () => `laca-${canal}`;
    return m;
  }

  async cargar(base: string, inicial: Pintura, avance: (v: number) => void) {
    this.fijarPintura(inicial);
    const partes = [0, 0];
    const suma = () => avance(partes[0] * .85 + partes[1] * .15);
    const tex = new THREE.TextureLoader();
    const [gltf, foto] = await Promise.all([
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${base}modelos/casco.glb`, (e) => { partes[0] = Math.min(1, e.loaded / (e.total || 2_660_000)); suma(); }),
      tex.loadAsync(`${base}fotos/piloto.webp`).then((t) => { partes[1] = 1; suma(); return t; }),
    ]);
    foto.colorSpace = THREE.SRGBColorSpace;
    foto.anisotropy = 4;
    this.mFinal.uniforms.tFoto.value = foto;

    const mats: Record<string, THREE.Material> = {
      celeste: this.laca(0), negro: this.laca(1), blanco: this.laca(2),
      visera: new THREE.MeshPhysicalMaterial({ color: '#010203', roughness: .06, metalness: 0, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: .75, side: THREE.DoubleSide }),
      humo: new THREE.MeshPhysicalMaterial({ color: '#0a0f16', roughness: .1, transparent: true, opacity: .42, depthWrite: false }),
      metal: new THREE.MeshStandardMaterial({ color: '#a9b2bd', roughness: .26, metalness: .92, side: THREE.DoubleSide }),
      goma: new THREE.MeshStandardMaterial({ color: '#101318', roughness: .7, side: THREE.DoubleSide }),
      interior: new THREE.MeshStandardMaterial({ color: '#0b0d11', roughness: .95, side: THREE.DoubleSide }),
    };
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = mats[(o.material as THREE.Material).name];
      if (!m) return;
      o.material = m;
      if (m.userData.local) m.userData.local.value.copy(o.matrixWorld);
    });
    this.casco.add(gltf.scene);
    this.listo = true;
    this.medir();
    // Compila y sube todo antes de apagar las luces, para que la entrada no se trabe.
    this.dibujarCasco();
    avance(1);
  }

  private fijarPintura(p: Pintura) {
    const v = [p.s, p.k, p.w];
    v.forEach((c, i) => { this.pintura.uDe.value[i].set(c); this.pintura.uA.value[i].set(c); });
  }

  pintar(p: Pintura) {
    const { uDe, uA, uAvance } = this.pintura;
    const v = [p.s, p.k, p.w];
    if (v.every((c, i) => uA.value[i].equals(new THREE.Color(c)))) return;
    v.forEach((c, i) => { uDe.value[i].copy(uA.value[i]); uA.value[i].set(c); });
    gsap.killTweensOf(uAvance);
    uAvance.value = this.op.reducido ? 1 : 0;
    if (!this.op.reducido) gsap.to(uAvance, { value: 1, duration: 1.1, ease: 'power2.inOut' });
    const t = new THREE.Color(p.s);
    gsap.to(this.tinta, { r: t.r, g: t.g, b: t.b, duration: .9, overwrite: true });
  }

  girar(yaw: number) { this.giro.meta = yaw; }

  /** Muestra u oculta el casco completo (entrada y botón). */
  ponerCasco(si: boolean, duracion = 1.4) {
    gsap.to(this.forzar, { v: si ? 1 : 0, duration: this.op.reducido ? 0 : duracion, ease: si ? 'power2.out' : 'power2.inOut', overwrite: true });
  }
  cascoPuesto() { this.forzar.v = 1; }

  ponerModo(m: Modo) {
    if (m === this.modo) return;
    this.modo = m;
    if (m === 'portada') { this.tinta.set(CELESTE); this.giro.arrastre = 0; }
    this.mFinal.uniforms.uTaller.value = m === 'taller' ? 1 : 0;
    this.medir();
  }

  mover(x: number, y: number) {
    const p = this.puntero;
    if (!p.dentro) { p.ax = x; p.ay = y; }
    p.x = x; p.y = y; p.dentro = true; p.ultimo = this.tiempo;
    p.nx = (x / this.ancho) * 2 - 1; p.ny = (y / this.alto) * 2 - 1;
  }
  salir() { this.puntero.dentro = false; }

  arrastrar(dx: number) { this.arrastrando = true; this.giro.arrastre += dx * .008; this.giro.inercia = dx * .008; }
  soltar() { this.arrastrando = false; }

  medir() {
    const w = this.lienzo.clientWidth || innerWidth, h = this.lienzo.clientHeight || innerHeight;
    this.ancho = w; this.alto = h;
    const dpr = Math.min(devicePixelRatio, this.op.tactil ? 2 : 1.75);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const u = this.mFinal.uniforms, vertical = w < h * .95;
    u.uRes.value.set(w, h);
    u.uEscala.value = Math.max(h, w * .55);

    // Retrato: la cabeza manda; el resto de la foto se acomoda.
    const cx = w * .5, cy = h * (vertical ? .36 : .4);
    // El pecho siempre llega hasta abajo de la pantalla.
    const e = Math.max((h - cy) / (FOTO.alto - FOTO.cabezaY) * 1.04, vertical ? (w * .84) / FOTO.altoCasco : 0);
    this.cabeza.set(cx, cy);
    u.uFoto.value.set(cx - FOTO.cabezaX * e, cy - FOTO.cabezaY * e, FOTO.ancho * e, FOTO.alto * e);
    u.uRadio.value = FOTO.altoCasco * e * .62;

    const taller = this.modo === 'taller';
    this.lado = taller ? (vertical ? Math.min(w * 1.12, h * .6) : Math.min(h * 1.08, w * .64)) : FOTO.altoCasco * e * MARGEN;
    const tx = taller ? w * (vertical ? .5 : .69) : cx, ty = taller ? h * (vertical ? .3 : .5) : cy;
    u.uCuadro.value.set(tx - this.lado / 2, ty - this.lado / 2, this.lado, this.lado);
    const px = Math.round(Math.min(this.lado * dpr, this.op.tactil ? 1100 : 1500));
    if (this.rtCasco.width !== px) this.rtCasco.setSize(px, px);

    const rw = Math.ceil(w / 5), rh = Math.ceil(h / 5);
    if (this.rastros[0].width !== rw || this.rastros[0].height !== rh) this.rastros.forEach((r) => r.setSize(rw, rh));
    this.mRastro.uniforms.uRes.value.set(w, h);
    this.mRastro.uniforms.uPaso.value.set(1.6 / rw, 1.6 / rh);
    this.mRastro.uniforms.uRadio.value = FOTO.altoCasco * e * .45;
  }

  private pasada(m: THREE.ShaderMaterial, destino: THREE.WebGLRenderTarget | null) {
    this.plano.material = m;
    this.renderer.setRenderTarget(destino);
    this.renderer.render(this.plano, this.ortho);
  }

  private dibujarCasco() {
    this.casco.rotation.set(this.giro.pitch, this.giro.yaw, this.giro.roll, 'YXZ');
    this.renderer.setRenderTarget(this.rtCasco);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.escena3d, this.camara);
  }

  cuadro(dtReal: number) {
    if (!this.listo || this.modo === 'nada') return;
    const dt = Math.min(dtReal, .05), g = this.giro, p = this.puntero, u = this.mFinal.uniforms;
    this.tiempo += dt;
    const hacia = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-dt * k));

    if (this.modo === 'portada') {
      // Sin cursor (celular): un recorrido propio muestra el efecto.
      const solo = this.op.tactil && !this.op.reducido && this.tiempo - p.ultimo > 2.2;
      let { x, y } = p, activo = p.dentro && this.forzar.v < .95;
      if (solo) {
        const t = this.tiempo * .75, r = this.lado * .3;
        x = this.cabeza.x + Math.sin(t) * r; y = this.cabeza.y + Math.sin(t * 1.63 + .6) * r * .85;
        activo = Math.sin(this.tiempo * .42) > -.25;
        if (!p.dentro) { p.ax = p.ax || x; p.ay = p.ay || y; }
      }
      const ur = this.mRastro.uniforms;
      ur.uA.value.set(p.ax, p.ay); ur.uB.value.set(x, y);
      ur.uFuerza.value = activo ? 1 : 0; ur.uDecae.value = Math.exp(-dt * 1.15);
      ur.tPrevio.value = this.rastros[0].texture;
      this.pasada(this.mRastro, this.rastros[1]);
      this.rastros.reverse();
      p.ax = x; p.ay = y;
      this.energia = activo ? 1 : this.energia * Math.exp(-dt * 1.15);

      u.uPar.value.x = hacia(u.uPar.value.x, this.op.tactil ? 0 : p.nx, 4);
      u.uPar.value.y = hacia(u.uPar.value.y, this.op.tactil ? 0 : p.ny, 4);
      const mx = u.uPar.value.x, my = u.uPar.value.y;
      g.yaw = mx * .16; g.pitch = .02 + my * .08; g.roll = 0;
      if (this.energia > .3 || this.forzar.v > .001) this.dibujarCasco();
    } else {
      if (!this.arrastrando) { g.arrastre += g.inercia; g.inercia *= Math.exp(-dt * 3.2); }
      const vaiven = this.op.reducido ? 0 : Math.sin(this.tiempo * .5) * .14;
      g.yaw = hacia(g.yaw, g.meta + g.arrastre + vaiven, 3.4);
      g.pitch = hacia(g.pitch, .1, 3); g.roll = hacia(g.roll, 0, 3);
      this.dibujarCasco();
    }

    u.tRastro.value = this.rastros[0].texture;
    u.uForzar.value = this.forzar.v;
    u.uT.value = this.op.reducido ? 0 : this.tiempo;
    this.pasada(this.mFinal, null);
  }
}
