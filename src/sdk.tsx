import { useCallback, useMemo, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type {
  DStatusTheme,
  Formatted,
  PurchaseOffer,
  Resource,
  ResourceStore,
  Severity,
  Store,
  TagView
} from "./dstatus-theme";
import { SdkIcon } from "./components/SdkIcon";

export function getSdk(): DStatusTheme {
  return window.DStatusTheme;
}

const EMPTY_RESOURCE: Resource<never> = {
  data: null,
  availability: "unsupported",
  phase: "ready",
  freshness: "stale",
  error: null,
  receivedAt: null
};

const NOOP_SUBSCRIBE = () => () => undefined;

/**
 * 同一 Store 的订阅合并：全站大量组件各自 useConfig/useThemeSettings/useStore
 * 订阅同一 configuration/route/connection 等 Store，若逐个直连 SDK 会在宿主侧
 * 挂上几十个监听并重复触发。这里按 Store 引用只保留一条底层订阅，变化时
 * 扇出给全部监听者；最后一个监听者离开时才真正取消底层订阅（释放宿主资源）。
 * 注意 SDK subscribe 的首次回调是同步的：首个监听者加入时其 mounted 守卫
 * 尚未置位（见 useStore），会被正确忽略；后加入者不触发底层订阅，
 * useSyncExternalStore 订阅后会自行比对 getSnapshot，不会漏更新。
 */
const sharedStoreSubs = new WeakMap<
  object,
  { listeners: Set<() => void>; off: (() => void) | null; starting: boolean }
>();

function subscribeShared<T>(store: Store<T>, listener: () => void): () => void {
  let entry = sharedStoreSubs.get(store);
  if (!entry) {
    entry = { listeners: new Set(), off: null, starting: false };
    sharedStoreSubs.set(store, entry);
  }
  entry.listeners.add(listener);
  if (!entry.off && !entry.starting) {
    const current = entry;
    current.starting = true;
    try {
      // 首次回调同步发生，期间可能有监听者重入加入/离开，starting 防重复订阅
      current.off = store.subscribe(() => {
        for (const l of [...current.listeners]) l();
      });
    } catch (err) {
      current.listeners.delete(listener);
      if (current.listeners.size === 0) sharedStoreSubs.delete(store);
      throw err;
    } finally {
      current.starting = false;
    }
    if (current.listeners.size === 0) {
      // 同步首回调期间监听者已全部离开：立即释放刚建好的底层订阅
      sharedStoreSubs.delete(store);
      const off = current.off;
      current.off = null;
      off?.();
    }
  }
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    entry.listeners.delete(listener);
    if (entry.listeners.size === 0) {
      sharedStoreSubs.delete(store);
      const off = entry.off;
      entry.off = null;
      off?.();
    }
  };
}

/** 订阅任意 SDK Store，保持最小重渲染；路由视图过渡期间同步落画，确保新页快照准确 */
export function useStore<T>(store: Store<T>): T {
  const subscribe = useCallback(
    (notify: () => void) => {
      let mounted = false;
      const off = subscribeShared(store, () => {
        if (!mounted) return;
        if (
          store === getSdk().router.route &&
          typeof document !== "undefined" &&
          Boolean(document.documentElement.dataset.dsNav)
        ) {
          flushSync(() => notify());
          return;
        }
        notify();
      });
      mounted = true;
      return off;
    },
    [store]
  );
  const get = useCallback(() => store.get(), [store]);
  return useSyncExternalStore(subscribe, get, get);
}

/** 订阅任意 SDK ResourceStore，附带稳定的 refresh() */
export function useResource<T>(
  store: ResourceStore<T>
): Resource<T> & { refresh: () => Promise<Resource<T>> } {
  const r = useStore(store);
  return useMemo(() => ({ ...r, refresh: () => store.refresh() }), [r, store]);
}

/** 订阅可能为 null 的按需 ResourceStore（例如网络质量对比/单目标视图） */
export function useOptionalResource<T>(
  store: ResourceStore<T> | null
): (Resource<T> & { refresh: () => Promise<Resource<T>> }) | null {
  const subscribe = useCallback(
    (notify: () => void) =>
      store ? subscribeShared(store, () => notify()) : NOOP_SUBSCRIBE(),
    [store]
  );
  const get = useCallback(
    () => (store ? store.get() : (EMPTY_RESOURCE as Resource<T>)),
    [store]
  );
  const snap = useSyncExternalStore(subscribe, get, get);
  return useMemo(
    () => (store ? { ...snap, refresh: () => store.refresh() } : null),
    [snap, store]
  );
}

export type LayoutWidthMode = "adaptive" | "focused" | "full";
type StoredLayoutWidth = LayoutWidthMode | "default";

const LAYOUT_WIDTH_STORAGE_KEY = "layoutWidth";

export type GlassPreset = "emerald" | "midnight" | "soft" | "contrast";

export type CardSize = "mini" | "compact" | "comfortable" | "large";

/** 首页总览单张指标卡标识（对齐 Komari 原版 GeneralCardKey，按可获取的数据裁剪） */
export type OverviewCardKey =
  | "memory"
  | "disk"
  | "remainingValue"
  | "totalTraffic"
  | "uploadSpeed"
  | "downloadSpeed"
  | "onlineNodes"
  | "trafficQuota"
  | "avgCpu"
  | "expiry";

/** 全部可用总览卡片（也作为顺序补齐时的默认次序） */
export const OVERVIEW_CARD_KEYS: OverviewCardKey[] = [
  "memory",
  "remainingValue",
  "uploadSpeed",
  "disk",
  "totalTraffic",
  "downloadSpeed",
  "onlineNodes",
  "trafficQuota",
  "avgCpu",
  "expiry"
];

/** 默认顺序按 3 列网格「从左到右、从上到下」排布，对应原版默认六卡：内存 / 剩余价值 / 实时上行 · 硬盘 / 累计流量 / 实时下行 */
export const DEFAULT_OVERVIEW_CARD_ORDER_TEXT =
  "memory,remainingValue,uploadSpeed,disk,totalTraffic,downloadSpeed";

interface ThemeUserSettings {
  glassPreset: GlassPreset;
  accentColor: string;
  glassBlur: number;
  glassBackground: boolean;
  backgroundEnabled: boolean;
  backgroundLight: string;
  backgroundDark: string;
  reducedMotion: boolean;
  cardSize: CardSize;
  layoutWidth: LayoutWidthMode;
  showIspRoutes: boolean;
  showSparklines: boolean;
  overviewCardOrder: string;
  overviewShowMemory: boolean;
  overviewShowDisk: boolean;
  overviewShowRemainingValue: boolean;
  overviewShowTotalTraffic: boolean;
  overviewShowUploadSpeed: boolean;
  overviewShowDownloadSpeed: boolean;
  overviewShowNodes: boolean;
  overviewShowTrafficQuota: boolean;
  overviewShowAvgCpu: boolean;
  overviewShowExpiry: boolean;
  /** 手动价格覆盖：节点名 -> 显示原文（如 $0.79/月），来自 priceOverrides 设置解析 */
  priceOverrides: Record<string, string>;
  /** 自定义厂商图标：节点名 -> 图标 URL，来自 customProviderIcons 设置解析，优先于自动匹配 */
  customProviderIcons: Record<string, string>;
}

/** 各玻璃预设对应的强调色，供 accentColor 缺省时回退 */
export const GLASS_ACCENT: Record<GlassPreset, string> = {
  emerald: "#2f9e7d",
  midnight: "#5aa9ff",
  soft: "#a878b6",
  contrast: "#2563eb"
};

/** 订阅站点配置（后台修改配置或主题设置后自动响应更新） */
export function useConfig() {
  const cfg = useResource(getSdk().configuration);
  return cfg.data ?? getSdk().config;
}

/** 默认随机壁纸（第三方服务）：仅在站长显式开启 backgroundEnabled 且未填地址时才请求 */
export const DEFAULT_BACKGROUND_URL = "https://t.alcy.cc/ycy";

/**
 * 背景图 URL 安全校验：只允许 https:// 或 data:image/。
 * 拒绝 http/javascript:/data:text 等协议，以及含空白、引号、反斜杠、尖括号、
 * 控制字符的地址（防 CSS url("...") 注入与协议混淆）。
 */
export function isSafeBackgroundUrl(value: string): boolean {
  if (!value || /[\s"'\\<>\u0000-\u001f\u007f]/.test(value)) return false;
  if (/^data:image\/(?:png|jpe?g|gif|webp|avif|bmp|x-icon|svg\+xml)[;,]/i.test(value)) {
    return true;
  }
  if (!/^https:\/\//i.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * 解析背景图设置：留空回退默认随机壁纸；填了合法地址用填写值；
 * 填了非法地址返回空串（App 据此回退渐变背景，不静默改投第三方默认图，
 * 避免访客在站长不知情时被发往 t.alcy.cc）。
 */
function resolveBackgroundUrl(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return DEFAULT_BACKGROUND_URL;
  const trimmed = raw.trim();
  return isSafeBackgroundUrl(trimmed) ? trimmed : "";
}

/** 解析手动价格设置：每条「节点名=显示文本」，分号（中英文）或换行分隔；显示文本原样保留 */
function parsePriceOverrides(raw: unknown): Record<string, string> {
  // 无原型对象：节点名恰为 toString/constructor/__proto__ 时，
  // 普通对象查表会拿到继承的函数/对象被当价格文本渲染而崩溃，这里查不到就是 undefined
  const out: Record<string, string> = Object.create(null);
  if (typeof raw !== "string") return out;
  for (const part of raw.split(/[;；\n\r]+/)) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const text = part.slice(eq + 1).trim();
    if (name && text) out[name] = text;
  }
  return out;
}

/**
 * 解析自定义厂商图标设置：每条「节点名=图标URL」，分号或换行分隔。
 * data:image 地址本身含分号（;base64,），只在「分号后紧跟下一条 节点名=https://|data:image/」时才切分。
 */
function parseCustomProviderIcons(raw: unknown): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  if (typeof raw !== "string") return out;
  for (const part of raw.split(/\s*[;；\n\r]+\s*(?=[^=;；\n\r]+=(?:https:\/\/|data:image\/))/)) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const url = part.slice(eq + 1).trim();
    if (name && url && isSafeBackgroundUrl(url)) out[name] = url;
  }
  return out;
}

/** 从 configuration.themeSettings 读取主题自定义配置（带类型安全默认值） */
export function useThemeSettings(): ThemeUserSettings {
  const cfg = useConfig();
  const raw = (cfg.themeSettings ?? {}) as Record<string, unknown>;
  return useMemo(() => {
    const glassPreset: GlassPreset =
      raw.glassPreset === "midnight" || raw.glassPreset === "soft" || raw.glassPreset === "contrast"
        ? raw.glassPreset
        : "emerald";
    const blurNum = typeof raw.glassBlur === "number" ? raw.glassBlur : 14;
    return {
      glassPreset,
      // accentColor 默认空 = 跟随玻璃预设；只有站长填了合法十六进制色才覆盖预设
      accentColor:
        typeof raw.accentColor === "string" &&
        /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw.accentColor.trim())
          ? raw.accentColor.trim()
          : GLASS_ACCENT[glassPreset],
      glassBlur: Math.max(0, Math.min(28, Math.round(blurNum))),
      glassBackground: raw.glassBackground !== false,
      // 默认关闭自定义背景：开启意味着访客浏览器向第三方图床发请求（泄露 IP/来源），必须站长显式开启
      backgroundEnabled: raw.backgroundEnabled === true,
      backgroundLight: resolveBackgroundUrl(raw.backgroundLight),
      backgroundDark: resolveBackgroundUrl(raw.backgroundDark),
      reducedMotion: raw.reducedMotion === true,
      cardSize:
        raw.cardSize === "compact" || raw.cardSize === "comfortable" || raw.cardSize === "large"
          ? raw.cardSize
          : "mini",
      layoutWidth:
        raw.layoutWidth === "focused" || raw.layoutWidth === "full"
          ? raw.layoutWidth
          : "adaptive",
      showIspRoutes: raw.showIspRoutes !== false,
      showSparklines: raw.showSparklines !== false,
      overviewCardOrder:
        typeof raw.overviewCardOrder === "string" && raw.overviewCardOrder.trim()
          ? raw.overviewCardOrder
          : DEFAULT_OVERVIEW_CARD_ORDER_TEXT,
      overviewShowMemory: raw.overviewShowMemory !== false,
      overviewShowDisk: raw.overviewShowDisk !== false,
      overviewShowRemainingValue: raw.overviewShowRemainingValue !== false,
      overviewShowTotalTraffic: raw.overviewShowTotalTraffic !== false,
      overviewShowUploadSpeed: raw.overviewShowUploadSpeed !== false,
      overviewShowDownloadSpeed: raw.overviewShowDownloadSpeed !== false,
      overviewShowNodes: raw.overviewShowNodes === true,
      overviewShowTrafficQuota: raw.overviewShowTrafficQuota === true,
      overviewShowAvgCpu: raw.overviewShowAvgCpu === true,
      overviewShowExpiry: raw.overviewShowExpiry === true,
      priceOverrides: parsePriceOverrides(raw.priceOverrides),
      customProviderIcons: parseCustomProviderIcons(raw.customProviderIcons)
    };
  }, [
    raw.glassPreset,
    raw.accentColor,
    raw.glassBlur,
    raw.glassBackground,
    raw.backgroundEnabled,
    raw.backgroundLight,
    raw.backgroundDark,
    raw.reducedMotion,
    raw.cardSize,
    raw.layoutWidth,
    raw.showIspRoutes,
    raw.showSparklines,
    raw.overviewCardOrder,
    raw.overviewShowMemory,
    raw.overviewShowDisk,
    raw.overviewShowRemainingValue,
    raw.overviewShowTotalTraffic,
    raw.overviewShowUploadSpeed,
    raw.overviewShowDownloadSpeed,
    raw.overviewShowNodes,
    raw.overviewShowTrafficQuota,
    raw.overviewShowAvgCpu,
    raw.overviewShowExpiry,
    raw.priceOverrides,
    raw.customProviderIcons
  ]);
}

/** 访客本机画布宽度偏好（未覆盖时遵循站长主题设置 layoutWidth） */
export function useLayoutWidth(): {
  effective: LayoutWidthMode;
  override: StoredLayoutWidth;
  setOverride: (next: StoredLayoutWidth) => void;
  resetOverride: () => void;
} {
  const ds = getSdk();
  const settings = useThemeSettings();
  const subscribe = useCallback(
    (notify: () => void) =>
      ds.storage.subscribe<string>(LAYOUT_WIDTH_STORAGE_KEY, "default", () => notify()),
    [ds]
  );
  const get = useCallback((): StoredLayoutWidth => {
    const val = ds.storage.get<string>(LAYOUT_WIDTH_STORAGE_KEY, "default");
    return val === "adaptive" || val === "focused" || val === "full" ? val : "default";
  }, [ds]);
  const override = useSyncExternalStore(subscribe, get, get);
  const effective: LayoutWidthMode = override === "default" ? settings.layoutWidth : override;
  const setOverride = useCallback(
    (next: StoredLayoutWidth) => {
      ds.storage.set<string>(LAYOUT_WIDTH_STORAGE_KEY, next);
    },
    [ds]
  );
  const resetOverride = useCallback(() => {
    ds.storage.set<string>(LAYOUT_WIDTH_STORAGE_KEY, "default");
  }, [ds]);
  return { effective, override, setOverride, resetOverride };
}

/** 零布局抖动格式化数字格 */
export function NumCell({
  value,
  className = "",
  unitClassName = "text-zinc-500 dark:text-zinc-400 text-[0.85em]",
  align = "right"
}: {
  value: Formatted;
  className?: string;
  unitClassName?: string;
  align?: "left" | "right";
}) {
  if (align === "left") {
    return (
      <span
        className={`inline-flex items-baseline whitespace-nowrap tabular-nums ${className}`}
        title={value.fullText}
      >
        <span>{value.num}</span>
        {value.unit && (
          <span className={`ml-[0.2em] font-medium ${unitClassName}`}>{value.unit}</span>
        )}
      </span>
    );
  }
  return (
    <span className={`ds-val ${className}`} title={value.fullText}>
      <span className="ds-cell" data-ph={value.placeholder.num}>
        <span>{value.num}</span>
      </span>
      {(value.unit || value.placeholder.unit) && (
        <span className={`ds-cell ds-unit ${unitClassName}`} data-ph={value.placeholder.unit}>
          <span>{value.unit}</span>
        </span>
      )}
    </span>
  );
}

/** 按官方 severity 映射极简克制的语义色 */
export function severityTone(
  level: Severity | "offline" | "ok" | "warn" | "critical" | "unknown"
): {
  dot: string;
  badge: string;
  bar: string;
  text: string;
} {
  switch (level) {
    case "ok":
      return {
        dot: "bg-emerald-500",
        badge:
          "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
        bar: "bg-emerald-500",
        text: "text-emerald-600 dark:text-emerald-400"
      };
    case "warn":
      return {
        dot: "bg-amber-500",
        badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
        bar: "bg-amber-500",
        text: "text-amber-600 dark:text-amber-400"
      };
    case "critical":
      return {
        dot: "bg-rose-500",
        badge: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
        bar: "bg-rose-500",
        text: "text-rose-600 dark:text-rose-400"
      };
    case "offline":
      return {
        dot: "bg-zinc-400 dark:bg-zinc-600",
        badge: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20",
        bar: "bg-zinc-400 dark:bg-zinc-600",
        text: "text-zinc-500 dark:text-zinc-400"
      };
    default:
      return {
        dot: "bg-zinc-400",
        badge: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20",
        bar: "bg-zinc-400",
        text: "text-zinc-500 dark:text-zinc-400"
      };
  }
}

/**
 * 延迟/丢包五档 signal 分档（与首页一致，全站统一口径）：
 * 延迟 ≤60/100/160/200/>200 ms，丢包 ≤1/3/6/9/>9 %，档位 1 最好、5 最差。
 * 无数据（null/undefined/NaN）返回 null，调用方按中性灰处理；
 * 「无响应」不是数值档位，仍由调用方单独用玫红提示。
 */
export function signalLatencyTier(ms: number | null | undefined): 1 | 2 | 3 | 4 | 5 | null {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return null;
  if (ms <= 60) return 1;
  if (ms <= 100) return 2;
  if (ms <= 160) return 3;
  if (ms <= 200) return 4;
  return 5;
}

export function signalLossTier(lossPct: number | null | undefined): 1 | 2 | 3 | 4 | 5 | null {
  if (typeof lossPct !== "number" || !Number.isFinite(lossPct)) return null;
  if (lossPct <= 1) return 1;
  if (lossPct <= 3) return 2;
  if (lossPct <= 6) return 3;
  if (lossPct <= 9) return 4;
  return 5;
}

// 字面量类名表（Tailwind 扫描不到模板拼接的类名，必须整串出现）
const SIGNAL_TEXT_CLASS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "text-[var(--signal-text-1)]",
  2: "text-[var(--signal-text-2)]",
  3: "text-[var(--signal-text-3)]",
  4: "text-[var(--signal-text-4)]",
  5: "text-[var(--signal-text-5)]"
};

/** 延迟数值文字五档色类（无数据中性灰） */
export function signalLatencyClass(ms: number | null | undefined): string {
  const tier = signalLatencyTier(ms);
  return tier ? SIGNAL_TEXT_CLASS[tier] : "text-zinc-400 dark:text-zinc-500";
}

/** 丢包数值文字五档色类（无数据中性灰） */
export function signalLossClass(lossPct: number | null | undefined): string {
  const tier = signalLossTier(lossPct);
  return tier ? SIGNAL_TEXT_CLASS[tier] : "text-zinc-400 dark:text-zinc-500";
}

/** 五档色值（色块/状态点等 backgroundColor 用），无数据返回 null */
export function signalTierColor(tier: 1 | 2 | 3 | 4 | 5 | null): string | null {
  return tier ? `var(--signal-${tier})` : null;
}

/** 校验并应用真实标签配色，保持浅深色模式均清晰易读 */
function isHexColor(v: string | null | undefined): v is string {
  return typeof v === "string" && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
}

/** 渲染单个真实彩色/图标/外链标签（遵循 TagView 契约） */
export function TagPill({
  tag,
  onClick,
  compact = false
}: {
  tag: TagView;
  onClick?: (name: string) => void;
  compact?: boolean;
}) {
  const hex = isHexColor(tag.color) ? tag.color.trim() : null;
  const style = hex
    ? {
        borderColor: `color-mix(in srgb, ${hex} 34%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${hex} 11%, transparent)`
      }
    : undefined;
  const cls = `inline-flex items-center gap-1 rounded-md border ${
    compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
  } font-medium transition-colors ${
    hex
      ? "text-zinc-800 dark:text-zinc-100"
      : "border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300"
  }`;

  const content = (
    <>
      {hex && (
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: hex }}
          aria-hidden="true"
        />
      )}
      {tag.icon && <SdkIcon name={tag.icon} size={11} className="shrink-0 opacity-75" />}
      <span className="max-w-[12rem] truncate">{tag.name}</span>
    </>
  );

  if (tag.href) {
    return (
      <a
        href={tag.href}
        target={tag.newWindow ? "_blank" : undefined}
        rel={tag.newWindow ? "noopener noreferrer" : undefined}
        style={style}
        className={`${cls} hover:opacity-85`}
        title={tag.name}
      >
        {content}
      </a>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={() => onClick(tag.name)}
        style={style}
        className={`${cls} hover:opacity-85 cursor-pointer`}
        title={`按标签「${tag.name}」筛选`}
      >
        {content}
      </button>
    );
  }
  return (
    <span style={style} className={cls} title={tag.name}>
      {content}
    </span>
  );
}

/** 官方公开购买报价条（仅消费服务端公开的 PurchaseOffer） */
export function PurchaseBar({
  offer,
  compact = false
}: {
  offer: PurchaseOffer;
  compact?: boolean;
}) {
  const fm = getSdk().format;
  const priceText =
    offer.price !== null && offer.currency
      ? `${fm.money(offer.price, offer.currency).text}/${fm.billingCycle(offer.cycle, offer.periodDays).text}`
      : null;
  const firstRef = offer.referencePrices[0];
  const ref =
    firstRef && !(offer.cycle === "monthly" && firstRef.currency === offer.currency)
      ? fm.priceReference(firstRef).text
      : null;
  const specParts: string[] = [];
  if (offer.specs.cores) specParts.push(`${offer.specs.cores}C`);
  if (offer.specs.memory) specParts.push(fm.bytes(offer.specs.memory).text);
  if (offer.specs.disk) specParts.push(fm.bytes(offer.specs.disk).text);
  if (offer.specs.trafficUnlimited) specParts.push("不限量");
  else if (offer.specs.trafficLimit) specParts.push(`${fm.bytes(offer.specs.trafficLimit).text}/月`);
  const stableText =
    offer.stableFor !== null && offer.stableFor >= 86400
      ? `已稳定运行 ${Math.floor(offer.stableFor / 86400)} 天`
      : offer.stableFor !== null && offer.stableFor >= 3600
        ? `已稳定运行 ${Math.floor(offer.stableFor / 3600)} 小时`
        : null;

  if (compact) {
    return (
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-zinc-100 dark:border-zinc-800/75 pt-2.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-1.5 truncate">
          {offer.merchantName && (
            <span className="truncate text-zinc-500 dark:text-zinc-400">
              {offer.merchantName}
            </span>
          )}
          {priceText && (
            <span className="shrink-0 font-medium tabular-nums text-zinc-800 dark:text-zinc-200">
              {priceText}
            </span>
          )}
        </div>
        <a
          href={offer.href}
          target="_blank"
          rel="noopener noreferrer"
          data-reload=""
          className="shrink-0 inline-flex items-center gap-0.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
        >
          <span>同款</span>
          <span aria-hidden="true">↗</span>
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60 px-3.5 py-2.5 text-xs">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        {offer.merchantName && (
          <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
            {offer.merchantName}
          </span>
        )}
        {priceText && (
          <span className="shrink-0 font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
            {priceText}
          </span>
        )}
        {ref && ref !== priceText && (
          <span className="text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
            {ref}
          </span>
        )}
        {specParts.length > 0 && (
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {specParts.join(" · ")}
          </span>
        )}
        {stableText && (
          <span className="text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
            {stableText}
          </span>
        )}
      </div>
      <a
        href={offer.href}
        target="_blank"
        rel="noopener noreferrer"
        data-reload=""
        className="shrink-0 inline-flex items-center gap-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-800 dark:text-zinc-100 hover:border-zinc-400 dark:hover:border-zinc-500 transition-colors"
      >
        <span>查看同款</span>
        <span aria-hidden="true">↗</span>
      </a>
    </div>
  );
}

/** GPU 合成细进度条（monochrome 模式在健康态保持极简中性色，异常态才触发语义告警色） */
export function MetricBar({
  percent,
  severity = "ok",
  heightClass = "h-1.5",
  tone: _mode = "semantic"
}: {
  percent: number | null;
  severity?: Severity | "offline";
  heightClass?: string;
  tone?: "semantic" | "monochrome";
}) {
  const clamped =
    typeof percent === "number" && Number.isFinite(percent)
      ? Math.max(0, Math.min(100, percent))
      : 0;
  // 对齐 Komari GlassOps 的 ProgressThin：按百分比 60 / 80 分档着色
  // <60 绿色（success/65）、<80 琥珀（warning/70）、≥80 红色（destructive/65），离线置灰
  const barClass =
    severity === "offline"
      ? "bg-zinc-400/60 dark:bg-zinc-600/70"
      : clamped < 60
        ? "bg-emerald-500/65 dark:bg-emerald-400/65"
        : clamped < 80
          ? "bg-amber-500/70 dark:bg-amber-400/70"
          : "bg-red-600/65 dark:bg-red-400/65";
  return (
    <div className={`ds-bar-track w-full bg-zinc-950/10 dark:bg-zinc-50/10 ${heightClass}`}>
      <div
        className={`ds-bar-fill ${barClass}`}
        style={{ transform: `scaleX(${clamped / 100})` }}
      />
    </div>
  );
}

/** 地区国旗 / 图标原语：国家代码展示真实国旗 SVG，LO（本地）用房屋图标，其余用全球图标，彻底杜绝文本方块占位 */
export function RegionIcon({
  region,
  size = "sm",
  title
}: {
  region: { flagUrl?: string | null; kind?: string | null; code?: string | null };
  size?: "xs" | "sm" | "md" | "lg";
  title?: string;
}) {
  const dims =
    size === "xs"
      ? { w: 14, h: 10, cls: "h-2.5 w-3.5", svg: 11 }
      : size === "md"
        ? { w: 18, h: 13, cls: "h-3.5 w-4.5", svg: 13 }
        : size === "lg"
          ? { w: 22, h: 16, cls: "h-4 w-5.5", svg: 15 }
          : { w: 16, h: 12, cls: "h-3 w-4", svg: 12 };

  if (region.flagUrl) {
    return (
      <img
        src={region.flagUrl}
        alt={title || ""}
        title={title}
        width={dims.w}
        height={dims.h}
        className={`${dims.cls} shrink-0 rounded-[2px] object-cover ring-1 ring-black/10 dark:ring-white/15`}
      />
    );
  }

  const isLocal = region.kind === "local" || region.code === "LO";
  return (
    <span
      className={`inline-flex ${dims.cls} shrink-0 items-center justify-center text-zinc-500 dark:text-zinc-400`}
      title={title}
      aria-hidden={title ? undefined : true}
    >
      {isLocal ? (
        <svg
          viewBox="0 0 24 24"
          width={dims.svg}
          height={dims.svg}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12l-2 0l9 -9l9 9l-2 0" />
          <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7" />
          <path d="M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6" />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          width={dims.svg}
          height={dims.svg}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8" />
          <path d="M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18" />
        </svg>
      )}
    </span>
  );
}

/** 操作系统图标原语：优先渲染真实系统 Logo SVG，未知系统回退终端图标 */
export function OsIcon({
  os,
  size = "sm"
}: {
  os: { iconUrl?: string | null; platform?: string | null };
  size?: "sm" | "md";
}) {
  const px = size === "md" ? 14 : 12;
  const cls = size === "md" ? "h-3.5 w-3.5" : "h-3 w-3";
  if (os.iconUrl) {
    const invertInDark = /\/(apple|linux)\.svg(?:$|[?#])/i.test(os.iconUrl);
    return (
      <img
        src={os.iconUrl}
        alt=""
        width={px}
        height={px}
        className={`${cls} shrink-0 object-contain${invertInDark ? " dark:invert dark:opacity-90" : ""}`}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={px}
      height={px}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`${cls} shrink-0 text-zinc-400 dark:text-zinc-500`}
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 9l3 3l-3 3M13 15h4" />
    </svg>
  );
}

/** 统一资源门禁 / 错误 / 空态提示框 */
export function ResourceBanner({
  title,
  detail,
  onRetry,
  actionLabel = "重新加载"
}: {
  title: string;
  detail?: string;
  onRetry?: () => void;
  actionLabel?: string;
}) {
  return (
    <div className="ds-surface rounded-xl border px-5 py-8 text-center">
      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{title}</p>
      {detail && <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">{detail}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
