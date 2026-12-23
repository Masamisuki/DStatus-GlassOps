import { useEffect, useState } from "react";

/** 只缓存成功净化后的图标；加载失败/未知图标不入缓存，下次挂载可重试 */
const svgCache = new Map<string, string>();
const inflight = new Map<string, Promise<string | null>>();

/** 图标 SVG 元素白名单（其余元素连同子树一律剥离：script/foreignObject/image/a/animate 等） */
const ALLOWED_ELEMENTS = new Set([
  "svg",
  "g",
  "defs",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "lineargradient",
  "radialgradient",
  "stop",
  "clippath",
  "symbol",
  "use",
  "title"
]);

/** 属性白名单（小写比对）：on* 事件、style、class 等不在表内的一律剥离 */
const ALLOWED_ATTRS = new Set([
  "viewbox",
  "xmlns",
  "xmlns:xlink",
  "width",
  "height",
  "preserveaspectratio",
  "fill",
  "fill-rule",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-opacity",
  "clip-rule",
  "clip-path",
  "color",
  "opacity",
  "transform",
  "d",
  "points",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "fx",
  "fy",
  "offset",
  "stop-color",
  "stop-opacity",
  "gradientunits",
  "gradienttransform",
  "spreadmethod",
  "clippathunits",
  "id",
  "href",
  "xlink:href",
  "aria-hidden",
  "role",
  "focusable"
]);

/** 属性值是否安全：禁 javascript:/data:/vbscript: 等协议，url() 只许指向文档内片段 */
function isSafeAttrValue(name: string, value: string): boolean {
  const compact = value.replace(/[\s\u0000-\u001f\u007f]/g, "").toLowerCase();
  if (
    compact.startsWith("javascript:") ||
    compact.startsWith("vbscript:") ||
    compact.startsWith("data:")
  ) {
    return false;
  }
  if (name === "href" || name === "xlink:href") {
    // 只许同文档片段引用（如 <use href="#id">），外链/协议一律剥离
    return /^#[^\s"'<>]+$/.test(value.trim());
  }
  if (compact.includes("url(")) {
    return /^url\(#[^\s"'()<>]+\)$/.test(compact);
  }
  return true;
}

function cleanNode(node: Node): void {
  for (const child of [...node.childNodes]) {
    if (child.nodeType !== 1) {
      // 文本/注释/CDATA/处理指令一律移除（图标靠 path 绘制，title 文字也不需要）
      child.remove();
      continue;
    }
    const el = child as Element;
    if (!ALLOWED_ELEMENTS.has(el.tagName.toLowerCase())) {
      el.remove();
      continue;
    }
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (
        name.startsWith("on") ||
        !ALLOWED_ATTRS.has(name) ||
        !isSafeAttrValue(name, attr.value)
      ) {
        el.removeAttribute(attr.name);
      }
    }
    cleanNode(el);
  }
}

/**
 * 净化 SDK 返回的 SVG 标记后才允许 dangerouslySetInnerHTML 注入：
 * DOMParser 解析 + 元素/属性白名单，剥离 script、on* 事件、javascript: href、
 * foreignObject、外部引用等。解析失败/根节点非 svg/含 DOCTYPE 实体一律拒绝（返回 null）。
 */
function sanitizeSvg(markup: unknown): string | null {
  if (typeof markup !== "string") return null;
  const trimmed = markup.trim();
  if (!trimmed.startsWith("<svg") || trimmed.length > 262144) return null;
  if (/<!doctype|<!entity/i.test(trimmed)) return null;
  if (typeof DOMParser === "undefined" || typeof XMLSerializer === "undefined") return null;
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(trimmed, "image/svg+xml");
  } catch {
    return null;
  }
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== "svg") return null;
  if (doc.querySelector("parsererror")) return null;
  for (const attr of [...root.attributes]) {
    const name = attr.name.toLowerCase();
    if (
      name.startsWith("on") ||
      !ALLOWED_ATTRS.has(name) ||
      !isSafeAttrValue(name, attr.value)
    ) {
      root.removeAttribute(attr.name);
    }
  }
  cleanNode(root);
  try {
    return new XMLSerializer().serializeToString(root);
  } catch {
    return null;
  }
}

function loadSdkSvg(name: string, size: number): Promise<string | null> {
  const key = `${name}:${size}`;
  const cached = svgCache.get(key);
  if (cached) return Promise.resolve(cached);
  const existing = inflight.get(key);
  if (existing) return existing;

  const ds = window.DStatusTheme;
  if (!ds || !ds.hasCapability("icons")) {
    // 不缓存失败：能力稍后就绪或下次挂载时可重试
    return Promise.resolve(null);
  }
  const req = ds
    .load("icons")
    .then((mod) => mod.svg(name, { size }))
    .then((markup) => sanitizeSvg(markup))
    .then((safe) => {
      // 只缓存成功结果；失败/未知/净化拒绝不入缓存，避免一次失败永久无图标
      if (safe) svgCache.set(key, safe);
      return safe;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, req);
  return req;
}

/** 按需加载并缓存 SDK 官方图标（ds.load("icons")），未安装或未知键时优雅不渲染；失败不缓存、可重试 */
export function SdkIcon({
  name,
  size = 14,
  className = ""
}: {
  name: string | null | undefined;
  size?: number;
  className?: string;
}) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  const cacheKey = cleanName ? `${cleanName}:${size}` : "";
  // result 记录本次挂载的加载结局（key 对齐当前图标），失败时收起占位而非永久占位/永久缓存
  const [result, setResult] = useState<{ key: string; svg: string | null } | null>(() => {
    const cached = cacheKey ? svgCache.get(cacheKey) : undefined;
    return cached ? { key: cacheKey, svg: cached } : null;
  });

  useEffect(() => {
    if (!cleanName) return;
    let alive = true;
    loadSdkSvg(cleanName, size).then((res) => {
      if (alive) setResult({ key: cacheKey, svg: res });
    });
    return () => {
      alive = false;
    };
  }, [cleanName, size, cacheKey]);

  if (!cleanName) return null;
  const current =
    result && result.key === cacheKey ? result : { key: cacheKey, svg: svgCache.get(cacheKey) ?? null };
  if (!current.svg) {
    // 本次已加载完且失败/未知：不渲染（下次挂载重试）；仍在加载：定宽占位防抖动
    if (result && result.key === cacheKey) return null;
    return (
      <span
        className={`inline-flex shrink-0 ${className}`}
        style={{ width: size, height: size }}
        aria-hidden="true"
      />
    );
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center leading-none ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: current.svg }}
    />
  );
}
