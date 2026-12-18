/** 球面只上传一次。点阵、经纬线和背面透视共用同一套正交投影。 */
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

const vertex = `
attribute vec4 point;
attribute float state;
uniform vec4 rotation;
uniform vec3 size;
uniform vec4 grat, back, dotBase, dotActive, dotFocus;
varying vec4 color;
varying vec2 pos;
varying float radius, depth;
void main() {
  float x = dot(point.xz, vec2(rotation.x, -rotation.y));
  float z = dot(point.xz, rotation.yx);
  float y = point.y * rotation.z - z * rotation.w;
  depth = point.y * rotation.w + z * rotation.z;
  pos = vec2(x,y);
  radius = 0.;
  color = grat;
  gl_PointSize = 1.;
  if (point.w < -1.5) {
    pos = point.xy / size.x;
    radius = -1.;
    gl_Position = vec4(point.xy,0.,1.);
    return;
  }
  if (point.w >= 0.) {
    if (depth < -.08 && point.w > .5) {
      radius = .88 * size.y;
      color = back;
    } else if (depth > .02) {
      float base = state > 1.5 ? 1.52 : (state > .5 ? 1.24 : .96);
      radius = base * size.y * (.68 + .4 * depth);
      color = state > 1.5 ? dotFocus : (state > .5 ? dotActive : dotBase);
      color.a *= min(1., (state > .5 ? .65 : .42) + .42 * depth);
    } else {
      gl_Position = vec4(3.,3.,0.,1.);
      return;
    }
    gl_PointSize = 2. * (radius + .75);
  }
  gl_Position = vec4(pos * size.x,0.,1.);
}`;

const fragment = `
precision highp float;
varying vec4 color;
varying vec2 pos;
varying float radius, depth;
uniform vec3 size;
uniform vec4 hi, mid, edge, rim;
void main() {
  if (radius < -.5) {
    float dist = (length(pos) - 1.) * size.z;
    if (dist > 1.5) discard;
    // 与 Canvas 径向渐变相同的偏心起始圆和外圆。
    vec2 c = vec2(-.32, .34), d = pos - c;
    float a = dot(c,c) - .94 * .94;
    float b = dot(d,c) - .06 * .94;
    float t = clamp((-b - sqrt(max(0., b*b-a*(dot(d,d)-.0036)))) / a, 0., 1.);
    vec4 shade = t < .62 ? mix(hi,mid,t/.62) : mix(mid,edge,(t-.62)/.38);
    float fill = clamp(.5 - dist, 0., 1.);
    float border = rim.a * clamp(1. - abs(dist),0.,1.);
    float alpha = border + fill * (1.-border);
    gl_FragColor = vec4(mix(shade.rgb, rim.rgb, border/max(.001,alpha)), alpha);
  } else if (radius > 0.) {
    float dist = length(gl_PointCoord * 2. - 1.) * (radius + .75);
    gl_FragColor = vec4(color.rgb, color.a * clamp(.5 + radius - dist, 0., 1.));
  } else {
    if (depth <= .02) discard;
    gl_FragColor = color;
  }
}`;

// 用浏览器本身解释主题自定义颜色，包括半透明色。
function rgba(css: string, scratch: CanvasRenderingContext2D) {
  scratch.clearRect(0, 0, 1, 1);
  scratch.fillStyle = css;
  scratch.fillRect(0, 0, 1, 1);
  const p = scratch.getImageData(0, 0, 1, 1).data;
  return [p[0] / 255, p[1] / 255, p[2] / 255, p[3] / 255];
}

export function toUnit(lon: number, lat: number): [number, number, number] {
  const p = lat * Math.PI / 180;
  const l = lon * Math.PI / 180;
  return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
}

// 第四个分量区分底色、网格和正背面点阵。两种渲染路径共用这些顶点。
function vertices(dots: Dot[]) {
  const data = [-1, -1, 0, -2, 1, -1, 0, -2, -1, 1, 0, -2, 1, 1, 0, -2];
  function add(lon: number, lat: number, type: number) {
    data.push(...toUnit(lon, lat), type);
  }
  for (let lng = -150; lng <= 180; lng += 30) {
    for (let lat = -75; lat < 75; lat += 10) {
      add(lng, lat, -1);
      add(lng, lat + 10, -1);
    }
  }
  for (const lat of [-45, -20, 0, 22, 45]) {
    for (let lng = -180; lng < 180; lng += 12) {
      add(lng, lat, -1);
      add(lng + 12, lat, -1);
    }
  }
  const offset = data.length / 4;
  dots.forEach((d, i) => add(d.lon, d.lat, 1 - (i % 2)));
  return { buffer: new Float32Array(data), offset };
}

export interface Surface {
  draw(view: View, palette: Palette, highlights: Highlights): void;
  destroy(): void;
}

export function createGlobeSurface(canvas: HTMLCanvasElement, dots: Dot[], software: boolean): Surface | null {
  const data = vertices(dots);
  const layer = software ? canvasLayer(canvas, data) : gpuLayer(canvas, data);
  if (!layer) return null;
  let lastPalette: Palette | undefined;
  let lastKey = "";
  let lastView: View | null = null;
  const flags = new Uint8Array(data.offset + dots.length);
  return {
    draw(view, palette, highlights) {
      const { activeRegionCodes: active, selectedRegions: focus, hoveredRegion: hover, paintKey: key } = highlights;
      const { r, cx, cy, lng0, lat0, dpr } = view;
      const resized = !lastView || lastView.r !== r || dpr !== lastView.dpr;
      if (resized || lastView?.cx !== cx || lastView.cy !== cy) {
        const half = Math.ceil(r + 2);
        if (resized) {
          canvas.width = canvas.height = Math.round(half * 2 * dpr);
          canvas.style.width = canvas.style.height = half * 2 + "px";
        }
        canvas.style.left = cx - half + "px";
        canvas.style.top = cy - half + "px";
      } else if (key === lastKey && lastPalette === palette &&
          lastView.lng0 === lng0 && lastView.lat0 === lat0) return;
      if (key !== lastKey) {
        dots.forEach(({ code }, i) => {
          flags[i + data.offset] = code === hover || focus.includes(code) ? 2 : active.has(code) ? 1 : 0;
        });
        layer.setFlags(flags);
        lastKey = key;
      }
      if (palette !== lastPalette) {
        layer.setColors(palette);
        lastPalette = palette;
      }
      lastView = view;
      layer.paint(view);
    },
    destroy: layer.destroy
  };
}

interface Layer {
  paint(view: View): void;
  setColors(palette: Palette): void;
  setFlags(flags: Uint8Array): void;
  destroy(): void;
}

function gpuLayer(canvas: HTMLCanvasElement, data: ReturnType<typeof vertices>): Layer | null {
  const gl = canvas.getContext("webgl", {
    powerPreference: "low-power", failIfMajorPerformanceCaveat: true,
    depth: false, stencil: false, antialias: true
  });
  if (!gl) return null;
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return null;
    }
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const { buffer, offset } = data;
  const count = buffer.length / 4;
  const bind = (name: string, source: Float32Array | Uint8Array, width: number) => {
    const attr = gl.getAttribLocation(program, name);
    const id = gl.createBuffer();
    if (!id) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, id);
    gl.bufferData(gl.ARRAY_BUFFER, source, width === 1 ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    gl.enableVertexAttribArray(attr);
    gl.vertexAttribPointer(attr, width, width === 1 ? gl.UNSIGNED_BYTE : gl.FLOAT, false, 0, 0);
    return id;
  };
  const geometry = bind("point", buffer, 4);
  const flags = bind("state", new Uint8Array(count), 1);
  if (!geometry || !flags) {
    gl.deleteBuffer(geometry);
    gl.deleteBuffer(flags);
    gl.deleteProgram(program);
    return null;
  }
  const size = gl.getUniformLocation(program, "size");
  const rotation = gl.getUniformLocation(program, "rotation");
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const scratch = document.createElement("canvas");
  scratch.width = scratch.height = 1;
  const colors = scratch.getContext("2d", { willReadFrequently: true })!;
  return {
    setColors(palette) {
      for (const k of ["hi", "mid", "edge", "rim", "grat", "back", "dot", "dotActive", "dotFocus"] as const) {
        const uniform = gl.getUniformLocation(program, k === "dot" ? "dotBase" : k);
        gl.uniform4fv(uniform, rgba(palette[k], colors));
      }
    },
    setFlags(values) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, values);
    },
    paint({ r, dpr, cl, sl, cp, sp }) {
      const half = Math.ceil(r + 2);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform4f(rotation, cl, sl, cp, sp);
      gl.uniform3f(size, r / half, Math.max(.84, r / 155) * dpr, r * dpr);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.drawArrays(gl.LINES, 4, offset - 4);
      gl.drawArrays(gl.POINTS, offset, count - offset);
    },
    destroy() {
      gl.deleteBuffer(flags);
      gl.deleteBuffer(geometry);
      gl.deleteProgram(program);
      if (!canvas.isConnected && !gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  };
}

// 禁用硬件加速或丢失上下文时复用同一份球面坐标，每个点只投影一次。
function canvasLayer(canvas: HTMLCanvasElement, { buffer, offset }: ReturnType<typeof vertices>): Layer | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  let palette: Palette;
  let flags: Uint8Array;
  return {
    setColors(colors) { palette = colors; },
    setFlags(states) { flags = states; },
    destroy() {},
    paint({ r, dpr, cl, sl, cp, sp }) {
      const half = Math.ceil(r + 2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, half * 2, half * 2);
      const shade = ctx.createRadialGradient(half - r * .32, half - r * .34, r * .06, half, half, r);
      shade.addColorStop(0, palette.hi);
      shade.addColorStop(.62, palette.mid);
      shade.addColorStop(1, palette.edge);
      ctx.fillStyle = shade;
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(half, half, r, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = palette.grat;
      ctx.lineWidth = .6;
      ctx.beginPath();
      const scale = Math.max(.84, r / 155);
      let pen = false;
      for (let i = 4; i < flags.length; i++) {
        if (i === offset) ctx.stroke();
        const j = i * 4;
        const x = buffer[j], y = buffer[j+1], z = buffer[j+2];
        const front = x * sl + z * cl;
        const depth = y * sp + front * cp;
        const px = half + r * (x * cl - z * sl);
        const py = half - r * (y * cp - front * sp);
        if (i < offset) {
          if (i % 2 === 0) {
            pen = depth > .02;
            if (pen) ctx.moveTo(px, py);
          } else if (pen && depth > .02) ctx.lineTo(px, py);
          continue;
        }
        let radius: number;
        if (depth > .02) {
          const state = flags[i];
          ctx.fillStyle = state === 2 ? palette.dotFocus : state === 1 ? palette.dotActive : palette.dot;
          ctx.globalAlpha = Math.min(1, (state ? .65 : .42) + depth * .42);
          radius = (state === 2 ? 1.52 : state ? 1.24 : .96) * scale * (.68 + depth * .4);
        } else if (depth < -.08 && buffer[j+3] === 1) {
          ctx.fillStyle = palette.back;
          ctx.globalAlpha = 1;
          radius = .88 * scale;
        } else continue;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  };
}
