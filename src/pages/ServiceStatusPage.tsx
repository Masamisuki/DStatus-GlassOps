import { useEffect, useMemo, useRef, useState } from "react";
import type {
  PublicServiceValue,
  ServiceHistoryBucket,
  ServiceIncident,
  ServiceRange,
  ServiceStatusDetail
} from "../dstatus-theme";
import { getSdk, NumCell, ResourceBanner, useLayoutWidth, useResource, useStore } from "../sdk";
import { InteractiveChart } from "../components/InteractiveChart";

const RANGES: Array<{ id: ServiceRange; label: string }> = [
  { id: "24h", label: "24 小时" },
  { id: "7d", label: "7 天" },
  { id: "90d", label: "90 天" }
];

function serviceStateTone(state: PublicServiceValue["state"]): {
  dot: string;
  badge: string;
  banner: string;
} {
  switch (state) {
    case "operational":
      return {
        dot: "bg-emerald-500",
        badge:
          "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400",
        banner: ""
      };
    case "degraded":
      return {
        dot: "bg-amber-500",
        badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25",
        banner:
          "bg-linear-to-b from-amber-500/[0.06] to-amber-500/[0.02] ring-1 ring-inset ring-amber-500/25"
      };
    case "outage":
      return {
        dot: "bg-rose-500",
        badge: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25",
        banner:
          "bg-linear-to-b from-rose-500/[0.06] to-rose-500/[0.02] ring-1 ring-inset ring-rose-500/25"
      };
    default:
      return {
        dot: "bg-zinc-400",
        badge: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20",
        banner: ""
      };
  }
}

function bucketColor(b: ServiceHistoryBucket): string {
  if (b.quality === "no-data" || b.state === "unknown") return "bg-zinc-200 dark:bg-zinc-800";
  if (b.quality === "critical" || b.state === "outage") return "bg-rose-500";
  if (b.quality === "degraded" || b.state === "degraded") return "bg-amber-500";
  return "bg-emerald-500";
}

function incidentDotColor(inc: ServiceIncident): string {
  if (inc.status === "ongoing") {
    return inc.kind === "degraded" ? "bg-amber-500" : "bg-rose-500";
  }
  return "bg-zinc-400 dark:bg-zinc-600";
}

function ServiceLegend() {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400 dark:text-zinc-500">
      <span className="inline-flex items-center gap-1">
        <span className="h-2 w-2 rounded-[2px] bg-emerald-500" />
        正常
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="h-2 w-2 rounded-[2px] bg-amber-500" />
        波动
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="h-2 w-2 rounded-[2px] bg-rose-500" />
        中断
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="h-2 w-2 rounded-[2px] bg-zinc-200 dark:bg-zinc-800" />
        无数据
      </span>
    </span>
  );
}

function StaleInlineNotice({
  message,
  loading,
  onRetry
}: {
  message: string;
  loading: boolean;
  onRetry: () => void;
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2 text-xs text-amber-800 dark:text-amber-300"
    >
      <span>{message}</span>
      <button
        type="button"
        disabled={loading}
        onClick={onRetry}
        className="shrink-0 rounded-md border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-medium hover:bg-amber-500/10 transition-colors cursor-pointer disabled:opacity-50"
      >
        {loading ? "刷新中…" : "立即刷新"}
      </button>
    </div>
  );
}

function HealthHistoryStrip({
  buckets,
  startLabel,
  endLabel,
  focusable = true
}: {
  buckets: ServiceHistoryBucket[];
  startLabel: string;
  endLabel: string;
  focusable?: boolean;
}) {
  const fm = getSdk().format;
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  useEffect(() => {
    setActiveIdx(null);
  }, [buckets]);

  if (!buckets.length) {
    return (
      <div className="flex h-7 w-full items-center justify-center rounded-md border border-dashed border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-400">
        暂无状态历史样本
      </div>
    );
  }

  const hovered = activeIdx !== null ? (buckets[activeIdx] ?? null) : null;

  const formatBucketSummary = (b: ServiceHistoryBucket) =>
    `${fm.dateTimeRange(b.startAt, b.endAt).text} · 可用 ${fm.percent(b.availabilityPct, 2).text} · 覆盖 ${fm.percent(b.coveragePct).text} · 响应 ${fm.latency(b.latencyMs).text}`;

  return (
    <div onMouseLeave={() => setActiveIdx(null)}>
      <div className="flex h-7 w-full items-stretch gap-[2px]">
        {buckets.map((b, idx) => {
          const summary = formatBucketSummary(b);
          return (
            <div
              key={b.startAt || idx}
              tabIndex={focusable ? 0 : undefined}
              role={focusable ? "img" : undefined}
              aria-label={focusable ? summary : undefined}
              onMouseEnter={() => setActiveIdx(idx)}
              onFocus={focusable ? () => setActiveIdx(idx) : undefined}
              onBlur={
                focusable
                  ? () => setActiveIdx((cur) => (cur === idx ? null : cur))
                  : undefined
              }
              className={`flex-1 rounded-[1.5px] transition-opacity ${bucketColor(b)} ${
                activeIdx !== null && activeIdx !== idx ? "opacity-55" : "opacity-100"
              } ${
                focusable
                  ? "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
                  : ""
              }`}
              title={summary}
            />
          );
        })}
      </div>
      <div className="mt-1.5 flex h-4 items-center justify-between gap-2 text-[11px] text-zinc-400 dark:text-zinc-500 overflow-hidden">
        <span className="shrink-0">{startLabel}</span>
        {hovered && (
          <span className="min-w-0 truncate font-mono text-zinc-600 dark:text-zinc-300">
            {formatBucketSummary(hovered)}
          </span>
        )}
        <span className="shrink-0">{endLabel}</span>
      </div>
    </div>
  );
}

function ServiceDetailView({ serviceKey }: { serviceKey: string }) {
  const ds = getSdk();
  const fm = ds.format;
  const { effective: layoutWidth } = useLayoutWidth();
  const route = useStore(ds.router.route);
  const urlRange = route.params.query?.range;
  const initialRange: ServiceRange =
    urlRange === "24h" || urlRange === "90d" ? urlRange : "7d";
  const [range, setRange] = useState<ServiceRange>(initialRange);
  const [showBrief, setShowBrief] = useState(false);
  const [showAllIncidents, setShowAllIncidents] = useState(false);

  useEffect(() => {
    if (urlRange === "24h" || urlRange === "7d" || urlRange === "90d") {
      setRange(urlRange);
    }
  }, [urlRange]);

  useEffect(() => {
    setShowBrief(false);
    setShowAllIncidents(false);
  }, [serviceKey]);

  const selectRange = (next: ServiceRange) => {
    setRange(next);
    ds.router.navigate(
      ds.router.href("service-status", { key: serviceKey, query: { range: next } }),
      { replace: true }
    );
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      const idx = RANGES.findIndex((r) => r.id === range);
      if (e.key === "ArrowLeft" && idx > 0) selectRange(RANGES[idx - 1].id);
      if (e.key === "ArrowRight" && idx < RANGES.length - 1) selectRange(RANGES[idx + 1].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [range, serviceKey]);

  const detailStore = useMemo(
    () => ds.serviceStatus.service(serviceKey).history(range),
    [ds, serviceKey, range]
  );
  const res = useResource(detailStore);

  // 按 serviceKey 缓存最近一次有效详情：切换 24h / 7d / 90d 时保住页面布局零塌陷，换服务或失权立即清空
  const lastDataRef = useRef<{ key: string; data: ServiceStatusDetail } | null>(null);
  if (res.availability !== "ok") {
    if (lastDataRef.current?.key === serviceKey) lastDataRef.current = null;
  } else if (res.data) {
    lastDataRef.current = { key: serviceKey, data: res.data };
  }

  if (res.availability !== "ok") {
    return (
      <ResourceBanner
        title={fm.availability(res.availability, res.error?.code).text}
        detail="该公开服务不存在或暂不可访问。"
        actionLabel="返回服务状态总览"
        onRetry={() => ds.router.navigate(ds.router.href("service-status"))}
      />
    );
  }

  const keepPrevious =
    res.phase === "loading" ||
    (Boolean(res.error) && lastDataRef.current?.data.range === range);
  const displayedData =
    res.data ?? (keepPrevious && lastDataRef.current?.key === serviceKey ? lastDataRef.current.data : null);

  if (res.error && !displayedData) {
    return (
      <ResourceBanner
        title="服务详情加载失败"
        detail={fm.error(res.error).text}
        onRetry={() => void res.refresh()}
      />
    );
  }
  if (!displayedData) {
    if (res.phase === "ready") {
      return (
        <ResourceBanner
          title="未找到该公开服务的运行记录"
          detail="该服务可能已关闭公开展示或尚未产生观测样本。"
          actionLabel="返回服务状态总览"
          onRetry={() => ds.router.navigate(ds.router.href("service-status"))}
        />
      );
    }
    return (
      <div className="min-h-[62vh] flex items-center justify-center text-xs text-zinc-400 ds-delayed-loading">
        正在加载服务运行记录…
      </div>
    );
  }

  const d = displayedData;
  const activeRange = d.range;
  const isRangeLoading = res.phase === "loading";
  const tone = serviceStateTone(d.service.state);
  const timeLabels = d.latencySeries.t.map((ms) =>
    fm.dateTime(Math.floor(ms / 1000), activeRange === "90d" ? "date" : "datetime").text
  );
  const briefIncidents = d.incidents.filter((i) => i.brief);
  const hasMoreNotable = d.notableIncidents.length > 10;
  const visibleNotable = showAllIncidents
    ? d.notableIncidents
    : d.notableIncidents.slice(0, 10);
  const visibleIncidents = [...visibleNotable, ...(showBrief ? briefIncidents : [])];
  const showStaleNotice = Boolean(res.error) || (res.freshness === "stale" && !isRangeLoading);

  return (
    <div className={`space-y-5 ${layoutWidth !== "full" ? "mx-auto w-full max-w-6xl" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a
          href={ds.router.href("service-status")}
          className="text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-50"
        >
          ← 返回服务状态总览
        </a>
        <div
          role="tablist"
          aria-label="统计时间范围"
          className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-xs"
        >
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={range === r.id}
              onClick={() => selectRange(r.id)}
              className={`rounded-md px-3 py-1 font-medium transition-colors cursor-pointer ${
                range === r.id
                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {showStaleNotice && (
        <StaleInlineNotice
          message={
            res.error
              ? `数据刷新失败（${fm.error(res.error).text}），当前展示最近一次成功结果。`
              : "当前展示为缓存数据，可能尚未同步最新探测状态。"
          }
          loading={isRangeLoading}
          onRetry={() => void res.refresh()}
        />
      )}

      <div
        aria-busy={isRangeLoading}
        className={`space-y-5 transition-opacity duration-150 ${
          isRangeLoading ? "opacity-60" : "opacity-100"
        }`}
      >
        {/* 服务头部（纯中性表面，仅异常态淡琥珀/淡玫红提示；4 项 KPI 去盒化细线分隔） */}
        <section className={`ds-surface rounded-xl border p-5 ${tone.banner}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tone.dot}`} />
                <h1 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {d.service.name}
                </h1>
                {d.service.state !== "operational" && (
                  <span className={`rounded-md border px-2 py-0.5 text-xs font-medium ${tone.badge}`}>
                    {fm.serviceStatus(d.service, "label").text}
                  </span>
                )}
              </div>
              {d.service.description && (
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  {d.service.description}
                </p>
              )}
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                {fm.serviceStatus(d.service, "message").text}
                {d.service.checkedAt && (
                  <span className="ml-2 font-mono text-[11px]">
                    · 最近探测：{fm.relative(d.service.checkedAt).text}
                  </span>
                )}
              </p>
            </div>
            <span className="font-mono text-[11px] text-zinc-400">
              窗口：{fm.dateTimeRange(d.startAt, d.endAt).text}
            </span>
          </div>

          {/* 4 项统计汇总：细线分隔 + 开放 4 列网格 */}
          <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-zinc-200/80 dark:border-zinc-800/80 pt-4 sm:grid-cols-4">
            <div>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">区间可用率</span>
              <div className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                <NumCell value={fm.percent(d.summary.availabilityPct, 2)} align="left" />
              </div>
              {!d.summary.representative && (
                <span className="mt-0.5 block text-[10px] text-amber-600 dark:text-amber-400">
                  样本覆盖率不足 80%
                </span>
              )}
            </div>
            <div>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">观测覆盖率</span>
              <div className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                <NumCell value={fm.percent(d.summary.coveragePct, 1)} align="left" />
              </div>
            </div>
            <div>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">平均响应时间</span>
              <div className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                <NumCell value={fm.latency(d.summary.latencyMs)} align="left" />
              </div>
            </div>
            <div>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">故障次数</span>
              <div className="mt-1 text-lg font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                {d.summary.incidentCount} 次
              </div>
            </div>
          </div>
        </section>

        {/* 分桶健康条（图例置于标题栏，底部轴悬停读数 0.0px 零位移） */}
        <section className="ds-surface rounded-xl border p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              状态时间条（
              {activeRange === "24h"
                ? "逐小时"
                : activeRange === "7d"
                  ? "7 天 168 小时"
                  : "90 天逐日"}
              ）
            </h2>
            <ServiceLegend />
          </div>
          <HealthHistoryStrip
            buckets={d.history}
            startLabel={fm.dateTime(d.startAt, activeRange === "90d" ? "date" : "datetime").text}
            endLabel="现在"
          />
        </section>

        {/* 响应时间折线图与故障记录（超宽模式并列双栏，常规宽度单栏对齐官方体验） */}
        <div className="grid grid-cols-1 @[1760px]/main:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)] gap-4 items-start">
        {/* 响应时间交互折线图（遵循主题 accentColor） */}
        <section className="ds-surface min-w-0 rounded-xl border p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            响应时间走势
          </h2>
          <InteractiveChart
            labels={timeLabels}
            series={[
              {
                id: "latency",
                label: "平均响应",
                values: d.latencySeries.latencyMs,
                color: "var(--ds-accent)"
              }
            ]}
            min={0}
            height={196}
            formatValue={(v) => fm.latency(v).text}
            emptyText="所选窗口内尚无有效响应耗时样本"
          />
        </section>

        {/* 主要故障记录与短暂波动合并行 */}
        <section className="ds-surface min-w-0 rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              故障与异常记录
            </h2>
            {d.briefIncidentCount > 0 && (
              <button
                type="button"
                onClick={() => setShowBrief((v) => !v)}
                className="text-xs text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
              >
                {showBrief
                  ? "收起短暂波动"
                  : `另有 ${d.briefIncidentCount} 次短暂波动（< 5 分钟）`}
              </button>
            )}
          </div>

          {visibleIncidents.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-400">所选窗口内无主要故障记录。</p>
          ) : (
            <>
              <div className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800/80">
                {visibleIncidents.map((inc, i) => (
                  <div
                    key={`${inc.startedAt}-${i}`}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${incidentDotColor(inc)}`} />
                      <span className="font-medium text-zinc-900 dark:text-zinc-100">
                        {fm.serviceIncident(inc, "short").text}
                      </span>
                      {inc.brief && (
                        <span className="rounded border border-zinc-200 dark:border-zinc-700 px-1.5 py-0 text-[10px] text-zinc-500">
                          短暂波动
                        </span>
                      )}
                      <span className="text-zinc-500 dark:text-zinc-400">
                        {fm.serviceIncident(inc, "message").text}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {fm.serviceIncident(inc, "span").text}
                    </span>
                  </div>
                ))}
              </div>
              {hasMoreNotable && (
                <div className="mt-3 border-t border-zinc-100 dark:border-zinc-800/80 pt-2.5 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllIncidents((v) => !v)}
                    className="rounded-md px-3 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                  >
                    {showAllIncidents
                      ? "收起部分故障记录"
                      : `展开全部 ${d.notableIncidents.length} 起故障`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
        </div>
      </div>
    </div>
  );
}

export function ServiceStatusPage({ serviceKey }: { serviceKey?: string }) {
  const ds = getSdk();
  const fm = ds.format;
  const { effective: layoutWidth } = useLayoutWidth();
  const ovRes = useResource(ds.serviceStatus.overview);

  if (serviceKey) return <ServiceDetailView key={serviceKey} serviceKey={serviceKey} />;

  if (ovRes.availability !== "ok") {
    return (
      <ResourceBanner
        title={fm.availability(ovRes.availability, ovRes.error?.code).text}
        detail="公开服务状态页暂不可访问。"
      />
    );
  }
  if (ovRes.error && !ovRes.data) {
    return (
      <ResourceBanner
        title="服务状态加载失败"
        detail={fm.error(ovRes.error).text}
        onRetry={() => void ovRes.refresh()}
      />
    );
  }
  if (!ovRes.data) {
    if (ovRes.phase === "ready") {
      return (
        <ResourceBanner
          title="暂无公开服务状态数据"
          detail="当前站点尚未配置公开监测服务，或暂无可用观测记录。"
          onRetry={() => void ovRes.refresh()}
        />
      );
    }
    return (
      <div className="min-h-[62vh] flex items-center justify-center text-xs text-zinc-400 ds-delayed-loading">
        正在加载服务状态…
      </div>
    );
  }

  const ov = ovRes.data;
  const tone = serviceStateTone(ov.state);
  const showStaleNotice = ovRes.freshness === "stale" || Boolean(ovRes.error);

  return (
    <div className={`space-y-5 ${layoutWidth !== "full" ? "mx-auto w-full max-w-6xl" : ""}`}>
      {showStaleNotice && (
        <StaleInlineNotice
          message={
            ovRes.error
              ? `状态刷新失败（${fm.error(ovRes.error).text}），当前展示最近一次成功结果。`
              : "当前展示为缓存数据，可能尚未同步最新探测状态。"
          }
          loading={ovRes.phase === "loading"}
          onRetry={() => void ovRes.refresh()}
        />
      )}

      {/* 总体状态横幅（operational 纯中性表面，仅 degraded/outage 带克制语义底色） */}
      <section className={`ds-surface rounded-xl border p-5 ${tone.banner}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${tone.dot}`} />
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                {fm.serviceOverall(ov, "title").text}
              </h1>
              <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                {fm.serviceOverall(ov, "message").text}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span>更新时间：{fm.dateTime(ov.generatedAt, "datetime").text}</span>
                {ov.intervalSec && <span>探测间隔：{fm.duration(ov.intervalSec).text}</span>}
              </div>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">90 天总体可用率</span>
            <div className="mt-0.5 text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {ov.coverageState === "no-data" ? (
                <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
                  暂无观测样本
                </span>
              ) : ov.representative ? (
                <NumCell value={fm.percent(ov.availabilityPct, 2)} align="left" />
              ) : (
                <span className="text-sm font-medium text-amber-600 dark:text-amber-400">
                  数据累积中 ({fm.percent(ov.coveragePct, 0).text})
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 进行中的当前故障横幅 */}
        {ov.currentIncident && (() => {
          const isDegradedIncident = ov.currentIncident.kind === "degraded";
          return (
            <a
              href={ds.router.href("service-status", { key: ov.currentIncident.serviceKey })}
              className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs transition-colors ${
                isDegradedIncident
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200 hover:bg-amber-500/15"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200 hover:bg-rose-500/15"
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isDegradedIncident ? "bg-amber-500" : "bg-rose-500"
                  }`}
                />
                <span className="font-semibold">
                  {fm.serviceIncident(ov.currentIncident, "title").text}
                </span>
                <span className="opacity-85">
                  {fm.serviceIncident(ov.currentIncident, "message").text}
                </span>
                <span className="font-mono text-[11px] opacity-75">
                  · {fm.serviceIncident(ov.currentIncident, "span").text}
                </span>
              </div>
              <span className="shrink-0 font-mono text-[11px]">查看详情 →</span>
            </a>
          );
        })()}
      </section>

      {/* 服务卡片列表（图例全页仅顶部展示一次，不在每张卡里复读） */}
      {ov.services.length === 0 ? (
        <ResourceBanner title="尚未公开任何监测服务" />
      ) : (
        <section aria-label="公开服务列表" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
            <span>监测服务 ({ov.services.length})</span>
            <ServiceLegend />
          </div>
          <div
            className={
              ov.services.length >= 2
                ? "grid grid-cols-1 @[1760px]/main:grid-cols-2 gap-3.5"
                : "space-y-3"
            }
          >
          {ov.services.map((svc) => {
            const st = serviceStateTone(svc.state);
            const isOperational = svc.state === "operational";
            const lowCoverage =
              svc.coveragePct !== null && svc.coveragePct !== undefined && svc.coveragePct < 80;
            return (
              <a
                key={svc.key}
                href={ds.router.href("service-status", { key: svc.key })}
                className="block ds-surface group rounded-xl border p-4 transition-colors hover:border-zinc-300 dark:hover:border-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 dark:focus-visible:ring-zinc-600"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${st.dot}`} />
                      <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 group-hover:underline underline-offset-4">
                        {svc.name}
                      </span>
                      {!isOperational && (
                        <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${st.badge}`}>
                          {fm.serviceStatus(svc, "label").text}
                        </span>
                      )}
                    </div>
                    {!isOperational && (
                      <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                        {fm.serviceStatus(svc, "message").text}
                      </p>
                    )}
                    {svc.description && (
                      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        {svc.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {svc.latencyMs !== null && svc.latencyMs !== undefined && (
                      <span className="text-zinc-500 dark:text-zinc-400">
                        当前{" "}
                        <NumCell
                          value={fm.latency(svc.latencyMs)}
                          className="font-medium text-zinc-900 dark:text-zinc-100"
                        />
                      </span>
                    )}
                    {svc.avgLatency90d !== null && svc.avgLatency90d !== undefined && (
                      <span className="hidden sm:inline text-zinc-500 dark:text-zinc-400">
                        90 天均 <NumCell value={fm.latency(svc.avgLatency90d)} />
                      </span>
                    )}
                    {lowCoverage ? (
                      <span
                        title="样本覆盖率不足 80%"
                        className="font-mono font-semibold text-zinc-400 dark:text-zinc-500"
                      >
                        --
                      </span>
                    ) : (
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        <NumCell value={fm.percent(svc.availabilityPct, 2)} />
                      </span>
                    )}
                    <span
                      aria-hidden="true"
                      className="text-[11px] text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-zinc-100 transition-colors"
                    >
                      详情 →
                    </span>
                  </div>
                </div>

                <div className="mt-3">
                  <HealthHistoryStrip
                    buckets={svc.history}
                    startLabel="90 天前"
                    endLabel="今天"
                    focusable={false}
                  />
                </div>
              </a>
            );
          })}
          </div>
        </section>
      )}

      {/* 近 30 天事件记录（始终展示；点击跳 90d 详情确保 8–30 天事件可见） */}
      <section className="ds-surface rounded-xl border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            近 30 天事件记录
          </h2>
          {ov.recentIncidentTotal > ov.recentIncidents.length && (
            <span className="text-[11px] text-zinc-400">
              共 {ov.recentIncidentTotal} 条（展示最近 {ov.recentIncidents.length} 条）
            </span>
          )}
        </div>
        {ov.recentIncidents.length === 0 ? (
          <p className="mt-2.5 text-xs text-zinc-500 dark:text-zinc-400">
            过去 30 天无持续 5 分钟以上的故障
          </p>
        ) : (
          <div className="mt-2.5 divide-y divide-zinc-100 dark:divide-zinc-800/80">
            {ov.recentIncidents.map((inc, i) => (
              <a
                key={`${inc.serviceKey}-${inc.startedAt}-${i}`}
                href={ds.router.href("service-status", {
                  key: inc.serviceKey,
                  query: { range: "90d" }
                })}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs hover:bg-zinc-50/70 dark:hover:bg-zinc-900/50 rounded-md px-1.5 -mx-1.5 transition-colors"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${incidentDotColor(inc)}`} />
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {fm.serviceIncident(inc, "title").text}
                  </span>
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {fm.serviceIncident(inc, "message").text}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-zinc-400">
                  {fm.serviceIncident(inc, "span").text}
                </span>
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
