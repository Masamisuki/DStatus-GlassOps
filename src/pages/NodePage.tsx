import { useEffect, useMemo, useRef, useState } from "react";
import type {
  DiskHistoryRange,
  HistoryRange,
  IpRiskLevel,
  NetworkGranularity,
  NetworkQualityRange,
  NodeHandle,
  NodeTab,
  PlatformKind,
  PlatformView,
  StreamingQuery,
  TrafficGranularity
} from "../dstatus-theme";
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
  useOptionalResource,
  useResource,
  useStore,
  useThemeSettings
} from "../sdk";
import { InteractiveChart, type ChartSeries } from "../components/InteractiveChart";
import { IspTrendBars } from "../components/IspTrendBars";
import { NodeSwitcher } from "../components/NodeSwitcher";
import { ProviderIcon } from "../components/ProviderIcon";

const HISTORY_RANGES: HistoryRange[] = ["10min", "1h", "24h", "7d", "30d", "60d"];
const DISK_RANGES: Array<{ id: DiskHistoryRange; label: string }> = [
  { id: "7d", label: "7 天" },
  { id: "30d", label: "30 天" },
  { id: "90d", label: "90 天" },
  { id: "all", label: "全部" }
];
const TRAFFIC_GRANS: Array<{ id: TrafficGranularity; label: string }> = [
  { id: "hour", label: "按小时" },
  { id: "day", label: "按日" },
  { id: "month", label: "按月" }
];
const NQ_RANGES: NetworkQualityRange[] = ["1h", "6h", "24h", "7d", "30d"];
/** 非语义多曲线调色板（避免与健康/告警绿黄红冲突） */
const CHART_SERIES_COLORS = [
  "#3b82f6",
  "#8b5cf6",
  "#06b6d4",
  "#ec4899",
  "#6366f1",
  "#14b8a6",
  "#f59e0b",
  "#10b981",
  "#ef4444",
  "#0ea5e9",
  "#f97316",
  "#84cc16"
];
/** 延迟走势默认自动展示的线路数（用户可手动勾选更多或全选） */
const MAX_CHART_LINES = 6;

function hasFiniteNumber(arr: (number | null)[] | null | undefined): arr is (number | null)[] {
  return Array.isArray(arr) && arr.some((x) => typeof x === "number" && Number.isFinite(x));
}

function OverviewTab({
  handle,
  canOpenNetworkTab,
  onOpenNetworkTab
}: {
  handle: NodeHandle;
  canOpenNetworkTab: boolean;
  onOpenNetworkTab: () => void;
}) {
  const ds = getSdk();
  const fm = ds.format;
  const cfg = useConfig();
  const settings = useThemeSettings();
  const detailRes = useResource(handle.detail);
  const trafficRes = useResource(handle.traffic);
  const netRes = useOptionalResource(cfg.home.networkHasTargets ? handle.network : null);

  const [histRange, setHistRange] = useState<HistoryRange>("1h");
  const [trafficGran, setTrafficGran] = useState<TrafficGranularity>("hour");
  const [trafficChartMode, setTrafficChartMode] = useState<"bar" | "line">("bar");
  const [diskRange, setDiskRange] = useState<DiskHistoryRange>("7d");
  const [showOtherDisks, setShowOtherDisks] = useState(false);
  const [showVirtualNics, setShowVirtualNics] = useState(false);

  const loadStore = useMemo(() => handle.history(histRange, "load"), [handle, histRange]);
  const speedStore = useMemo(() => handle.history(histRange, "speed"), [handle, histRange]);
  const trafficHistStore = useMemo(
    () => handle.trafficHistory(trafficGran),
    [handle, trafficGran]
  );
  const diskHistStore = useMemo(() => handle.diskHistory(diskRange), [handle, diskRange]);

  const loadHist = useResource(loadStore);
  const speedHist = useResource(speedStore);
  const trafficHist = useResource(trafficHistStore);
  const diskHist = useResource(diskHistStore);

  const d = detailRes.data;
  if (!d) return null;
  const v = d.view;

  const trafficVal = trafficRes.data;
  const activeTraffic = trafficVal ? trafficVal[trafficVal.effectiveView] : v.traffic;
  const unitBase = activeTraffic.unitBase;
  const trafficReadable = activeTraffic.availability === "ok" && activeTraffic.readState === "ok";

  const cpuCores = v.cpu.logicalCores ?? v.cpu.cores;
  const loadText =
    v.loadState.availability !== "ok"
      ? fm.availability(v.loadState.availability).text
      : v.loadState.readState === "ok"
        ? fm.load(v.load).text
        : fm.state("read", v.loadState.readState).text;

  const gaugePct =
    d.networkGauge.value !== null && d.networkGauge.max
      ? Math.min(100, (d.networkGauge.value / d.networkGauge.max) * 100)
      : null;

  const nicSelectionNote = (() => {
    const sel = d.networkDevices.selection;
    if (sel.state === "fallback") return "配置接口不可用，已自动回退统计口";
    if (sel.state === "unresolved") return "统计接口待解析";
    if (sel.mode === "manual") {
      return sel.displayNames.length > 0
        ? `手动统计口：${sel.displayNames.join("、")}`
        : "手动指定统计口";
    }
    if (sel.mode === "auto") {
      return sel.displayNames.length > 0
        ? `自动统计口：${sel.displayNames.join("、")}`
        : "自动选择主统计口";
    }
    return null;
  })();

  const loadLabels = (loadHist.data?.t ?? []).map((ms) =>
    fm.dateTime(Math.floor(ms / 1000), histRange === "10min" || histRange === "1h" ? "time" : "datetime").text
  );
  const speedLabels = (speedHist.data?.t ?? []).map((ms) =>
    fm.dateTime(Math.floor(ms / 1000), histRange === "10min" || histRange === "1h" ? "time" : "datetime").text
  );
  const speedIn = speedHist.data?.inSpeed ?? [];
  const speedOut = speedHist.data?.outSpeed ?? [];
  const speedHasSamples = hasFiniteNumber(speedIn) || hasFiniteNumber(speedOut);
  const speedHasNonZero =
    speedIn.some((x) => typeof x === "number" && x > 0) ||
    speedOut.some((x) => typeof x === "number" && x > 0);
  const speedAllZero = speedHasSamples && !speedHasNonZero;

  const trafficBuckets = trafficHist.data?.buckets ?? [];
  const trafficLabels = trafficBuckets.map((b) =>
    fm.dateTime(
      b.startAt,
      trafficGran === "hour" ? "time" : "date",
      b.timeZone ?? undefined
    ).text
  );

  const diskLabels = (diskHist.data?.t ?? []).map((ms) =>
    fm.dateTime(Math.floor(ms / 1000), diskRange === "7d" ? "datetime" : "date").text
  );

  const physicalNics = d.networkDevices.items.filter((i) => !i.isVirtual);
  const virtualNics = d.networkDevices.items.filter((i) => i.isVirtual);
  const isps = netRes?.data?.isps ?? [];
  const showNetworkDevicesSection =
    d.networkDevices.items.length > 0 ||
    (d.networkDevices.readState.availability === "ok" &&
      d.networkDevices.readState.readState !== "ok");

  return (
    <div className="space-y-5">
      {/* 1. 核心 KPI 四联卡 */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* CPU */}
        <div className="ds-surface rounded-xl border p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>处理器</span>
            <span className="tabular-nums">{cpuCores ? `${cpuCores} 核` : "--"}</span>
          </div>
          <div className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            {v.online ? (
              <NumCell value={fm.percent(v.cpu.usage)} align="left" />
            ) : (
              <span className="text-zinc-400 dark:text-zinc-500">离线</span>
            )}
          </div>
          <MetricBar
            percent={v.online ? v.cpu.usage : 0}
            severity={v.online ? v.cpu.severity : "offline"}
            tone="monochrome"
          />
          <div className="space-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            {v.cpu.model && (
              <p className="truncate" title={v.cpu.model}>
                {v.cpu.model}
              </p>
            )}
            <p className="font-mono truncate">负载：{loadText}</p>
            {(v.diagnostics.temperature || v.diagnostics.fan) && (
              <p className="tabular-nums">
                {v.diagnostics.temperature && `温度 ${fm.temperature(v.diagnostics.temperature.valueC).text}`}
                {v.diagnostics.temperature && v.diagnostics.fan && " · "}
                {v.diagnostics.fan && `风扇 ${fm.rpm(v.diagnostics.fan.rpm).text}`}
              </p>
            )}
          </div>
        </div>

        {/* 内存与 SWAP */}
        <div className="ds-surface rounded-xl border p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>内存</span>
            <span className="tabular-nums">{v.memory ? fm.bytes(v.memory.total).text : "--"}</span>
          </div>
          <div className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            <NumCell value={fm.percent(v.memory?.usage)} align="left" />
          </div>
          <MetricBar
            percent={v.memory?.usage ?? null}
            severity={v.online ? (v.memory?.severity ?? "unknown") : "offline"}
            tone="monochrome"
          />
          <div className="space-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            <p className="font-mono">
              已用 {fm.bytes(v.memory?.used).text} / 可用 {fm.bytes(v.memory?.available).text}
            </p>
            <p className="font-mono">
              SWAP：
              {v.swap
                ? `${fm.bytes(v.swap.used).text} / ${fm.bytes(v.swap.total).text} (${fm.percent(v.swap.usage).text})`
                : fm.state("swap", v.swapState).text}
            </p>
          </div>
        </div>

        {/* 硬盘与 inode */}
        <div className="ds-surface rounded-xl border p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>存储空间</span>
            {d.containerLike && (
              <span className="rounded border border-zinc-200 dark:border-zinc-700 px-1.5 py-0 text-[10px]">
                容器环境
              </span>
            )}
          </div>
          <div className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            <NumCell value={fm.percent(v.fullestDisk?.percent ?? v.disk?.usage)} align="left" />
          </div>
          <MetricBar
            percent={v.fullestDisk?.percent ?? v.disk?.usage ?? null}
            severity={v.online ? (d.principalDisk?.severity ?? v.disk?.severity ?? "unknown") : "offline"}
            tone="monochrome"
          />
          <div className="space-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            {v.fullestDisk && v.disk && v.fullestDisk.total !== v.disk.total ? (
              <>
                <p
                  className="font-mono truncate"
                  title={`最满盘 ${v.fullestDisk.mount}：${fm.bytes(v.fullestDisk.used).text} / ${fm.bytes(v.fullestDisk.total).text}`}
                >
                  最满盘 {v.fullestDisk.mount} · {fm.bytes(v.fullestDisk.used).text} / {fm.bytes(v.fullestDisk.total).text}
                </p>
                <p className="font-mono text-zinc-400 dark:text-zinc-500 whitespace-nowrap">
                  整机 {fm.bytes(v.disk.used).text} / {fm.bytes(v.disk.total).text}
                  {d.principalDisk?.inodes && (
                    <span className="ml-1.5 whitespace-nowrap">
                      · inode {fm.percent(d.principalDisk.inodes.usage).text}
                    </span>
                  )}
                </p>
              </>
            ) : (
              <>
                <p className="font-mono">
                  已用 {fm.bytes(v.disk?.used).text} / 总计 {fm.bytes(v.disk?.total).text}
                </p>
                {d.principalDisk?.inodes && (
                  <p className="font-mono">
                    inode：{fm.percent(d.principalDisk.inodes.usage).text}
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* 实时网络与连接数 */}
        <div className="ds-surface rounded-xl border p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>实时网络</span>
            {v.uptime !== null && (
              <span className="truncate max-w-[8rem] @[1320px]/main:max-w-[13rem]" title={fm.uptime(v.uptime, { style: "detail" }).text}>
                运行 {fm.uptime(v.uptime, { style: "detail" }).text}
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-3 text-base font-semibold text-zinc-950 dark:text-zinc-50">
            <span>
              ↓ <NumCell value={fm.speed(v.net.inSpeed)} align="left" />
            </span>
            <span>
              ↑ <NumCell value={fm.speed(v.net.outSpeed)} align="left" />
            </span>
          </div>
          <div className="space-y-1">
            <MetricBar percent={gaugePct} severity={v.online ? "ok" : "offline"} tone="monochrome" />
            {d.networkGauge.max !== null && (
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-400 dark:text-zinc-500">
                <span className="truncate">
                  {d.networkGauge.value !== null ? `合速 ${fm.speed(d.networkGauge.value).text}` : "合速 --"}
                </span>
                <span className="shrink-0">量程 {fm.speed(d.networkGauge.max).text}</span>
              </div>
            )}
          </div>
          <div className="space-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
            <p className="truncate">
              TCP {fm.count(d.connections.tcp).text}（建连 {fm.count(d.connections.tcpEstablished).text} / 监听 {fm.count(d.connections.tcpListen).text}）
            </p>
            <p className="truncate">
              UDP {fm.count(d.connections.udp).text} · 累计 ↓{fm.bytes(v.net.inTotal).text} ↑{fm.bytes(v.net.outTotal).text}
            </p>
            {d.networkDevices.selection.state === "fallback" ||
            d.networkDevices.selection.state === "unresolved" ? (
              <p className="font-sans text-[10px] text-amber-600 dark:text-amber-400 truncate">
                {nicSelectionNote}
              </p>
            ) : d.networkDevices.selection.mode === "manual" &&
              d.networkDevices.selection.displayNames.length > 0 ? (
              <p className="font-sans text-[10px] text-zinc-400 dark:text-zinc-500 truncate">
                {nicSelectionNote}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {/* 2. 紧凑三网速览条（首帧预留定高槽位消零 CLS，健康态中性克制，异常态才着色） */}
      {cfg.home.networkHasTargets && (netRes?.phase === "loading" || isps.length > 0) && (
        <section className="flex min-h-[40px] flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y border-zinc-200/75 dark:border-zinc-800/80 py-2.5 px-1 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
              三网实时
            </span>
            {isps.length === 0 ? (
              <span className="font-mono text-zinc-400 dark:text-zinc-600">
                电信 -- · 联通 -- · 移动 --
              </span>
            ) : isps.map((isp) => {
              const notConfigured =
                isp.targetCount === 0 &&
                isp.state !== "loading" &&
                isp.state !== "refresh-failed";
              const latWarn =
                isp.latencySeverity === "warn" || isp.latencySeverity === "critical";
              const lossWarn =
                isp.lossSeverity === "warn" ||
                isp.lossSeverity === "critical" ||
                (isp.lossPct ?? 0) >= 1;
              const latCls = isp.unresponsive
                ? "text-rose-600 dark:text-rose-400 font-medium"
                : latWarn
                  ? `${severityTone(isp.latencySeverity).text} font-medium`
                  : notConfigured
                    ? "text-zinc-400 dark:text-zinc-500"
                    : "text-zinc-900 dark:text-zinc-100 font-medium";
              return (
                <span key={isp.code} className="inline-flex items-center gap-1.5 tabular-nums">
                  <span className="text-zinc-500 dark:text-zinc-400">{isp.isp}</span>
                  {cfg.home.ispRouteEnabled !== false && settings.showIspRoutes && isp.route && (
                    <span
                      className="rounded bg-zinc-100 dark:bg-zinc-800/90 px-1 py-0 text-[10px] font-medium text-zinc-600 dark:text-zinc-300"
                      title={isp.route.label}
                    >
                      {isp.route.short || isp.route.label}
                    </span>
                  )}
                  <span className={`font-mono ${latCls}`}>
                    {notConfigured
                      ? "未配置"
                      : isp.unresponsive
                        ? "无响应"
                        : fm.latency(isp.latencyMs).text}
                  </span>
                  {!notConfigured &&
                    !isp.unresponsive &&
                    typeof isp.lossPct === "number" &&
                    isp.lossPct > 0 && (
                      <span
                        className={`font-mono text-[11px] ${
                          isp.lossPct >= 3 || isp.lossSeverity === "critical"
                            ? "text-rose-600 dark:text-rose-400"
                            : lossWarn
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-zinc-400 dark:text-zinc-500"
                        }`}
                      >
                        丢包 {fm.loss(isp.lossPct).text}
                      </span>
                    )}
                  {settings.showSparklines && !notConfigured && isp.trend24h.length > 0 && (
                    <span className="hidden @[1280px]/main:inline-block w-16">
                      <IspTrendBars buckets={isp.trend24h} height={12} showTooltip={false} />
                    </span>
                  )}
                </span>
              );
            })}
          </div>
          {canOpenNetworkTab && (
            <button
              type="button"
              onClick={onOpenNetworkTab}
              className="shrink-0 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-50 transition-colors cursor-pointer"
            >
              查看线路详情 →
            </button>
          )}
        </section>
      )}

      {/* 3. 资源负载与实时带宽历史曲线（6 时段切换） */}
      {settings.showSparklines && (
        <section className="ds-surface rounded-xl border p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              负载与带宽历史
            </h2>
            <div className="inline-flex flex-wrap rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[11px]">
              {HISTORY_RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setHistRange(r)}
                  className={`rounded-md px-2 py-0.5 font-medium cursor-pointer ${
                    histRange === r
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                      : "text-zinc-500"
                  }`}
                >
                  {fm.historyRange(r).text}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                CPU / 内存 / SWAP 使用率
              </p>
              <InteractiveChart
                labels={loadLabels}
                series={[
                  { id: "cpu", label: "CPU", values: loadHist.data?.cpu ?? [], color: "#2563eb" },
                  { id: "mem", label: "内存", values: loadHist.data?.memory ?? [], color: "#8b5cf6" },
                  ...(loadHist.data?.swap?.some((x) => x !== null)
                    ? [
                        {
                          id: "swap",
                          label: "SWAP",
                          values: loadHist.data.swap,
                          color: "#71717a",
                          dashed: true
                        }
                      ]
                    : [])
                ]}
                min={0}
                max={100}
                height={168}
                loading={loadHist.phase === "loading"}
                error={loadHist.error ? fm.error(loadHist.error).text : null}
                onRetry={() => loadHist.refresh()}
                formatValue={(val) => fm.percent(val).text}
              />
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                网络吞吐速率
              </p>
              <InteractiveChart
                labels={speedAllZero ? [] : speedLabels}
                series={[
                  {
                    id: "in",
                    label: "下载速率",
                    values: speedAllZero ? [] : speedIn,
                    color: "#2563eb"
                  },
                  {
                    id: "out",
                    label: "上传速率",
                    values: speedAllZero ? [] : speedOut,
                    color: "#06b6d4"
                  }
                ]}
                min={0}
                height={168}
                loading={speedHist.phase === "loading"}
                error={speedHist.error ? fm.error(speedHist.error).text : null}
                onRetry={() => speedHist.refresh()}
                emptyText={speedAllZero ? "当前时段无网络流量" : "当前区间暂无可用采样数据"}
                formatValue={(val) => fm.speed(val).text}
              />
            </div>
          </div>
        </section>
      )}

      {/* 4 & 5a. 流量统计与磁盘分区（宽屏自动并列双栏，防止图表被拉成超宽面条） */}
      <div className="grid grid-cols-1 @[1320px]/main:grid-cols-2 gap-5 items-start">
      {/* 4. 流量统计与历史 */}
      <section className="ds-surface min-w-0 rounded-xl border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                流量统计与历史
              </h2>
              {!trafficReadable && (
                <span
                  className={`rounded-md border px-1.5 py-0 text-[10px] font-medium ${
                    activeTraffic.readState === "error"
                      ? "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                      : "border-zinc-200 dark:border-zinc-700 bg-zinc-100/80 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400"
                  }`}
                >
                  {fm.trafficState(activeTraffic).text}
                </span>
              )}
              {activeTraffic.readState === "error" && (
                <button
                  type="button"
                  onClick={() => trafficRes.refresh()}
                  className="text-[11px] font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 underline underline-offset-2 cursor-pointer"
                >
                  重试
                </button>
              )}
            </div>
            {activeTraffic.precision && fm.trafficPrecision(activeTraffic.precision).text && (
              <p className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
                {fm.trafficPrecision(activeTraffic.precision).text}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {trafficVal && trafficVal.availableViews.length > 1 && (
              <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[11px]">
                {trafficVal.availableViews.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handle.traffic.setView(mode)}
                    className={`rounded-md px-2.5 py-0.5 font-medium cursor-pointer ${
                      trafficVal.effectiveView === mode
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                        : "text-zinc-500"
                    }`}
                  >
                    {mode === "period" ? "计费周期" : "自然月"}
                  </button>
                ))}
              </div>
            )}
            <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[11px]">
              {TRAFFIC_GRANS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setTrafficGran(g.id)}
                  className={`rounded-md px-2 py-0.5 font-medium cursor-pointer ${
                    trafficGran === g.id
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                      : "text-zinc-500"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[11px]">
              {(
                [
                  ["bar", "柱状"],
                  ["line", "折线"]
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTrafficChartMode(m)}
                  className={`rounded-md px-2 py-0.5 font-medium cursor-pointer ${
                    trafficChartMode === m
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                      : "text-zinc-500"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 @[1600px]/main:grid-cols-5 text-xs">
          <div>
            <span className="text-zinc-500 dark:text-zinc-400">本期已用</span>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5 font-semibold text-zinc-950 dark:text-zinc-50">
              <NumCell value={fm.bytes(activeTraffic.used, unitBase)} align="left" />
              {activeTraffic.overLimit && activeTraffic.usedToLimitRatio !== null && (
                <span className="rounded border border-rose-500/25 bg-rose-500/10 px-1.5 py-0 text-[10px] font-medium text-rose-600 dark:text-rose-400 tabular-nums">
                  已超额 {fm.ratio(activeTraffic.usedToLimitRatio, 0).text}
                </span>
              )}
            </div>
          </div>
          <div>
            <span className="text-zinc-500 dark:text-zinc-400">配额 / 剩余</span>
            <div className="mt-0.5 font-medium text-zinc-800 dark:text-zinc-200 tabular-nums">
              {!trafficReadable
                ? fm.trafficState(activeTraffic).text
                : activeTraffic.unlimited
                  ? "不限量"
                  : `${fm.bytes(activeTraffic.limit, unitBase).text} / 剩 ${fm.bytes(activeTraffic.remaining, unitBase).text}`}
            </div>
          </div>
          <div>
            <span className="text-zinc-500 dark:text-zinc-400">下载 / 上传</span>
            <div className="mt-0.5 font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
              ↓{fm.bytes(activeTraffic.inUsed, unitBase).text} · ↑{fm.bytes(activeTraffic.outUsed, unitBase).text}
            </div>
          </div>
          <div>
            <span className="text-zinc-500 dark:text-zinc-400">今日用量</span>
            <div className="mt-0.5 font-medium text-zinc-800 dark:text-zinc-200">
              <NumCell value={fm.bytes(activeTraffic.todayUsed, unitBase)} align="left" />
            </div>
          </div>
          <div>
            <span className="text-zinc-500 dark:text-zinc-400">周期 / 重置</span>
            <div className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-300">
              {fm.trafficPeriod(activeTraffic.period, "short").text} · {fm.trafficReset(activeTraffic).text}
            </div>
          </div>
        </div>

        {trafficReadable && !activeTraffic.unlimited && activeTraffic.usage !== null && (
          <MetricBar
            percent={activeTraffic.usage}
            severity={activeTraffic.overLimit ? "critical" : activeTraffic.severity}
            tone="monochrome"
          />
        )}

        <InteractiveChart
          mode={trafficChartMode}
          labels={trafficLabels}
          series={[
            {
              id: "in",
              label: "下载流量",
              values: trafficBuckets.map((b) => b.in),
              color: "#2563eb"
            },
            {
              id: "out",
              label: "上传流量",
              values: trafficBuckets.map((b) => b.out),
              color: "#06b6d4"
            }
          ]}
          min={0}
          height={152}
          loading={trafficHist.phase === "loading"}
          error={trafficHist.error ? fm.error(trafficHist.error).text : null}
          onRetry={() => trafficHist.refresh()}
          formatValue={(val) => fm.bytes(val, unitBase).text}
          emptyText="当前粒度暂无流量历史数据"
        />
      </section>

      {/* 5a. 硬盘分区、I/O 与历史走势 */}
      <section className="ds-surface min-w-0 rounded-xl border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              磁盘分区与 I/O
            </h2>
            {d.diskIo.readState === "ok" ? (
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                读 {fm.speed(d.diskIo.readSpeed).text} · 写 {fm.speed(d.diskIo.writeSpeed).text} ·{" "}
                {fm.count(d.diskIo.iops, "iops").text}
                {d.diskIo.awaitMs !== null && ` · 等待 ${fm.latency(d.diskIo.awaitMs).text}`}
              </span>
            ) : (
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                I/O 暂无采集数据
              </span>
            )}
          </div>
          <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[11px]">
            {DISK_RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setDiskRange(r.id)}
                className={`rounded-md px-2 py-0.5 font-medium cursor-pointer ${
                  diskRange === r.id
                    ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                    : "text-zinc-500"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {d.disks.length === 0 ? (
          <p className="rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 py-5 text-center text-xs text-zinc-400 dark:text-zinc-500">
            暂无可展示的磁盘分区数据
          </p>
        ) : (
          <div className={`grid grid-cols-1 gap-2.5 ${d.disks.length > 1 ? "sm:grid-cols-2" : ""}`}>
            {d.disks.map((disk) => (
              <div
                key={disk.mountId || disk.mount}
                className="rounded-lg border border-zinc-200/70 dark:border-zinc-800 p-3 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5 font-mono font-medium text-zinc-900 dark:text-zinc-100">
                    <span className="truncate">{disk.mount}</span>
                    {disk.filesystem && (
                      <span className="text-[10px] font-normal text-zinc-400">{disk.filesystem}</span>
                    )}
                    {disk.pool && (
                      <span className="rounded bg-zinc-100 dark:bg-zinc-800 px-1 py-0 text-[10px] font-sans font-normal text-zinc-500 dark:text-zinc-400">
                        ZFS · {disk.pool}
                      </span>
                    )}
                  </span>
                  <NumCell value={fm.percent(disk.usage)} className="shrink-0 font-semibold" />
                </div>
                <MetricBar
                  percent={disk.usage}
                  severity={disk.severity}
                  heightClass="h-1.5"
                  tone="monochrome"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                  <span>
                    {fm.bytes(disk.used).text} / {fm.bytes(disk.total).text}（剩 {fm.bytes(disk.available).text}）
                  </span>
                  {disk.inodes && (
                    <span
                      className={disk.showInodeWarning ? "text-rose-600 dark:text-rose-400 font-medium" : ""}
                      title={
                        disk.inodes.used !== null && disk.inodes.total !== null
                          ? `inode 已用 ${fm.count(disk.inodes.used).text} / 总计 ${fm.count(disk.inodes.total).text}`
                          : undefined
                      }
                    >
                      inode {fm.percent(disk.inodes.usage).text}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {d.otherDisks.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowOtherDisks((x) => !x)}
              className="text-xs text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
            >
              {showOtherDisks ? "收起其他挂载" : `展开其他挂载 (${d.otherDisks.length})`}
            </button>
            {showOtherDisks && (
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                {d.otherDisks.map((od) => (
                  <div
                    key={od.mountId || od.mount}
                    className="flex items-center justify-between rounded-lg border border-zinc-100 dark:border-zinc-800/80 px-3 py-2 text-zinc-600 dark:text-zinc-300"
                  >
                    <span className="font-mono truncate">
                      {od.mount} <span className="text-[10px] text-zinc-400">({fm.disk(od).text})</span>
                    </span>
                    <span className="font-mono text-[11px] shrink-0 ml-2">
                      {fm.bytes(od.used).text} / {fm.bytes(od.total).text}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {diskHist.availability === "ok" && (
          <InteractiveChart
            labels={diskLabels}
            series={(diskHist.data?.series ?? []).map((s, idx) => ({
              id: s.mountId || s.mount,
              label: s.mount,
              values: s.usage,
              color: CHART_SERIES_COLORS[idx % CHART_SERIES_COLORS.length]
            }))}
            min={0}
            max={100}
            height={148}
            loading={diskHist.phase === "loading"}
            error={diskHist.error ? fm.error(diskHist.error).text : null}
            onRetry={() => diskHist.refresh()}
            emptyText="当前时段暂无磁盘占用历史数据"
            formatValue={(val) => fm.percent(val).text}
          />
        )}
      </section>
      </div>

      {/* 5b. 网卡明细（物理与虚拟接口分组） */}
      {showNetworkDevicesSection && (
        <section className="ds-surface rounded-xl border p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                网络接口（物理 {d.networkDevices.physicalCount} / 虚拟 {d.networkDevices.virtualCount}）
              </h2>
              {nicSelectionNote && (
                <span
                  className={`text-[11px] ${
                    d.networkDevices.selection.state === "fallback" ||
                    d.networkDevices.selection.state === "unresolved"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-zinc-400 dark:text-zinc-500"
                  }`}
                >
                  {nicSelectionNote}
                </span>
              )}
            </div>
            {virtualNics.length > 0 && (
              <button
                type="button"
                onClick={() => setShowVirtualNics((x) => !x)}
                className="text-xs text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
              >
                {showVirtualNics ? "隐藏虚拟接口" : `显示虚拟接口 (${virtualNics.length})`}
              </button>
            )}
          </div>

          {d.networkDevices.readState.readState !== "ok" && d.networkDevices.items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 py-4 text-center text-xs text-zinc-400 dark:text-zinc-500">
              网络接口状态：{fm.state("read", d.networkDevices.readState.readState).text}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200/80 dark:border-zinc-800 text-[11px] text-zinc-500">
                    <th className="py-1.5 pr-3 font-medium">接口</th>
                    <th className="px-2 py-1.5 font-medium">角色</th>
                    <th className="px-2 py-1.5 font-medium">开机下载</th>
                    <th className="px-2 py-1.5 font-medium">开机上传</th>
                    <th className="py-1.5 pl-2 text-right font-medium">双向累计</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 font-mono">
                  {[...physicalNics, ...(showVirtualNics ? virtualNics : [])].map((nic) => (
                    <tr key={nic.id}>
                      <td className="py-2 pr-3 font-medium text-zinc-900 dark:text-zinc-100">
                        {nic.displayName}
                        {nic.isVirtual && (
                          <span className="ml-1.5 rounded bg-zinc-100 dark:bg-zinc-800 px-1 text-[10px] font-sans font-normal text-zinc-500">
                            虚拟
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 font-sans text-[11px]">
                        {nic.selected ? (
                          <span className="font-medium text-zinc-900 dark:text-zinc-100">
                            主统计口
                          </span>
                        ) : (
                          <span className="text-zinc-400 dark:text-zinc-500">观测口</span>
                        )}
                      </td>
                      <td className="px-2 py-2">{fm.bytes(nic.inTotal).text}</td>
                      <td className="px-2 py-2">{fm.bytes(nic.outTotal).text}</td>
                      <td className="py-2 pl-2 text-right">{fm.bytes(nic.total).text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function NodeNetworkTab({
  handle,
  initialTarget
}: {
  handle: NodeHandle;
  initialTarget?: string;
}) {
  const ds = getSdk();
  const fm = ds.format;
  const granPref = useStore(ds.preferences.nodeNetworkGranularity);
  const connectNulls = useStore(ds.preferences.nodeNetworkConnectNulls);

  const [range, setRange] = useState<NetworkQualityRange>("24h");
  const [targetId, setTargetId] = useState<string>(initialTarget || "");
  const [problemFirst, setProblemFirst] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showAllAnomalies, setShowAllAnomalies] = useState(false);
  /** null 表示自动选择当前顺序前 6 条；数组表示用户显式挑选的顺序 */
  const [selectedLineIds, setSelectedLineIds] = useState<string[] | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (initialTarget) setTargetId(initialTarget);
  }, [initialTarget]);

  const targetsRes = useResource(handle.networkQuality.targets);

  const historyStore = useMemo(
    () =>
      handle.networkQuality.history({
        range,
        granularity: granPref,
        ...(compareIds.length >= 1 ? { targets: compareIds } : targetId ? { targetId } : {})
      }),
    [handle, range, granPref, targetId, compareIds]
  );

  // 对比模式下同步读取完整线路列表（与 historyStore 共用同一底层 archive source，零额外请求）
  const catalogHistStore = useMemo(
    () =>
      compareIds.length >= 1
        ? handle.networkQuality.history({ range, granularity: granPref })
        : null,
    [handle, range, granPref, compareIds.length]
  );

  const histRes = useResource(historyStore);
  const catalogHistRes = useOptionalResource(catalogHistStore);

  const targets = targetsRes.data ?? [];
  const data = histRes.data;
  const allLineTargets = data?.targets ?? [];
  // 全部线路模式下保持完整线路集（12 条也全部可选），按问题排序仅在客户端重排，不裁掉线路
  const orderedLineTargets = useMemo(() => {
    const list = [...allLineTargets];
    if (problemFirst) {
      const score = (x: (typeof list)[number]) => {
        if (x.state === "unresponsive") return 1e9;
        return (
          (x.summary.lossPct ?? 0) * 1e5 +
          (x.summary.latencyMs ?? 0) * 100 +
          (x.summary.percentiles?.p95 ?? 0)
        );
      };
      list.sort((a, b) => score(b) - score(a));
    }
    return list;
  }, [allLineTargets, problemFirst]);
  const cardTargets =
    compareIds.length >= 1
      ? (catalogHistRes?.data?.targets ?? data?.targets ?? [])
      : targetId
        ? allLineTargets
        : orderedLineTargets;

  const targetNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of targets) map.set(t.id, t.name);
    for (const item of cardTargets) map.set(item.target.id, item.target.name);
    return map;
  }, [targets, cardTargets]);

  if (targetsRes.availability !== "ok") {
    return (
      <ResourceBanner
        title={fm.availability(targetsRes.availability, targetsRes.error?.code).text}
        detail="本节点网络质量监测归档暂不可访问。"
      />
    );
  }

  const toggleCompare = (id: string) => {
    setTargetId("");
    setProblemFirst(false);
    setPickerOpen(false);
    setCompareIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 3
          ? [...prev, id]
          : prev
    );
  };

  // 稳定配色：按完整线路目录顺序分配，增删同屏线路时颜色不跳变
  const colorCatalog =
    compareIds.length >= 1 ? (catalogHistRes?.data?.targets ?? allLineTargets) : allLineTargets;
  const colorById = new Map<string, string>();
  colorCatalog.forEach((item, idx) =>
    colorById.set(item.target.id, CHART_SERIES_COLORS[idx % CHART_SERIES_COLORS.length])
  );
  const colorOf = (id: string, fallbackIdx = 0) =>
    colorById.get(id) ?? CHART_SERIES_COLORS[fallbackIdx % CHART_SERIES_COLORS.length];

  const allLineIdSet = new Set(allLineTargets.map((item) => item.target.id));
  const autoSelectedIds = orderedLineTargets
    .slice(0, MAX_CHART_LINES)
    .map((item) => item.target.id);
  const selectedEffectiveIds =
    selectedLineIds === null
      ? autoSelectedIds
      : selectedLineIds.filter((id) => allLineIdSet.has(id));
  const lineTargetById = new Map(allLineTargets.map((item) => [item.target.id, item]));
  const toggleLineSelection = (id: string) => {
    const current = selectedEffectiveIds;
    setSelectedLineIds(
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
    );
  };
  const selectAllLines = () =>
    setSelectedLineIds(orderedLineTargets.map((item) => item.target.id));
  const clearAllLines = () => setSelectedLineIds([]);

  const labels = (data?.t ?? []).map((ms) =>
    fm.dateTime(Math.floor(ms / 1000), range === "1h" || range === "6h" ? "time" : "datetime").text
  );

  const isSingleTargetMode = Boolean(targetId) && (data?.targets.length ?? 0) === 1;
  const chartSeries: ChartSeries[] = (() => {
    if (!data) return [];
    if (isSingleTargetMode) {
      const only = data.targets[0];
      const out: ChartSeries[] = [
        {
          id: `${only.target.id}-avg`,
          label: `${only.target.name} 均值`,
          values: only.latencyMs,
          color: "#2563eb"
        }
      ];
      if (hasFiniteNumber(only.minLatencyMs)) {
        out.push({
          id: `${only.target.id}-min`,
          label: "最低延迟",
          values: only.minLatencyMs,
          color: "#a1a1aa",
          dashed: true
        });
      }
      if (hasFiniteNumber(only.maxLatencyMs)) {
        out.push({
          id: `${only.target.id}-max`,
          label: "最高延迟",
          values: only.maxLatencyMs,
          color: "#71717a",
          dashed: true
        });
      }
      return out;
    }
    if (compareIds.length >= 1) {
      const out: ChartSeries[] = [];
      compareIds.forEach((id, idx) => {
        const t = data.targets.find((item) => item.target.id === id);
        if (!t) return;
        out.push({
          id,
          label: t.target.name,
          values: t.latencyMs,
          color: colorOf(id, idx)
        });
      });
      return out;
    }
    const out: ChartSeries[] = [];
    selectedEffectiveIds.forEach((id, idx) => {
      const t = lineTargetById.get(id);
      if (!t) return;
      out.push({
        id,
        label: t.target.name,
        values: t.latencyMs,
        color: colorOf(id, idx)
      });
    });
    return out;
  })();

  const isEmptyTargets =
    targetsRes.phase === "ready" &&
    !targetsRes.error &&
    targets.length === 0;

  const visibleAnomalies = data
    ? showAllAnomalies
      ? data.anomalies
      : data.anomalies.slice(0, 8)
    : [];

  const formatAnomalyValue = (kind: "max-latency" | "max-loss" | "consecutive-failure", val: number) => {
    if (kind === "max-latency") return fm.latency(val).text;
    if (kind === "max-loss") return fm.loss(val).text;
    return `${fm.count(val).text} 次`;
  };

  return (
    <div className="space-y-4">
      {/* 始终挂载的控制栏：即使 30d 等范围被拒或失败，用户仍可自由切换范围 */}
      <section className="ds-surface rounded-xl border p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[11px]">
              {NQ_RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRange(r);
                    setShowAllAnomalies(false);
                  }}
                  className={`rounded-md px-2 py-0.5 font-medium cursor-pointer ${
                    range === r
                      ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                      : "text-zinc-500"
                  }`}
                >
                  {fm.networkRange(r).text}
                </button>
              ))}
            </div>

            <select
              aria-label="单线路视图"
              value={targetId}
              disabled={targets.length === 0}
              onChange={(e) => {
                setCompareIds([]);
                setProblemFirst(false);
                setShowAllAnomalies(false);
                setSelectedLineIds(null);
                setPickerOpen(false);
                setTargetId(e.target.value);
              }}
              className="h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-700 dark:text-zinc-300 disabled:opacity-45"
            >
              <option value="">全部线路 ({targets.length})</option>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.group ? ` (${t.group})` : ""}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={targets.length === 0 || Boolean(targetId) || compareIds.length > 0}
              title={compareIds.length > 0 ? "对比模式下按所选线路顺序展示" : undefined}
              onClick={() => {
                setProblemFirst((x) => !x);
                setSelectedLineIds(null);
              }}
              className={`h-7 rounded-lg border px-2.5 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-default ${
                problemFirst
                  ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                  : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100"
              }`}
            >
              {problemFirst ? "恢复默认顺序" : "按问题排序"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {data && data.granularity.available.length > 1 && (
              <select
                aria-label="采样粒度"
                value={data.granularity.effective}
                onChange={(e) =>
                  ds.preferences.nodeNetworkGranularity.set(e.target.value as NetworkGranularity)
                }
                className="h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-700 dark:text-zinc-300"
              >
                {data.granularity.available.map((g) => (
                  <option key={g} value={g}>
                    粒度：{fm.networkGranularity(g).text}
                  </option>
                ))}
              </select>
            )}

            <label className="inline-flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={connectNulls}
                onChange={(e) => ds.preferences.nodeNetworkConnectNulls.set(e.target.checked)}
                className="accent-zinc-900 dark:accent-zinc-100"
              />
              <span>桥接断点</span>
            </label>

            <button
              type="button"
              onClick={() => {
                histRes.refresh();
                catalogHistRes?.refresh();
              }}
              disabled={histRes.phase === "loading"}
              className="h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              刷新
            </button>
          </div>
        </div>

        {data && !data.granularity.requestedAvailable && (
          <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
            当前范围不支持「{fm.networkGranularity(data.granularity.requested).text}」粒度，已自动使用「
            {fm.networkGranularity(data.granularity.effective).text}」
          </p>
        )}
      </section>

      {/* 范围受限 / 错误 / 空线路分支（全部置于控制栏下方） */}
      {histRes.availability !== "ok" ? (
        <ResourceBanner
          title={fm.availability(histRes.availability, histRes.error?.code).text}
          detail="当前所选时间范围或条件不可访问，可切换上方其他时间范围查看。"
        />
      ) : histRes.error && !data ? (
        <ResourceBanner
          title="网络归档读取失败"
          detail={fm.error(histRes.error).text}
          onRetry={() => {
            targetsRes.refresh();
            histRes.refresh();
          }}
        />
      ) : isEmptyTargets ? (
        <ResourceBanner
          title="暂无网络监测线路"
          detail="该节点当前未分配公开网络监测目标。"
        />
      ) : (
        <>
          {/* 汇总分位数 KPI */}
          {data && (
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="ds-surface rounded-xl border p-3">
                <span className="text-[11px] text-zinc-500">平均延迟</span>
                <div className="mt-1 text-lg font-semibold">
                  <NumCell value={fm.latency(data.summary.latencyMs)} align="left" />
                </div>
              </div>
              <div className="ds-surface rounded-xl border p-3">
                <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-500">
                  <span>P50 / P95 / P99</span>
                  <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                    {fm.count(data.summary.percentiles.count).text} 样本
                  </span>
                </div>
                <div className="mt-1.5 font-mono text-xs font-medium text-zinc-800 dark:text-zinc-200 tabular-nums">
                  {fm.latency(data.summary.percentiles.p50).text} /{" "}
                  {fm.latency(data.summary.percentiles.p95).text} /{" "}
                  {fm.latency(data.summary.percentiles.p99).text}
                </div>
              </div>
              <div className="ds-surface rounded-xl border p-3">
                <span className="text-[11px] text-zinc-500">抖动</span>
                <div className="mt-1 text-lg font-semibold">
                  <NumCell value={fm.latency(data.summary.jitterMs)} align="left" />
                </div>
              </div>
              <div className="ds-surface rounded-xl border p-3">
                <span className="text-[11px] text-zinc-500">丢包率</span>
                <div
                  className={`mt-1 text-lg font-semibold ${
                    (data.summary.lossPct ?? 0) >= 3
                      ? "text-rose-600 dark:text-rose-400"
                      : (data.summary.lossPct ?? 0) >= 1
                        ? "text-amber-600 dark:text-amber-400"
                        : ""
                  }`}
                >
                  <NumCell value={fm.loss(data.summary.lossPct)} align="left" />
                </div>
              </div>
              <div className="ds-surface rounded-xl border p-3">
                <span className="text-[11px] text-zinc-500">成功率</span>
                <div className="mt-1 text-lg font-semibold">
                  <NumCell value={fm.percent(data.summary.successPct)} align="left" />
                </div>
              </div>
            </section>
          )}

          {/* 交互延迟曲线图与异常摘要（有异常时宽屏自动左右并列） */}
          <div
            className={
              data && data.anomalies.length > 0
                ? "grid grid-cols-1 @[1280px]/main:grid-cols-[minmax(0,1.65fr)_minmax(340px,0.9fr)] gap-4 items-start"
                : ""
            }
          >
            <section className="ds-surface min-w-0 rounded-xl border p-4">
              {(() => {
                const totalLines = data?.targets.length ?? targets.length;
                const isAllLinesMode = !targetId && compareIds.length === 0;
                return (
                  <>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span>
                          {isSingleTargetMode
                            ? `延迟区间走势（${data!.targets[0].target.name}）`
                            : compareIds.length >= 1
                              ? `延迟走势（对比 ${compareIds.length}/3 条）`
                              : data
                                ? `延迟走势（显示 ${selectedEffectiveIds.length} / ${totalLines} 条）`
                                : `延迟走势（共 ${targets.length} 条）`}
                        </span>
                        {isAllLinesMode && data && (
                          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                            默认显示前 {MAX_CHART_LINES} 条，可自选全部线路
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {compareIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCompareIds([]);
                              setSelectedLineIds(null);
                            }}
                            className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                          >
                            清除对比 ({compareIds.length}/3)
                          </button>
                        )}
                        {isAllLinesMode && data && (
                          <button
                            type="button"
                            aria-expanded={pickerOpen}
                            onClick={() => setPickerOpen((x) => !x)}
                            className="inline-flex h-6 items-center gap-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 transition-colors hover:border-zinc-300 dark:hover:border-zinc-700 cursor-pointer"
                          >
                            <span>{pickerOpen ? "收起线路" : "选择线路"}</span>
                            <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                              {selectedEffectiveIds.length}/{totalLines}
                            </span>
                            <span aria-hidden="true" className="text-zinc-400">
                              {pickerOpen ? "▴" : "▾"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isAllLinesMode && data && (
                      <>
                        {/* 全线路选择面板：12 条也可直接选，满 6 条替换最早一条 */}
                        {pickerOpen && (
                          <div className="mb-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/40 p-2">
                            <div className="grid max-h-[340px] grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                              {orderedLineTargets.map((item) => {
                                const id = item.target.id;
                                const active = selectedEffectiveIds.includes(id);
                                const sub = [item.target.isp, item.target.group]
                                  .filter(Boolean)
                                  .join(" · ");
                                const lossPct = item.summary.lossPct ?? 0;
                                return (
                                  <button
                                    key={id}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => toggleLineSelection(id)}
                                    className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors cursor-pointer ${
                                      active
                                        ? "border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                                        : "border-transparent hover:bg-white/70 dark:hover:bg-zinc-900/60"
                                    }`}
                                  >
                                    <span
                                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border text-[9px] leading-none ${
                                        active
                                          ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                                          : "border-zinc-300 dark:border-zinc-700"
                                      }`}
                                    >
                                      {active ? "✓" : ""}
                                    </span>
                                    <span
                                      className="h-2 w-2 shrink-0 rounded-full"
                                      style={{ backgroundColor: colorOf(id) }}
                                      aria-hidden="true"
                                    />
                                    <span className="min-w-0 flex-1">
                                      <span className="block truncate font-medium text-zinc-800 dark:text-zinc-200">
                                        {item.target.name}
                                      </span>
                                      {sub && (
                                        <span className="block truncate text-[10px] text-zinc-400 dark:text-zinc-500">
                                          {sub}
                                        </span>
                                      )}
                                    </span>
                                    <span className="shrink-0 text-right font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                      <span
                                        className={`block ${
                                          item.state === "unresponsive"
                                            ? "text-rose-600 dark:text-rose-400"
                                            : ""
                                        }`}
                                      >
                                        {item.state === "unresponsive"
                                          ? "无响应"
                                          : fm.latency(item.summary.latencyMs).text}
                                      </span>
                                      {lossPct > 0 && (
                                        <span
                                          className={`block text-[10px] ${
                                            lossPct >= 3
                                              ? "text-rose-600 dark:text-rose-400"
                                              : "text-amber-600 dark:text-amber-400"
                                          }`}
                                        >
                                          丢 {fm.loss(lossPct).text}
                                        </span>
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px]">
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={selectAllLines}
                                  disabled={selectedEffectiveIds.length === totalLines}
                                  className="font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-50 disabled:opacity-40 disabled:cursor-default cursor-pointer"
                                >
                                  全选 ({totalLines})
                                </button>
                                <button
                                  type="button"
                                  onClick={clearAllLines}
                                  disabled={selectedEffectiveIds.length === 0}
                                  className="font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-50 disabled:opacity-40 disabled:cursor-default cursor-pointer"
                                >
                                  取消全选
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => setSelectedLineIds(null)}
                                className="text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200 cursor-pointer"
                              >
                                恢复默认前 {MAX_CHART_LINES} 条
                              </button>
                            </div>
                          </div>
                        )}

                        {/* 已选线路图例：点击可移出图表，替代图表内置图例 */}
                        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {selectedEffectiveIds.length === 0 ? (
                            <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                              未选择任何线路，展开「选择线路」添加要显示的曲线
                            </span>
                          ) : (
                            selectedEffectiveIds.map((id) => {
                              const item = lineTargetById.get(id);
                              if (!item) return null;
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  onClick={() => toggleLineSelection(id)}
                                  title={`点击从图表移除「${item.target.name}」`}
                                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/70 px-2 py-0.5 font-medium text-zinc-700 dark:text-zinc-300 transition-colors hover:border-zinc-300 dark:hover:border-zinc-700 cursor-pointer"
                                >
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: colorOf(id) }}
                                    aria-hidden="true"
                                  />
                                  <span className="max-w-[9rem] truncate">
                                    {item.target.name}
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className="text-zinc-400 dark:text-zinc-500"
                                  >
                                    ×
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </>
                    )}

                    <InteractiveChart
                      key={
                        targetId
                          ? `single:${targetId}`
                          : compareIds.length
                            ? `cmp:${compareIds.join(",")}`
                            : `all:${selectedEffectiveIds.join(",")}`
                      }
                      labels={labels}
                      connectNulls={connectNulls}
                      series={chartSeries}
                      min={0}
                      height={196}
                      hideLegend={isAllLinesMode}
                      emptyText={
                        isAllLinesMode && selectedEffectiveIds.length === 0
                          ? "未选择线路，点击上方「选择线路」添加要显示的曲线"
                          : undefined
                      }
                      loading={histRes.phase === "loading"}
                      error={histRes.error ? fm.error(histRes.error).text : null}
                      onRetry={() => histRes.refresh()}
                      formatValue={(val) => fm.latency(val).text}
                    />
                  </>
                );
              })()}
            </section>

            {/* 归档异常摘要（支持展开全部） */}
            {data && data.anomalies.length > 0 && (
              <section className="ds-surface min-w-0 rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                    异常摘要 ({data.anomalies.length})
                  </h3>
                  {data.anomalies.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllAnomalies((x) => !x)}
                      className="text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      {showAllAnomalies ? "收起异常列表" : `展开全部 (${data.anomalies.length})`}
                    </button>
                  )}
                </div>
                <div className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800/80 text-xs">
                  {visibleAnomalies.map((a, idx) => {
                    const targetName = targetNameMap.get(a.targetId);
                    return (
                      <div
                        key={`${a.targetId}-${a.startAt}-${idx}`}
                        className="py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="flex flex-wrap items-center gap-1.5 text-zinc-800 dark:text-zinc-200">
                          {targetName && <span className="font-medium">{targetName}</span>}
                          <span className="text-zinc-500 dark:text-zinc-400">
                            {fm.networkAnomaly(a).text}
                          </span>
                          <span
                            className={`font-mono font-medium ${
                              a.kind === "consecutive-failure" || a.kind === "max-loss"
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-amber-600 dark:text-amber-400"
                            }`}
                          >
                            {formatAnomalyValue(a.kind, a.value)}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] text-zinc-400">
                          {fm.dateTimeRange(a.startAt, a.endAt).text}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>

          {/* 逐线路健康卡（自适应多列，可勾选 1–3 条进入对比） */}
          {cardTargets.length > 0 && (
            <section className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-3">
              {cardTargets.map((item) => {
                const checked = compareIds.includes(item.target.id);
                const disableAdd = !checked && compareIds.length >= 3;
                const lossWarn = (item.summary.lossPct ?? 0) >= 1;
                const lossCrit = (item.summary.lossPct ?? 0) >= 3;
                return (
                  <div
                    key={item.target.id}
                    className={`ds-surface rounded-xl border p-3.5 space-y-2 transition-colors ${
                      checked ? "ring-1 ring-zinc-900/20 dark:ring-zinc-100/25" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        {!isSingleTargetMode && (
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: colorOf(item.target.id) }}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.target.name}
                        </span>
                        {item.target.probeType !== "unknown" && (
                          <span className="rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-1 py-0 text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                            {item.target.probeType === "tcping" ? "TCPing" : "Ping"}
                          </span>
                        )}
                        {item.target.group && (
                          <span className="text-[11px] text-zinc-400">{item.target.group}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={disableAdd}
                        title={disableAdd ? "最多同时对比 3 条" : undefined}
                        onClick={() => toggleCompare(item.target.id)}
                        className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                          checked
                            ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 cursor-pointer"
                            : disableAdd
                              ? "border-zinc-200 dark:border-zinc-800 text-zinc-400 opacity-45 cursor-not-allowed"
                              : "border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                        }`}
                      >
                        {checked ? "已选对比" : "加入对比"}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
                      {item.state === "unresponsive" ? (
                        <>
                          <span className="font-sans font-medium text-rose-600 dark:text-rose-400">
                            无响应
                          </span>
                          <span className="text-rose-600 dark:text-rose-400">
                            丢包 {fm.loss(item.summary.lossPct).text}
                          </span>
                        </>
                      ) : item.state === "no-data" ? (
                        <span className="font-sans text-zinc-400 dark:text-zinc-500">无数据</span>
                      ) : (
                        <>
                          <span>均 {fm.latency(item.summary.latencyMs).text}</span>
                          <span>抖动 {fm.latency(item.summary.jitterMs).text}</span>
                          <span
                            className={
                              lossCrit
                                ? "text-rose-600 dark:text-rose-400 font-medium"
                                : lossWarn
                                  ? "text-amber-600 dark:text-amber-400 font-medium"
                                  : ""
                            }
                          >
                            丢包 {fm.loss(item.summary.lossPct).text}
                          </span>
                          <span>P95 {fm.latency(item.summary.percentiles.p95).text}</span>
                        </>
                      )}
                    </div>

                    {item.buckets.length > 0 && (
                      <IspTrendBars
                        buckets={item.buckets}
                        height={24}
                        hint=""
                      />
                    )}
                  </div>
                );
              })}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function riskLevelBadge(level: IpRiskLevel): string {
  switch (level) {
    case "high":
      return "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300";
    case "medium":
      return "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    default:
      return "border-zinc-200 dark:border-zinc-700 bg-zinc-100/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300";
  }
}

function platformKindBadge(kind: PlatformKind): string {
  switch (kind) {
    case "ok":
      return "border-zinc-200/90 dark:border-zinc-700/80 bg-zinc-50/90 dark:bg-zinc-800/70 text-zinc-900 dark:text-zinc-100";
    case "partial":
      return "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    case "no":
      return "border-zinc-200/70 dark:border-zinc-800 bg-transparent text-zinc-500 dark:text-zinc-400";
    default:
      return "border-zinc-200/60 dark:border-zinc-800 bg-transparent text-zinc-400 dark:text-zinc-500";
  }
}

function PlatformCard({ p }: { p: PlatformView }) {
  const fm = getSdk().format;
  const isUnavailable = p.current.kind === "no" || p.current.kind === "unknown";
  return (
    <div className="rounded-lg border border-zinc-200/65 dark:border-zinc-800/80 px-3 py-2.5 flex flex-col justify-between gap-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p
            className={`truncate text-xs font-semibold ${
              isUnavailable
                ? "text-zinc-500 dark:text-zinc-400"
                : "text-zinc-900 dark:text-zinc-100"
            }`}
          >
            {p.name}
          </p>
          <p className="text-[10px] text-zinc-400 dark:text-zinc-500">{p.groupName}</p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${platformKindBadge(p.current.kind)}`}
        >
          {p.current.kind === "ok" && (
            <span className="h-1.5 w-1.5 rounded-full bg-zinc-800 dark:bg-zinc-200" aria-hidden="true" />
          )}
          {fm.state("platform", p.current.status).text}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="truncate text-zinc-500 dark:text-zinc-400">
          {p.current.region || "--"}
          {p.change !== "same" && p.change !== "incomparable" && (
            <span
              className={`ml-1.5 font-medium ${
                p.change === "gained"
                  ? "text-zinc-800 dark:text-zinc-200"
                  : p.change === "lost"
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {p.change === "gained" ? "↑ 恢复" : p.change === "lost" ? "↓ 变差" : "↔ 变化"}
            </span>
          )}
        </span>

        {/* 最近最多 7 次同范围检测点阵（每点独立时间 + 状态提示） */}
        {p.timeline.length > 1 && (
          <div className="flex shrink-0 items-center gap-0.5" aria-label="历次同范围检测趋势">
            {p.timeline.map((t, i) => {
              const dotCls =
                t.result?.kind === "ok"
                  ? "bg-zinc-700 dark:bg-zinc-300"
                  : t.result?.kind === "partial"
                    ? "bg-amber-400"
                    : t.result?.kind === "no"
                      ? "bg-rose-500/80"
                      : "bg-zinc-200 dark:bg-zinc-800";
              const statusText = t.result
                ? fm.state("platform", t.result.status).text
                : "未检测";
              const dotTitle = `${fm.dateTime(t.checkedAt, "datetime").text} · ${statusText}`;
              return (
                <span
                  key={t.checkedAt || i}
                  title={dotTitle}
                  className="inline-flex items-center justify-center p-0.5"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${dotCls}`} />
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function IpStreamingTab({ handle }: { handle: NodeHandle }) {
  const ds = getSdk();
  const fm = ds.format;
  const ipRes = useResource(handle.ipInfo);
  const streamRes = useResource(handle.streamingUnlock);

  const [category, setCategory] = useState<NonNullable<StreamingQuery["category"]>>("popular");
  const [statusFilter, setStatusFilter] = useState<"all" | PlatformKind>("all");
  const [search, setSearch] = useState("");
  const [familyIdx, setFamilyIdx] = useState(0);
  const [showReports, setShowReports] = useState(false);

  const queryStore = useMemo(
    () =>
      handle.streamingUnlock.query({
        category,
        status: statusFilter,
        search: search.trim() || undefined
      }),
    [handle, category, statusFilter, search]
  );
  const queryRes = useResource(queryStore);

  const ip = ipRes.data;
  const stream = streamRes.data;
  const families = stream?.families ?? [];
  const firstUsableIdx = families.findIndex((f) => !f.skipped && Boolean(f.report));
  const hasUsableFamily = firstUsableIdx >= 0;
  const safeFamilyIdx =
    families[familyIdx] && !families[familyIdx].skipped && families[familyIdx].report
      ? familyIdx
      : Math.max(0, firstUsableIdx);
  const activeFamily = hasUsableFamily ? (families[safeFamilyIdx] ?? null) : null;
  const effectiveReport = activeFamily?.report ?? stream?.report ?? null;
  const hasStreamingData = Boolean(stream && effectiveReport);

  // 当选中了与默认 report 不同的协议族，或默认 report 为空但存在可用协议族（如纯 IPv6 节点）时走协议族列表
  const useFamilyList = Boolean(
    activeFamily &&
      activeFamily.report &&
      (!stream?.report || activeFamily.report.id !== stream.report.id)
  );
  const displayedCheckedAt = effectiveReport?.checkedAt ?? null;

  const activeCounts = useFamilyList
    ? activeFamily!.counts
    : (stream?.counts ?? { total: 0, available: 0, restricted: 0, unavailable: 0, unknown: 0 });
  const activePopularCounts = useFamilyList
    ? activeFamily!.popularCounts
    : (stream?.popularCounts ?? { total: 0, available: 0, restricted: 0, unavailable: 0, unknown: 0 });

  const familyChangeSummary = useMemo(() => {
    if (!useFamilyList || !activeFamily) return null;
    const platforms = activeFamily.platforms;
    const available = platforms.some((p) => p.change !== "incomparable");
    let changes = 0;
    let gained = 0;
    let lost = 0;
    for (const p of platforms) {
      if (p.change === "same" || p.change === "incomparable") continue;
      changes++;
      if (p.change === "gained") gained++;
      else if (p.change === "lost") lost++;
    }
    return { available, changes, gained, lost };
  }, [useFamilyList, activeFamily]);

  const activeComparison = useFamilyList
    ? familyChangeSummary
    : stream
      ? {
          available: stream.comparison.available,
          changes: stream.comparison.changes ?? 0,
          gained: stream.comparison.gained ?? 0,
          lost: stream.comparison.lost ?? 0
        }
      : null;

  const familyCategoryCounts = useMemo(() => {
    if (!useFamilyList || !activeFamily) return null;
    const kw = search.trim().toLowerCase();
    const base = activeFamily.platforms.filter((p) => {
      if (statusFilter !== "all" && p.current.kind !== statusFilter) return false;
      if (kw) {
        return (
          p.name.toLowerCase().includes(kw) ||
          (p.current.region || "").toLowerCase().includes(kw)
        );
      }
      return true;
    });
    return {
      popular: base.filter((p) => p.popular).length,
      all: base.length,
      ai: base.filter((p) => p.ai).length,
      changes: base.filter((p) => p.change !== "same" && p.change !== "incomparable").length
    };
  }, [useFamilyList, activeFamily, statusFilter, search]);

  const effectiveCategoryCounts = useFamilyList
    ? familyCategoryCounts
    : (queryRes.data?.categoryCounts ?? null);

  const displayedPlatforms = useFamilyList
    ? activeFamily!.platforms.filter((p) => {
        if (category === "popular" && !p.popular) return false;
        if (category === "ai" && !p.ai) return false;
        if (category === "changes" && (p.change === "same" || p.change === "incomparable")) {
          return false;
        }
        if (statusFilter !== "all" && p.current.kind !== statusFilter) return false;
        if (search.trim()) {
          const kw = search.trim().toLowerCase();
          return (
            p.name.toLowerCase().includes(kw) ||
            (p.current.region || "").toLowerCase().includes(kw)
          );
        }
        return true;
      })
    : (queryRes.data?.platforms ?? []);

  const deduplicatedSignals = useMemo(() => {
    if (!ip) return [];
    return ip.signals.filter(
      (sig, idx, arr) =>
        sig.kind !== "hosting" ||
        !arr.some(
          (o, oi) =>
            oi < idx &&
            o.kind === "datacenter" &&
            fm.state("ipSignal", o.kind).text === fm.state("ipSignal", sig.kind).text
        )
    );
  }, [ip, fm]);

  const showSignalsGrid =
    ip !== null &&
    (ip.risk.state === "known" || deduplicatedSignals.some((s) => s.state !== "unknown"));

  const riskChartStroke =
    ip?.risk.level === "high"
      ? "#e11d48"
      : ip?.risk.level === "medium"
        ? "#d97706"
        : "#52525b";

  return (
    <div className="grid grid-cols-1 @[1240px]/main:grid-cols-[minmax(360px,0.82fr)_minmax(0,1.55fr)] gap-5 items-start">
      {/* IP 地理与风险画像（已移除无信息增量的近似小地图，零异步高度跳动） */}
      <section className="ds-surface min-w-0 rounded-xl border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            IP 地理与风险画像
          </h2>
          {ip?.queriedAt && (
            <span className="font-mono text-[11px] text-zinc-400">
              更新时间：{fm.dateTime(ip.queriedAt, "datetime").text}
            </span>
          )}
        </div>

        {ipRes.availability !== "ok" ? (
          <p className="text-xs text-zinc-500">
            {fm.availability(ipRes.availability, ipRes.error?.code).text}
          </p>
        ) : ipRes.error && !ip ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 px-4 py-4 text-xs">
            <span className="text-rose-600 dark:text-rose-400">
              IP 信息读取失败：{fm.error(ipRes.error).text}
            </span>
            <button
              type="button"
              onClick={() => ipRes.refresh()}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              重新加载
            </button>
          </div>
        ) : !ip && ipRes.phase === "loading" ? (
          <p className="text-xs text-zinc-400">正在读取 IP 公开信息…</p>
        ) : !ip ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
            <span>暂无公开 IP 地理与风险画像。</span>
            <button
              type="button"
              onClick={() => ipRes.refresh()}
              className="text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 underline underline-offset-2 cursor-pointer"
            >
              刷新
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* 位置归属 + 综合风险评分顶行（无空洞双栏，信息密度均衡） */}
            <div className="flex flex-col gap-4 border-b border-zinc-100 dark:border-zinc-800/80 pb-4 sm:flex-row sm:items-start sm:justify-between text-xs">
              <div className="min-w-0 space-y-1.5">
                <span className="text-[11px] text-zinc-500">归属位置</span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                    {[ip.location.countryName, ip.location.region, ip.location.city]
                      .filter(Boolean)
                      .join(" · ") || "未知地区"}
                  </span>
                  {ip.location.matchesNodeRegion === false && (
                    <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                      与节点标注地区不一致
                    </span>
                  )}
                  {ip.hasConflict && (
                    <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                      多源定位存在分歧
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {ip.location.timezone && (
                    <span className="font-mono">时区：{ip.location.timezone}</span>
                  )}
                  {ip.location.state === "unconfirmed" && (
                    <span className="text-zinc-400 dark:text-zinc-500">位置信息待确认</span>
                  )}
                  {ip.attributions.length > 0 && (
                    <span className="inline-flex flex-wrap items-center gap-x-2 text-zinc-400">
                      <span>· 来源：</span>
                      {ip.attributions.map((a) =>
                        a.href ? (
                          <a
                            key={a.text}
                            href={a.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline hover:text-zinc-700 dark:hover:text-zinc-200"
                          >
                            {a.text}
                          </a>
                        ) : (
                          <span key={a.text}>{a.text}</span>
                        )
                      )}
                    </span>
                  )}
                </div>
              </div>

              <div className="shrink-0 sm:text-right">
                {ip.risk.state === "unknown" ? (
                  <div className="space-y-1">
                    <span className="text-[11px] text-zinc-500">综合风险评分</span>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">风险评级暂未生成</p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 sm:justify-end text-[11px] text-zinc-500">
                      <span>综合风险评分</span>
                      {ip.risk.confidence !== null && (
                        <span className="text-zinc-400">
                          · 置信度 <NumCell value={fm.percent(ip.risk.confidence, 0)} align="left" />
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2 sm:justify-end">
                      <span className="text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                        {ip.risk.score !== null ? ip.risk.score : "--"}
                      </span>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${riskLevelBadge(ip.risk.level)}`}
                      >
                        {fm.state("risk", ip.risk.level).text}
                      </span>
                      {ip.risk.deltaFromPrevious !== null && ip.risk.deltaFromPrevious !== 0 && (
                        <span
                          className={`font-mono text-xs ${
                            ip.risk.deltaFromPrevious > 0
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-zinc-500 dark:text-zinc-400"
                          }`}
                        >
                          {ip.risk.deltaFromPrevious > 0
                            ? `+${ip.risk.deltaFromPrevious}`
                            : ip.risk.deltaFromPrevious}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {ip.risk.history.length > 1 && (
              <InteractiveChart
                labels={ip.risk.history.map((h) => fm.dateTime(h.queriedAt, "datetime").text)}
                series={[
                  {
                    id: "risk",
                    label: "风险分趋势",
                    values: ip.risk.history.map((h) => h.score),
                    color: riskChartStroke
                  }
                ]}
                min={0}
                max={100}
                height={108}
                formatValue={(val) => (val === null ? "--" : `${Math.round(val)} 分`)}
              />
            )}

            {/* 9 项三态信号（未检出保持中性灰，仅已检出高亮琥珀） */}
            {showSignalsGrid && (
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 text-[11px]">
                {deduplicatedSignals.map((sig) => (
                  <div
                    key={sig.kind}
                    className="flex items-center justify-between gap-1 rounded-md border border-zinc-200/70 dark:border-zinc-800 px-2.5 py-1.5"
                  >
                    <span className="truncate text-zinc-600 dark:text-zinc-300">
                      {fm.state("ipSignal", sig.kind).text}
                    </span>
                    <span
                      className={`shrink-0 font-medium ${
                        sig.state === "detected"
                          ? "text-amber-600 dark:text-amber-400"
                          : sig.state === "not-detected"
                            ? "text-zinc-500 dark:text-zinc-400"
                            : "text-zinc-400 dark:text-zinc-500"
                      }`}
                    >
                      {fm.state("ipSignalState", sig.state).text}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 流媒体与 AI 平台解锁 */}
      <section className="ds-surface min-w-0 rounded-xl border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              流媒体与 AI 服务解锁
            </h2>
            {stream?.lastAttempt?.state === "running" && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-600 dark:text-zinc-300">
                <span className="h-1.5 w-1.5 rounded-full bg-zinc-500 animate-pulse" aria-hidden="true" />
                检测进行中
              </span>
            )}
            {stream?.lastAttempt?.state === "failed" && (
              <span
                className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"
                title={
                  stream.lastAttempt.finishedAt
                    ? `尝试时间：${fm.dateTime(stream.lastAttempt.finishedAt, "datetime").text}`
                    : undefined
                }
              >
                最近一次检测失败
              </span>
            )}
            {activeComparison?.available && activeComparison.changes > 0 && (
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                  activeComparison.lost > 0
                    ? "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "border-zinc-200 dark:border-zinc-700 bg-zinc-100/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                }`}
              >
                较上次变化 {activeComparison.changes} 项
                {activeComparison.gained ? `（+${activeComparison.gained} 恢复` : ""}
                {activeComparison.lost
                  ? `${activeComparison.gained ? "，" : "（"}-${activeComparison.lost} 失效`
                  : ""}
                {activeComparison.gained || activeComparison.lost ? "）" : ""}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {families.length > 1 && (
              <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[11px]">
                {families.map((fam, idx) => {
                  const unavailableFam = fam.skipped || !fam.report;
                  return (
                    <button
                      key={fam.family}
                      type="button"
                      disabled={unavailableFam}
                      onClick={() => setFamilyIdx(idx)}
                      className={`rounded-md px-2 py-0.5 font-medium uppercase cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                        safeFamilyIdx === idx && !unavailableFam
                          ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                          : "text-zinc-500"
                      }`}
                    >
                      {fam.family}
                      {fam.skipped ? " (未测)" : !fam.report ? " (无报告)" : ""}
                    </button>
                  );
                })}
              </div>
            )}
            {displayedCheckedAt && (
              <span className="font-mono text-[11px] text-zinc-400">
                检测于 {fm.dateTime(displayedCheckedAt, "datetime").text}
              </span>
            )}
          </div>
        </div>

        {streamRes.availability !== "ok" ? (
          <p className="text-xs text-zinc-500">
            {fm.availability(streamRes.availability, streamRes.error?.code).text}
          </p>
        ) : streamRes.error && !stream ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 px-4 py-4 text-xs">
            <span className="text-rose-600 dark:text-rose-400">
              流媒体检测报告读取失败：{fm.error(streamRes.error).text}
            </span>
            <button
              type="button"
              onClick={() => streamRes.refresh()}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              重新加载
            </button>
          </div>
        ) : !stream && streamRes.phase === "loading" ? (
          <p className="text-xs text-zinc-400">正在读取流媒体检测报告…</p>
        ) : !hasStreamingData ? (
          <p className="text-xs text-zinc-400">暂无已完成的流媒体检测报告。</p>
        ) : (
          <>
            {/* 三项精炼摘要条（随当前 IPv4/IPv6 协议族实时精确计算） */}
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 border-y border-zinc-100 dark:border-zinc-800/80 py-2 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
              <span>
                总可用{" "}
                <strong className="font-semibold text-zinc-950 dark:text-zinc-50">
                  {activeCounts.available}
                </strong>
                <span className="text-zinc-400 dark:text-zinc-500">/{activeCounts.total}</span>
              </span>
              <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                ·
              </span>
              <span>
                常用可用{" "}
                <strong className="font-semibold text-zinc-950 dark:text-zinc-50">
                  {activePopularCounts.available}
                </strong>
                <span className="text-zinc-400 dark:text-zinc-500">
                  /{activePopularCounts.total}
                </span>
              </span>
              <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                ·
              </span>
              <span>
                本次变化{" "}
                <strong className="font-semibold text-zinc-950 dark:text-zinc-50">
                  {activeComparison?.available ? `${activeComparison.changes} 项` : "--"}
                </strong>
              </span>
            </div>

            {/* 分类 + 状态 + 搜索筛选栏 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ["popular", "常用"],
                    ["all", "全部"],
                    ["ai", "AI 服务"],
                    ["changes", "本次变化"]
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCategory(id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      category === id
                        ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                        : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {label}
                    {effectiveCategoryCounts && (
                      <span className="ml-1 opacity-65 tabular-nums">
                        {effectiveCategoryCounts[id]}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="按解锁状态筛选"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as "all" | PlatformKind)}
                  className="h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-700 dark:text-zinc-300"
                >
                  <option value="all">全部状态</option>
                  <option value="ok">可用</option>
                  <option value="partial">受限</option>
                  <option value="no">未解锁 / 封禁</option>
                  <option value="unknown">未知</option>
                </select>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜平台或地区…"
                  className="h-7 w-36 sm:w-48 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-zinc-400"
                />
              </div>
            </div>

            {displayedPlatforms.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-400">当前筛选下暂无平台结果。</p>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,205px),1fr))] gap-2.5">
                {displayedPlatforms.map((p) => (
                  <PlatformCard key={p.id} p={p} />
                ))}
              </div>
            )}

            {/* 历史检测报告列表 */}
            {stream!.history.length > 1 && (
              <div className="border-t border-zinc-100 dark:border-zinc-800/80 pt-3">
                <button
                  type="button"
                  onClick={() => setShowReports((x) => !x)}
                  className="text-xs text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                >
                  {showReports ? "收起历史检测记录" : `查看最近 ${stream!.history.length} 次检测记录`}
                </button>
                {showReports && (
                  <div className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800/80 text-xs">
                    {stream!.history.map((rep) => (
                      <div
                        key={rep.id}
                        className="py-1.5 flex items-center justify-between gap-2 font-mono text-[11px]"
                      >
                        <span className="text-zinc-700 dark:text-zinc-300">
                          {fm.dateTime(rep.checkedAt, "datetime").text} ({rep.family.toUpperCase()})
                        </span>
                        <span className="text-zinc-500">
                          可用 {rep.counts.available} · 受限 {rep.counts.restricted} · 不可用{" "}
                          {rep.counts.unavailable}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export function NodePage({ sid }: { sid: string }) {
  const ds = getSdk();
  const fm = ds.format;
  const cfg = useConfig();
  const route = useStore(ds.router.route);
  const conn = useStore(ds.connection);
  const pinnedList = useStore(ds.preferences.pinned);

  const handle = useMemo(() => ds.node(sid), [ds, sid]);
  const tabPrefStore = useMemo(() => ds.preferences.nodeTab(sid), [ds, sid]);
  const activeTab = useStore(tabPrefStore);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const detailRes = useResource(handle.detail);
  const valueRes = useResource(handle.value);

  useEffect(() => {
    if (
      route.params.tab &&
      route.params.tab !== "mtr-monitor" &&
      route.params.tab !== activeTab
    ) {
      tabPrefStore.set(route.params.tab);
    }
  }, [route.params.tab, activeTab, tabPrefStore]);

  if (detailRes.availability !== "ok") {
    return (
      <ResourceBanner
        title={fm.availability(detailRes.availability, detailRes.error?.code).text}
        detail="该节点不存在或当前身份无权查看节点详情。"
        actionLabel="返回节点列表"
        onRetry={() => ds.router.navigate(ds.router.href("home"))}
      />
    );
  }
  if (detailRes.error && !detailRes.data) {
    return (
      <ResourceBanner
        title="节点详情加载失败"
        detail={fm.error(detailRes.error).text}
        onRetry={() => detailRes.refresh()}
      />
    );
  }
  if (!detailRes.data) {
    if (detailRes.phase === "ready") {
      return (
        <ResourceBanner
          title="未找到该节点"
          detail="该节点可能已移除或当前暂无可展示数据。"
          actionLabel="返回节点列表"
          onRetry={() => ds.router.navigate(ds.router.href("home"))}
        />
      );
    }
    const previewNode = ds.nodes.get().data?.list.find((n) => n.sid === sid) ?? null;
    if (previewNode) {
      const previewTone = severityTone(previewNode.health.level);
      return (
        <div className="space-y-5">
          <div className="flex min-h-[30px] flex-wrap items-center justify-between gap-2">
            <a
              href={ds.router.href("home")}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-50"
            >
              ← 返回节点列表
            </a>
            <NodeSwitcher currentSid={sid} activeTab="overview" />
          </div>
          <section className="ds-surface rounded-xl border p-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <RegionIcon region={previewNode.region} size="md" title={fm.region(previewNode.region).text} />
              <h1 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {previewNode.name}
              </h1>
              <ProviderIcon name={previewNode.name} size={18} />
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${previewTone.badge}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${previewTone.dot}`} />
                {fm.state("health", previewNode.health.level).text}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <OsIcon os={previewNode.os} size="sm" />
                <span>{fm.os(previewNode.os).text}</span>
              </span>
              {previewNode.cpu.cores ? <span>· {previewNode.cpu.cores}C</span> : null}
            </div>
          </section>
          <div className="min-h-[420px] flex items-center justify-center text-xs text-zinc-400 ds-delayed-loading">
            正在加载节点实时详情…
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-[62vh] flex items-center justify-center text-xs text-zinc-400 ds-delayed-loading">
        正在加载节点实时详情…
      </div>
    );
  }

  const v = detailRes.data.view;
  const tone = severityTone(v.health.level);
  const pinned = pinnedList.includes(sid);

  const visibleTabs = cfg.nodePage.tabs.filter(
    (t) => t.id !== "mtr-monitor" && (t.visible || t.id === activeTab)
  );
  const firstUsableTab: NodeTab =
    visibleTabs.find((t) => t.availability === "ok")?.id ??
    visibleTabs[0]?.id ??
    "overview";
  const activeTabInfo = visibleTabs.find((t) => t.id === activeTab);
  const effectiveTab: NodeTab =
    activeTab === "mtr-monitor" ||
    (visibleTabs.length > 0 && (!activeTabInfo || activeTabInfo.availability !== "ok"))
      ? firstUsableTab
      : activeTab;

  const canOpenNetworkTab = visibleTabs.some(
    (t) => t.id === "network-quality" && t.availability === "ok"
  );

  const selectTab = (tab: NodeTab) => {
    if (tab === "mtr-monitor") return;
    tabPrefStore.set(tab);
    ds.router.navigate(ds.router.href("node", { sid, tab }), { replace: true });
  };

  const enabledTabs = visibleTabs.filter((t) => t.availability === "ok");
  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentId: NodeTab) => {
    if (enabledTabs.length <= 1) return;
    const curIdx = enabledTabs.findIndex((t) => t.id === currentId);
    if (curIdx < 0) return;
    let nextTab: (typeof enabledTabs)[number] | null = null;
    if (e.key === "ArrowRight") {
      nextTab = enabledTabs[(curIdx + 1) % enabledTabs.length];
    } else if (e.key === "ArrowLeft") {
      nextTab = enabledTabs[(curIdx - 1 + enabledTabs.length) % enabledTabs.length];
    } else if (e.key === "Home") {
      nextTab = enabledTabs[0];
    } else if (e.key === "End") {
      nextTab = enabledTabs[enabledTabs.length - 1];
    }
    if (nextTab) {
      e.preventDefault();
      selectTab(nextTab.id);
      tabRefs.current[nextTab.id]?.focus();
    }
  };

  const expiryBadgeCls =
    v.expiry.severity === "warn" || v.expiry.severity === "critical"
      ? severityTone(v.expiry.severity).badge
      : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300";

  return (
    <div className="space-y-5">
      {/* 顶部返回与快速节点切换器（预留高度防止异步节点目录到达时抖动） */}
      <div className="flex min-h-[30px] flex-wrap items-center justify-between gap-2">
        <a
          href={ds.router.href("home")}
          className="text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-50"
        >
          ← 返回节点列表
        </a>
        <NodeSwitcher currentSid={sid} activeTab={effectiveTab} />
      </div>

      {/* 缓存/更新受阻轻提示条（仅在报错或实时通道重连/断开时显示，杜绝首屏握手 20ms 闪现造成 CLS） */}
      {(detailRes.error ||
        (detailRes.freshness === "stale" &&
          (conn.state === "reconnecting" || conn.state === "offline"))) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2 text-xs text-amber-800 dark:text-amber-300">
          <span>
            {detailRes.error
              ? `实时更新受阻（${fm.error(detailRes.error).text}），当前展示最近一次成功数据`
              : "实时数据暂未刷新，当前展示缓存结果"}
            {detailRes.receivedAt ? ` · 更新于 ${fm.dateTime(detailRes.receivedAt, "time").text}` : ""}
          </span>
          <button
            type="button"
            onClick={() => detailRes.refresh()}
            className="shrink-0 rounded-md border border-amber-500/30 bg-white/80 dark:bg-zinc-900/80 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300 hover:bg-white dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            立即刷新
          </button>
        </div>
      )}

      {/* 节点身份总览卡 */}
      <section className="ds-surface rounded-xl border p-5 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone.dot}`}
                title={fm.state("health", v.health.level).text}
              />
              <RegionIcon region={v.region} size="lg" title={fm.region(v.region).text} />
              <h1 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {v.name}
              </h1>
              <ProviderIcon name={v.name} size={18} />
              {v.protocol && (
                <span className="rounded border border-zinc-200 dark:border-zinc-700 px-1.5 py-0.5 text-[11px] font-mono text-zinc-500">
                  {fm.protocol(v.protocol).text}
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{fm.region(v.region).text}</span>
              {v.groups.length > 0 && <span>分组：{v.groups.map((g) => g.name).join(" / ")}</span>}
              <span className="inline-flex items-center gap-1.5">
                <OsIcon os={v.os} size="md" />
                <span>{fm.os(v.os).text}</span>
              </span>
              {!v.online && (
                <span className="font-medium text-rose-600 dark:text-rose-400">
                  {fm.offline(v.lastOnlineAt).text}
                  {v.offlineFor !== null && v.offlineFor > 0
                    ? ` · 已离线 ${fm.duration(v.offlineFor).text}`
                    : ""}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {v.expiry.state !== "unset" && (
              <span
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${expiryBadgeCls}`}
                title={v.expiry.at ? fm.expiry(v.expiry, "date").fullText : undefined}
              >
                {fm.expiry(v.expiry, "remaining").text}
                {v.expiry.at && (
                  <span className="hidden sm:inline"> · {fm.expiry(v.expiry, "date").text}</span>
                )}
              </span>
            )}
            <button
              type="button"
              onClick={() => ds.preferences.pinned.toggle(sid)}
              className={`inline-flex h-8 w-[82px] items-center justify-center rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                pinned
                  ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                  : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300"
              }`}
            >
              {pinned ? "★ 已置顶" : "☆ 置顶"}
            </button>
            {valueRes.availability === "ok" && valueRes.data?.state === "ready" && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-300 tabular-nums">
                <span>剩余价值</span>
                <strong className="font-semibold text-zinc-950 dark:text-zinc-50">
                  {fm.money(valueRes.data.remaining, valueRes.data.currency).text}
                </strong>
              </span>
            )}
          </div>
        </div>

        {v.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {v.tags.map((t) => (
              <TagPill key={`${t.name}-${t.href || ""}`} tag={t} />
            ))}
          </div>
        )}

        {v.purchase && <PurchaseBar offer={v.purchase} />}
      </section>

      {/* 详情页签栏（完整 WAI-ARIA tablist + 方向键 / Home / End 导航） */}
      {visibleTabs.length > 1 && (
        <div
          role="tablist"
          aria-label="节点详情页签"
          className="flex items-center gap-1 border-b border-zinc-200 dark:border-zinc-800"
        >
          {visibleTabs.map((t) => {
            const active = effectiveTab === t.id;
            const disabled = t.availability !== "ok";
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[t.id] = el;
                }}
                id={`node-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`node-tabpanel-${t.id}`}
                tabIndex={active ? 0 : -1}
                disabled={disabled}
                onClick={() => selectTab(t.id)}
                onKeyDown={(e) => handleTabKeyDown(e, t.id)}
                className={`relative px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                  active
                    ? "text-zinc-950 dark:text-zinc-50 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-zinc-950 dark:after:bg-zinc-50"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* 页签内容（按 sid 重置子页签内部筛选与对比状态） */}
      <div
        role="tabpanel"
        id={`node-tabpanel-${effectiveTab}`}
        aria-labelledby={`node-tab-${effectiveTab}`}
      >
        {effectiveTab === "network-quality" ? (
          <NodeNetworkTab key={sid} handle={handle} initialTarget={route.params.query?.target} />
        ) : effectiveTab === "ip-info" ? (
          <IpStreamingTab key={sid} handle={handle} />
        ) : (
          <OverviewTab
            key={sid}
            handle={handle}
            canOpenNetworkTab={canOpenNetworkTab}
            onOpenNetworkTab={() => selectTab("network-quality")}
          />
        )}
      </div>
    </div>
  );
}
