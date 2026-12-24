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

/* Zigzag automático: cruza la pantalla `cruces` veces mientras baja, descansa, y lo repite subiendo.
   Tiempos en segundos; alturas y radio en altos de casco, contados desde el centro de la cabeza. */
const ZIGZAG = { dura: 2.05, cruces: 4, trasBajar: 2, trasSubir: 3.3, arriba: -.25, abajo: .44, radio: .205 };
/* Vida de un trazo: a los `ESPERA` segundos empieza a encogerse, a razón de `MENGUA` radios por segundo.
   Los que van a la derecha nacen huecos, como un lazo, y a los `RELLENO` segundos ya están llenos. */
const ESPERA = '.1', MENGUA = '1.4', RELLENO = .33;

const RUIDO = /* glsl */ `
  float azar(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float suave(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
    return mix(mix(azar(i), azar(i+vec2(1,0)), f.x), mix(azar(i+vec2(0,1)), azar(i+vec2(1,1)), f.x), f.y);
  }
`;

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

/* Trazo líquido. r: grosor que queda más 1, g: edad en segundos, ba: velocidad (miles de px/s). */
const FRAG_RASTRO = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tPrevio;
  uniform vec2 uRes, uA, uB, uPaso;
  uniform float uRadio, uFuerza, uDt, uT, uEdad;
  ${RUIDO}
  float unir(float a, float b, float k){ float h = clamp(.5+.5*(a-b)/k, 0., 1.); return mix(b, a, h)+k*h*(1.-h); }
  void main(){
    vec2 p = vec2(vUv.x, 1.-vUv.y)*uRes;
    vec2 q = p/uRadio*.62+vec2(uT*.35, -uT*.22);
    float n = suave(q), nx = suave(q+vec2(.12, 0.))-n, ny = suave(q+vec2(0., .12))-n;
    vec2 v = texture2D(tPrevio, vUv).ba*1000.+vec2(ny, -nx)*uRadio*5.;
    vec2 o = (p-v*uDt)/uRes; o.y = 1.-o.y;
    vec4 c = texture2D(tPrevio, o);
    vec2 w = (texture2D(tPrevio, o+vec2(uPaso.x, 0.)).ba+texture2D(tPrevio, o-vec2(uPaso.x, 0.)).ba
             +texture2D(tPrevio, o+vec2(0., uPaso.y)).ba+texture2D(tPrevio, o-vec2(0., uPaso.y)).ba)*.25;
    vec2 vel = mix(c.ba, w, .25)*exp(-uDt*2.4);
    float edad = min(c.g+uDt, 3.), h = max(-1., c.r-1.-${MENGUA}*clamp(edad-${ESPERA}, 0., uDt));
    if (uFuerza > 0.) {
      vec2 ab = uB-uA; float k = clamp(dot(p-uA, ab)/max(dot(ab, ab), 1e-4), 0., 1.);
      float d = length(p-uA-ab*k)/uRadio, nuevo = uFuerza-d, vieja = edad;
      edad = mix(edad, uEdad+(1.-k)*uDt, smoothstep(-.02, .02, nuevo-h));
      h = max(max(h, nuevo), unir(h, nuevo, .1)*step(.2, vieja)-step(vieja, .2));
      vec2 empuje = ab/max(uDt, 1e-3)*.17;
      empuje *= min(1., 420./max(length(empuje), 1.));
      vel = mix(vel, empuje/1000., smoothstep(1.3, .2, d));
    }
    gl_FragColor = vec4(h+1., edad, vel);
  }
`;

/* Malla blanca del casco: un frente baja dibujándola y lo de arriba se va borrando.
   Solo existe la cara que mira a la cámara: de la parte de atrás no se dibuja nada. */
const VERT_MALLA = /* glsl */ `
  varying float vS, vCara;
  void main(){
    vec4 m = modelViewMatrix*vec4(position, 1.); vS = (.6-position.y)/1.2;
    vCara = dot(normalize(normalMatrix*normal), normalize(-m.xyz));
    gl_Position = projectionMatrix*m;
  }
`;
const FRAG_MALLA = /* glsl */ `
  precision highp float;
  uniform float uFase, uQuieta, uPeso; varying float vS, vCara;
  void main(){
    float edad = fract(uFase-vS*.75);
    float a = pow(1.-edad, 3.6)+(1.-smoothstep(0., .03, edad))*.5;
    a = min(1., mix(a, .42, uQuieta)*uPeso*mix(.44, .26, smoothstep(.1, .75, vCara))*smoothstep(0., .08, vCara));
    gl_FragColor = vec4(a, 0., 0., a);
  }
`;

/* Fondo: tamaño de las curvas, cuántas hay y qué tan rápido cambian de forma. */
const CURVAS = { frecuencia: '1.6', niveles: '6.5', ritmo: '.32' };

const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tFoto, tCasco, tRastro, tMalla;
  uniform vec2 uRes, uPar, uCabeza;
  uniform vec4 uFoto, uCuadro;
  uniform vec3 uFondo, uTinta;
  uniform float uT, uTaller, uForzar, uRadio, uEscala, uSentido, uPaso, uPincel;
  ${RUIDO}
  /* Ruido suave en tres dimensiones. La tercera es el tiempo: las formas nacen, se unen y se separan. */
  vec3 rumbo(vec3 p){ p = fract(p*vec3(.1031, .1030, .0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx)*2.-1.; }
  float relieve(vec3 p){
    vec3 i = floor(p), f = p-i, u = f*f*f*(f*(f*6.-15.)+10.); vec2 e = vec2(1., 0.);
    vec4 a = vec4(dot(rumbo(i), f), dot(rumbo(i+e.xyy), f-e.xyy), dot(rumbo(i+e.yxy), f-e.yxy), dot(rumbo(i+e.xxy), f-e.xxy));
    vec4 b = vec4(dot(rumbo(i+e.yyx), f-e.yyx), dot(rumbo(i+e.xyx), f-e.xyx), dot(rumbo(i+e.yxx), f-e.yxx), dot(rumbo(i+e.xxx), f-e.xxx));
    a = mix(a, b, u.z); a.xy = mix(a.xz, a.yw, u.x); return mix(a.x, a.y, u.y);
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
    float base = relieve(vec3(q*${CURVAS.frecuencia}+vec2(uT*.03, -uT*.02), uT*${CURVAS.ritmo}));
    /* Líneas finas y todas del mismo grosor, medido en píxeles de la página. */
    float v = base*${CURVAS.niveles}, px = length(vec2(dFdx(p.x), dFdy(p.x)));
    float cerca = abs(fract(v)-.5)/max(length(vec2(dFdx(v), dFdy(v))), 1e-5)*px;
    float linea = 1.-smoothstep(.5-px*.5, .5+px*.75, cerca);
    vec3 col = uFondo, persona = vec3(0.); float cuerpo = 0.;

    if (uTaller < .5) {
      vec2 f = (p-uFoto.xy)/uFoto.zw-uPar*.011;
      vec4 foto = f.x > 0. && f.x < 1. && f.y > 0. && f.y < 1. ? texture2D(tFoto, vec2(f.x, 1.-f.y)) : vec4(0.);
      persona = foto.rgb; cuerpo = foto.a;
    }

    /* Trazos: su forma y su estela también tiñen el fondo. */
    vec4 r = texture2D(tRastro, vUv);
    float queda = r.r-1., cola = queda+min(.45, max(0., r.g-.2)*.62);
    /* El hueco del lazo: se abre detrás de la punta y se cierra desde el lado de donde viene el zigzag. */
    float abre = sqrt(clamp(r.g/.05, 0., 1.))*.74, cierra = mix(-abre, .82, clamp((r.g-.07)/.25, 0., 1.));
    vec2 ey = vec2(0., uPaso), ex = vec2(uPaso*uRes.y/uRes.x, 0.);
    vec2 bajo = texture2D(tRastro, vUv-ey).rg, sobre = texture2D(tRastro, vUv+ey).rg;
    float lomo = (bajo.r-sobre.r)*uSentido;
    /* Donde se tocan un trazo viejo y uno nuevo la edad salta: ahí no hay lazo. */
    float salto = length(vec2(bajo.g-sobre.g, texture2D(tRastro, vUv-ex).g-texture2D(tRastro, vUv+ex).g));
    float lado = -clamp(lomo*30., -1., 1.)*(1.-queda-${MENGUA}*max(0., r.g-${ESPERA}))+base*.3, filo = 1.2*px/uPincel, fe = fwidth(r.g)+1e-4;
    float hueco = smoothstep(cierra-filo, cierra+filo, lado)*(1.-smoothstep(abre-filo, abre+filo, lado))*smoothstep(.007-fe, .007+fe, r.g)*step(r.g, .33)*(1.-smoothstep(.066, .074, salto));
    float aa = fwidth(queda)+1e-4, ag = fwidth(cola)+1e-4, lleno = (1.-hueco)*(1.-uTaller);
    float trazo = smoothstep(.05-aa, .05+aa, queda)*lleno;
    float estela = smoothstep(.05-ag, .05+ag, cola)*lleno;
    float forzado = pow(uForzar, 1.5)*5.5-length(p-uCabeza)/uRadio+base*.9;
    float af = fwidth(forzado)+1e-4;
    float puesto = uForzar > .001 ? smoothstep(.2-af, .2+af, forzado)*(1.-uTaller) : 0.;
    float dentro = max(max(trazo, puesto), uTaller);
    col = mix(col, vec3(.0052, .0076, .0127), estela*(1.-puesto));
    col = mix(col, vec3(.0098, .0144, .0232), trazo*(1.-puesto));

    col += uTinta*linea*mix(.14, .22, uTaller);
    col = mix(col, persona, cuerpo);

    vec2 c = (p-uCuadro.xy)/uCuadro.zw; vec4 casco = vec4(0.); float malla = 0.;
    if (c.x > 0. && c.x < 1. && c.y > 0. && c.y < 1.) {
      casco = texture2D(tCasco, vec2(c.x, 1.-c.y));
      if (uTaller < .5) malla = texture2D(tMalla, vec2(c.x, 1.-c.y)).r;
    }
    /* Líneas blancas: sobre la piel, que es clara, van más llenas para que se sigan leyendo. */
    float luz = smoothstep(.03, .3, dot(col, vec3(.2126, .7152, .0722)));
    col = mix(col, vec3(.82, .87, .93), min(1., malla*mix(.7, 1.15, luz))*(1.-dentro));

    vec3 solido = casco.a > .001 ? neutro(casco.rgb/casco.a) : vec3(0.);
    col = mix(col, solido, casco.a*dentro);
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
  private rtMalla: THREE.WebGLRenderTarget;
  private escenaMalla = new THREE.Scene();
  private malla = new THREE.Group();
  private mMalla: THREE.ShaderMaterial;
  private mContorno: THREE.ShaderMaterial;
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
  private viva = -1e9;
  private pendiente = 0;
  /** Zigzag automático: cuánto lleva recorrido (0 a 1), cuánto falta para el siguiente y si baja (1) o sube (-1). */
  private zigzag = { avance: 0, descanso: .5, sentido: 1 };
  private altoPx = 1;
  private pincel = 1;
  private calidad = 1;
  private ritmo = { suma: 0, n: 0, lentas: 0, rapidas: 0, subidas: 2 };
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
    this.rtMalla = new THREE.WebGLRenderTarget(16, 16, { samples: 4 });
    this.mMalla = new THREE.ShaderMaterial({
      vertexShader: VERT_MALLA, fragmentShader: FRAG_MALLA, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uFase: { value: 0 }, uQuieta: { value: op.reducido ? 1 : 0 }, uPeso: { value: 1 } },
    });
    this.mContorno = this.mMalla.clone();
    this.mContorno.uniforms = { ...this.mMalla.uniforms, uPeso: { value: 1.7 } };
    this.escenaMalla.add(this.malla);
    const rt = () => new THREE.WebGLRenderTarget(16, 16, { ...half, depthBuffer: false });
    this.rastros = [rt(), rt()];
    this.mRastro = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG_RASTRO, depthTest: false, depthWrite: false,
      uniforms: {
        tPrevio: { value: null }, uRes: { value: new THREE.Vector2() }, uPaso: { value: new THREE.Vector2() },
        uA: { value: new THREE.Vector2() }, uB: { value: new THREE.Vector2() },
        uRadio: { value: 100 }, uFuerza: { value: 0 }, uDt: { value: .016 }, uT: { value: 0 }, uEdad: { value: 0 },
      },
    });
    this.mFinal = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        tFoto: { value: null }, tCasco: { value: this.rtCasco.texture }, tRastro: { value: null }, tMalla: { value: this.rtMalla.texture },
        uRes: { value: new THREE.Vector2() }, uPar: { value: new THREE.Vector2() }, uCabeza: { value: this.cabeza },
        uFoto: { value: new THREE.Vector4() }, uCuadro: { value: new THREE.Vector4() },
        uFondo: { value: new THREE.Color(FONDO) }, uTinta: { value: this.tinta },
        uT: { value: 0 }, uTaller: { value: 0 }, uForzar: { value: 0 }, uRadio: { value: 1 }, uEscala: { value: 1 },
        uSentido: { value: 1 }, uPaso: { value: .001 }, uPincel: { value: 100 },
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
    const partes = [0, 0, 0];
    const suma = () => avance(partes[0] * .8 + partes[1] * .1 + partes[2] * .1);
    const tex = new THREE.TextureLoader();
    const lector = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const [gltf, foto, lineas] = await Promise.all([
      lector.loadAsync(`${base}modelos/casco.glb`, (e) => { partes[0] = Math.min(1, e.loaded / (e.total || 2_660_000)); suma(); }),
      tex.loadAsync(`${base}fotos/piloto.webp`).then((t) => { partes[1] = 1; suma(); return t; }),
      lector.loadAsync(`${base}modelos/casco-malla.glb`).then((m) => { partes[2] = 1; suma(); return m; }),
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
    this.armarMalla(lineas.scene);
    this.listo = true;
    this.medir();
    // Compila y sube todo antes de abrir la entrada, para que no se trabe.
    this.dibujarCasco();
    this.dibujarMalla();
    avance(1);
  }

  /** Prepara las líneas: la rejilla llega en triángulos y usa cada arista una sola vez; los contornos ya son líneas. */
  private armarMalla(origen: THREE.Object3D) {
    origen.updateMatrixWorld(true);
    origen.traverse((o) => {
      const rejilla = o instanceof THREE.Mesh;
      if (!rejilla && !(o instanceof THREE.LineSegments)) return;
      const g = o.geometry as THREE.BufferGeometry, ix = g.index!, n = g.attributes.position.count, p = new THREE.Vector3();
      // El archivo guarda las posiciones comprimidas; aquí pasan a las medidas reales del casco.
      const lugar = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) p.fromBufferAttribute(g.attributes.position, i).applyMatrix4(o.matrixWorld).toArray(lugar, i * 3);
      const vistas = new Set<number>(), aristas: number[] = [];
      if (!rejilla) for (let i = 0; i < ix.count; i++) aristas.push(ix.getX(i));
      else for (let i = 0; i < ix.count; i += 3) {
        for (let e = 0; e < 3; e++) {
          const a = ix.getX(i + e), b = ix.getX(i + ((e + 1) % 3)), clave = Math.min(a, b) * n + Math.max(a, b);
          if (!vistas.has(clave)) { vistas.add(clave); aristas.push(a, b); }
        }
      }
      const l = new THREE.BufferGeometry();
      l.setAttribute('position', new THREE.BufferAttribute(lugar, 3)); l.setAttribute('normal', g.attributes.normal); l.setIndex(aristas);
      const lineas = new THREE.LineSegments(l, rejilla ? this.mMalla : this.mContorno);
      lineas.frustumCulled = false;
      this.malla.add(lineas);
    });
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

  /** Altura de la cara en la pantalla. */
  get alturaCara() { return this.cabeza.y; }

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
    // Al volver a moverse, el trazo empieza donde está el cursor y no donde quedó el anterior.
    if (!p.dentro || this.tiempo - p.ultimo > .25) { p.ax = x; p.ay = y; this.zigzag.avance = 0; this.zigzag.descanso = 0; }
    p.x = x; p.y = y; p.dentro = true; p.ultimo = this.tiempo;
    p.nx = (x / this.ancho) * 2 - 1; p.ny = (y / this.alto) * 2 - 1;
  }
  salir() { this.puntero.dentro = false; }

  arrastrar(dx: number) { this.arrastrando = true; this.giro.arrastre += dx * .008; this.giro.inercia = dx * .008; }
  soltar() { this.arrastrando = false; }

  medir() {
    const w = this.lienzo.clientWidth || innerWidth, h = this.lienzo.clientHeight || innerHeight;
    this.ancho = w; this.alto = h;
    const dpr = Math.min(devicePixelRatio, this.op.tactil ? 2 : 1.75) * this.calidad;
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
    // La malla se dibuja más grande que en pantalla para que sus líneas salgan más finas que un píxel.
    const pm = Math.round(Math.min(this.lado * dpr * 1.6, this.op.tactil ? 1500 : 2048));
    if (!taller && this.rtMalla.width !== pm) this.rtMalla.setSize(pm, pm);

    const rw = Math.ceil(w / 3), rh = Math.ceil(h / 3);
    if (this.rastros[0].width !== rw || this.rastros[0].height !== rh) this.rastros.forEach((r) => r.setSize(rw, rh));
    this.mRastro.uniforms.uRes.value.set(w, h);
    this.mRastro.uniforms.uPaso.value.set(1.6 / rw, 1.6 / rh);
    u.uPaso.value = 1.5 / rh; u.uPincel.value = FOTO.altoCasco * e * ZIGZAG.radio;
    this.altoPx = FOTO.altoCasco * e; this.pincel = this.altoPx * .25;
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

  /** Si el equipo pasa un buen rato bajo 40 cuadros por segundo, baja la resolución; si se recupera, la devuelve. */
  private cuidarRitmo(dt: number) {
    if (dt > .2) return;
    const r = this.ritmo;
    r.suma += dt;
    if (++r.n < 70) return;
    const medio = r.suma / r.n;
    r.suma = r.n = 0;
    r.lentas = medio > 1 / 40 ? r.lentas + 1 : 0;
    r.rapidas = medio < 1 / 56 ? r.rapidas + 1 : 0;
    if (r.lentas >= 2 && this.calidad > .55) {
      this.calidad *= .75; r.lentas = 0; this.medir();
    } else if (r.rapidas >= 4 && this.calidad < 1 && r.subidas > 0) {
      // Solo dos veces, para que no suba y baje sin parar.
      this.calidad = Math.min(1, this.calidad / .75); r.rapidas = 0; r.subidas--; this.medir();
    }
  }

  private dibujarMalla() {
    this.malla.rotation.copy(this.casco.rotation);
    this.renderer.setRenderTarget(this.rtMalla);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.escenaMalla, this.camara);
  }

  /** Trazos por su cuenta: entra por la izquierda, cruza de borde a borde bajando en zigzag y sale por la izquierda. Tras un descanso, sube igual. */
  private trazar(dt: number) {
    const z = this.zigzag;
    if ((z.descanso -= dt) > 0) return null;
    const nuevo = z.avance === 0;
    z.avance = Math.min(1, z.avance + dt / ZIGZAG.dura);
    const k = .5 - .5 * Math.cos(Math.PI * z.avance), arco = k * ZIGZAG.cruces * Math.PI, alto = z.sentido > 0 ? k : 1 - k;
    this.mFinal.uniforms.uSentido.value = z.sentido;
    if (z.avance >= 1) {
      z.descanso = z.sentido > 0 ? ZIGZAG.trasBajar : ZIGZAG.trasSubir;
      z.avance = 0; z.sentido = -z.sentido;
    }
    return {
      x: this.cabeza.x - this.ancho * .49 * Math.cos(arco),
      y: this.cabeza.y + this.altoPx * (ZIGZAG.arriba + (ZIGZAG.abajo - ZIGZAG.arriba) * alto),
      radio: this.altoPx * ZIGZAG.radio, edad: Math.sin(arco) > 0 ? 0 : RELLENO, nuevo,
    };
  }

  cuadro(dtReal: number) {
    if (!this.listo || this.modo === 'nada') return;
    this.cuidarRitmo(dtReal);
    const dt = Math.min(dtReal, .05), g = this.giro, p = this.puntero, u = this.mFinal.uniforms;
    this.tiempo += dt;
    const hacia = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-dt * k));

    if (this.modo === 'portada') {
      // El trazo avanza a paso parejo aunque la pantalla vaya a 60 o a 240 Hz.
      this.pendiente += dt;
      if (this.pendiente >= 1 / 75) {
        const paso = this.pendiente, ur = this.mRastro.uniforms;
        this.pendiente = 0;
        let fuerza = 0, radio = this.pincel, edad = RELLENO, { x, y } = p;
        const quieto = this.tiempo - p.ultimo;
        if (this.forzar.v < .5) {
          if (p.dentro && quieto < .07) {
            fuerza = .62 + .38 * Math.min(1, Math.hypot(x - p.ax, y - p.ay) / paso / 700);
          } else if (!this.op.reducido && quieto > 1.3) {
            const z = this.trazar(paso);
            if (z) { ({ x, y, radio, edad } = z); fuerza = 1; if (z.nuevo) { p.ax = x; p.ay = y; } }
          }
        }
        ur.uA.value.set(p.ax, p.ay); ur.uB.value.set(x, y);
        ur.uRadio.value = radio; ur.uFuerza.value = fuerza; ur.uDt.value = paso; ur.uT.value = this.tiempo; ur.uEdad.value = edad;
        ur.tPrevio.value = this.rastros[0].texture;
        this.pasada(this.mRastro, this.rastros[1]);
        this.rastros.reverse();
        if (fuerza > 0) { p.ax = x; p.ay = y; this.viva = this.tiempo; }
      }

      u.uPar.value.x = hacia(u.uPar.value.x, this.op.tactil ? 0 : p.nx, 4);
      u.uPar.value.y = hacia(u.uPar.value.y, this.op.tactil ? 0 : p.ny, 4);
      const mx = u.uPar.value.x, my = u.uPar.value.y;
      g.yaw = mx * .16; g.pitch = .02 + my * .08; g.roll = 0;
      const solido = this.tiempo - this.viva < 1.6 || this.forzar.v > .001;
      if (solido) this.dibujarCasco();
      else this.casco.rotation.set(g.pitch, g.yaw, g.roll, 'YXZ');
      this.mMalla.uniforms.uFase.value = this.tiempo;
      this.dibujarMalla();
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
