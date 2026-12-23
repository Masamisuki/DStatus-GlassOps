import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  Formatted,
  HomeQueryValue,
  OverviewValue,
  SortKey,
  ThemeConfig
} from "../dstatus-theme";
import {
  DEFAULT_OVERVIEW_CARD_ORDER_TEXT,
  getSdk,
  MetricBar,
  NumCell,
  OVERVIEW_CARD_KEYS,
  useResource,
  useStore,
  useThemeSettings,
  type OverviewCardKey
} from "../sdk";
import { RegionFilterStrip, WorldMapPanel } from "./WorldMapPanel";

interface SpeedSample {
  t: number;
  /** 单向缺数为 null，走势断线显示，绝不按 0 画 */
  inBps: number | null;
  outBps: number | null;
}

/** 走势横轴固定 30 格，一次推送占一格：先从左往右画满，之后整体左移，线不会被反复拉伸 */
const TREND_SLOTS = 30;
/** 超过这么久没有新数据（切到别的页、断线），回来后重新画，不把前后两段硬连成一条线 */
const TREND_GAP_MS = 20_000;
const TREND_W = 120;
const TREND_H = 28;

/** 模块级缓冲：短暂切页返回时保留走势，只记真实推送，不造历史 */
const trend = { samples: [] as SpeedSample[], ceiling: 0 };

function recordSpeed(inBps: number | null, outBps: number | null) {
  if (inBps !== null || outBps !== null) {
    const now = Date.now();
    const next: SpeedSample = {
      t: now,
      inBps: inBps === null ? null : Math.max(0, inBps),
      outBps: outBps === null ? null : Math.max(0, outBps)
    };
    const last = trend.samples[trend.samples.length - 1];
    if (last && now - last.t > TREND_GAP_MS) trend.samples.length = 0;
    if (last && now - last.t < 900) trend.samples[trend.samples.length - 1] = next;
    else trend.samples.push(next);
    if (trend.samples.length > TREND_SLOTS) trend.samples.shift();

    // 纵轴从 0 起、上下行共用一个量程；只在峰值顶破或回落到四成以下时换档，平稳时线不上下乱跳
    let peak = 0;
    for (const s of trend.samples) peak = Math.max(peak, s.inBps ?? 0, s.outBps ?? 0);
    if (peak > trend.ceiling || peak < trend.ceiling * 0.4) trend.ceiling = peak * 1.25;
  }
  return { samples: [...trend.samples], ceiling: trend.ceiling || 1 };
}

/** 同步读取并监听媒体查询，避免不同宽度间切换时产生闪跳 */
function useMediaMatch(query: string, fallback = false): boolean {
  const [matched, setMatched] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(query).matches
      : fallback
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(query);
    setMatched(mql.matches);
    const onChange = (e: MediaQueryListEvent) => setMatched(e.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);

  return matched;
}

const TILE_LABEL = "h-4 truncate text-xs leading-4 font-medium tracking-wide text-zinc-500 dark:text-zinc-400";
const TILE_SUB = "mt-1 flex items-start gap-x-2 text-xs leading-4 tabular-nums";
const DASH_CARD =
  "ds-surface group relative flex min-h-[88px] min-w-0 flex-col justify-between gap-1 rounded-xl border p-3 text-left transition-colors hover:border-zinc-300 dark:hover:border-zinc-700 xl:min-h-[96px]";

/** 首排主数字：数字立住焦点，单位柔和退后 */
function HeroNumber({
  value,
  size = "hero",
  accentClass = "text-zinc-950 dark:text-zinc-50",
  prefix
}: {
  value: Pick<Formatted, "num" | "unit" | "fullText">;
  size?: "hero" | "xl" | "compact" | "xs";
  accentClass?: string;
  /** 货币符号等小号前缀，与其它卡的单位小字同规格 */
  prefix?: string;
}) {
  const numClass =
    size === "xl"
      ? "text-[30px] lg:text-[34px] font-semibold tracking-tight leading-none"
      : size === "compact"
        ? "text-[21px] sm:text-2xl font-semibold tracking-tight leading-none"
        : size === "xs"
          ? "text-[18.5px] font-semibold tracking-tight leading-none"
          : "text-2xl sm:text-[30px] font-semibold tracking-tight leading-none";
  const unitClass =
    size === "compact" || size === "xs"
      ? "ml-0.5 text-[10px] sm:text-[11px] font-normal text-zinc-400 dark:text-zinc-500"
      : "ml-1 text-xs sm:text-[13px] font-normal text-zinc-400 dark:text-zinc-500";

  return (
    <span
      className={`inline-flex items-baseline tabular-nums whitespace-nowrap ${accentClass}`}
      title={value.fullText}
    >
      {prefix && (
        <span className="mr-0.5 text-[11px] font-normal text-zinc-400 dark:text-zinc-500">
          {prefix}
        </span>
      )}
      <span className={numClass}>{value.num}</span>
      {value.unit && <span className={unitClass}>{value.unit}</span>}
    </span>
  );
}

/** 贴在数字下方的迷你走势：单色细线，末端一个点标出「现在」，悬停读历史值；不足两个点时什么都不画 */
function TrendLine({
  values,
  ceiling,
  live,
  hoverIdx,
  onHoverIdx
}: {
  values: Array<number | null>;
  ceiling: number;
  live: boolean;
  hoverIdx: number | null;
  onHoverIdx: (idx: number | null) => void;
}) {
  const ds = getSdk();
  const plotRef = useRef<HTMLDivElement>(null);
  const n = values.length;
  const xPct = (i: number) => (i / (TREND_SLOTS - 1)) * 100;
  const yPct = (v: number) => (1 - Math.min(1, v / ceiling)) * 100;

  const padded: Array<number | null> = [
    ...values,
    ...new Array<null>(Math.max(0, TREND_SLOTS - n)).fill(null)
  ];
  const line =
    n >= 2 ? ds.sparkline(padded, { width: TREND_W, height: TREND_H, min: 0, max: ceiling }) : "";
  const markIdx = hoverIdx !== null && hoverIdx < n ? hoverIdx : n - 1;
  const scrubbing = markIdx !== n - 1;
  const markValue = markIdx >= 0 ? values[markIdx] : null;

  return (
    <div
      role="img"
      aria-label="速率变化趋势"
      className="h-full w-full max-w-[220px]"
      onMouseMove={(e) => {
        const rect = plotRef.current?.getBoundingClientRect();
        if (!rect || !line) return;
        const idx = Math.round(((e.clientX - rect.left) / rect.width) * (TREND_SLOTS - 1));
        onHoverIdx(Math.max(0, Math.min(n - 1, idx)));
      }}
      onMouseLeave={() => onHoverIdx(null)}
    >
      <div ref={plotRef} className="relative mx-1 h-full text-zinc-700 dark:text-zinc-300">
        <svg
          viewBox={`0 0 ${TREND_W} ${TREND_H}`}
          preserveAspectRatio="none"
          className="block h-full w-full overflow-visible"
          aria-hidden="true"
        >
          {line && (
            <path
              d={line}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {line && scrubbing && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-zinc-300 dark:bg-zinc-700"
            style={{ left: `${xPct(markIdx)}%` }}
          />
        )}
        {line && markValue !== null && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white dark:ring-zinc-950 ${
              scrubbing
                ? "bg-zinc-900 dark:bg-zinc-100"
                : live
                  ? "bg-emerald-500"
                  : "bg-zinc-400 dark:bg-zinc-600"
            }`}
            style={{ left: `${xPct(markIdx)}%`, top: `${yPct(markValue)}%` }}
          />
        )}
      </div>
    </div>
  );
}

/** 单张实时速率卡（实时下行 / 实时上行各自独立成卡，便于和原版一样自由排序） */
function SpeedTile({
  kind,
  speed,
  live
}: {
  kind: "in" | "out";
  speed: OverviewValue["speed"];
  live: boolean;
}) {
  const fm = getSdk().format;
  const [{ samples: recorded, ceiling }, setTrend] = useState(() =>
    recordSpeed(speed.in, speed.out)
  );
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    setTrend(recordSpeed(speed.in, speed.out));
  }, [speed.in, speed.out]);

  const samples = speed.in === null && speed.out === null ? [] : recorded;
  const latest = samples[samples.length - 1];
  const at = hoverIdx !== null && hoverIdx < samples.length - 1 ? samples[hoverIdx] : null;
  const ago = at && latest ? `${fm.duration(Math.round((latest.t - at.t) / 1000)).text}前` : "";
  const values = samples.map((s) => (kind === "in" ? s.inBps : s.outBps));
  const value = at ? (kind === "in" ? at.inBps : at.outBps) : kind === "in" ? speed.in : speed.out;
  const arrow = kind === "in" ? "↓" : "↑";
  const side = kind === "in" ? "下行" : "上行";

  return (
    <>
      <div className={TILE_LABEL}>
        {at ? `${arrow} ${side} · ${ago}` : `${arrow} 实时${side}`}
      </div>
      <div className="mt-0.5">
        <HeroNumber value={fm.speed(value)} size="compact" />
      </div>
      <div className="mt-0.5 h-4 w-full">
        <TrendLine
          values={values}
          ceiling={ceiling}
          live={live}
          hoverIdx={hoverIdx}
          onHoverIdx={setHoverIdx}
        />
      </div>
    </>
  );
}

/**
 * 首页概况（方案 C · 全宽度自适应架构）：
 * - 桌面宽屏（>=1024px）：中轴大球双翼舞台（max-w-[1180px]），左翼读数 / 中轴大球底缘沉入居中地区条 / 右翼右对齐实时流速与到期
 * - 平板与半屏（640–1023px）：左侧垂直读数配重 + 右侧贴底大球刻意右缘微遮渐隐，2D 模式自动垂直居中收拢
 * - 手机与极窄屏（<640px，含 390px 与 320px）：上方全宽流式双排读数 + 下方水平严格居中球体（或随 2D 自动切换紧凑横幅零留白）
 * - 关闭地图或手机隐藏地图时自动收敛为平衡网格；到期明细弹窗层级永远高于地图与地区筛选条
 */
export function HomeDashboard({
  ov,
  cfg,
  settings,
  query,
  hasActiveFilters,
  hoveredRegion,
  onHoverRegion,
  onToggleRegion,
  onApplySort
}: {
  ov: OverviewValue;
  /** config / themeSettings 由 HomePage 订阅一次后下传，避免与父级重复订阅同一 store */
  cfg: ThemeConfig;
  settings: ReturnType<typeof useThemeSettings>;
  query: HomeQueryValue;
  hasActiveFilters: boolean;
  hoveredRegion: string | null;
  onHoverRegion: (code: string | null) => void;
  onToggleRegion: (code: string) => void;
  onApplySort: (by: SortKey, explicitDir?: "asc" | "desc") => void;
}) {
  const ds = getSdk();
  const fm = ds.format;
  const conn = useStore(ds.connection);
  const features = useStore(ds.features);
  const nodesRes = useResource(ds.nodes);
  const assetRes = useResource(ds.assetPreview);
  const assetDisplay = useStore(ds.preferences.assetDisplay);

  const isTabletUp = useMediaMatch("(min-width: 640px)", true);

  const [mapView, setMapView] = useState<"2d" | "3d">(cfg.home.regionMap.view);
  useEffect(() => {
    setMapView(cfg.home.regionMap.view);
  }, [cfg.home.regionMap.view]);

  const [expiryOpen, setExpiryOpen] = useState(false);
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  const expiryBoxRef = useRef<HTMLDivElement>(null);

  const assetAnimated = Boolean(cfg.home.assetPreview.animation && assetRes.data?.ratePerSecond);
  useEffect(() => {
    if (!assetAnimated) return;
    const id = window.setInterval(() => setNowSec(Date.now() / 1000), 1000);
    return () => window.clearInterval(id);
  }, [assetAnimated]);

  useEffect(() => {
    if (!expiryOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (expiryBoxRef.current && !expiryBoxRef.current.contains(e.target as Node)) {
        setExpiryOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpiryOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [expiryOpen]);

  const showNodes = cfg.home.nodesEnabled;
  const assetAllowed = Boolean(
    cfg.home.assetPreview.visible &&
      features["asset-preview"]?.availability === "ok" &&
      assetRes.availability === "ok"
  );
  const showAssetSlot = Boolean(
    assetAllowed &&
      (assetRes.data
        ? assetRes.data.coverage !== "empty"
        : assetRes.phase === "loading" && ov.total > 0)
  );
  const mapVisible = Boolean(
    ov.regions.length > 0 &&
      cfg.home.regionMap.enabled &&
      features["region-map"]?.availability === "ok"
  );
  const showMapStage = mapVisible && (isTabletUp || !cfg.home.regionMap.hideMobile);
  const regionsVisible = Boolean(cfg.home.region.enabled && ov.regions.length > 0);

  const assetData =
    showAssetSlot && assetRes.data && assetRes.data.coverage !== "empty" ? assetRes.data : null;
  const assetDigits = cfg.home.assetPreview.digits ?? 2;
  const assetElapsed =
    assetData && assetAnimated && assetData.calculatedAt !== null
      ? Math.max(0, Math.min(3600, nowSec - assetData.calculatedAt))
      : 0;
  const assetDelta =
    assetData && assetElapsed > 0 && assetData.ratePerSecond
      ? assetElapsed * assetData.ratePerSecond
      : 0;
  const isRemaining = assetDisplay === "remaining";
  const assetAmount = assetData
    ? isRemaining
      ? assetData.remaining !== null
        ? Math.max(0, assetData.remaining - assetDelta)
        : null
      : assetData.created !== null
        ? assetData.created + assetDelta
        : null
    : null;

  const periodRatio =
    ov.periodTraffic.used !== null &&
    ov.periodTraffic.limit !== null &&
    ov.periodTraffic.limit > 0
      ? Math.min(100, (ov.periodTraffic.used / ov.periodTraffic.limit) * 100)
      : null;

  const expiredCount = ov.expiryCounts.expired;
  const within7dCount = ov.expiryCounts.within7d;
  const within30dCount = ov.expiryCounts.within30d;
  // expiryCounts 是累积窗口（30 天含 7 天），expiringSoon 只含 7 天内未过期节点。
  // 标题/副文案/弹窗统一按 已过期 / 7 天内 / 8–30 天 三段拆分，避免 8–30 天时
  // 标题说「N 台 30 天内」、副文案却说「未来 30 天无到期」、弹窗为空的自相矛盾。
  const within8to30Count = Math.max(0, within30dCount - within7dCount);
  const hasExpiryAlert = expiredCount > 0 || within7dCount > 0 || within30dCount > 0;
  const nextExpiry = ov.expiringSoon[0] ?? null;

  const selectedRegions = query.regions ?? [];
  const isLive =
    ov.online > 0 &&
    conn.state !== "offline" &&
    conn.state !== "reconnecting" &&
    !conn.paused;

  const renderNodesTile = (size: "hero" | "xl" | "compact" | "xs") =>
    showNodes ? (
      <div className="min-w-0">
        <div className={TILE_LABEL}>
          {query.status === "online" ? "在线节点 · 仅看在线" : "在线节点"}
        </div>
        <button
          type="button"
          aria-pressed={query.status === "online"}
          onClick={() => ds.homeQuery.set({ status: query.status === "online" ? "all" : "online" })}
          title="点击切换仅看在线节点"
          className="mt-1 block cursor-pointer text-left"
        >
          <HeroNumber
            size={size}
            value={{
              num: String(ov.online),
              unit: `/ ${ov.total}`,
              fullText: `${ov.online} / ${ov.total} 在线`
            }}
          />
        </button>
        <div className={TILE_SUB}>
          {ov.offline > 0 ? (
            <button
              type="button"
              aria-pressed={query.status === "offline"}
              onClick={() =>
                ds.homeQuery.set({
                  status: query.status === "offline" ? "all" : "offline"
                })
              }
              className={`-mx-1.5 shrink-0 rounded px-1.5 font-medium text-rose-600 dark:text-rose-400 cursor-pointer ${
                query.status === "offline" ? "bg-rose-500/15" : "hover:bg-rose-500/10"
              }`}
            >
              {ov.offline} 离线
            </button>
          ) : (
            <span className="text-zinc-400 dark:text-zinc-500">
              {ov.total === 0 ? "暂无节点" : "全部在线"}
            </span>
          )}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => ds.homeQuery.reset()}
              className="shrink-0 whitespace-nowrap text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
            >
              清除筛选
            </button>
          )}
        </div>
      </div>
    ) : null;

  // 配额/今日流量口径：periodTraffic 只合计有正配额且可读节点，unreadableCount 为被排除台数；
  // 全部不可读（nodeCount=0 且 readState 非 ok / 有不可读台数）绝不能伪装成「无配额」去显示累计流量。
  // todayTraffic 部分可读时 nodeCount < total，须标注部分，不能当全站今日量。
  const pt = ov.periodTraffic;
  const quotaAllUnreadable =
    pt.nodeCount === 0 && (pt.unreadableCount > 0 || pt.readState !== "ok");
  const todayPartial = ov.total > 0 && ov.todayTraffic.nodeCount < ov.total;
  const todayText =
    ov.todayTraffic.used === null
      ? ov.todayTraffic.readState === "error" || ov.todayTraffic.readState === "no-data"
        ? "今日 —（读取失败）"
        : "今日 —"
      : `今日 ${fm.bytes(ov.todayTraffic.used).text}${
          todayPartial ? `（部分 ${ov.todayTraffic.nodeCount}/${ov.total} 台）` : ""
        }`;
  const quotaPartialNote =
    pt.unreadableCount > 0 ? `配额部分 · ${pt.unreadableCount} 台不可读` : "";

  const trafficTile = showNodes ? (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
        <span
          className="truncate"
          title={
            pt.nodeCount > 0 || quotaAllUnreadable
              ? `各节点账期可能不同${quotaPartialNote ? `；${quotaPartialNote}` : ""}`
              : "仅在线节点、开机以来累计"
          }
        >
          {pt.nodeCount > 0
            ? `配额流量 (${pt.nodeCount} 台${pt.unreadableCount > 0 ? ` · ${pt.unreadableCount} 台不可读` : ""})`
            : quotaAllUnreadable
              ? "配额流量"
              : "累计流量 · 在线开机"}
        </span>
        {pt.highUsageCount > 0 && (
          <button
            type="button"
            onClick={() => onApplySort(pt.suggestedSort, "asc")}
            className="shrink-0 text-[10px] font-medium text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
          >
            {pt.highUsageCount} 台超 80%
          </button>
        )}
      </div>
      {pt.nodeCount > 0 ? (
        <>
          <div className="mt-0.5 flex items-baseline gap-1 truncate text-[13px] tabular-nums">
            <strong className="font-semibold text-zinc-950 dark:text-zinc-50">
              <NumCell value={fm.bytes(pt.used)} align="left" />
            </strong>
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
              / {pt.limit === null ? "—" : fm.bytes(pt.limit).text}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
            {periodRatio !== null && (
              <span className="w-12 sm:w-16 shrink-0">
                <MetricBar
                  percent={periodRatio}
                  severity={
                    periodRatio >= 90 ? "critical" : periodRatio >= 80 ? "warn" : "ok"
                  }
                  heightClass="h-1"
                  tone="monochrome"
                />
              </span>
            )}
            <span className="truncate" title={quotaPartialNote || undefined}>
              {todayText}
              {quotaPartialNote ? ` · ${quotaPartialNote}` : ""}
            </span>
          </div>
        </>
      ) : quotaAllUnreadable ? (
        <>
          <div className="mt-0.5 truncate text-[13px] font-semibold tabular-nums text-zinc-400 dark:text-zinc-500">
            —
          </div>
          <div className="mt-0.5 truncate text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
            {pt.readState === "loading" || pt.readState === "pending"
              ? "配额读取中…"
              : `配额读取失败${pt.unreadableCount > 0 ? ` · ${pt.unreadableCount} 台不可读` : ""}`}
            {` · ${todayText}`}
          </div>
        </>
      ) : (
        <>
          <div className="mt-0.5 truncate text-[13px] font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
            ↓ {ov.traffic.in === null ? "—" : fm.bytes(ov.traffic.in).text} · ↑{" "}
            {ov.traffic.out === null ? "—" : fm.bytes(ov.traffic.out).text}
            {(ov.traffic.in === null) !== (ov.traffic.out === null) ? "（部分缺数）" : ""}
          </div>
          <div className="mt-0.5 truncate text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
            {todayText}
          </div>
        </>
      )}
    </div>
  ) : null;

  const assetFmt = assetData ? fm.money(assetAmount, assetData.currency, assetDigits) : null;
  // fm.money 的 num 形如「¥852.23」：拆出货币符号作小号前缀，数字与其它总览卡同规格大字
  const assetNumMatch = assetFmt?.num.match(/^([^0-9.\-]*)([\s\S]*)$/);
  const assetPrefix = assetNumMatch?.[1]?.trim() || undefined;
  const assetNumRaw = assetNumMatch?.[2] || assetFmt?.num || "—";
  // 剩余价值千分位：fm.money 若已带分隔符则原样保留，纯数字串才补分组
  const assetNum = /^-?\d+(\.\d+)?$/.test(assetNumRaw)
    ? assetNumRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
    : assetNumRaw;
  const assetTile = showAssetSlot ? (
    <div className="min-w-0">
      <button
        type="button"
        disabled={!assetData}
        onClick={() =>
          assetData && ds.preferences.assetDisplay.set(isRemaining ? "created" : "remaining")
        }
        title="点击切换「剩余价值 / 已创造价值」"
        className="group flex h-4 items-center gap-1.5 text-xs leading-4 font-medium tracking-wide text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer disabled:cursor-default"
      >
        <span className="truncate">{isRemaining ? "当前剩余价值" : "累计已创造价值"}</span>
        <span className="shrink-0 rounded border border-zinc-200 dark:border-zinc-800 px-1 py-0 text-[9px] leading-3.5 text-zinc-400 group-hover:border-zinc-400 dark:group-hover:border-zinc-600">
          切换
        </span>
      </button>
      <div className="mt-0.5 min-w-0 truncate">
        {assetFmt ? (
          <HeroNumber
            size="compact"
            prefix={assetPrefix}
            value={{ num: assetNum, unit: assetFmt.unit, fullText: assetFmt.fullText }}
          />
        ) : (
          <HeroNumber
            size="compact"
            value={{ num: "—", unit: "", fullText: "剩余价值：暂无数据" }}
            accentClass="text-zinc-400 dark:text-zinc-600"
          />
        )}
      </div>
      <div className="mt-0.5 truncate text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
        {assetData && assetData.monthlyCost30d !== null
          ? `月均 ${fm.money(assetData.monthlyCost30d, assetData.currency, assetDigits).text}`
          : "月均 —"}
        {assetData && assetData.coverage !== "complete" && (
          <span className="ml-1.5 text-amber-600 dark:text-amber-400">
            · {fm.state("assetCoverage", assetData.coverage).text}
          </span>
        )}
      </div>
    </div>
  ) : null;

  const renderExpiryTile = (align: "left" | "right", popoverAnchor: "left" | "right" = align) => {
    if (!showNodes) return null;
    const isRight = align === "right";
    return (
      <div ref={expiryBoxRef} className={`relative z-40 min-w-0 ${isRight ? "w-full" : ""}`}>
        <button
          type="button"
          aria-expanded={expiryOpen}
          onClick={() => hasExpiryAlert && setExpiryOpen((v) => !v)}
          className={`group w-full ${isRight ? "text-right" : "text-left"} ${
            hasExpiryAlert ? "cursor-pointer" : "cursor-default"
          }`}
        >
          <div
            className={`flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 ${
              isRight ? "justify-end" : "justify-start"
            }`}
          >
            <span>到期提醒</span>
            {hasExpiryAlert && (
              <svg
                viewBox="0 0 12 12"
                width="11"
                height="11"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className={`opacity-65 transition-transform group-hover:opacity-100 ${
                  expiryOpen ? "rotate-180" : ""
                }`}
              >
                <path d="M3 4.5 6 7.5 9 4.5" />
              </svg>
            )}
          </div>
          <div
            className={`mt-0.5 flex flex-wrap items-baseline gap-x-2 text-[13px] font-semibold tabular-nums ${
              isRight ? "justify-end" : "justify-start"
            }`}
          >
            {expiredCount > 0 && (
              <span className="text-rose-600 dark:text-rose-400">{expiredCount} 已过期</span>
            )}
            {within7dCount > 0 && (
              <span className="text-amber-600 dark:text-amber-400">{within7dCount} 台 7 天内</span>
            )}
            {within8to30Count > 0 && (
              <span className="text-zinc-900 dark:text-zinc-100">
                {within8to30Count} 台 8–30 天内
              </span>
            )}
            {!hasExpiryAlert && (
              <span className="font-normal text-zinc-400 dark:text-zinc-600">暂无临期</span>
            )}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-zinc-400 dark:text-zinc-500">
            {nextExpiry
              ? `${nextExpiry.name} · ${
                  nextExpiry.daysLeft === 0 ? "今日" : `${nextExpiry.daysLeft} 天后`
                }`
              : within8to30Count > 0
                ? `最近一台在 8–30 天内到期${expiredCount > 0 ? `，另有 ${expiredCount} 台已过期` : ""}`
                : expiredCount > 0
                  ? "点击筛选已过期节点"
                  : "未来 30 天无到期节点"}
          </div>
        </button>

        {expiryOpen && hasExpiryAlert && (
          <div
            className={`ds-popover absolute top-full z-50 mt-2 w-[min(18rem,calc(100vw-2rem))] rounded-xl border p-3 text-left shadow-2xl shadow-black/15 dark:shadow-black/60 ${
              popoverAnchor === "right" ? "right-0" : "left-0"
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200">
              <span>近期到期节点</span>
              <span className="flex shrink-0 items-center gap-2">
                {within7dCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setExpiryOpen(false);
                      ds.homeQuery.set({ expiry: "within7d" });
                      onApplySort("expiry", "asc");
                    }}
                    className="text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    筛选 7 天内 →
                  </button>
                )}
                {within8to30Count > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setExpiryOpen(false);
                      ds.homeQuery.set({ expiry: "within30d" });
                      onApplySort("expiry", "asc");
                    }}
                    className="text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    筛选 30 天内 →
                  </button>
                )}
              </span>
            </div>
            <div className="mt-2 space-y-1 text-xs">
              {ov.expiringSoon.length === 0 && within8to30Count > 0 && (
                <div className="rounded-md px-2 py-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  7 天内无到期节点，{within8to30Count} 台在 8–30 天内到期，点击上方筛选查看。
                </div>
              )}
              {ov.expiringSoon.slice(0, 6).map((item) => (
                <a
                  key={item.sid}
                  href={ds.router.href("node", { sid: item.sid })}
                  onClick={() => setExpiryOpen(false)}
                  className="flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <span className="truncate text-zinc-700 dark:text-zinc-300">{item.name}</span>
                  <span className="shrink-0 font-mono text-[11px] text-amber-600 dark:text-amber-400">
                    {item.daysLeft === 0 ? "今日到期" : `${item.daysLeft} 天`}
                  </span>
                </a>
              ))}
              {ov.expiringSoon.length > 6 && (
                <div className="px-2 py-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  另有 {ov.expiringSoon.length - 6} 台 7 天内到期，点击上方筛选查看。
                </div>
              )}
              {within8to30Count > 0 && ov.expiringSoon.length > 0 && (
                <div className="px-2 py-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  另有 {within8to30Count} 台在 8–30 天内到期。
                </div>
              )}
              {expiredCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setExpiryOpen(false);
                    ds.homeQuery.set({ expiry: "expired" });
                    onApplySort("expiry", "asc");
                  }}
                  className="mt-1 w-full rounded-md bg-rose-500/10 px-2 py-1 text-left text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                >
                  另有 {expiredCount} 台已过期，点击查看
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  // 总览卡片：每张卡独立开关 + 顺序（对齐原版 GeneralCardKey 的 generalCard*Enabled / generalCardKeys）
  const cardEnabled: Record<OverviewCardKey, boolean> = {
    memory: settings.overviewShowMemory,
    disk: settings.overviewShowDisk,
    remainingValue: settings.overviewShowRemainingValue,
    totalTraffic: settings.overviewShowTotalTraffic,
    uploadSpeed: settings.overviewShowUploadSpeed,
    downloadSpeed: settings.overviewShowDownloadSpeed,
    onlineNodes: settings.overviewShowNodes,
    trafficQuota: settings.overviewShowTrafficQuota,
    avgCpu: settings.overviewShowAvgCpu,
    expiry: settings.overviewShowExpiry
  };

  // 解析顺序串：逗号/空白分隔，忽略未知与重复项；遗漏的卡片按默认顺序补在末尾
  const orderText =
    (settings.overviewCardOrder ?? DEFAULT_OVERVIEW_CARD_ORDER_TEXT).trim() ||
    DEFAULT_OVERVIEW_CARD_ORDER_TEXT;
  const cardOrder: OverviewCardKey[] = [];
  const keyByLower = new Map<string, OverviewCardKey>(
    OVERVIEW_CARD_KEYS.map((k) => [k.toLowerCase(), k])
  );
  for (const token of orderText.split(/[\s,，;；/|]+/)) {
    const key = keyByLower.get(token.trim().toLowerCase());
    if (key && !cardOrder.includes(key)) cardOrder.push(key);
  }
  for (const key of OVERVIEW_CARD_KEYS) {
    if (!cardOrder.includes(key)) cardOrder.push(key);
  }

  // 内存 / 硬盘：汇总全量节点的已用与总量。百分比与台数必须同口径：
  // 只纳入 used 与 total 都读到的节点（单边缺数按 0 会把百分比算偏），
  // 台数显示实际参与台数，部分缺数时标 N/总台数。
  const nodeList = nodesRes.data?.list ?? [];
  let memoryUsed = 0;
  let memoryTotal = 0;
  let memoryCount = 0;
  let diskUsed = 0;
  let diskTotal = 0;
  let diskCount = 0;
  for (const n of nodeList) {
    if (n.memory && n.memory.used !== null && n.memory.total !== null && n.memory.total > 0) {
      memoryUsed += n.memory.used;
      memoryTotal += n.memory.total;
      memoryCount += 1;
    }
    if (n.disk && n.disk.used !== null && n.disk.total !== null && n.disk.total > 0) {
      diskUsed += n.disk.used;
      diskTotal += n.disk.total;
      diskCount += 1;
    }
  }

  const renderUsageTile = (label: string, used: number, total: number, count: number) => {
    if (total <= 0 || count === 0) {
      return (
        <div className="min-w-0">
          <div className={TILE_LABEL}>{label}</div>
          <div className="mt-0.5">
            <HeroNumber
              size="compact"
              value={{ num: "—", unit: "", fullText: `${label}：暂无数据` }}
            />
          </div>
          <div className="mt-0.5 truncate text-[11px] text-zinc-400 dark:text-zinc-500">
            {nodesRes.error && !nodesRes.data
              ? "节点数据读取失败"
              : nodesRes.phase === "loading" && !nodesRes.data
                ? "读取中…"
                : "暂无采样"}
          </div>
        </div>
      );
    }
    const usedFmt = fm.bytes(used);
    const totalFmt = fm.bytes(total);
    const pct = Math.round((used / total) * 100);
    const partial = count < nodeList.length;
    return (
      <div className="min-w-0">
        <div className={TILE_LABEL}>{label}</div>
        <div className="mt-0.5">
          <HeroNumber
            size="compact"
            value={{
              num: usedFmt.num,
              unit: `${usedFmt.unit} / ${totalFmt.text}`,
              fullText: `${label} ${usedFmt.text} / ${totalFmt.text}（${pct}%）`
            }}
          />
        </div>
        <div
          className="mt-0.5 truncate text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500"
          title={partial ? `仅 ${count}/${nodeList.length} 台读数完整，其余缺数未计入` : undefined}
        >
          已用 {pct}% · {partial ? `${count}/${nodeList.length} 台（部分）` : `${count} 台`}
        </div>
      </div>
    );
  };

  // 累计流量口径：仅在线节点、开机以来累计（SDK OverviewValue.traffic）。
  // 单向缺数时总和未知，显示 — 并标注部分缺数，绝不按 0 相加低估。
  // 注：OverviewValue.traffic 不带 unitBase，聚合值只能用默认进位；
  // 单节点累计已在卡片里传 node.traffic.unitBase。
  const totalTrafficPartial = (ov.traffic.in === null) !== (ov.traffic.out === null);
  const totalTrafficValue =
    ov.traffic.in === null || ov.traffic.out === null
      ? null
      : ov.traffic.in + ov.traffic.out;
  const totalTrafficTile = (
    <div className="min-w-0" title="仅在线节点、开机以来累计流量">
      <div className={TILE_LABEL}>累计流量 · 在线开机</div>
      <div className="mt-0.5">
        <HeroNumber size="compact" value={fm.bytes(totalTrafficValue)} />
      </div>
      <div className="mt-0.5 truncate text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
        ↑ {ov.traffic.out === null ? "—" : fm.bytes(ov.traffic.out).text} · ↓{" "}
        {ov.traffic.in === null ? "—" : fm.bytes(ov.traffic.in).text}
        {totalTrafficPartial ? "（部分缺数）" : ""}
      </div>
    </div>
  );

  const avgCpu = ov.resources.cpuAvg;
  const avgCpuTile = (
    <div className="min-w-0">
      <div className={TILE_LABEL}>平均 CPU</div>
      <div className="mt-0.5">
        <HeroNumber
          size="compact"
          value={{
            num: avgCpu === null ? "—" : avgCpu.toFixed(1),
            unit: avgCpu === null ? "" : "%",
            fullText: avgCpu === null ? "平均 CPU：暂无采样" : `平均 CPU ${avgCpu.toFixed(1)}%`
          }}
        />
      </div>
      <div className="mt-0.5 truncate text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
        {ov.resources.highLoadDisplayCount > 0
          ? `${ov.resources.highLoadDisplayCount} 台高负载`
          : "在线节点均值"}
      </div>
    </div>
  );

  const cardContent: Record<OverviewCardKey, ReactNode> = {
    memory: renderUsageTile("内存用量", memoryUsed, memoryTotal, memoryCount),
    disk: renderUsageTile("硬盘用量", diskUsed, diskTotal, diskCount),
    remainingValue: showAssetSlot ? assetTile : null,
    totalTraffic: totalTrafficTile,
    uploadSpeed: <SpeedTile kind="out" speed={ov.speed} live={isLive} />,
    downloadSpeed: <SpeedTile kind="in" speed={ov.speed} live={isLive} />,
    onlineNodes: showNodes ? renderNodesTile("compact") : null,
    trafficQuota: showNodes ? trafficTile : null,
    avgCpu: avgCpuTile,
    expiry: showNodes ? renderExpiryTile("left") : null
  };

  const visibleCards = cardOrder
    .filter((key) => cardEnabled[key] && cardContent[key] !== null)
    .map((key) => (
      <div key={key} data-card-key={key} className={DASH_CARD}>
        {cardContent[key]}
      </div>
    ));

  const cardCount = visibleCards.length;
  const gridColsClass =
    cardCount <= 1
      ? "grid-cols-1"
      : cardCount === 2 || cardCount === 4
        ? "grid-cols-2"
        : "grid-cols-2 sm:grid-cols-3";

  const cardsGrid =
    cardCount > 0 ? (
      <div className={`grid content-start gap-2 ${gridColsClass}`}>{visibleCards}</div>
    ) : null;

  const sideLayout = showMapStage && cardCount > 0;

  const mapStage = showMapStage ? (
    <div
      className={`relative z-5 min-w-0 ${
        mapView === "3d"
          ? `ds-globe-stage h-[min(86vw,340px)] w-full sm:h-[min(60vw,520px,max(320px,calc(100svh_-_8rem)))] ${
              sideLayout
                ? "lg:ds-globe-bleed lg:absolute lg:left-1/2 lg:top-0 lg:h-auto lg:aspect-square lg:w-[min(36vw,calc(100svh_-_9rem),40rem)] lg:max-w-full lg:-translate-x-1/2"
                : "lg:mx-auto lg:aspect-square lg:h-[min(36vw,calc(100svh_-_9rem),40rem)] lg:w-[min(36vw,calc(100svh_-_9rem),40rem)]"
            }`
          : `aspect-[2.35/1] max-h-[230px] w-full md:aspect-[2.1/1] ${
              sideLayout ? "lg:absolute lg:inset-x-0 lg:top-0 lg:h-auto lg:max-h-none lg:aspect-[2.1/1]" : ""
            }`
      }`}
    >
      <WorldMapPanel
        variant="embedded"
        viewMode={mapView}
        onViewModeChange={setMapView}
        fadeBottom={regionsVisible}
        regions={ov.regions}
        selectedRegions={selectedRegions}
        hoveredRegion={hoveredRegion}
        onHoverRegion={onHoverRegion}
        onToggleRegion={onToggleRegion}
        showRegionPills={false}
        suppressIdleLabels={false}
      />
    </div>
  ) : null;

  const regionStrip = regionsVisible ? (
    <RegionFilterStrip
      regions={ov.regions}
      selectedRegions={selectedRegions}
      hoveredRegion={hoveredRegion}
      onHoverRegion={onHoverRegion}
      onToggleRegion={onToggleRegion}
      centered
    />
  ) : null;

  if (cardCount === 0 && !showMapStage && !regionsVisible) return null;

  return (
    <section
      aria-label="集群实时概况"
      className="ds-hero-canvas relative z-0 overflow-x-clip pb-3 border-b border-zinc-200/80 dark:border-zinc-800/80 lg:pb-0 lg:border-b-0"
    >
      <div className="w-full">
        {sideLayout ? (
          /* 对齐原版：左 6 列卡片 + 地区快筛（自上而下），右 6 列大地球（≥1800px 为 5/7）。
             桌面端卡片与地球顶部对齐，地球向下延伸并被下方节点列表自然覆盖，页面不再上下留白 */
          <div className="grid grid-cols-12 gap-x-2 gap-y-3 lg:items-start">
            <div className={`relative z-10 order-2 col-span-12 min-w-0 lg:order-1 lg:col-span-6 min-[1800px]:col-span-5 ${mapView === "3d" ? "-mt-16 sm:-mt-40 lg:mt-0" : ""}`}>
              {cardsGrid}
              {regionStrip && <div className="mt-2 flex w-full">{regionStrip}</div>}
            </div>
            <div className="relative order-1 col-span-12 min-w-0 lg:order-2 lg:col-span-6 min-[1800px]:col-span-7">
              {mapStage}
            </div>
          </div>
        ) : (
          <>
            {showMapStage ? mapStage : cardCount > 0 ? cardsGrid : null}
            {regionStrip && (
              <div className={`relative z-20 mt-3 flex justify-center`}>{regionStrip}</div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
