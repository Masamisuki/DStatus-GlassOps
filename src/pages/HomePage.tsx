import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type {
  ExpiryFilter,
  HomeMemoryValue,
  HomeNetworkMode,
  IspRouteTier,
  NetworkBucket,
  NetworkView,
  NodeView,
  SortKey,
  ThemeConfig
} from "../dstatus-theme";
import type { CardSize } from "../sdk";
import {
  getSdk,
  MetricBar,
  NumCell,
  OsIcon,
  PurchaseBar,
  RegionIcon,
  ResourceBanner,
  severityTone,
  TagPill,
  useConfig,
  useResource,
  useStore,
  useThemeSettings
} from "../sdk";
import { HomeDashboard } from "../components/HomeDashboard";
import { IspTrendBars } from "../components/IspTrendBars";
import { ProviderIcon } from "../components/ProviderIcon";

const EXPIRY_OPTIONS: Array<{ id: ExpiryFilter; label: string }> = [
  { id: "all", label: "全部到期" },
  { id: "expired", label: "已过期" },
  { id: "within3d", label: "3 天内" },
  { id: "within7d", label: "7 天内" },
  { id: "within30d", label: "30 天内" }
];

const HEALTH_FILTERS: Array<{ id: NodeView["health"]["level"]; label: string }> = [
  { id: "ok", label: "正常" },
  { id: "warn", label: "警告" },
  { id: "critical", label: "严重" },
  { id: "offline", label: "离线" }
];

/** 四档卡片网格：列宽与间距对齐 Komari GlassOps 的 nodeCardSize */
const CARD_GRID_CLASS: Record<CardSize, string> = {
  mini: "gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))]",
  compact: "gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))]",
  comfortable: "gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,420px),1fr))]",
  large: "gap-5 grid-cols-[repeat(auto-fill,minmax(min(100%,480px),1fr))]"
};

/** 三网简称：站点常把探测目标命名为「广西电信」等，卡片里统一精简为电信/联通/移动，全名放进 title */
const ISP_SHORT_NAME: Record<string, string> = {
  telecom: "电信",
  unicom: "联通",
  mobile: "移动"
};

function ispShortName(isp: { code: string; isp: string }): string {
  return ISP_SHORT_NAME[isp.code] ?? isp.isp;
}

/** 迷你卡片三网行下方的单指标历史色带（对齐原版 Komari PingHistoryStrip：等高色块，而非按数值起伏） */
function miniLatencyColor(ms: number): string {
  if (ms <= 60) return "var(--signal-1)";
  if (ms <= 100) return "var(--signal-2)";
  if (ms <= 160) return "var(--signal-3)";
  if (ms <= 200) return "var(--signal-4)";
  return "var(--signal-5)";
}

/** 数值文字按档变色（对齐用户 Komari 主题）：延迟 ≤60/100/160/200 五档，丢包 ≤1/3/6/9 五档 */
function latencyToneClass(ms: number | null): string {
  if (ms === null) return "text-zinc-400 dark:text-zinc-500";
  if (ms <= 60) return "text-[var(--signal-text-1)]";
  if (ms <= 100) return "text-[var(--signal-text-2)]";
  if (ms <= 160) return "text-[var(--signal-text-3)]";
  if (ms <= 200) return "text-[var(--signal-text-4)]";
  return "text-[var(--signal-text-5)]";
}

function lossToneClass(loss: number | null): string {
  if (loss === null) return "text-zinc-400 dark:text-zinc-500";
  if (loss <= 1) return "text-[var(--signal-text-1)]";
  if (loss <= 3) return "text-[var(--signal-text-2)]";
  if (loss <= 6) return "text-[var(--signal-text-3)]";
  if (loss <= 9) return "text-[var(--signal-text-4)]";
  return "text-[var(--signal-text-5)]";
}

/** 丢包格子与丢包数字同档同色（Komari 五档 signal） */
function miniLossColor(loss: number): string {
  if (loss <= 1) return "var(--signal-1)";
  if (loss <= 3) return "var(--signal-2)";
  if (loss <= 6) return "var(--signal-3)";
  if (loss <= 9) return "var(--signal-4)";
  return "var(--signal-5)";
}

function MiniMetricBars({ buckets, metric }: { buckets: NetworkBucket[]; metric: "latency" | "loss" }) {
  if (!buckets.length) return null;
  return (
    <div className="flex h-2 w-full items-stretch gap-[1px]" aria-hidden="true">
      {buckets.map((b, idx) => {
        const noData = b.state === "no-data";
        if (metric === "latency") {
          const cls =
            noData || b.latencyMs === null
              ? "bg-zinc-600/15 dark:bg-zinc-300/15"
              : undefined;
          return (
            <span
              key={b.startAt || idx}
              className={`min-w-0 flex-1 rounded-[1px] ${cls ?? ""}`}
              style={cls ? undefined : { backgroundColor: miniLatencyColor(b.latencyMs!) }}
            />
          );
        }
        const cls =
          noData || b.lossPct === null
            ? "bg-zinc-600/15 dark:bg-zinc-300/15"
            : b.state === "unresponsive"
              ? "bg-red-400"
              : undefined;
        return (
          <span
            key={b.startAt || idx}
            className={`min-w-0 flex-1 rounded-[1px] ${cls ?? ""}`}
            style={cls ? undefined : { backgroundColor: miniLossColor(b.lossPct!) }}
          />
        );
      })}
    </div>
  );
}

function routeTierClass(tier: IspRouteTier): string {
  switch (tier) {
    case "premium":
      return "text-emerald-600 dark:text-emerald-400";
    case "optimized":
      return "text-zinc-600 dark:text-zinc-300";
    case "weak":
      return "text-amber-600 dark:text-amber-400";
    default:
      return "text-zinc-400 dark:text-zinc-500";
  }
}

type ThemeSettingsValue = ReturnType<typeof useThemeSettings>;

/**
 * 手动价格查找：必须查自有属性。节点名恰为 toString / constructor 等时，
 * 直接 priceOverrides[name] 会拿到 Object.prototype 上的函数/对象，
 * 当作 React 子节点渲染直接崩溃；无手动价时应返回 undefined。
 */
function manualPrice(settings: ThemeSettingsValue, nodeName: string): string | undefined {
  const overrides = settings.priceOverrides;
  if (!Object.prototype.hasOwnProperty.call(overrides, nodeName)) return undefined;
  const value: unknown = overrides[nodeName];
  return typeof value === "string" && value ? value : undefined;
}

/** 报价保留必要小数：$10.05 不能被一位小数舍成 $10.1，$10.5 也不补成 $10.50 */
function necessaryDigits(price: number): number {
  for (let digits = 0; digits <= 4; digits++) {
    const factor = 10 ** digits;
    if (Math.abs(Math.round(price * factor) / factor - price) < 1e-9) return digits;
  }
  return 4;
}

/** 金额千分位（剩余价值 / 年化价），保留指定小数位 */
function groupedMoney(value: number, digits: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

/**
 * 续费价格 pill（如 ¥59/年）：
 * 站长手动价格（priceOverrides 设置，节点名=显示文本）优先，原文显示；
 * SDK 不暴露账单原币金额/周期，其次用公开购买报价（原币种+周期）；
 * 手动价与报价不受到期字段门控：没设到期、或站长关了到期字段，照常显示。
 * 没有手动价/报价时才回退到期相关信息（年化折算价 / 到期天数），
 * 这部分仍受 expireTime 字段与到期状态门控；无可显示内容时整 pill 不渲染。
 */
function RenewalPricePill({
  node,
  manual,
  ratePerSecond,
  showExpiry,
  variant
}: {
  node: NodeView;
  manual: string | undefined;
  ratePerSecond: number | null;
  showExpiry: boolean;
  variant: "mini" | "card";
}) {
  const fm = getSdk().format;
  const offer = node.purchase;
  const hasOffer = Boolean(offer && offer.price !== null && offer.currency);
  const expiryVisible = showExpiry && node.expiry.state !== "unset";

  let text: string | null = null;
  let title: string | undefined;
  if (manual) {
    text = manual;
  } else if (hasOffer && offer && offer.price !== null && offer.currency) {
    const cycle = fm.billingCycle(offer.cycle, offer.periodDays).text;
    const money = fm.money(offer.price, offer.currency, necessaryDigits(offer.price)).text;
    text = offer.cycle === "one-time" || offer.cycle === "unknown" ? money : `${money}/${cycle}`;
  } else if (expiryVisible && ratePerSecond !== null && ratePerSecond > 0) {
    // 速率=账单金额/周期秒数，年化是续费价的人民币近似折算（悬浮提示说明）
    const annual = ratePerSecond * 365 * 86400;
    const digits = annual >= 10 ? (Number.isInteger(Math.round(annual * 10) / 10) ? 0 : 1) : 2;
    text = `¥${groupedMoney(annual, digits)}/年`;
    title = "按剩余价值速率折算的年化价（近似）";
  } else if (expiryVisible) {
    text = fm.expiry(node.expiry, "remaining").text;
  }
  if (text === null) return null;

  const urgent =
    expiryVisible && (node.expiry.severity === "critical" || node.expiry.severity === "warn");
  const className =
    variant === "mini"
      ? `rounded-full px-2 py-0.5 font-medium tabular-nums ${
          urgent
            ? severityTone(node.expiry.severity).badge
            : "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300"
        }`
      : `rounded-md border px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
          urgent
            ? severityTone(node.expiry.severity).badge
            : "border-transparent text-zinc-500 dark:text-zinc-400 bg-zinc-100/80 dark:bg-zinc-800/80"
        }`;
  return (
    <span
      className={className}
      title={title ?? (expiryVisible ? fm.expiry(node.expiry, "date").fullText : undefined)}
    >
      {text}
    </span>
  );
}

/**
 * 列表视图的价格 pill：列表行本身不订阅 value，这里单独订阅一次（仅此一份），
 * 手动价由父级传入，不再重复订阅 config/themeSettings。
 * 无手动价/报价且到期字段关闭时连 value 都不必订——但 hooks 不能条件调用，
 * 故由父级决定是否挂载本组件（见列表行渲染处）。
 */
function ListRenewalPricePill({
  node,
  manual,
  showExpiry
}: {
  node: NodeView;
  manual: string | undefined;
  showExpiry: boolean;
}) {
  const ds = getSdk();
  const handle = useMemo(() => ds.node(node.sid), [ds, node.sid]);
  const valueRes = useResource(handle.value);
  return (
    <RenewalPricePill
      node={node}
      manual={manual}
      ratePerSecond={valueRes.data?.ratePerSecond ?? null}
      showExpiry={showExpiry}
      variant="card"
    />
  );
}

/** 配额口径：unlimited 为 null 表示配置未读到，绝不能标「不限」 */
function quotaSuffix(node: NodeView): string {
  const fm = getSdk().format;
  const t = node.traffic;
  if (t.limit !== null) return `/${fm.bytes(t.limit, t.unitBase).text}`;
  if (t.unlimited === true) return " · 不限";
  return " · 配额未知";
}

const NodeCard = memo(function NodeCard({
  node,
  net,
  pinned,
  size,
  cfg,
  settings,
  homeNetwork,
  homeMemory,
  onTogglePin,
  onFilterTag
}: {
  node: NodeView;
  net: NetworkView | undefined;
  pinned: boolean;
  size: CardSize;
  /** config / themeSettings / 偏好由 HomePage 订阅一次后下传，避免每张卡重复订阅同一 store */
  cfg: ThemeConfig;
  settings: ThemeSettingsValue;
  homeNetwork: HomeNetworkMode;
  homeMemory: HomeMemoryValue;
  onTogglePin: (sid: string) => void;
  onFilterTag: (name: string) => void;
}) {
  const ds = getSdk();
  const fm = ds.format;
  const valueHandle = useMemo(() => ds.node(node.sid), [ds, node.sid]);
  const valueRes = useResource(valueHandle.value);
  const remainingValue = valueRes.data?.remaining ?? null;
  const manual = manualPrice(settings, node.name);
  const [tagsExpanded, setTagsExpanded] = useState(false);

  const tone = severityTone(node.online ? "ok" : "offline");
const healthTitle = node.online ? "在线" : "离线";
  const canDetail = node.detailAvailability === "ok" && cfg.pages.includes("node");
  const href = canDetail ? ds.router.href("node", { sid: node.sid }) : undefined;
  const showRoutes = cfg.home.ispRouteEnabled !== false && settings.showIspRoutes;
  const showFields = cfg.home.fields;

  const fullestPct = node.fullestDisk?.percent ?? node.disk?.usage ?? null;
  const hasDistinctFullestDisk = Boolean(
    node.fullestDisk &&
      node.fullestDisk.total != null &&
      node.disk &&
      node.fullestDisk.total !== node.disk.total
  );
  const fullestSeverity =
    fullestPct === null
      ? "unknown"
      : fullestPct >= 90
        ? "critical"
        : fullestPct >= 80
          ? "warn"
          : "ok";

  const cycleMemoryPref = () => {
    if (homeMemory.detail === "memory" && homeMemory.value === "percent") {
      ds.preferences.homeMemory.set({ value: "used", detail: "memory" });
    } else if (homeMemory.detail === "memory" && homeMemory.value === "used") {
      ds.preferences.homeMemory.set({ value: "percent", detail: "swap" });
    } else {
      ds.preferences.homeMemory.set({ value: "percent", detail: "memory" });
    }
  };

  const memReading =
    homeMemory.detail === "swap" && node.swap ? node.swap : node.memory;
  const memLabel = homeMemory.detail === "swap" && node.swap ? "SWAP" : "内存";

  const compact = size === "compact" || size === "mini";
  const visibleTags = tagsExpanded ? node.tags : node.tags.slice(0, 3);
  const hiddenTagCount = Math.max(0, node.tags.length - visibleTags.length);
  const pinButton = (
    <button
      type="button"
      onClick={() => onTogglePin(node.sid)}
      title={pinned ? "取消本机置顶" : "本机置顶此节点"}
      aria-label={pinned ? "取消置顶" : "置顶"}
      aria-pressed={pinned}
      className={`h-5.5 w-5.5 rounded-md text-[11px] transition-[color,background-color,border-color,opacity] cursor-pointer ${
        pinned
          ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 opacity-100"
          : "text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-200 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
      }`}
    >
      ★
    </button>
  );

  // ---- mini 卡片：参考 Komari GlassOps 的迷你卡（2×2 指标 + 三格状态面板 + 延迟/丢包摘要）----
  if (size === "mini") {
    // 回程标签开启时首列放宽，给「电信 GIA」留位，各行列宽一致不跳动（类名须为字面量供 Tailwind 扫描）
    const ispGridCols =
      showFields.latency && showFields.packetLoss
        ? showRoutes
          ? "grid-cols-[5.2rem_minmax(0,1fr)_minmax(0,1fr)]"
          : "grid-cols-[3.4rem_minmax(0,1fr)_minmax(0,1fr)]"
        : showRoutes
          ? "grid-cols-[5.2rem_minmax(0,1fr)]"
          : "grid-cols-[3.4rem_minmax(0,1fr)]";
    const metricCell = (
      label: string,
      value: ReturnType<typeof fm.percent>,
      percent: number | null,
      severity: NodeView["health"]["level"] | "offline" | "unknown" | "warn" | "critical" | "ok",
      sub: string,
      valueNode?: React.ReactNode,
      onTitle?: string
    ) => (
      <div className="min-w-0" title={onTitle}>
        <div className="mb-1 flex items-baseline justify-between gap-2 text-[11px]">
          <span className="text-zinc-500 dark:text-zinc-400">{label}</span>
          {valueNode ?? <NumCell value={value} className="font-semibold text-zinc-900 dark:text-zinc-100" />}
        </div>
        <MetricBar percent={percent} severity={severity} heightClass="h-[3px]" tone="monochrome" />
        <div className="mt-1 truncate text-[10px] leading-[1.15] tabular-nums text-zinc-500 dark:text-zinc-400">{sub}</div>
      </div>
    );
    return (
      <article
        className={`ds-surface group relative flex flex-col gap-2.5 rounded-xl border p-3 transition-colors hover:border-zinc-300 dark:hover:border-zinc-700`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span title={healthTitle} className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} />
            {href ? (
              <a
                href={href}
                className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50 hover:underline underline-offset-4"
              >
                {node.name}
              </a>
            ) : (
              <span className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">{node.name}</span>
            )}
            <ProviderIcon name={node.name} size={16} />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <OsIcon os={node.os} size="sm" />
            <RegionIcon region={node.region} size="md" title={fm.region(node.region, "short").text} />
            {pinButton}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 text-[10px]">
          <span
            className={`rounded-full px-2 py-0.5 font-semibold ${
              node.online
                ? "border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300"
                : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
            }`}
          >
            {node.online
              ? showFields.uptime && node.uptime !== null
                ? `在线 ${fm.uptime(node.uptime, { style: "home" }).text}`
                : "在线"
              : fm.offline(node.lastOnlineAt).text}
          </span>
          <RenewalPricePill
            node={node}
            manual={manual}
            ratePerSecond={valueRes.data?.ratePerSecond ?? null}
            showExpiry={showFields.expireTime}
            variant="mini"
          />
          {node.protocol && (
            <span className="rounded-full bg-zinc-500/10 px-2 py-0.5 font-mono text-zinc-500 dark:text-zinc-400">
              {fm.protocol(node.protocol).text}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
          {metricCell(
            "CPU",
            fm.percent(node.cpu.usage),
            node.cpu.usage,
            node.online ? node.cpu.severity : "offline",
            node.load
              ? `负载 ${node.load.map((v) => v.toFixed(2)).join(" / ")}`
              : node.cpu.cores
                ? `${node.cpu.cores}C`
                : "--",
            undefined,
            node.load
              ? `平均负载（1 / 5 / 15 分钟）：${node.load.map((v) => v.toFixed(2)).join(" / ")}`
              : undefined
          )}
          {metricCell(
            memLabel,
            fm.percent(memReading?.usage),
            memReading?.usage ?? null,
            node.online ? (memReading?.severity ?? "unknown") : "offline",
            memReading
              ? `${fm.bytes(memReading.used).text} / ${fm.bytes(memReading.total).text}`
              : fm.state("swap", node.swapState).text
          )}
          {metricCell(
            "硬盘",
            fm.percent(fullestPct),
            fullestPct,
            node.online ? fullestSeverity : "offline",
            hasDistinctFullestDisk && node.fullestDisk
              ? `${fm.bytes(node.fullestDisk.used).text} / ${fm.bytes(node.fullestDisk.total).text}`
              : node.disk
                ? `${fm.bytes(node.disk.used).text} / ${fm.bytes(node.disk.total).text}`
                : "--"
          )}
          {metricCell(
            "流量",
            fm.percent(node.traffic.usage),
            node.traffic.unlimited === true ? null : node.traffic.usage,
            node.traffic.overLimit ? "critical" : node.traffic.severity,
            node.traffic.readState === "ok"
              ? `${fm.bytes(node.traffic.used, node.traffic.unitBase).text}${
                  node.traffic.limit !== null
                    ? ` / ${fm.bytes(node.traffic.limit, node.traffic.unitBase).text}`
                    : node.traffic.unlimited === true
                      ? " · 不限"
                      : " · 配额未知"
                }`
              : fm.trafficState(node.traffic).text,
            <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
              {node.traffic.readState === "ok" && node.traffic.usage !== null
                ? fm.percent(node.traffic.usage).text
                : node.traffic.readState === "ok" && node.traffic.unlimited === true
                  ? "∞"
                  : "—"}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div className="min-w-0 rounded-lg border border-zinc-100 dark:border-zinc-800/75 p-2">
            <div className="mb-1 flex items-center gap-1 text-[9px] font-semibold text-zinc-500 dark:text-zinc-400">
              <span className="truncate">实时速率</span>
            </div>
            <div className="space-y-0.5 text-[9px] tabular-nums">
              <div className="flex items-center gap-0.5 truncate text-rose-600 dark:text-rose-400/90">
                ↑ <NumCell value={fm.speed(node.net.outSpeed)} align="left" />
              </div>
              <div className="flex items-center gap-0.5 truncate text-cyan-600 dark:text-cyan-400/90">
                ↓ <NumCell value={fm.speed(node.net.inSpeed)} align="left" />
              </div>
            </div>
          </div>
          <div
            className="min-w-0 rounded-lg border border-zinc-100 dark:border-zinc-800/75 p-2"
            title="开机以来累计流量（按该节点流量进位 unitBase 显示）"
          >
            <div className="mb-1 flex items-center gap-1 text-[9px] font-semibold text-zinc-500 dark:text-zinc-400">
              <span className="truncate">累计流量</span>
            </div>
            <div className="space-y-0.5 text-[9px] tabular-nums text-zinc-600 dark:text-zinc-300">
              <div className="truncate">
                ↑ {node.net.outTotal === null ? "—" : fm.bytes(node.net.outTotal, node.traffic.unitBase).text}
              </div>
              <div className="truncate">
                ↓ {node.net.inTotal === null ? "—" : fm.bytes(node.net.inTotal, node.traffic.unitBase).text}
              </div>
            </div>
          </div>
          <div className="min-w-0 rounded-lg border border-zinc-100 dark:border-zinc-800/75 p-2">
            <div className="mb-1 flex items-center gap-1 text-[9px] font-semibold text-zinc-500 dark:text-zinc-400">
              <span className="truncate">剩余价值</span>
            </div>
            <div className="space-y-0.5 text-[9px] tabular-nums text-zinc-600 dark:text-zinc-300">
              <div className="truncate">
                {node.expiry.state === "unset"
                  ? "未设置"
                  : `剩余${fm.expiry(node.expiry, "remaining").text}`}
              </div>
              <div className="truncate text-zinc-400 dark:text-zinc-500">
                {remainingValue !== null
                  ? `¥${groupedMoney(remainingValue, 2)}`
                  : node.expiry.state === "unset"
                    ? "-"
                    : fm.expiry(node.expiry, "date").text}
              </div>
            </div>
          </div>
        </div>

        {cfg.home.networkHasTargets && net && (showFields.latency || showFields.packetLoss) && (
          homeNetwork === "isp" && net.isps.length > 0 ? (
            <div className="rounded-lg bg-zinc-500/8 px-2 py-1.5 dark:bg-zinc-100/5">
              <div
                className={`mb-1 grid gap-x-2 text-[9px] font-semibold text-zinc-400 dark:text-zinc-500 ${ispGridCols}`}
              >
                <span>线路</span>
                {showFields.latency && <span className="text-right">延迟</span>}
                {showFields.packetLoss && <span className="text-right">丢包</span>}
              </div>
              <div className="space-y-1">
                {net.isps.map((isp) => {
                  const notConfigured =
                    isp.targetCount === 0 &&
                    isp.state !== "loading" &&
                    isp.state !== "refresh-failed";
                  const isUnresp = !notConfigured && isp.unresponsive === true;
                  const rowGrid = `grid items-center gap-x-2 ${ispGridCols}`;
                  const hasTrend = settings.showSparklines && isp.trend24h.length > 0;
                  return (
                    <div key={isp.code}>
                      <div className={`${rowGrid} text-[10px] tabular-nums`}>
                        <span className="flex min-w-0 items-center gap-1.5" title={isp.isp}>
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ds-accent)]" />
                          <span className="shrink-0 font-medium text-zinc-600 dark:text-zinc-300">
                            {ispShortName(isp)}
                          </span>
                          {showRoutes && isp.route && (
                            <span
                              className={`truncate font-medium ${routeTierClass(isp.route.tier)}`}
                              title={isp.route.label}
                            >
                              {isp.route.short || isp.route.label}
                            </span>
                          )}
                        </span>
                        {showFields.latency && (
                          <span
                            className={`truncate text-right font-semibold ${
                              isUnresp
                                ? "text-rose-600 dark:text-rose-400"
                                : notConfigured
                                  ? "text-zinc-400 dark:text-zinc-500"
                                  : latencyToneClass(isp.latencyMs)
                            }`}
                          >
                            {notConfigured ? (
                              "未配置"
                            ) : isUnresp ? (
                              "无响应"
                            ) : (
                              fm.latency(isp.latencyMs).text
                            )}
                          </span>
                        )}
                        {showFields.packetLoss && (
                          <span
                            className={`truncate text-right font-semibold ${
                              notConfigured || isUnresp
                                ? "text-zinc-400 dark:text-zinc-500"
                                : lossToneClass(isp.lossPct)
                            }`}
                          >
                            {notConfigured || isUnresp || isp.lossPct === null
                              ? "—"
                              : fm.loss(isp.lossPct).text}
                          </span>
                        )}
                      </div>
                      {hasTrend && (
                        <div className={`mt-0.5 ${rowGrid}`}>
                          <span aria-hidden="true" />
                          {showFields.latency && (
                            <MiniMetricBars buckets={isp.trend24h} metric="latency" />
                          )}
                          {showFields.packetLoss && (
                            <MiniMetricBars buckets={isp.trend24h} metric="loss" />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
          <div className="grid grid-cols-2 gap-2">
            {showFields.latency && (
              <div className="min-w-0 rounded-lg bg-zinc-500/8 p-2 dark:bg-zinc-100/5">
                <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold text-zinc-600 dark:text-zinc-300">延迟</span>
                  <span
                    className={`truncate font-semibold tabular-nums ${
                      net.unresponsive
                        ? "text-rose-600 dark:text-rose-400"
                        : latencyToneClass(net.latencyMs)
                    }`}
                  >
                    {net.unresponsive ? "无响应" : fm.latency(net.latencyMs).text}
                  </span>
                </div>
                {settings.showSparklines && net.trend24h.length > 0 && (
                  <IspTrendBars buckets={net.trend24h} height={12} showTooltip={false} />
                )}
              </div>
            )}
            {showFields.packetLoss && (
              <div className="min-w-0 rounded-lg bg-zinc-500/8 p-2 dark:bg-zinc-100/5">
                <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold text-zinc-600 dark:text-zinc-300">丢包</span>
                  <span
                    className={`truncate font-semibold tabular-nums ${
                      net.unresponsive
                        ? "text-rose-600 dark:text-rose-400"
                        : lossToneClass(net.lossPct)
                    }`}
                  >
                    {net.unresponsive ? "无响应" : fm.loss(net.lossPct).text}
                  </span>
                </div>
                {settings.showSparklines && net.trend24h.length > 0 && (
                  <IspTrendBars buckets={net.trend24h} height={12} showTooltip={false} />
                )}
              </div>
            )}
          </div>
          )
        )}

        {cfg.home.tagsVisible && node.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {visibleTags.map((tag) => (
              <TagPill key={`${tag.name}-${tag.href || ""}`} tag={tag} compact onClick={onFilterTag} />
            ))}
            {hiddenTagCount > 0 && (
              <button
                type="button"
                onClick={() => setTagsExpanded(true)}
                className="rounded-md border border-zinc-200 dark:border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
              >
                +{hiddenTagCount}
              </button>
            )}
            {tagsExpanded && node.tags.length > 3 && (
              <button
                type="button"
                onClick={() => setTagsExpanded(false)}
                className="rounded-md px-1 py-0.5 text-[10px] text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                收起
              </button>
            )}
          </div>
        )}
      </article>
    );
  }

  return (
    <article
      className={`ds-surface group relative flex flex-col rounded-xl border transition-colors hover:border-zinc-300 dark:hover:border-zinc-700 ${
        size === "large" ? "p-5 gap-4" : compact ? "p-3.5 gap-2.5" : "p-4 gap-3"
      }`}
    >
      {/* 顶部身份行 */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span title={healthTitle} className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} />
            <RegionIcon region={node.region} size="md" title={fm.region(node.region, "short").text} />
            {href ? (
              <a
                href={href}
                className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50 hover:underline underline-offset-4"
              >
                {node.name}
              </a>
            ) : (
              <span className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                {node.name}
              </span>
            )}
            <ProviderIcon name={node.name} size={16} />
            {node.protocol && (
              <span className="shrink-0 text-[10px] font-mono text-zinc-400 dark:text-zinc-500">
                {fm.protocol(node.protocol).text}
              </span>
            )}
          </div>

          <div
            className="mt-1 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] text-zinc-500 dark:text-zinc-400"
            title={[
              fm.region(node.region, "short").text,
              node.groups.map((g) => g.name).join(" / "),
              fm.os(node.os).text,
              !node.online
                ? fm.offline(node.lastOnlineAt).text
                : node.uptime !== null
                  ? `在线 ${fm.uptime(node.uptime, { style: "home" }).text}`
                  : ""
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <span className="shrink-0">{fm.region(node.region, "short").text}</span>
            {node.groups.length > 0 && (
              <span className="truncate">· {node.groups.map((g) => g.name).join(" / ")}</span>
            )}
            {(node.os.iconUrl || node.os.platform) && (
              <span className="inline-flex shrink-0 items-center gap-1">
                <span>·</span>
                <OsIcon os={node.os} size="sm" />
                <span className="max-w-[6.5rem] sm:max-w-[10rem] truncate">{fm.os(node.os).text}</span>
              </span>
            )}
            {!node.online && (
              <span className="shrink-0 text-rose-600 dark:text-rose-400">
                · {fm.offline(node.lastOnlineAt).text}
              </span>
            )}
            {node.online && showFields.uptime && node.uptime !== null && (
              <span className="shrink-0">· {fm.uptime(node.uptime, { style: "home" }).text}</span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <RenewalPricePill
            node={node}
            manual={manual}
            ratePerSecond={valueRes.data?.ratePerSecond ?? null}
            showExpiry={showFields.expireTime}
            variant="card"
          />
          {pinButton}
        </div>
      </div>

      {/* 资源指标三列：健康态克制中性色，仅告警/严重态亮语义色 */}
      <div className="grid grid-cols-3 gap-3">
        <div>
          <div className="flex items-baseline justify-between gap-1 text-[11px]">
            <span className="text-zinc-500 dark:text-zinc-400">CPU</span>
            <NumCell
              value={fm.percent(node.cpu.usage)}
              className={`font-medium ${
                node.online && (node.cpu.severity === "critical" || node.cpu.severity === "warn")
                  ? severityTone(node.cpu.severity).text
                  : "text-zinc-900 dark:text-zinc-100"
              }`}
            />
          </div>
          <div className="mt-1">
            <MetricBar
              percent={node.cpu.usage}
              severity={node.online ? node.cpu.severity : "offline"}
              heightClass="h-1"
              tone="monochrome"
            />
          </div>
          {showFields.resourceValues && (
            <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-zinc-400 dark:text-zinc-500">
              <span className="shrink-0">{node.cpu.cores ? `${node.cpu.cores}C` : "--"}</span>
              {node.diagnostics.temperature && (
                <span className="shrink-0 tabular-nums whitespace-nowrap">
                  {fm.temperature(node.diagnostics.temperature.valueC).text}
                </span>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={cycleMemoryPref}
          title="点击切换 内存% / 内存用量 / SWAP"
          className="text-left cursor-pointer group/mem"
        >
          <div className="flex items-baseline justify-between gap-1 text-[11px]">
            <span className="text-zinc-500 dark:text-zinc-400 group-hover/mem:text-zinc-900 dark:group-hover/mem:text-zinc-200">
              {memLabel}
            </span>
            <NumCell
              value={
                homeMemory.value === "used" && memReading
                  ? fm.bytes(memReading.used)
                  : fm.percent(memReading?.usage)
              }
              className={`font-medium ${
                node.online &&
                memReading &&
                (memReading.severity === "critical" || memReading.severity === "warn")
                  ? severityTone(memReading.severity).text
                  : "text-zinc-900 dark:text-zinc-100"
              }`}
            />
          </div>
          <div className="mt-1">
            <MetricBar
              percent={memReading?.usage ?? null}
              severity={node.online ? (memReading?.severity ?? "unknown") : "offline"}
              heightClass="h-1"
              tone="monochrome"
            />
          </div>
          {showFields.resourceValues && (
            <div className="mt-1 text-[10px] text-zinc-400 dark:text-zinc-500 truncate tabular-nums">
              {memReading
                ? `${fm.bytes(memReading.used).text}/${fm.bytes(memReading.total).text}`
                : fm.state("swap", node.swapState).text}
            </div>
          )}
        </button>

        <div>
          <div className="flex items-baseline justify-between gap-1 text-[11px]">
            <span className="text-zinc-500 dark:text-zinc-400">硬盘</span>
            <NumCell
              value={fm.percent(fullestPct)}
              className={`font-medium ${
                node.online && (fullestSeverity === "critical" || fullestSeverity === "warn")
                  ? severityTone(fullestSeverity).text
                  : "text-zinc-900 dark:text-zinc-100"
              }`}
            />
          </div>
          <div className="mt-1">
            <MetricBar
              percent={fullestPct}
              severity={node.online ? fullestSeverity : "offline"}
              heightClass="h-1"
              tone="monochrome"
            />
          </div>
          {showFields.resourceValues && (
            <div
              className="mt-1 text-[10px] text-zinc-400 dark:text-zinc-500 truncate tabular-nums"
              title={
                hasDistinctFullestDisk && node.fullestDisk && node.disk
                  ? `最满盘 ${node.fullestDisk.mount || "未命名"}：${fm.bytes(node.fullestDisk.used).text}/${fm.bytes(node.fullestDisk.total).text}；整机：${fm.bytes(node.disk.used).text}/${fm.bytes(node.disk.total).text}`
                  : undefined
              }
            >
              {hasDistinctFullestDisk && node.fullestDisk
                ? `${node.fullestDisk.mount ? `${node.fullestDisk.mount} ` : ""}${fm.bytes(node.fullestDisk.used).text}/${fm.bytes(node.fullestDisk.total).text}`
                : node.disk
                  ? `${fm.bytes(node.disk.used).text}/${fm.bytes(node.disk.total).text}`
                  : "--"}
            </div>
          )}
        </div>
      </div>

      {/* 带宽与周期流量：去除内嵌方框，用 1px 细分割线与留白保持呼吸感 */}
      <div className="border-t border-zinc-100 dark:border-zinc-800/75 pt-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-3 text-zinc-500 dark:text-zinc-400">
            <span>
              ↓{" "}
              <NumCell
                value={fm.speed(node.net.inSpeed)}
                className="font-medium text-zinc-900 dark:text-zinc-100"
              />
            </span>
            <span>
              ↑{" "}
              <NumCell
                value={fm.speed(node.net.outSpeed)}
                className="font-medium text-zinc-900 dark:text-zinc-100"
              />
            </span>
          </div>
          {node.traffic.readState === "ok" ? (
            <span className="tabular-nums text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
              {fm.bytes(node.traffic.used, node.traffic.unitBase).text}
              <span className="text-zinc-400 dark:text-zinc-500">{quotaSuffix(node)}</span>
              {node.traffic.overLimit && node.traffic.usedToLimitRatio !== null && (
                <span className="ml-1 font-semibold text-rose-600 dark:text-rose-400">
                  ({fm.ratio(node.traffic.usedToLimitRatio).text})
                </span>
              )}
            </span>
          ) : (
            <span className="tabular-nums text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
              {fm.trafficState(node.traffic).text}
            </span>
          )}
        </div>

        {node.traffic.readState === "ok" && node.traffic.unlimited !== true && node.traffic.usage !== null && (
          <MetricBar
            percent={node.traffic.usage}
            severity={node.traffic.overLimit ? "critical" : node.traffic.severity}
            heightClass="h-[3px]"
            tone="monochrome"
          />
        )}

        <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums">
          <span>
            {node.traffic.readState === "ok"
              ? `${
                  node.traffic.unlimited === true
                    ? "不限量"
                    : node.traffic.limit === null && node.traffic.unlimited === null
                      ? "配额未知"
                      : fm.trafficPeriod(node.traffic.period, "short").text || "流量"
                }${
                  node.traffic.todayUsed !== null
                    ? ` · 今日 ${fm.bytes(node.traffic.todayUsed, node.traffic.unitBase).text}`
                    : ""
                }`
              : ""}
          </span>
          {node.diagnostics.fan && (
            <span className="font-mono">{fm.rpm(node.diagnostics.fan.rpm).text}</span>
          )}
        </div>
      </div>

      {/* 首页网络情况区：去内嵌方框，用竖向细线三分三网，健康值保持中性、仅劣化或丢包亮色 */}
      {cfg.home.networkHasTargets && net && (showFields.latency || showFields.packetLoss) && (
        <div className="border-t border-zinc-100 dark:border-zinc-800/75 pt-2.5">
          {homeNetwork === "isp" && net.isps.length > 0 ? (
            <div className="grid grid-cols-3 divide-x divide-zinc-100 dark:divide-zinc-800/75">
              {net.isps.map((isp) => {
                const notConfigured =
                  isp.targetCount === 0 &&
                  isp.state !== "loading" &&
                  isp.state !== "refresh-failed";
                const isUnresp = !notConfigured && isp.unresponsive === true;
                return (
                  <div key={isp.code} className="px-2 first:pl-0 last:pr-0">
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="truncate text-zinc-500 dark:text-zinc-400" title={isp.isp}>
                        {ispShortName(isp)}
                      </span>
                      {showRoutes && isp.route && (
                        <span
                          className={`truncate font-medium ${routeTierClass(isp.route.tier)}`}
                          title={isp.route.label}
                        >
                          {isp.route.short || isp.route.label}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between gap-1 text-[11px]">
                      {showFields.latency && (
                        <span
                          className={
                            isUnresp
                              ? "text-rose-600 dark:text-rose-400 font-medium"
                              : notConfigured
                                ? "text-zinc-400 dark:text-zinc-500"
                                : latencyToneClass(isp.latencyMs)
                          }
                        >
                          {notConfigured ? (
                            "未配置"
                          ) : isUnresp ? (
                            "无响应"
                          ) : (
                            <NumCell value={fm.latency(isp.latencyMs)} align="left" className="font-medium" />
                          )}
                        </span>
                      )}
                      {showFields.packetLoss && !notConfigured && !isUnresp && isp.lossPct !== null && (
                        <span
                          className={`text-[10px] font-mono ${
                            lossToneClass(isp.lossPct)
                          }`}
                        >
                          {fm.loss(isp.lossPct).text}
                        </span>
                      )}
                    </div>
                    {settings.showSparklines && isp.trend24h.length > 0 && (
                      <div className="mt-1">
                        <IspTrendBars buckets={isp.trend24h} height={16} showTooltip={false} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-zinc-500 dark:text-zinc-400">
                  综合网络
                  {net.scope.targetName && net.scope.mode === "target"
                    ? ` · ${net.scope.targetName}`
                    : ""}
                </span>
                <div className="flex items-center gap-2 font-mono">
                  {showFields.latency && (
                    <span
                      className={
                        net.unresponsive
                          ? "text-rose-600 dark:text-rose-400 font-medium"
                          : latencyToneClass(net.latencyMs)
                      }
                    >
                      {net.unresponsive ? "无响应" : fm.latency(net.latencyMs).text}
                    </span>
                  )}
                  {showFields.packetLoss && !net.unresponsive && (
                    <span
                      className={
                        lossToneClass(net.lossPct)
                      }
                    >
                      丢包 {fm.loss(net.lossPct).text}
                    </span>
                  )}
                </div>
              </div>
              {settings.showSparklines && net.trend24h.length > 0 && (
                <IspTrendBars buckets={net.trend24h} height={22} />
              )}
            </div>
          )}
        </div>
      )}

      {/* 标签区（支持真实配色与 +N 展开） */}
      {cfg.home.tagsVisible && node.tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          {visibleTags.map((tag) => (
            <TagPill key={`${tag.name}-${tag.href || ""}`} tag={tag} compact onClick={onFilterTag} />
          ))}
          {hiddenTagCount > 0 && (
            <button
              type="button"
              onClick={() => setTagsExpanded(true)}
              className="rounded-md border border-zinc-200 dark:border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
            >
              +{hiddenTagCount}
            </button>
          )}
          {tagsExpanded && node.tags.length > 3 && (
            <button
              type="button"
              onClick={() => setTagsExpanded(false)}
              className="rounded-md px-1 py-0.5 text-[10px] text-zinc-400 hover:text-zinc-700 cursor-pointer"
            >
              收起
            </button>
          )}
        </div>
      )}

      {/* 公开购买报价条（细分割线贴底，无第 6 层嵌套方框） */}
      {node.purchase && <PurchaseBar offer={node.purchase} compact />}
    </article>
  );
});

/** 首页局部资源（概况 / 网络）失败提示条：保留重试入口，不让整块静默消失 */
function InlineResourceNotice({
  title,
  detail,
  onRetry
}: {
  title: string;
  detail?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="ds-surface flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 text-xs"
    >
      <span className="font-medium text-rose-600 dark:text-rose-400">{title}</span>
      {detail && <span className="min-w-0 truncate text-zinc-500 dark:text-zinc-400">{detail}</span>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="ml-auto shrink-0 font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-50 cursor-pointer"
        >
          重新加载
        </button>
      )}
    </div>
  );
}

export function HomePage() {
  const ds = getSdk();
  const fm = ds.format;
  const cfg = useConfig();
  const settings = useThemeSettings();
  const overviewRes = useResource(ds.overview);
  const netRes = useResource(ds.network);
  const query = useStore(ds.homeQuery);
  const resultsRes = useResource(ds.homeQuery.results);
  const homeView = useStore(ds.preferences.homeView);
  const homeNetwork = useStore(ds.preferences.homeNetwork);
  const homeMemory = useStore(ds.preferences.homeMemory);
  const homeSort = useStore(ds.preferences.homeSort);
  const realtimeSort = useStore(ds.preferences.homeRealtimeSort);
  const groupSelMode = useStore(ds.preferences.homeGroupSelection);
  const pinnedList = useStore(ds.preferences.pinned);

  // 实时采样可让出主线程，筛选、顺序、权限和首屏变化必须立即显示。
  const sample = useMemo(
    () => ({ list: resultsRes.data?.list, network: netRes.data, query, homeNetwork, cfg }),
    [resultsRes.data?.list, netRes.data, query, homeNetwork, cfg]
  );
  const deferred = useDeferredValue(homeView === "list" ? null : sample) ?? sample;
  const previous = deferred.list;
  const previousCards = deferred !== sample && deferred.query === query &&
    deferred.homeNetwork === homeNetwork && deferred.cfg === cfg ? previous : null;

  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const pinnedSet = useMemo(() => new Set(pinnedList), [pinnedList]);

  const handleTogglePin = useCallback(
    (sid: string) => {
      ds.preferences.pinned.toggle(sid);
    },
    [ds]
  );

  const toggleTag = useCallback(
    (name: string) => {
      const cur = ds.homeQuery.get().tags ?? [];
      const next = cur.includes(name) ? cur.filter((t) => t !== name) : [...cur, name];
      ds.homeQuery.set({ tags: next });
    },
    [ds]
  );

  // 键盘 `/` 快捷键直达搜索框（不劫持输入框内输入）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  if (resultsRes.availability !== "ok") {
    return (
      <ResourceBanner
        title={fm.availability(resultsRes.availability, resultsRes.error?.code).text}
        detail="当前站点配置暂未开放此节点列表。"
      />
    );
  }
  if (resultsRes.error && !resultsRes.data) {
    return (
      <ResourceBanner
        title="节点数据加载失败"
        detail={fm.error(resultsRes.error).text}
        onRetry={() => resultsRes.refresh()}
      />
    );
  }

  const ov = overviewRes.data;
  const qData = resultsRes.data;
  const isInitialLoading = resultsRes.phase === "loading" && !qData;
  const nodes = qData?.list ?? [];
  const netMap = netRes.data ?? {};
  const selectedGroups = query.groups ?? [];
  const selectedRegions = query.regions ?? [];
  const selectedTags = query.tags ?? [];
  const selectedHealth = query.health ?? [];

  const hasActiveFilters = Boolean(
    query.search ||
      selectedGroups.length ||
      selectedRegions.length ||
      selectedTags.length ||
      selectedHealth.length ||
      (query.status && query.status !== "all") ||
      (query.expiry && query.expiry !== "all")
  );

  const toggleGroup = (id: string) => {
    if (groupSelMode === "single") {
      ds.homeQuery.set({ groups: selectedGroups.includes(id) ? [] : [id] });
    } else {
      const next = selectedGroups.includes(id)
        ? selectedGroups.filter((g) => g !== id)
        : [...selectedGroups, id];
      ds.homeQuery.set({ groups: next });
    }
  };

  const toggleRegion = (code: string) => {
    const next = selectedRegions.includes(code)
      ? selectedRegions.filter((r) => r !== code)
      : [...selectedRegions, code];
    ds.homeQuery.set({ regions: next });
  };

  const toggleHealth = (lvl: NodeView["health"]["level"]) => {
    const next = selectedHealth.includes(lvl)
      ? selectedHealth.filter((h) => h !== lvl)
      : [...selectedHealth, lvl];
    ds.homeQuery.set({ health: next });
  };

  const applySort = (by: SortKey, explicitDir?: "asc" | "desc") => {
    const opt = ds.nodes.sortOptions.find((o) => o.key === by);
    const dir =
      explicitDir ??
      (homeSort.by === by
        ? homeSort.dir === "asc"
          ? "desc"
          : "asc"
        : (opt?.defaultDirection ?? "desc"));
    ds.preferences.homeSort.set({ by, dir });
    ds.homeQuery.set({ sort: { by, dir } });
  };

  const cardSize = settings.cardSize;
  const compact = cardSize === "compact" || cardSize === "mini";
  // 仅统计可被「清空全部 / homeQuery.reset()」清除的真实筛选条件，避免排序偏好导致「筛选 N」与「清空全部」口径打架
  const advancedFilterCount =
    selectedHealth.length +
    selectedTags.length +
    (query.expiry && query.expiry !== "all" ? 1 : 0);

  const rowPy = compact ? "py-1.5" : "py-2.5";
  const headPy = compact ? "py-2" : "py-2.5";
  const showListNetwork =
    cfg.home.networkHasTargets && (cfg.home.fields.latency || cfg.home.fields.packetLoss);
  const netSortKey: SortKey = cfg.home.fields.latency ? "latency" : "loss";
  const sortArrow = (key: SortKey) => (
    <span className="inline-block w-2.5 text-center" aria-hidden="true">
      {homeSort.by === key ? (homeSort.dir === "asc" ? "↑" : "↓") : ""}
    </span>
  );
  const ariaSortFor = (key: SortKey): "ascending" | "descending" | "none" =>
    homeSort.by === key ? (homeSort.dir === "asc" ? "ascending" : "descending") : "none";

  return (
    <div className="space-y-3">
      {/* 首页概况：左数右图 + 全宽地区快筛；拉取失败给提示+重试，不整块静默消失 */}
      {overviewRes.error && (
        <InlineResourceNotice
          title={ov ? "概况刷新失败，显示上次数据" : "概况数据加载失败"}
          detail={fm.error(overviewRes.error).text}
          onRetry={() => overviewRes.refresh()}
        />
      )}
      {!ov && !overviewRes.error && overviewRes.phase === "loading" && (
        <div role="status" className="px-1 py-2 text-xs text-zinc-500 dark:text-zinc-400">
          正在加载概况数据…
        </div>
      )}
      {ov && (
        <HomeDashboard
          ov={ov}
          cfg={cfg}
          settings={settings}
          query={query}
          hasActiveFilters={hasActiveFilters}
          hoveredRegion={hoveredRegion}
          onHoverRegion={setHoveredRegion}
          onToggleRegion={toggleRegion}
          onApplySort={applySort}
        />
      )}
      {netRes.error && cfg.home.networkHasTargets && (cfg.home.fields.latency || cfg.home.fields.packetLoss) && (
        <InlineResourceNotice
          title={netRes.data ? "网络数据刷新失败，显示上次数据" : "网络数据加载失败，卡片暂无延迟 / 丢包"}
          detail={fm.error(netRes.error).text}
          onRetry={() => netRes.refresh()}
        />
      )}

      {/* 节点区整块位于地球之上：桌面端首页地球会向下延伸到节点卡片背后（对齐原版层叠效果） */}
      <div className="relative z-10 space-y-3">
      {/* 极简无框单行目录控制栏（高级筛选按需展开，默认零噪声直出节点） */}
      <section aria-label="节点筛选与排序" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* 左：节点标题 + 清爽分组切换 */}
          <div className="ds-no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
            <h2 className="mr-2 inline-flex shrink-0 items-baseline gap-1.5 text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              <span>节点</span>
              <span className="text-xs font-normal tabular-nums text-zinc-400 dark:text-zinc-500">
                {isInitialLoading ? "—" : nodes.length}
              </span>
            </h2>
            <button
              type="button"
              onClick={() => ds.homeQuery.set({ groups: [] })}
              className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                selectedGroups.length === 0
                  ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              }`}
            >
              全部
            </button>
            {(qData?.groups ?? [])
              .filter((g) => g.catalogCount > 0)
              .map((g) => {
                const active = selectedGroups.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => toggleGroup(g.id)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                        : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                    }`}
                  >
                    {g.name} <span className="opacity-60 tabular-nums">{g.matchedCount}</span>
                  </button>
                );
              })}
          </div>

          {/* 右：搜索（/快捷键）+ 排序 + 按需筛选 + 三网/视图切换 */}
          <div className="flex w-full sm:w-auto flex-wrap items-center gap-1.5">
            <div className="relative min-w-[8.5rem] flex-1 sm:flex-initial">
              <input
                ref={searchRef}
                type="search"
                value={query.search ?? ""}
                onChange={(e) => ds.homeQuery.set({ search: e.target.value })}
                placeholder="搜索节点…"
                className="h-8 w-full sm:w-44 lg:w-56 @[1500px]/main:w-64 rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-transparent px-2.5 sm:pr-7 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
              />
              {!query.search && (
                <kbd className="pointer-events-none hidden sm:inline-flex absolute right-2 top-1/2 -translate-y-1/2 h-4 min-w-4 items-center justify-center rounded border border-zinc-200 dark:border-zinc-800 px-1 font-mono text-[10px] text-zinc-400">
                  /
                </kbd>
              )}
            </div>

            <div className="inline-flex h-8 items-center rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-transparent text-xs">
              <select
                aria-label="排序方式"
                value={homeSort.by}
                onChange={(e) => applySort(e.target.value as SortKey)}
                className="h-full bg-transparent pl-2 pr-1 text-xs text-zinc-700 dark:text-zinc-300 outline-none cursor-pointer"
              >
                {ds.nodes.sortOptions.map((opt) => (
                  <option key={opt.key} value={opt.key} className="bg-white dark:bg-zinc-900">
                    {fm.sort(opt.key).text}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => applySort(homeSort.by, homeSort.dir === "asc" ? "desc" : "asc")}
                className="h-full border-l border-zinc-200/80 dark:border-zinc-800 px-2 text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                title={homeSort.dir === "asc" ? "当前升序，点击切降序" : "当前降序，点击切升序"}
                aria-label="切换升序/降序"
              >
                {homeSort.dir === "asc" ? "↑" : "↓"}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                filtersOpen || advancedFilterCount > 0
                  ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                  : "border-zinc-200/90 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700"
              }`}
            >
              <svg
                viewBox="0 0 16 16"
                width="13"
                height="13"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2.5 4h11M4.5 8h7M6.5 12h3" />
              </svg>
              <span>筛选</span>
              {advancedFilterCount > 0 && (
                <span className="tabular-nums opacity-85">{advancedFilterCount}</span>
              )}
            </button>

            {cfg.home.networkHasTargets && (
              <div className="inline-flex h-8 items-center rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => ds.preferences.homeNetwork.set("isp")}
                  className={`h-full rounded-md px-2 font-medium cursor-pointer transition-colors ${
                    homeNetwork === "isp"
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                      : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                  }`}
                >
                  三网
                </button>
                <button
                  type="button"
                  onClick={() => ds.preferences.homeNetwork.set("aggregate")}
                  className={`h-full rounded-md px-2 font-medium cursor-pointer transition-colors ${
                    homeNetwork === "aggregate"
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                      : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                  }`}
                >
                  综合
                </button>
              </div>
            )}

            <div className="inline-flex h-8 items-center rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-0.5">
              <button
                type="button"
                onClick={() => ds.preferences.homeView.set("card")}
                title="卡片视图"
                aria-label="卡片视图"
                className={`inline-flex h-full w-7 items-center justify-center rounded-md cursor-pointer transition-colors ${
                  homeView === "card"
                    ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <rect x="2" y="2" width="5" height="5" rx="1" />
                  <rect x="9" y="2" width="5" height="5" rx="1" />
                  <rect x="2" y="9" width="5" height="5" rx="1" />
                  <rect x="9" y="9" width="5" height="5" rx="1" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => ds.preferences.homeView.set("list")}
                title="列表视图"
                aria-label="列表视图"
                className={`inline-flex h-full w-7 items-center justify-center rounded-md cursor-pointer transition-colors ${
                  homeView === "list"
                    ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* 按需展开的高级筛选面板（保留全部专业筛选能力：健康四态 / 到期 / 置顶 / 实时排序 / 多选分组 / 标签目录） */}
        {filtersOpen && (
          <div className="ds-surface rounded-xl border p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {HEALTH_FILTERS.map((hf) => {
                  const cnt = qData?.counts.health[hf.id] ?? 0;
                  const active = selectedHealth.includes(hf.id);
                  return (
                    <button
                      key={hf.id}
                      type="button"
                      onClick={() => toggleHealth(hf.id)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? hf.id === "ok"
                            ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                            : severityTone(hf.id).badge
                          : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${severityTone(hf.id).dot}`} />
                      <span>{hf.label}</span>
                      <span className="tabular-nums opacity-70">{cnt}</span>
                    </button>
                  );
                })}
              </div>

              <select
                aria-label="按到期筛选"
                value={query.expiry ?? "all"}
                onChange={(e) => ds.homeQuery.set({ expiry: e.target.value as ExpiryFilter })}
                className="h-7 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-700 dark:text-zinc-300"
              >
                {EXPIRY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} ({qData?.counts.expiry[opt.id] ?? 0})
                  </option>
                ))}
              </select>

              <button
                type="button"
                aria-pressed={Boolean(query.pinnedFirst)}
                onClick={() => ds.homeQuery.set({ pinnedFirst: !query.pinnedFirst })}
                className={`h-7 rounded-md border px-2 text-xs font-medium transition-colors cursor-pointer ${
                  query.pinnedFirst
                    ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                    : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
                }`}
              >
                ★ 置顶优先 ({qData?.counts.pinned ?? 0})
              </button>

              <button
                type="button"
                aria-pressed={realtimeSort}
                onClick={() => {
                  const next = !realtimeSort;
                  ds.preferences.homeRealtimeSort.set(next);
                  ds.homeQuery.set({ realtimeSort: next });
                }}
                className={`h-7 rounded-md border px-2 text-xs font-medium transition-colors cursor-pointer ${
                  realtimeSort
                    ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                    : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
                }`}
                title="开启后按实时指标每 10 秒自动重排"
              >
                实时排序
              </button>

              {(qData?.groups.filter((g) => g.catalogCount > 0).length ?? 0) > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    ds.preferences.homeGroupSelection.set(
                      groupSelMode === "single" ? "multiple" : "single"
                    )
                  }
                  className="h-7 rounded-md border border-zinc-200 dark:border-zinc-800 px-2 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
                >
                  {groupSelMode === "multiple" ? "多选分组" : "单选分组"}
                </button>
              )}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => ds.homeQuery.reset()}
                  className="ml-auto h-7 rounded-md px-2 text-xs text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                >
                  清空全部
                </button>
              )}
            </div>

            {cfg.home.tagsVisible && (qData?.tags.length ?? 0) > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-zinc-100 dark:border-zinc-800/80 pt-2">
                <span className="shrink-0 text-[11px] text-zinc-400">标签</span>
                {qData!.tags.map((t) => {
                  const active = selectedTags.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTag(t.id)}
                      className={`shrink-0 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                          : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400"
                      }`}
                    >
                      {t.name} <span className="opacity-65 tabular-nums">{t.matchedCount}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 节点主体区：首次加载 / 空态 / 卡片网格 / 可排序列表 */}
      {isInitialLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="min-h-[420px] flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400 ds-delayed-loading"
        >
          正在加载节点数据…
        </div>
      ) : nodes.length === 0 ? (
        <ResourceBanner
          title={hasActiveFilters ? "没有符合当前筛选条件的节点" : "暂无可展示的节点"}
          detail={hasActiveFilters ? "可清除部分筛选条件后重试。" : "请稍候或联系站点管理员。"}
          actionLabel={hasActiveFilters ? "清空筛选" : "刷新数据"}
          onRetry={() => (hasActiveFilters ? ds.homeQuery.reset() : resultsRes.refresh())}
        />
      ) : homeView === "list" ? (
        <div
          className={`ds-surface overflow-x-auto rounded-xl ${
            cfg.home.listStyle === "split" ? "border-0 bg-transparent!" : "border"
          }`}
        >
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200/80 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
                <th className={`${headPy} pl-4 pr-2 font-medium`} aria-sort={ariaSortFor("name")}>
                  <button type="button" onClick={() => applySort("name")} className="inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100">
                    <span>节点</span>
                    {sortArrow("name")}
                  </button>
                </th>
                <th className={`px-2 ${headPy} font-medium`} aria-sort={ariaSortFor("cpu")}>
                  <button type="button" onClick={() => applySort("cpu")} className="inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100">
                    <span>CPU</span>
                    {sortArrow("cpu")}
                  </button>
                </th>
                <th className={`px-2 ${headPy} font-medium`} aria-sort={ariaSortFor("memory")}>
                  <button type="button" onClick={() => applySort("memory")} className="inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100">
                    <span>内存</span>
                    {sortArrow("memory")}
                  </button>
                </th>
                <th className={`px-2 ${headPy} font-medium`} aria-sort={ariaSortFor("disk")}>
                  <button type="button" onClick={() => applySort("disk")} className="inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100">
                    <span>硬盘</span>
                    {sortArrow("disk")}
                  </button>
                </th>
                <th className={`px-2 ${headPy} font-medium`} aria-sort={ariaSortFor("inSpeed")}>
                  <button type="button" onClick={() => applySort("inSpeed")} className="inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100">
                    <span>实时速率</span>
                    {sortArrow("inSpeed")}
                  </button>
                </th>
                <th className={`px-2 ${headPy} font-medium`} aria-sort={ariaSortFor("remainingTraffic")}>
                  <button type="button" onClick={() => applySort("remainingTraffic")} className="inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100">
                    <span>流量</span>
                    {sortArrow("remainingTraffic")}
                  </button>
                </th>
                {showListNetwork && (
                  <th className={`px-2 ${headPy} font-medium`} aria-sort={ariaSortFor(netSortKey)}>
                    <button type="button" onClick={() => applySort(netSortKey)} className="inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100">
                      <span>网络</span>
                      {sortArrow(netSortKey)}
                    </button>
                  </th>
                )}
                <th
                  className={`${headPy} pl-2 pr-4 text-right font-medium`}
                  aria-sort={cfg.home.fields.expireTime ? ariaSortFor("expiry") : undefined}
                >
                  {cfg.home.fields.expireTime ? (
                    <button type="button" onClick={() => applySort("expiry")} className="inline-flex items-center justify-end gap-0.5 whitespace-nowrap cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100">
                      <span>到期 / 置顶</span>
                      {sortArrow("expiry")}
                    </button>
                  ) : (
                    <span>价格 / 置顶</span>
                  )}
                </th>
              </tr>
            </thead>
            <tbody
              className={
                cfg.home.listStyle === "split"
                  ? "divide-y divide-transparent"
                  : "divide-y divide-zinc-100 dark:divide-zinc-800/80"
              }
            >
              {nodes.map((node) => {
                const net = netMap[node.sid];
                const tone = severityTone(node.online ? "ok" : "offline");
const healthTitle = node.online ? "在线" : "离线";
                const canDetail = node.detailAvailability === "ok" && cfg.pages.includes("node");
                const fullest = node.fullestDisk?.percent ?? node.disk?.usage ?? null;
                const fullestSeverity =
                  fullest === null
                    ? "unknown"
                    : fullest >= 90
                      ? "critical"
                      : fullest >= 80
                        ? "warn"
                        : "ok";
                const isPinned = pinnedSet.has(node.sid);
                const manual = manualPrice(settings, node.name);
                const hasOfferPrice = Boolean(
                  node.purchase && node.purchase.price !== null && node.purchase.currency
                );
                return (
                  <tr
                    key={node.sid}
                    className="hover:bg-zinc-50/80 dark:hover:bg-zinc-900/60 transition-colors"
                  >
                    <td className={`${rowPy} pl-4 pr-2`}>
                      <div className="flex items-center gap-2">
                        <span title={healthTitle} className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} />
                        <RegionIcon region={node.region} size="sm" title={fm.region(node.region, "short").text} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {canDetail ? (
                              <a
                                href={ds.router.href("node", { sid: node.sid })}
                                className="font-medium text-zinc-950 dark:text-zinc-50 hover:underline truncate max-w-[12rem] lg:max-w-[18rem] @[1400px]/main:max-w-[26rem]"
                              >
                                {node.name}
                              </a>
                            ) : (
                              <span className="font-medium text-zinc-950 dark:text-zinc-50 truncate max-w-[12rem] lg:max-w-[18rem] @[1400px]/main:max-w-[26rem]">
                                {node.name}
                              </span>
                            )}
                            <ProviderIcon name={node.name} size={14} />
                            {node.protocol && (
                              <span className="rounded border border-zinc-200 dark:border-zinc-700 px-1 text-[9px] font-mono text-zinc-500">
                                {fm.protocol(node.protocol).text}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-zinc-400 truncate max-w-[14rem] lg:max-w-[20rem] @[1400px]/main:max-w-[28rem]">
                            {fm.region(node.region, "short").text}
                            {node.groups.length > 0 ? ` · ${node.groups.map((g) => g.name).join("/")}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className={`px-2 ${rowPy}`}>
                      <div className="inline-flex items-center gap-2">
                        <NumCell
                          value={fm.percent(node.cpu.usage)}
                          className={
                            node.online && (node.cpu.severity === "critical" || node.cpu.severity === "warn")
                              ? severityTone(node.cpu.severity).text
                              : "text-zinc-900 dark:text-zinc-100"
                          }
                        />
                        <div className="hidden @[1280px]/main:block w-11">
                          <MetricBar
                            percent={node.cpu.usage}
                            severity={node.online ? node.cpu.severity : "offline"}
                            heightClass="h-1"
                            tone="monochrome"
                          />
                        </div>
                      </div>
                    </td>
                    <td className={`px-2 ${rowPy}`}>
                      <div className="inline-flex items-center gap-2">
                        <NumCell
                          value={fm.percent(node.memory?.usage)}
                          className={
                            node.online &&
                            node.memory &&
                            (node.memory.severity === "critical" || node.memory.severity === "warn")
                              ? severityTone(node.memory.severity).text
                              : "text-zinc-900 dark:text-zinc-100"
                          }
                        />
                        <div className="hidden @[1280px]/main:block w-11">
                          <MetricBar
                            percent={node.memory?.usage ?? null}
                            severity={node.online ? (node.memory?.severity ?? "unknown") : "offline"}
                            heightClass="h-1"
                            tone="monochrome"
                          />
                        </div>
                      </div>
                    </td>
                    <td className={`px-2 ${rowPy}`}>
                      <div className="inline-flex items-center gap-2">
                        <NumCell
                          value={fm.percent(fullest)}
                          className={
                            node.online && (fullestSeverity === "critical" || fullestSeverity === "warn")
                              ? severityTone(fullestSeverity).text
                              : "text-zinc-900 dark:text-zinc-100"
                          }
                        />
                        <div className="hidden @[1280px]/main:block w-11">
                          <MetricBar
                            percent={fullest}
                            severity={node.online ? fullestSeverity : "offline"}
                            heightClass="h-1"
                            tone="monochrome"
                          />
                        </div>
                      </div>
                    </td>
                    <td className={`px-2 ${rowPy} font-mono text-[11px]`}>
                      <div>↓ <NumCell value={fm.speed(node.net.inSpeed)} /></div>
                      <div className="text-zinc-400">↑ <NumCell value={fm.speed(node.net.outSpeed)} /></div>
                    </td>
                    <td className={`px-2 ${rowPy} font-mono text-[11px] whitespace-nowrap`}>
                      {node.traffic.readState === "ok" ? (
                        <>
                          <span>{fm.bytes(node.traffic.used, node.traffic.unitBase).text}</span>
                          <span className="text-zinc-400 dark:text-zinc-500">
                            {quotaSuffix(node)}
                          </span>
                          {node.traffic.overLimit && node.traffic.usedToLimitRatio !== null && (
                            <span className="ml-1 font-semibold text-rose-600 dark:text-rose-400">
                              ({fm.ratio(node.traffic.usedToLimitRatio).text})
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-zinc-400 dark:text-zinc-500">
                          {fm.trafficState(node.traffic).text}
                        </span>
                      )}
                    </td>
                    {showListNetwork && (
                      <td className={`px-2 ${rowPy} font-mono text-[11px] whitespace-nowrap`}>
                        {net ? (
                          net.unresponsive ? (
                            <span className="text-rose-600 dark:text-rose-400 font-medium">无响应</span>
                          ) : homeNetwork === "isp" && net.isps.length > 0 ? (
                            <>
                              <span className="hidden @[1280px]/main:inline-flex items-baseline gap-2.5">
                                {net.isps.map((isp) => {
                                  const notConfigured =
                                    isp.targetCount === 0 &&
                                    isp.state !== "loading" &&
                                    isp.state !== "refresh-failed";
                                  const isUnresp = !notConfigured && isp.unresponsive === true;
                                  return (
                                    <span key={isp.code} className="inline-flex items-baseline gap-1">
                                      <span
                                        className="font-sans text-[10px] text-zinc-400 dark:text-zinc-500"
                                        title={isp.isp}
                                      >
                                        {ispShortName(isp)}
                                      </span>
                                      <span
                                        className={
                                          isUnresp
                                            ? "text-rose-600 dark:text-rose-400 font-medium"
                                            : notConfigured
                                              ? "text-zinc-400 dark:text-zinc-500"
                                              : cfg.home.fields.latency
                                                ? latencyToneClass(isp.latencyMs)
                                                : lossToneClass(isp.lossPct)
                                        }
                                      >
                                        {notConfigured ? (
                                          "未配置"
                                        ) : isUnresp ? (
                                          "无响应"
                                        ) : cfg.home.fields.latency ? (
                                          fm.latency(isp.latencyMs).text
                                        ) : (
                                          fm.loss(isp.lossPct).text
                                        )}
                                      </span>
                                      {cfg.home.fields.latency &&
                                        cfg.home.fields.packetLoss &&
                                        !notConfigured &&
                                        !isUnresp &&
                                        (isp.lossPct === null || isp.lossPct >= 1) && (
                                          <span
                                            className={`text-[10px] ${
                                              lossToneClass(isp.lossPct)
                                            }`}
                                            title={isp.lossPct === null ? "丢包未知" : undefined}
                                          >
                                            {isp.lossPct === null ? "—" : fm.loss(isp.lossPct).text}
                                          </span>
                                        )}
                                    </span>
                                  );
                                })}
                              </span>
                              <span className="inline-flex @[1280px]/main:hidden items-baseline gap-1.5">
                                {cfg.home.fields.latency && (
                                  <span
                                    className={
                                      latencyToneClass(net.latencyMs)
                                    }
                                  >
                                    <NumCell value={fm.latency(net.latencyMs)} />
                                  </span>
                                )}
                                {cfg.home.fields.packetLoss && (
                                  <span
                                    className={
                                      lossToneClass(net.lossPct)
                                    }
                                  >
                                    {fm.loss(net.lossPct).text}
                                  </span>
                                )}
                              </span>
                            </>
                          ) : (
                            <span className="inline-flex items-baseline gap-1.5">
                              {cfg.home.fields.latency && (
                                <span
                                  className={
                                    latencyToneClass(net.latencyMs)
                                  }
                                >
                                  <NumCell value={fm.latency(net.latencyMs)} />
                                </span>
                              )}
                              {cfg.home.fields.packetLoss && (
                                <span
                                  className={
                                    lossToneClass(net.lossPct)
                                  }
                                >
                                  {fm.loss(net.lossPct).text}
                                </span>
                              )}
                            </span>
                          )
                        ) : (
                          <span className="text-zinc-400 dark:text-zinc-500">--</span>
                        )}
                      </td>
                    )}
                    <td className={`${rowPy} pl-2 pr-4 text-right`}>
                      <div className="inline-flex items-center gap-1.5">
                        {manual || hasOfferPrice ? (
                          <RenewalPricePill
                            node={node}
                            manual={manual}
                            ratePerSecond={null}
                            showExpiry={cfg.home.fields.expireTime}
                            variant="card"
                          />
                        ) : cfg.home.fields.expireTime && node.expiry.state !== "unset" ? (
                          <ListRenewalPricePill
                            node={node}
                            manual={manual}
                            showExpiry={cfg.home.fields.expireTime}
                          />
                        ) : null}
                        <button
                          type="button"
                          onClick={() => ds.preferences.pinned.toggle(node.sid)}
                          title={isPinned ? "取消本机置顶" : "本机置顶此节点"}
                          aria-label={isPinned ? "取消置顶" : "置顶"}
                          aria-pressed={isPinned}
                          className={`cursor-pointer text-xs transition-colors ${
                            isPinned
                              ? "text-zinc-900 dark:text-zinc-100"
                              : "text-zinc-300 dark:text-zinc-600 hover:text-zinc-600 dark:hover:text-zinc-400"
                          }`}
                        >
                          ★
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className={`grid ${CARD_GRID_CLASS[cardSize]}`}
        >
          {nodes.map((node, i) => {
            const old = previousCards?.[i];
            const net = netMap[node.sid];
            const oldNet = deferred.network?.[node.sid];
            const defer = old && node.sid === old.sid && node.detailAvailability === old.detailAvailability &&
              node.online === old.online && node.health.level === old.health.level &&
              net?.availability === oldNet?.availability;
            return (
              <NodeCard
                key={node.sid}
                node={defer ? old : node}
                net={defer ? oldNet : net}
                pinned={pinnedSet.has(node.sid)}
                size={cardSize}
                cfg={cfg}
                settings={settings}
                homeNetwork={homeNetwork}
                homeMemory={homeMemory}
                onTogglePin={handleTogglePin}
                onFilterTag={toggleTag}
              />
            );
          })}
        </div>
      )}
      </div>
    </div>
  );
}
