/**
 * 写实地球表面 —— 按 komari-glassops realistic 地球着色器 1:1 移植光照与配色
 * - 纯 Canvas 2D 球面纹理映射，无 WebGL / three.js 依赖，任意环境可渲染
 * - 离屏分辨率自动跟随实际设备像素（1:1 不放大），双线性采样纹理
 * - 昼夜由真实太阳直射点（每 60 秒刷新）驱动：
 *   白昼地形 / 月光夜面地形 / 城市灯光 + 闪烁 / 晨昏线 / 大气辉光外晕
 * - 投影数学与标记/飞线/交互一致，自动对齐
 */
import dayUrl from "../assets/earth/earth-blue-marble.webp";
import nightUrl from "../assets/earth/earth-night.webp";
import { createWebGLGlobeSurface } from "./RealisticGlobeGL";

type Dot = { lon: number; lat: number; code: string };
type View = {
  cx: number; cy: number; r: number; dpr: number;
  lng0: number; lat0: number;
  cl: number; sl: number; cp: number; sp: number;
};
interface Highlights {
  activeRegionCodes: Set<string>;
  selectedRegions: string[];
  hoveredRegion: string | null;
  paintKey: string;
}
type Palette = Record<"hi" | "mid" | "edge" | "rim" | "grat" | "back" | "dot" | "dotActive" | "dotFocus", string>;

export interface Surface {
  draw(view: View, palette: Palette, highlights: Highlights): void;
  destroy(): void;
}

export function toUnit(lon: number, lat: number): [number, number, number] {
  const p = lat * Math.PI / 180;
  const l = lon * Math.PI / 180;
  return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
}

interface Tex { data: Uint8ClampedArray; w: number; h: number; }

function loadImageDataOnce(url: string): Promise<Tex | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const done = (tex: Tex | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(tex);
    };
    // 图片请求挂死时按失败处理，交给上层重试/占位，不永久空白
    const timer = window.setTimeout(() => done(null), 10_000);
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0);
        done({ data: ctx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height });
      } catch { done(null); }
    };
    img.onerror = () => done(null);
    img.src = url;
  });
}

/** 纹理加载失败重试（退避 + cache-bust）；全部失败返回 null，由调用方占位并定期再试 */
async function loadImageData(url: string): Promise<Tex | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const src =
      attempt === 0 || url.startsWith("data:") || url.startsWith("blob:")
        ? url
        : `${url}${url.includes("?") ? "&" : "?"}retry=${attempt}`;
    const tex = await loadImageDataOnce(src);
    if (tex) return tex;
    if (attempt < 2) await new Promise((r) => window.setTimeout(r, 400 * (attempt + 1)));
  }
  return null;
}

const DEG = Math.PI / 180;
const EARTH_R = 0.917431;          // 与 komari 大气精灵一致：地球半径占精灵半径的比例
const HALO = 1 / EARTH_R;          // 精灵外缘 = 地球半径的 1.09 倍
const MAX_OFF = 1100;              // 离屏上限（1080p 高分屏足够 1:1）

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
function smooth(a: number, b: number, x: number) {
  const t = (x - a) / (b - a);
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

const norm360 = (d: number) => ((d % 360) + 360) % 360;
const norm180 = (d: number) => ((d + 180) % 360 + 360) % 360 - 180;

/** 太阳直射点（sub-solar point）——移植自 komari-glassops */
function getSubsolarPoint(date = new Date()): { lat: number; lng: number } {
  const julianDay = date.getTime() / 86_400_000 + 2_440_587.5;
  const daysSinceJ2000 = julianDay - 2_451_545;
  const meanLongitude = norm360(280.46 + 0.9856474 * daysSinceJ2000);
  const meanAnomaly = norm360(357.528 + 0.9856003 * daysSinceJ2000) * DEG;
  const eclipticLongitude =
    (meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * DEG;
  const obliquity = (23.439 - 0.0000004 * daysSinceJ2000) * DEG;
  const rightAscension =
    Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLongitude), Math.cos(eclipticLongitude)) / DEG;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude)) / DEG;
  const greenwichSiderealTime = norm360(280.46061837 + 360.98564736629 * daysSinceJ2000);
  return { lat: declination, lng: norm180(rightAscension - greenwichSiderealTime) };
}

/** 由直射点经纬度得到世界坐标系太阳方向（与 toUnit 同一约定） */
function sunVector(date = new Date()): [number, number, number] {
  const { lat, lng } = getSubsolarPoint(date);
  const la = lat * DEG, lo = lng * DEG;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}

/* komari 大气颜色（暗色 / 亮色） */
const ATMO_DAY_DARK: [number, number, number] = [0x93, 0xda, 0xff];
const ATMO_NIGHT_DARK: [number, number, number] = [0x60, 0xa5, 0xfa];
const ATMO_DAY_LIGHT: [number, number, number] = [0x25, 0x89, 0xd8];
const ATMO_NIGHT_LIGHT: [number, number, number] = [0x37, 0x6f, 0x84];

/* 给城市灯光闪烁用的低成本噪声表 */
const HASH_BITS = 1024;
const HASH_MASK = HASH_BITS - 1;
const HASH_TABLE = new Float32Array(HASH_BITS);
for (let i = 0; i < HASH_BITS; i++) {
  const s = Math.sin(i * 12.9898) * 43758.5453;
  HASH_TABLE[i] = s - Math.floor(s);
}
/* sin 查表（4096 项）用于每像素闪烁相位，避免每帧 sin 调用 */
const SIN_BITS = 4096;
const SIN_MASK = SIN_BITS - 1;
const SIN_TABLE = new Float32Array(SIN_BITS);
for (let i = 0; i < SIN_BITS; i++) SIN_TABLE[i] = Math.sin((i / SIN_BITS) * Math.PI * 2);

/* 幂函数查找表（每像素调用 pow 太贵） */
const POW_N = 1024;
const POW_MASK = POW_N - 1;
function powTable(exp: number): Float32Array {
  const t = new Float32Array(POW_N);
  for (let i = 0; i < POW_N; i++) t[i] = Math.pow(i / POW_MASK, exp);
  return t;
}
const POW_088 = powTable(0.88);
const POW_056 = powTable(0.56);
const POW_172 = powTable(1.72);
const POW_170 = powTable(1.70);

interface Lut {
  off: number;
  lat0: number;
  nx: Float32Array;    // 眼睛空间法线 x（屏幕右为正）
  ny: Float32Array;    // 眼睛空间法线 y（屏幕向上为正）
  nz: Float32Array;    // 眼睛空间法线 z（朝向观察者）
  wy: Float32Array;    // 世界坐标 y（纬度分量）
  front: Float32Array; // 绕 Y 轴旋转前的 z 分量
  u0: Float32Array;    // 纹理 u 基准（经度，lng0=0 时）
  v: Float32Array;     // 纹理 v（纬度）
  edge: Float32Array;  // 到球心的半径
  inside: Uint8Array;
}

/** 预计算只依赖倾斜角 lat0 的项；lng0 旋转每帧只做标量偏移 */
function buildLut(lat0: number, off: number): Lut {
  const half = off / 2;
  const k = half / HALO; // 地球半径对应的像素
  const n = off * off;
  const p = lat0 * DEG;
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const lut: Lut = {
    off, lat0,
    nx: new Float32Array(n), ny: new Float32Array(n), nz: new Float32Array(n),
    wy: new Float32Array(n), front: new Float32Array(n),
    u0: new Float32Array(n), v: new Float32Array(n), edge: new Float32Array(n),
    inside: new Uint8Array(n),
  };
  for (let py = 0; py < off; py++) {
    const ny = -((py + 0.5) - half) / k;
    const row = py * off;
    for (let px = 0; px < off; px++) {
      const nx = ((px + 0.5) - half) / k;
      const r2 = nx * nx + ny * ny;
      if (r2 > 1) continue;
      const i = row + px;
      lut.inside[i] = 1;
      const nz = Math.sqrt(1 - r2);
      // 逆倾斜：由眼睛空间 (nx, ny, nz) 得到世界 y 与绕 Y 轴前的 z(front)
      const wy = ny * cp + nz * sp;
      const front = nz * cp - ny * sp;
      lut.nx[i] = nx;
      lut.ny[i] = ny;
      lut.nz[i] = nz;
      lut.wy[i] = wy;
      lut.front[i] = front;
      // 基准经度（lng0=0 时）= atan2(nx, front)
      const lon = Math.atan2(nx, front);
      lut.u0[i] = lon * (0.5 / Math.PI) + 0.5;
      const lat = Math.asin(wy < -1 ? -1 : wy > 1 ? 1 : wy);
      lut.v[i] = 0.5 - lat / Math.PI;
      lut.edge[i] = Math.sqrt(r2);
    }
  }
  return lut;
}

export function createGlobeSurface(
  canvas: HTMLCanvasElement,
  _dots: Dot[],
  software: boolean,
  onReady?: () => void,
  /** WebGL 上下文丢失/纹理全失败时回调：调用方应以 software=true 在新画布上重建（真回退 Canvas 2D） */
  onFail?: () => void
): Surface | null {
  if (!software) {
    // 优先 WebGL 原生渲染（与 komari 着色器一致）。创建失败返回 null 而不在同一画布硬切 2D：
    // 画布可能已绑定 WebGL 上下文，getContext("2d") 会返回 null 导致永久空白；
    // 调用方收到 null 后翻 software 并换新画布重建。
    return createWebGLGlobeSurface(canvas, onReady, onFail);
  }
  let off = 0;
  let offCanvas: HTMLCanvasElement | null = null;
  let octx: CanvasRenderingContext2D | null = null;
  let frame: ImageData | null = null;
  let buf: Uint8ClampedArray | null = null;

  let dayTex: Tex | null = null;
  let nightTex: Tex | null = null;
  let lut: Lut | null = null;
  let disposed = false;
  let dirty = true;
  let lastKey = "";
  let lastView: View | null = null;
  let lastPalette: Palette | null = null;

  // 真实太阳方向：初始计算一次，每 60 秒刷新（与 komari 一致）
  let sun = sunVector();
  const solarTimer = window.setInterval(() => {
    if (disposed) return;
    sun = sunVector();
    dirty = true;
    lastKey = "";
  }, 60_000);

  let retryTimer = 0;
  const loadTextures = () => {
    Promise.all([loadImageData(dayUrl), loadImageData(nightUrl)]).then(([d, n]) => {
      if (disposed) return;
      // 一张失败用另一张顶替；两张都失败保留占位球并定期再试，不永久空白
      dayTex = d ?? n;
      nightTex = n ?? d;
      dirty = true;
      lastKey = "";
      if (!dayTex || !nightTex) {
        retryTimer = window.setTimeout(loadTextures, 20_000);
      }
      onReady?.();
    });
  };
  loadTextures();

  function ensureBuffers(size: number) {
    if (off === size && offCanvas) return;
    off = size;
    offCanvas = document.createElement("canvas");
    offCanvas.width = offCanvas.height = off;
    octx = offCanvas.getContext("2d", { willReadFrequently: true });
    if (octx) {
      frame = octx.createImageData(off, off);
      buf = frame.data;
    }
  }

  function ensureLut(lat0: number): Lut | null {
    if (!lut || lut.off !== off || Math.abs(lat0 - lut.lat0) > 0.02) {
      lut = buildLut(lat0, off);
    }
    return lut;
  }

  function render(view: View) {
    if (!dayTex || !nightTex || !octx || !buf || !frame) return;
    const { lng0, lat0, r, dpr } = view;
    const dark = document.documentElement.dataset.colorMode === "dark";
    const L = ensureLut(lat0);
    if (!L) return;

    const l = lng0 * DEG;
    const cl = Math.cos(l), sl = Math.sin(l);
    const cp = L ? Math.cos(lat0 * DEG) : 1;
    const sp = L ? Math.sin(lat0 * DEG) : 0;
    // 世界太阳 -> 眼睛空间（与 LUT 的坐标约定一致）
    const sx = sun[0], sy = sun[1], sz = sun[2];
    const px = sx * cl - sz * sl;
    const pz = sx * sl + sz * cl;
    const svx = px;
    const svy = sy * cp - pz * sp;
    const svz = sy * sp + pz * cp;
    const uOff = lng0 / 360;

    const day = dayTex, night = nightTex;
    const dw = day.w, dh = day.h;
    const dd = day.data, nd = night.data;
    const nw = night.w, nh = night.h;

    // komari 着色器参数（按暗/亮模式）
    const terminatorWidth = dark ? 0.14 : 0.16;
    const cityLightStrength = dark ? 1.82 : 1.24;
    const nightBaseStrength = dark ? 0.24 : 0.25;
    const nightGeographyStrength = 0.84;
    const daySurfaceStrength = dark ? 1.34 : 1.24;
    const dayAmbientStrength = dark ? 0.20 : 0.19;
    const dayWarmCompression = dark ? 0 : 1;
    const nightAmbientStrength = dark ? 0.13 : 0.14;
    const twinkleStrength = dark ? 0.14 : 0.08;

    const atmoDay = dark ? ATMO_DAY_DARK : ATMO_DAY_LIGHT;
    const atmoNight = dark ? ATMO_NIGHT_DARK : ATMO_NIGHT_LIGHT;
    const atmosphereIntensity = dark ? 0.58 : 0.42;

    const offI = off;
    const half = offI / 2;
    const kPx = half / HALO; // 地球半径像素数
    const twinklePhase = (performance.now() / 1000) * 1.7;

    const inside = L.inside;
    const lnx = L.nx, lny = L.ny, lnz = L.nz, lwy = L.wy, lfront = L.front;
    const lu0 = L.u0, lv = L.v, ledge = L.edge;
    const INV255 = 1 / 255;

    for (let py = 0; py < offI; py++) {
      // 非球面像素（大气外晕区域）：只在这里计算
      const nyE = -((py + 0.5) - half) / kPx;
      const rowBase = py * offI;
      for (let pxp = 0; pxp < offI; pxp++) {
        const idx = rowBase + pxp;
        const o = idx * 4;

        if (!inside[idx]) {
          const nxE = ((pxp + 0.5) - half) / kPx;
          const rad2 = nxE * nxE + nyE * nyE;
          if (rad2 <= 1 || rad2 >= HALO * HALO) { buf[o + 3] = 0; continue; }
          const rad = Math.sqrt(rad2);
          // 大气精灵公式（komari ATMOSPHERE_FRAGMENT_SHADER）
          const spriteRadius = rad * EARTH_R;
          const normAlt = clamp01((spriteRadius - EARTH_R) / (1 - EARTH_R));
          const outerFade = 1 - smooth(0, 1, normAlt);
          const surfaceContact = smooth(EARTH_R - 0.006, EARTH_R + 0.010, spriteRadius);
          const rnx = nxE / rad, rny = nyE / rad;
          const limbSolar = rnx * svx + rny * svy;
          const sunlight = smooth(-0.26, 0.42, limbSolar);
          const twilight = 1 - smooth(0, 0.34, Math.abs(limbSolar));
          const directionalStrength = 0.62 + (1 - 0.62) * sunlight + twilight * 0.10;
          const alpha = surfaceContact * POW_170[(outerFade * POW_MASK) | 0] * atmosphereIntensity * directionalStrength;
          if (alpha <= 0.002) { buf[o + 3] = 0; continue; }
          buf[o] = atmoNight[0] + (atmoDay[0] - atmoNight[0]) * sunlight;
          buf[o + 1] = atmoNight[1] + (atmoDay[1] - atmoNight[1]) * sunlight;
          buf[o + 2] = atmoNight[2] + (atmoDay[2] - atmoNight[2]) * sunlight;
          buf[o + 3] = Math.round(clamp01(alpha) * 255);
          continue;
        }

        const nx = lnx[idx], ny = lny[idx], nz = lnz[idx];
        const lit = nx * svx + ny * svy + nz * svz;

        let u = lu0[idx] + uOff;
        u -= Math.floor(u);
        const v = lv[idx];

        // ---- 双线性采样 day 纹理 ----
        let fx = u * dw - 0.5;
        let x0 = Math.floor(fx);
        const tx = fx - x0;
        let x1 = x0 + 1;
        x0 = x0 < 0 ? x0 + dw : x0 >= dw ? x0 - dw : x0;
        x1 = x1 < 0 ? x1 + dw : x1 >= dw ? x1 - dw : x1;
        let fy = v * dh - 0.5;
        let y0 = Math.floor(fy);
        const ty = fy - y0;
        const y1 = y0 + 1 < 0 ? 0 : y0 + 1 >= dh ? dh - 1 : y0 + 1;
        y0 = y0 < 0 ? 0 : y0 >= dh ? dh - 1 : y0;
        const r00 = (y0 * dw + x0) * 4, r01 = (y0 * dw + x1) * 4;
        const r10 = (y1 * dw + x0) * 4, r11 = (y1 * dw + x1) * 4;
        const itx = 1 - tx, ity = 1 - ty;
        const w00 = itx * ity, w01 = tx * ity, w10 = itx * ty, w11 = tx * ty;
        const dR = (dd[r00] * w00 + dd[r01] * w01 + dd[r10] * w10 + dd[r11] * w11) * INV255;
        const dG = (dd[r00 + 1] * w00 + dd[r01 + 1] * w01 + dd[r10 + 1] * w10 + dd[r11 + 1] * w11) * INV255;
        const dB = (dd[r00 + 2] * w00 + dd[r01 + 2] * w01 + dd[r10 + 2] * w10 + dd[r11 + 2] * w11) * INV255;

        // ---- 最近邻采样 night 纹理（城市灯光分布稀疏，足够清晰且省算力）----
        const nx0 = (u * nw) | 0;
        let ny0 = (v * nh) | 0;
        if (ny0 >= nh) ny0 = nh - 1; else if (ny0 < 0) ny0 = 0;
        const ni = (ny0 * nw + nx0) * 4;
        const nR = nd[ni] * INV255;
        const nG = nd[ni + 1] * INV255;
        const nB = nd[ni + 2] * INV255;

        const daylight = smooth(-terminatorWidth, terminatorWidth * 1.18, lit);
        const nightVisibility = 1 - smooth(-0.08, 0.16, lit);

        // 城市信号（komari 公式）
        const citySignal = Math.max(0, Math.max(nR, nG * 0.96) - nB * 0.50);
        const cityMask = POW_088[(smooth(0.010, 0.20, citySignal) * POW_MASK) | 0];
        const settlementMask = POW_056[(smooth(0.0007, 0.050, citySignal) * POW_MASK) | 0];

        // 夜面城市光：暖色 + 星点闪烁
        const cellU = Math.floor(u * 1440);
        const cellV = Math.floor(v * 720);
        const cellHash = HASH_TABLE[((cellU * 73856093) ^ (cellV * 19349663)) & HASH_MASK];
        const sparkleTh = 0.88 - 0.66 * settlementMask;
        const sparkle = smooth(sparkleTh, Math.min(0.995, sparkleTh + 0.10), cellHash) * settlementMask;
        const twPhase = ((twinklePhase + cellHash * 6.28318) / 6.28318) * SIN_BITS;
        const twinkle = 1 + SIN_TABLE[Math.floor(twPhase) & SIN_MASK] * smooth(0.58, 0.92, cellHash) * twinkleStrength;
        const settlementBrightness = 0.24 + 0.36 * POW_172[(settlementMask * POW_MASK) | 0];

        // 月光下的夜面地形（komari moonlitGeography）
        const terrainLumi = 0.2126 * dR + 0.7152 * dG + 0.0722 * dB;
        const moonR = (dR * 0.27 + terrainLumi * 0.020) * nightGeographyStrength;
        const moonG = (dG * 0.34 + terrainLumi * 0.034) * nightGeographyStrength;
        const moonB = (dB * 0.46 + terrainLumi * 0.060) * nightGeographyStrength;
        const nSurfR = moonR + nR * nightBaseStrength + 0.008;
        const nSurfG = moonG + nG * nightBaseStrength + 0.016;
        const nSurfB = moonB + nB * nightBaseStrength + 0.032;

        // 白昼地形暖色压缩（komari balancedDayColor）
        const warmHi = smooth(0.10, 0.38, Math.max(0, (dR + dG) * 0.5 - dB)) * smooth(0.36, 0.72, terrainLumi);
        const warmComp = warmHi * dayWarmCompression;
        const wcm = warmComp * 0.36;
        const comp = 1 - warmComp * 0.18;
        const bR = (dR + (terrainLumi - dR) * wcm) * comp;
        const bG = (dG + (terrainLumi - dG) * wcm) * comp;
        const bB = (dB + (terrainLumi - dB) * wcm) * comp;
        const dayLift = 0.98 + (1.18 - 0.98) * clamp01(lit);
        const dsR = bR * daySurfaceStrength * dayLift;
        const dsG = bG * daySurfaceStrength * dayLift;
        const dsB = bB * daySurfaceStrength * dayLift;

        // 昼夜混合 + 自发光项
        let cr = nSurfR + (dsR - nSurfR) * daylight;
        let cg = nSurfG + (dsG - nSurfG) * daylight;
        let cb = nSurfB + (dsB - nSurfB) * daylight;
        cr += bR * daylight * dayAmbientStrength;
        cg += bG * daylight * dayAmbientStrength;
        cb += bB * daylight * dayAmbientStrength;
        cr += moonR * nightVisibility * nightAmbientStrength;
        cg += moonG * nightVisibility * nightAmbientStrength;
        cb += moonB * nightVisibility * nightAmbientStrength;

        // 城市光（基础泛光 + 星点闪烁）
        const cityR = nR * 1.35 * 0.7 + 1.0 * 0.3;
        const cityG = nG * 1.35 * 0.7 + 0.74 * 0.3;
        const cityB = nB * 1.35 * 0.7 + 0.40 * 0.3;
        const baseEmit = cityMask * nightVisibility * cityLightStrength * 0.08 * twinkle;
        cr += cityR * baseEmit;
        cg += cityG * baseEmit;
        cb += cityB * baseEmit;
        const spEmit = sparkle * nightVisibility * cityLightStrength * settlementBrightness * twinkle;
        cr += 1.0 * spEmit;
        cg += 0.74 * spEmit;
        cb += 0.34 * spEmit;

        // 边缘抗锯齿
        const aa = clamp01((1 - ledge[idx]) * kPx * 0.9 + 0.5);

        buf[o] = cr <= 0 ? 0 : cr >= 1 ? 255 : Math.round(cr * 255);
        buf[o + 1] = cg <= 0 ? 0 : cg >= 1 ? 255 : Math.round(cg * 255);
        buf[o + 2] = cb <= 0 ? 0 : cb >= 1 ? 255 : Math.round(cb * 255);
        buf[o + 3] = Math.round(aa * 255);
      }
    }
    octx.putImageData(frame, 0, 0);
  }

  return {
    draw(view, palette) {
      const { r, cx, cy, dpr, lng0, lat0 } = view;
      const dark = document.documentElement.dataset.colorMode === "dark";
      const key = `${lng0.toFixed(2)}|${lat0.toFixed(2)}|${r.toFixed(1)}|${dpr.toFixed(2)}|${dark ? 1 : 0}`;
      const resized = !lastView || lastView.r !== r || lastView.dpr !== dpr;
      if (resized) {
        const cssHalf = r * HALO + 1.5;
        canvas.style.width = canvas.style.height = `${cssHalf * 2}px`;
        const px = Math.max(320, Math.min(MAX_OFF, Math.round(cssHalf * 2 * dpr)));
        if (canvas.width !== px) canvas.width = canvas.height = px;
        ensureBuffers(px);
      }
      if (!lastView || lastView.cx !== cx || lastView.cy !== cy || resized) {
        const cssHalf = r * HALO + 1.5;
        canvas.style.left = `${cx - cssHalf}px`;
        canvas.style.top = `${cy - cssHalf}px`;
      }
      if (!dayTex || !nightTex) {
        // 纹理加载中/失败：画占位球（渐变 + 大气圈），不留空白；纹理到达后 onReady 触发重绘
        if (key !== lastKey || dirty) {
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const size = canvas.width;
            const c = size / 2;
            const radius = c / HALO;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, size, size);
            const glow = ctx.createRadialGradient(c, c, radius * 0.92, c, c, c);
            glow.addColorStop(0, dark ? "rgba(96,165,250,0.28)" : "rgba(37,137,216,0.22)");
            glow.addColorStop(1, "rgba(96,165,250,0)");
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(c, c, c, 0, Math.PI * 2);
            ctx.fill();
            const body = ctx.createRadialGradient(
              c - radius * 0.35, c - radius * 0.35, radius * 0.1, c, c, radius
            );
            if (dark) {
              body.addColorStop(0, "#2b4a6f");
              body.addColorStop(0.7, "#16283f");
              body.addColorStop(1, "#0b1626");
            } else {
              body.addColorStop(0, "#bcd9f2");
              body.addColorStop(0.7, "#7fb2dd");
              body.addColorStop(1, "#4a84b8");
            }
            ctx.fillStyle = body;
            ctx.beginPath();
            ctx.arc(c, c, radius, 0, Math.PI * 2);
            ctx.fill();
          }
          lastKey = key;
          dirty = false;
        }
        lastView = view;
        return;
      }
      if (key === lastKey && palette === lastPalette && !dirty) {
        lastView = view;
        return;
      }
      render(view);
      const ctx = canvas.getContext("2d");
      if (ctx && offCanvas) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(offCanvas, 0, 0, off, off, 0, 0, canvas.width, canvas.height);
      }
      lastKey = key;
      lastPalette = palette;
      lastView = view;
      dirty = false;
    },
    destroy() {
      disposed = true;
      window.clearInterval(solarTimer);
      window.clearTimeout(retryTimer);
      dayTex = null;
      nightTex = null;
      offCanvas = null;
      octx = null;
      frame = null;
      buf = null;
    }
  };
}
