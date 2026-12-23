/**
 * 写实地球 —— WebGL 原生实现（与 komari-glassops realistic 地球着色器一致）
 * - 片元着色器按屏幕坐标反算球面法线/经纬度，与 2D 投影矩阵完全一致，标记/飞线自动对齐
 * - 还原 komari 渲染管线：sRGB 纹理解码线性 → 昼夜混合 / 月光地形 / 城市灯光
 *   （9 邻域泛光 + 星点闪烁 + 呼吸）→ MeshPhong 同款太阳/环境光照 → NeutralToneMapping
 *   → sRGB 输出；与 three.js 原版对比逐像素校验
 * - 纹理使用 GPU 双线性 + Mipmap，实际显示精度（高分屏 1:1）
 * - 不支持 WebGL 的环境由 RealisticGlobe.ts 回退到 Canvas 2D 实现
 */

type View = {
  cx: number; cy: number; r: number; dpr: number;
  lng0: number; lat0: number;
  cl: number; sl: number; cp: number; sp: number;
};
type Palette = Record<"hi" | "mid" | "edge" | "rim" | "grat" | "back" | "dot" | "dotActive" | "dotFocus", string>;
interface Highlights {
  activeRegionCodes: Set<string>;
  selectedRegions: string[];
  hoveredRegion: string | null;
  paintKey: string;
}
export interface Surface {
  draw(view: View, palette: Palette, highlights: Highlights): void;
  destroy(): void;
}

import dayUrl from "../assets/earth/earth-blue-marble.webp";
import nightUrl from "../assets/earth/earth-night.webp";

const DEG = Math.PI / 180;
const EARTH_R = 0.917431;
const HALO = 1 / EARTH_R;

let webglUnavailable = false;

const norm360 = (d: number) => ((d % 360) + 360) % 360;
const norm180 = (d: number) => ((d + 180) % 360 + 360) % 360 - 180;

/** sRGB(0-1) → 线性（与 THREE.Color 的 sRGB→linear 一致） */
function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexLinear(hex: number): [number, number, number] {
  return [
    srgbToLinear(((hex >> 16) & 255) / 255),
    srgbToLinear(((hex >> 8) & 255) / 255),
    srgbToLinear((hex & 255) / 255),
  ];
}
function scale(c: [number, number, number], k: number): [number, number, number] {
  return [c[0] * k, c[1] * k, c[2] * k];
}
function normalize3(v: [number, number, number]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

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

function sunVector(date = new Date()): [number, number, number] {
  const { lat, lng } = getSubsolarPoint(date);
  const la = lat * DEG, lo = lng * DEG;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
}

const VERT_SRC = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

uniform vec2 uRes;
uniform float uLat0;
uniform float uLng0;
uniform vec3 uSunEye;
uniform float uTime;
uniform vec3 uAtmoDay;
uniform vec3 uAtmoNight;
uniform float uAtmoIntensity;
uniform float uTerminatorWidth;
uniform float uCityLightStrength;
uniform float uNightBaseStrength;
uniform float uNightGeographyStrength;
uniform float uDaySurfaceStrength;
uniform float uDayAmbientStrength;
uniform float uDayWarmCompression;
uniform float uNightAmbientStrength;
uniform float uTwinkleStrength;
uniform float uExposure;
uniform vec3 uAmbientColor;
uniform vec3 uHemiSky;
uniform vec3 uHemiGround;
uniform vec3 uKeyColor;
uniform vec3 uFillColor;
uniform vec3 uFillDir;
uniform vec3 uRimColor;
uniform vec3 uRimDir;
uniform sampler2D uDayTex;
uniform sampler2D uNightTex;

const float EARTH_R = 0.917431;
const float HALO = 1.0899999;
const float PI = 3.14159265359;
const float TAU = 6.28318530718;
// 与原版 3600x1800 夜间纹理的 1 texel 泛光半径保持一致
const vec2 NIGHT_TEXEL = vec2(1.0 / 3600.0, 1.0 / 1800.0);

vec3 srgbToLinear(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}

vec3 linearToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

// three.js NeutralToneMapping（Khronos PBR Neutral）
vec3 neutralToneMapping(vec3 color, float exposure) {
  const float startCompression = 0.8 - 0.04;
  const float desaturation = 0.15;
  color *= exposure;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < startCompression) return color;
  float d = 1.0 - startCompression;
  float newPeak = 1.0 - d * d / (peak + d - startCompression);
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
  return mix(color, vec3(newPeak), g);
}

void main() {
  vec2 ndc = (gl_FragCoord.xy / uRes) * 2.0 - 1.0;
  vec2 pos = ndc * HALO;
  float rad = length(pos);
  if (rad > HALO) discard;

  // ---- 大气辉光外晕（komari ATMOSPHERE_FRAGMENT_SHADER，toneMapped: false 原样输出）----
  if (rad > 1.0) {
    float spriteRadius = rad * EARTH_R;
    float normAlt = clamp((spriteRadius - EARTH_R) / (1.0 - EARTH_R), 0.0, 1.0);
    float outerFade = 1.0 - smoothstep(0.0, 1.0, normAlt);
    float surfaceContact = smoothstep(EARTH_R - 0.006, EARTH_R + 0.010, spriteRadius);
    vec2 rn = pos / rad;
    float limbSolar = dot(vec3(rn, 0.0), uSunEye);
    float sunlight = smoothstep(-0.26, 0.42, limbSolar);
    float twilight = 1.0 - smoothstep(0.0, 0.34, abs(limbSolar));
    vec3 atmColor = mix(uAtmoNight, uAtmoDay, sunlight);
    float dirStrength = mix(0.62, 1.0, sunlight) + twilight * 0.10;
    float alpha = surfaceContact * pow(outerFade, 1.7) * uAtmoIntensity * dirStrength;
    gl_FragColor = vec4(atmColor, alpha);
    return;
  }

  // ---- 球面逆投影（与 2D 标记投影一致）----
  float nx = pos.x;
  float ny = pos.y;
  float nz = sqrt(max(0.0, 1.0 - rad * rad));
  float lat0 = radians(uLat0);
  float cp = cos(lat0);
  float sp = sin(lat0);
  float wy = ny * cp + nz * sp;
  float front = nz * cp - ny * sp;
  vec2 uv = vec2(
    atan(nx, front) / TAU + 0.5 + uLng0 / 360.0,
    0.5 - asin(clamp(wy, -1.0, 1.0)) / PI
  );

  // ---- 昼夜纹理（sRGB → 线性）----
  vec4 sampledDayColor = texture2D(uDayTex, uv);
  sampledDayColor.rgb = srgbToLinear(sampledDayColor.rgb);
  vec3 sampledNightColor = srgbToLinear(texture2D(uNightTex, uv).rgb);

  // ---- 夜间灯光 9 邻域泛光（komari DAY_NIGHT_MAP_FRAGMENT）----
  vec3 nearbyNightLight = sampledNightColor;
  nearbyNightLight = max(nearbyNightLight, srgbToLinear(texture2D(uNightTex, uv + vec2(NIGHT_TEXEL.x, 0.0)).rgb) * 0.94);
  nearbyNightLight = max(nearbyNightLight, srgbToLinear(texture2D(uNightTex, uv - vec2(NIGHT_TEXEL.x, 0.0)).rgb) * 0.94);
  nearbyNightLight = max(nearbyNightLight, srgbToLinear(texture2D(uNightTex, uv + vec2(0.0, NIGHT_TEXEL.y)).rgb) * 0.94);
  nearbyNightLight = max(nearbyNightLight, srgbToLinear(texture2D(uNightTex, uv - vec2(0.0, NIGHT_TEXEL.y)).rgb) * 0.94);
  nearbyNightLight = max(nearbyNightLight, srgbToLinear(texture2D(uNightTex, uv + NIGHT_TEXEL).rgb) * 0.90);
  nearbyNightLight = max(nearbyNightLight, srgbToLinear(texture2D(uNightTex, uv - NIGHT_TEXEL).rgb) * 0.90);
  nearbyNightLight = max(nearbyNightLight, srgbToLinear(texture2D(uNightTex, uv + vec2(NIGHT_TEXEL.x, -NIGHT_TEXEL.y)).rgb) * 0.90);
  nearbyNightLight = max(nearbyNightLight, srgbToLinear(texture2D(uNightTex, uv + vec2(-NIGHT_TEXEL.x, NIGHT_TEXEL.y)).rgb) * 0.90);

  float solarIntensity = dot(vec3(nx, ny, nz), uSunEye);
  float daylight = smoothstep(-uTerminatorWidth, uTerminatorWidth * 1.18, solarIntensity);
  float nightVisibility = 1.0 - smoothstep(-0.08, 0.16, solarIntensity);

  float settlementSignal = max(0.0, max(nearbyNightLight.r, nearbyNightLight.g * 0.96) - nearbyNightLight.b * 0.50);
  float citySignal = max(0.0, max(sampledNightColor.r, sampledNightColor.g * 0.96) - sampledNightColor.b * 0.50);
  float cityMask = pow(smoothstep(0.010, 0.20, citySignal), 0.88);
  float settlementMask = pow(smoothstep(0.0007, 0.050, settlementSignal), 0.56);

  // 星点灯火（komari 双网格点状闪烁）
  vec2 settlementGrid = uv * vec2(1440.0, 720.0);
  vec2 settlementCell = floor(settlementGrid);
  vec2 settlementOffset = fract(settlementGrid) - 0.5;
  float cityNoise = fract(sin(dot(settlementCell, vec2(12.9898, 78.233))) * 43758.5453);
  float sparkleThreshold = mix(0.88, 0.22, settlementMask);
  float pointDistance = length(settlementOffset);
  float pointCore = 1.0 - smoothstep(0.10, 0.42, pointDistance);
  float pointHalo = 1.0 - smoothstep(0.18, 0.60, pointDistance);
  float pointShape = min(1.0, pointCore + pointHalo * 0.26);
  float settlementSparkle = smoothstep(sparkleThreshold, min(0.995, sparkleThreshold + 0.10), cityNoise) * pointShape * settlementMask;

  vec2 metroGrid = uv * vec2(1920.0, 960.0);
  vec2 metroCell = floor(metroGrid);
  vec2 metroOffset = fract(metroGrid) - 0.5;
  float metroNoise = fract(sin(dot(metroCell, vec2(39.3468, 11.1351))) * 24634.6345);
  float metroThreshold = mix(0.995, 0.54, pow(settlementMask, 1.60));
  float metroPoint = 1.0 - smoothstep(0.08, 0.34, length(metroOffset));
  float metroSparkle = smoothstep(metroThreshold, min(0.999, metroThreshold + 0.055), metroNoise) * metroPoint * pow(settlementMask, 1.35);
  settlementSparkle = max(settlementSparkle, metroSparkle * 0.82);

  float settlementBrightness = mix(0.24, 0.60, pow(settlementMask, 1.72));
  float twinkleCandidate = smoothstep(0.58, 0.92, cityNoise);
  float twinkle = 1.0 + sin(uTime * mix(1.4, 2.6, cityNoise) + cityNoise * TAU) * twinkleCandidate * uTwinkleStrength;

  vec3 cityColor = mix(sampledNightColor * 1.35, vec3(1.0, 0.74, 0.40), 0.30);

  // 月光下的夜面地形
  float terrainLuminance = dot(sampledDayColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 moonlitGeography = sampledDayColor.rgb * vec3(0.27, 0.34, 0.46) * uNightGeographyStrength;
  moonlitGeography += terrainLuminance * vec3(0.020, 0.034, 0.060) * uNightGeographyStrength;
  vec3 nightSurface = moonlitGeography + sampledNightColor * uNightBaseStrength + vec3(0.008, 0.016, 0.032);

  // 白昼地形暖色压缩
  float warmHighlight = smoothstep(0.10, 0.38, max(0.0, (sampledDayColor.r + sampledDayColor.g) * 0.5 - sampledDayColor.b))
    * smoothstep(0.36, 0.72, terrainLuminance);
  float warmCompression = warmHighlight * uDayWarmCompression;
  vec3 balancedDayColor = mix(sampledDayColor.rgb, vec3(terrainLuminance), warmCompression * 0.36) * (1.0 - warmCompression * 0.18);
  float dayLightLift = mix(0.98, 1.18, clamp(solarIntensity, 0.0, 1.0));
  vec3 daySurface = balancedDayColor * uDaySurfaceStrength * dayLightLift;

  // ---- MeshPhong 同款着色：漫反射受环境光/半球光/太阳主光/补光/轮廓光照亮 ----
  vec3 N = vec3(nx, ny, nz);
  vec3 irradiance = uAmbientColor;
  float hemiWeight = 0.5 * N.y + 0.5;
  irradiance += mix(uHemiGround, uHemiSky, hemiWeight);
  irradiance += uKeyColor * max(dot(N, uSunEye), 0.0);
  irradiance += uFillColor * max(dot(N, uFillDir), 0.0);
  irradiance += uRimColor * max(dot(N, uRimDir), 0.0);

  vec3 diffuseSurface = mix(nightSurface, daySurface, daylight);
  vec3 color = diffuseSurface * irradiance * (1.0 / PI);

  // ---- 自发光项（原版 totalEmissiveRadiance）----
  color += balancedDayColor * daylight * uDayAmbientStrength;
  color += moonlitGeography * nightVisibility * uNightAmbientStrength;
  color += cityColor * cityMask * nightVisibility * uCityLightStrength * 0.08 * twinkle;
  color += vec3(1.0, 0.74, 0.34) * settlementSparkle * nightVisibility * uCityLightStrength * settlementBrightness * twinkle;

  // ---- 色调映射 + sRGB 输出（原版 NeutralToneMapping + SRGBColorSpace）----
  color = neutralToneMapping(color, uExposure);
  color = linearToSrgb(color);

  float kPx = uRes.x * 0.5 / HALO;
  float aa = clamp((1.0 - rad) * kPx * 0.9 + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(color, aa);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    // eslint-disable-next-line no-console
    console.warn("[glassops globe] shader compile failed:", gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

/** 主动释放 WebGL 上下文（切换 2D/销毁/初始化失败时归还浏览器上下文配额，避免反复切换耗尽后被强制丢失） */
function loseContext(gl: WebGLRenderingContext) {
  try {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { /* 已丢失则忽略 */ }
}

function loadTextureOnce(gl: WebGLRenderingContext, url: string): Promise<WebGLTexture | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const done = (tex: WebGLTexture | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(tex);
    };
    // 图片请求挂死时按失败处理，交给上层重试/回退，不永久空白
    const timer = window.setTimeout(() => done(null), 10_000);
    img.onload = () => {
      try {
        const tex = gl.createTexture();
        if (!tex) return done(null);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const aniso = gl.getExtension("EXT_texture_filter_anisotropic")
          || gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
        if (aniso) {
          const max = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
          gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
        }
        done(tex);
      } catch {
        done(null);
      }
    };
    img.onerror = () => done(null);
    img.src = url;
  });
}

/** 纹理加载失败重试（带退避与 cache-bust 绕过坏缓存）；全部失败返回 null，由调用方回退 */
async function loadTexture(gl: WebGLRenderingContext, url: string): Promise<WebGLTexture | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (gl.isContextLost()) return null;
    const src =
      attempt === 0 || url.startsWith("data:") || url.startsWith("blob:")
        ? url
        : `${url}${url.includes("?") ? "&" : "?"}retry=${attempt}`;
    const tex = await loadTextureOnce(gl, src);
    if (tex) return tex;
    if (attempt < 2) await new Promise((r) => window.setTimeout(r, 400 * (attempt + 1)));
  }
  return null;
}

export function createWebGLGlobeSurface(
  canvas: HTMLCanvasElement,
  onReady?: () => void,
  /** 上下文丢失或纹理全部加载失败时回调：调用方应切换到 Canvas 2D 软件渲染，不要再重试 WebGL */
  onFail?: () => void
): Surface | null {
  if (webglUnavailable) return null;
  const attrs: WebGLContextAttributes = {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  };
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = (canvas.getContext("webgl", attrs) || canvas.getContext("experimental-webgl", attrs)) as WebGLRenderingContext | null;
  } catch { gl = null; }
  if (!gl) { webglUnavailable = true; return null; }

  const vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const program = gl.createProgram();
  if (!vs || !fs || !program) {
    webglUnavailable = true;
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    if (program) gl.deleteProgram(program);
    loseContext(gl);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    // eslint-disable-next-line no-console
    console.warn("[glassops globe] program link failed:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    webglUnavailable = true;
    loseContext(gl);
    return null;
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  gl.useProgram(program);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const U = (name: string) => gl!.getUniformLocation(program, name);
  const uRes = U("uRes"), uLat0 = U("uLat0"), uLng0 = U("uLng0"), uSunEye = U("uSunEye");
  const uTime = U("uTime"), uAtmoDay = U("uAtmoDay"), uAtmoNight = U("uAtmoNight");
  const uAtmoIntensity = U("uAtmoIntensity"), uTerminatorWidth = U("uTerminatorWidth");
  const uCityLightStrength = U("uCityLightStrength"), uNightBaseStrength = U("uNightBaseStrength");
  const uNightGeographyStrength = U("uNightGeographyStrength"), uDaySurfaceStrength = U("uDaySurfaceStrength");
  const uDayAmbientStrength = U("uDayAmbientStrength"), uDayWarmCompression = U("uDayWarmCompression");
  const uNightAmbientStrength = U("uNightAmbientStrength"), uTwinkleStrength = U("uTwinkleStrength");
  const uExposure = U("uExposure"), uAmbientColor = U("uAmbientColor"), uHemiSky = U("uHemiSky");
  const uHemiGround = U("uHemiGround"), uKeyColor = U("uKeyColor"), uFillColor = U("uFillColor");
  const uFillDir = U("uFillDir"), uRimColor = U("uRimColor"), uRimDir = U("uRimDir");
  gl.uniform1i(U("uDayTex"), 0);
  gl.uniform1i(U("uNightTex"), 1);

  // 与 komari-glassops 一致的五盏灯（暗色 / 亮色两套，颜色 hex → 线性，强度为原值）
  const LIGHTS = {
    dark: {
      ambient: scale(hexLinear(0x9ec5dd), 0.66),
      hemiSky: scale(hexLinear(0x8cc7ea), 0.38),
      hemiGround: scale(hexLinear(0x0b1a25), 0.38),
      key: scale(hexLinear(0xd6e9f7), 1.82),
      fill: scale(hexLinear(0x8fb5cc), 0.22),
      rim: scale(hexLinear(0x22d3ee), 0.1),
      exposure: 1.18,
    },
    light: {
      ambient: scale(hexLinear(0xe8f3ff), 0.82),
      hemiSky: scale(hexLinear(0xeaf6ff), 0.52),
      hemiGround: scale(hexLinear(0x466a7f), 0.52),
      key: scale(hexLinear(0xfff7ed), 1.36),
      fill: scale(hexLinear(0xbfdbfe), 0.3),
      rim: scale(hexLinear(0x67e8f9), 0.06),
      exposure: 1.0,
    },
  } as const;
  const FILL_DIR = normalize3([-1.25, 0.15, 1.05]);
  const RIM_DIR = normalize3([-1.1, 0.55, -1.55]);

  let dayTex: WebGLTexture | null = null;
  let nightTex: WebGLTexture | null = null;
  let disposed = false;
  let failed = false;
  let dirty = true;
  let lastKey = "";
  let lastView: View | null = null;
  let lastPalette: Palette | null = null;
  let readyNotified = false;

  let sun = sunVector();
  const solarTimer = window.setInterval(() => {
    if (disposed) return;
    sun = sunVector();
    dirty = true;
    lastKey = "";
  }, 60_000);

  /** 真回退：标记 WebGL 不可用并通知调用方切 Canvas 2D；不 preventDefault、不尝试恢复上下文 */
  const fail = () => {
    if (disposed || failed) return;
    failed = true;
    webglUnavailable = true;
    window.clearInterval(solarTimer);
    onFail?.();
  };
  const onContextLost = () => fail();
  canvas.addEventListener("webglcontextlost", onContextLost);

  Promise.all([loadTexture(gl, dayUrl), loadTexture(gl, nightUrl)]).then(([d, n]) => {
    if (disposed || failed) return;
    // 一张纹理失败时用另一张顶替（昼夜效果打折但地球可见）；两张都失败则回退软件渲染
    dayTex = d ?? n;
    nightTex = n ?? d;
    if (!dayTex || !nightTex) {
      fail();
      return;
    }
    dirty = true;
    if (!readyNotified) { readyNotified = true; onReady?.(); }
  });

  return {
    draw(view, palette) {
      if (disposed || failed || !gl) return;
      if (gl.isContextLost()) { fail(); return; }
      const { r, cx, cy, dpr, lng0, lat0 } = view;
      const dark = document.documentElement.dataset.colorMode === "dark";
      const key = `${lng0.toFixed(2)}|${lat0.toFixed(2)}|${r.toFixed(1)}|${dpr.toFixed(2)}|${dark ? 1 : 0}`;
      const resized = !lastView || lastView.r !== r || lastView.dpr !== dpr;
      if (resized) {
        const cssHalf = r * HALO + 1.5;
        canvas.style.width = canvas.style.height = `${cssHalf * 2}px`;
        const px = Math.max(320, Math.min(1600, Math.round(cssHalf * 2 * dpr)));
        if (canvas.width !== px) canvas.width = canvas.height = px;
      }
      if (!lastView || lastView.cx !== cx || lastView.cy !== cy || resized) {
        const cssHalf = r * HALO + 1.5;
        canvas.style.left = `${cx - cssHalf}px`;
        canvas.style.top = `${cy - cssHalf}px`;
      }
      if (!dayTex || !nightTex || (key === lastKey && palette === lastPalette && !dirty)) {
        lastView = view;
        return;
      }

      const glc = gl;
      glc.viewport(0, 0, canvas.width, canvas.height);
      glc.clearColor(0, 0, 0, 0);
      glc.clear(glc.COLOR_BUFFER_BIT);
      glc.useProgram(program);

      // 世界太阳 -> 眼睛空间（与 2D 投影坐标一致）
      const l = lng0 * DEG;
      const cl = Math.cos(l), sl = Math.sin(l);
      const p = lat0 * DEG;
      const cp = Math.cos(p), sp = Math.sin(p);
      const sx = sun[0], sy = sun[1], sz = sun[2];
      const px = sx * cl - sz * sl;
      const pz = sx * sl + sz * cl;
      const svx = px;
      const svy = sy * cp - pz * sp;
      const svz = sy * sp + pz * cp;

      glc.uniform2f(uRes, canvas.width, canvas.height);
      glc.uniform1f(uLat0, lat0);
      glc.uniform1f(uLng0, lng0);
      glc.uniform3f(uSunEye, svx, svy, svz);
      glc.uniform1f(uTime, performance.now() / 1000);

      // 大气色：原版 THREE.Color(hex) 线性值直接进 ShaderMaterial 原样输出
      const [adR, adG, adB] = hexLinear(dark ? 0x93daff : 0x2589d8);
      const [anR, anG, anB] = hexLinear(dark ? 0x60a5fa : 0x376f84);
      glc.uniform3f(uAtmoDay, adR, adG, adB);
      glc.uniform3f(uAtmoNight, anR, anG, anB);
      glc.uniform1f(uAtmoIntensity, dark ? 0.58 : 0.42);

      glc.uniform1f(uTerminatorWidth, dark ? 0.14 : 0.16);
      glc.uniform1f(uCityLightStrength, dark ? 1.82 : 1.24);
      glc.uniform1f(uNightBaseStrength, dark ? 0.24 : 0.25);
      glc.uniform1f(uNightGeographyStrength, 0.84);
      glc.uniform1f(uDaySurfaceStrength, dark ? 1.34 : 1.24);
      glc.uniform1f(uDayAmbientStrength, dark ? 0.20 : 0.19);
      glc.uniform1f(uDayWarmCompression, dark ? 0 : 1);
      glc.uniform1f(uNightAmbientStrength, dark ? 0.13 : 0.14);
      glc.uniform1f(uTwinkleStrength, dark ? 0.14 : 0.08);

      const L = dark ? LIGHTS.dark : LIGHTS.light;
      glc.uniform1f(uExposure, L.exposure);
      glc.uniform3f(uAmbientColor, L.ambient[0], L.ambient[1], L.ambient[2]);
      glc.uniform3f(uHemiSky, L.hemiSky[0], L.hemiSky[1], L.hemiSky[2]);
      glc.uniform3f(uHemiGround, L.hemiGround[0], L.hemiGround[1], L.hemiGround[2]);
      glc.uniform3f(uKeyColor, L.key[0], L.key[1], L.key[2]);
      glc.uniform3f(uFillColor, L.fill[0], L.fill[1], L.fill[2]);
      glc.uniform3f(uFillDir, FILL_DIR[0], FILL_DIR[1], FILL_DIR[2]);
      glc.uniform3f(uRimColor, L.rim[0], L.rim[1], L.rim[2]);
      glc.uniform3f(uRimDir, RIM_DIR[0], RIM_DIR[1], RIM_DIR[2]);

      glc.activeTexture(glc.TEXTURE0);
      glc.bindTexture(glc.TEXTURE_2D, dayTex);
      glc.activeTexture(glc.TEXTURE1);
      glc.bindTexture(glc.TEXTURE_2D, nightTex);
      glc.drawArrays(glc.TRIANGLE_STRIP, 0, 4);

      lastKey = key;
      lastPalette = palette;
      lastView = view;
      dirty = false;
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      window.clearInterval(solarTimer);
      // 先摘监听：主动释放上下文（切 2D/卸载）不应被误判为上下文丢失而触发软件回退
      canvas.removeEventListener("webglcontextlost", onContextLost);
      if (gl && !gl.isContextLost()) {
        if (dayTex && dayTex !== nightTex) gl.deleteTexture(dayTex);
        if (nightTex) gl.deleteTexture(nightTex);
        if (buf) gl.deleteBuffer(buf);
        gl.deleteProgram(program);
        loseContext(gl);
      }
      dayTex = null;
      nightTex = null;
    }
  };
}
