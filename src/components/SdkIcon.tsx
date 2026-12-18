import { useEffect, useState } from "react";

const svgCache = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

function loadSdkSvg(name: string, size: number): Promise<string | null> {
  const key = `${name}:${size}`;
  if (svgCache.has(key)) return Promise.resolve(svgCache.get(key) ?? null);
  const existing = inflight.get(key);
  if (existing) return existing;

  const ds = window.DStatusTheme;
  if (!ds || !ds.hasCapability("icons")) {
    svgCache.set(key, null);
    return Promise.resolve(null);
  }
  const req = ds
    .load("icons")
    .then((mod) => mod.svg(name, { size }))
    .then((markup) => {
      const safe = typeof markup === "string" && markup.trim().startsWith("<svg") ? markup : null;
      svgCache.set(key, safe);
      inflight.delete(key);
      return safe;
    })
    .catch(() => {
      svgCache.set(key, null);
      inflight.delete(key);
      return null;
    });
  inflight.set(key, req);
  return req;
}

/** 按需加载并缓存 SDK 官方图标（ds.load("icons")），未安装或未知键时优雅不渲染 */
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
  const [svg, setSvg] = useState<string | null>(() =>
    cacheKey && svgCache.has(cacheKey) ? (svgCache.get(cacheKey) ?? null) : null
  );

  useEffect(() => {
    if (!cleanName) {
      setSvg(null);
      return;
    }
    let alive = true;
    loadSdkSvg(cleanName, size).then((res) => {
      if (alive) setSvg(res);
    });
    return () => {
      alive = false;
    };
  }, [cleanName, size]);

  if (!cleanName) return null;
  if (!svg) {
    if (svgCache.has(cacheKey)) return null;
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
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
