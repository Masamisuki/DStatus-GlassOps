import { useEffect, useMemo, useRef, useState } from "react";
import type {
  NetworkCompareValue,
  NetworkHealthBucket,
  NetworkQualityLine,
  NetworkQualityNode,
  NetworkQualityRange,
  NetworkQualityReading,
  NetworkQualitySeries,
  NetworkTarget,
  NetworkTargetValue,
  Resource
} from "../dstatus-theme";
import {
  getSdk,
  RegionIcon,
  severityTone,
  useConfig,
  useResource,
  useStore
} from "../sdk";
import { InteractiveChart } from "./InteractiveChart";

type ResourceHandle<T> = Resource<T> & { refresh: () => Promise<Resource<T>> };

export const NQ_RANGES: NetworkQualityRange[] = ["1h", "6h", "24h", "7d", "30d"];
const NQ_LINE_COLORS = [
  "#10b981",
  "#3b82f6",
  "#f59e0b",
  "#f43f5e",
  "#06b6d4",
  "#8b5cf6"
];

/** 按北京时间（UTC+8）判定某时段桶是否落在晚高峰 [startHour, endHour) */
function isPeakSlot(startAt: number, hours: [number, number] = [20, 24]): boolean {
  const bjHour = Math.floor((startAt + 8 * 3600) / 3600) % 24;
  const h = bjHour < 0 ? bjHour + 24 : bjHour;
  return h >= hours[0] && h < hours[1];
}

function healthBarColor(state: NetworkHealthBucket["state"]): string {
  switch (state) {
    case "ok":
      return "bg-emerald-500/75 dark:bg-emerald-500/70";
    case "latency-spike":
      return "bg-amber-400 dark:bg-amber-400";
    case "loss-warning":
      return "bg-orange-500";
    case "loss-critical":
      return "bg-rose-500";
    default:
      return "bg-zinc-200/70 dark:bg-zinc-800/60";
  }
}

/** 延迟读数语义着色：健康态保持克制中性主色，仅告警/严重/无响应触发语义彩 */
export function latencyTextClass(
  severity: "ok" | "warn" | "critical" | "unknown" | undefined,
  unresponsive?: boolean
): string {
  if (unresponsive) return "text-rose-600 dark:text-rose-400";
  if (severity === "critical") return "text-rose-600 dark:text-rose-400";
  if (severity === "warn") return "text-amber-600 dark:text-amber-400";
  if (severity === "unknown" || !severity) return "text-zinc-400 dark:text-zinc-500";
  return "text-zinc-900 dark:text-zinc-100";
}

/** 丢包读数语义着色：0% 静默，轻度丢包灰，中重度亮琥珀/红 */
export function lossTextClass(lossPct: number | null | undefined): string {
  if (lossPct === null || lossPct === undefined) return "text-zinc-400 dark:text-zinc-500";
  if (lossPct >= 3) return "text-rose-600 dark:text-rose-400";
  if (lossPct >= 1) return "text-amber-600 dark:text-amber-400";
  return "text-zinc-400 dark:text-zinc-500";
}

/**
 * 24 段同步健康走势条：
 * - 同步响应全网走势的回看/悬浮游标（activeSlot），全表各行同时标亮同一时段
 * - 开启晚高峰时自动柔暗非晚高峰时段，突出 20:00–24:00 表现
 * - 点击任意格可直接跳入该时段历史回看
 */
export function NqHealthBar({
  buckets,
  activeSlot = null,
  peakMode = false,
  peakHours = [20, 24],
  heightClass = "h-3.5",
  onHoverSlot,
  onSelectSlot
}: {
  buckets: NetworkHealthBucket[];
  activeSlot?: number | null;
  peakMode?: boolean;
  peakHours?: [number, number];
  heightClass?: string;
  onHoverSlot?: (idx: number | null) => void;
  onSelectSlot?: (idx: number) => void;
}) {
  const fm = getSdk().format;
  if (!buckets.length) {
    return <div className={`${heightClass} w-full rounded bg-zinc-100 dark:bg-zinc-900`} />;
  }
  return (
    <div
      className={`flex ${heightClass} w-full items-stretch gap-[2px]`}
      onMouseLeave={onHoverSlot ? () => onHoverSlot(null) : undefined}
    >
      {buckets.map((b, idx) => {
        const isCur = activeSlot === idx;
        const dimPeak = peakMode && !isPeakSlot(b.startAt, peakHours);
        const cls = `flex-1 rounded-[1.5px] transition-opacity ${healthBarColor(b.state)} ${
          isCur
            ? "ring-1 ring-inset ring-zinc-950 dark:ring-white opacity-100"
            : dimPeak
              ? "opacity-20"
              : activeSlot !== null
                ? "opacity-45"
                : "opacity-90"
        }`;
        const label = fm.dateTimeRange(b.startAt, b.endAt).text;
        if (onSelectSlot) {
          return (
            <button
              key={b.startAt || idx}
              type="button"
              onMouseEnter={onHoverSlot ? () => onHoverSlot(idx) : undefined}
              onClick={(e) => {
                e.stopPropagation();
                onSelectSlot(idx);
              }}
              aria-label={label}
              title={`${label} · 点击回看此时段`}
              className={`${cls} cursor-pointer hover:opacity-100`}
            />
          );
        }
        return <div key={b.startAt || idx} className={cls} title={label} />;
      })}
    </div>
  );
}

/** 将多条线路的延迟数组按时间戳逐点求均值，用于多节点对比叠加曲线 */
function averageLatencySeries(lines: NetworkQualityLine[], len: number): (number | null)[] {
  const out: (number | null)[] = new Array(len).fill(null);
  if (!lines.length || !len) return out;
  for (let i = 0; i < len; i++) {
    let sum = 0;
    let cnt = 0;
    for (const line of lines) {
      const v = line.latencyMs[i];
      if (typeof v === "number" && Number.isFinite(v)) {
        sum += v;
        cnt += 1;
      }
    }
    out[i] = cnt > 0 ? Number((sum / cnt).toFixed(2)) : null;
  }
  return out;
}

/** 多节点横向对比弹层（悬浮 Dialog，绝不把主看板向下砸动） */
export function NqCompareModal({
  compareRes,
  selectedCount = 0,
  range,
  modeLabel,
  onClearAndClose,
  onClose
}: {
  compareRes: ResourceHandle<NetworkCompareValue> | null;
  selectedCount?: number;
  range: NetworkQualityRange;
  modeLabel: string;
  onClearAndClose: () => void;
  onClose: () => void;
}) {
  const fm = getSdk().format;
  const [ispFilter, setIspFilter] = useState<string>("all");
  const compare = compareRes?.data ?? null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const ispList = useMemo(() => {
    if (!compare) return [];
    const set = new Set<string>();
    for (const t of compare.commonTargets) {
      if (t.isp) set.add(t.isp);
    }
    return Array.from(set);
  }, [compare]);

  const visibleTargets = useMemo(() => {
    if (!compare) return [];
    return ispFilter === "all"
      ? compare.commonTargets
      : compare.commonTargets.filter((t) => t.isp === ispFilter);
  }, [compare, ispFilter]);

  const visibleTargetIds = useMemo(
    () => new Set(visibleTargets.map((t) => t.id)),
    [visibleTargets]
  );

  // 计算每条共同线路的最优节点与最大延迟（用于横向柱条比例与胜出统计）
  const { bestSidByTarget, maxLatByTarget, winsBySid } = useMemo(() => {
    const bestMap = new Map<string, string>();
    const maxMap = new Map<string, number>();
    const wins = new Map<string, number>();
    if (!compare) {
      return { bestSidByTarget: bestMap, maxLatByTarget: maxMap, winsBySid: wins };
    }
    for (const item of compare.nodes) wins.set(item.node.sid, 0);

    for (const t of visibleTargets) {
      let maxL = 1;
      let bestSid = "";
      let bestScore = Number.POSITIVE_INFINITY;
      for (const item of compare.nodes) {
        const r = item.node.readings[t.id];
        if (r && r.state !== "unresponsive" && typeof r.latencyMs === "number") {
          if (r.latencyMs > maxL) maxL = r.latencyMs;
          const sc = (r.lossPct ?? 0) * 1000 + r.latencyMs;
          if (sc < bestScore) {
            bestScore = sc;
            bestSid = item.node.sid;
          }
        }
      }
      maxMap.set(t.id, maxL);
      if (bestSid) {
        bestMap.set(t.id, bestSid);
        wins.set(bestSid, (wins.get(bestSid) ?? 0) + 1);
      }
    }
    return { bestSidByTarget: bestMap, maxLatByTarget: maxMap, winsBySid: wins };
  }, [compare, visibleTargets]);

  const ranked = useMemo(
    () =>
      compare
        ? [...compare.nodes].sort(
            (a, b) => (winsBySid.get(b.node.sid) ?? 0) - (winsBySid.get(a.node.sid) ?? 0)
          )
        : [],
    [compare, winsBySid]
  );

  // 真实多节点叠加延迟曲线（消费 compare.nodes[].series.data）
  const chartModel = useMemo(() => {
    if (!compare) return null;
    const firstSeries = compare.nodes.find((n) => n.series.data && n.series.data.t.length > 0)?.series.data;
    if (!firstSeries) return null;
    const labels = firstSeries.t.map((ms) =>
      fm.dateTime(Math.floor(ms / 1000), range === "1h" || range === "6h" ? "time" : "datetime").text
    );
    const series = compare.nodes.map((item, idx) => {
      const sData = item.series.data;
      const picked = sData
        ? sData.lines.filter((l) => visibleTargetIds.size === 0 || visibleTargetIds.has(l.targetId))
        : [];
      return {
        id: item.node.sid,
        label: item.node.name,
        values: sData ? averageLatencySeries(picked, firstSeries.t.length) : [],
        color: NQ_LINE_COLORS[idx % NQ_LINE_COLORS.length]
      };
    });
    const hasPoints = series.some((s) => s.values.some((v) => v !== null));
    return hasPoints ? { labels, series } : null;
  }, [compare, visibleTargetIds, fm, range]);

  const anySeriesLoading = compare
    ? compare.nodes.some((n) => n.series.phase === "loading" && !n.series.data)
    : false;
  const failedSeriesNodes = compare
    ? compare.nodes.filter((n) => Boolean(n.series.error) && !n.series.data)
    : [];

  const leader = ranked[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-3 pt-6 pb-6 sm:px-6 sm:pt-12 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="多节点网络质量横向对比"
        onClick={(e) => e.stopPropagation()}
        className="ds-drawer flex max-h-[calc(100vh-3rem)] sm:max-h-[calc(100vh-6rem)] w-full max-w-[min(94vw,1440px)] flex-col overflow-hidden rounded-2xl border shadow-2xl"
      >
        {/* 顶栏 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 dark:border-zinc-800 px-5 py-3.5">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
              多节点横向对比
            </h2>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {compare
                ? `${compare.nodes.length} 台节点 · 共同线路 ${visibleTargets.length} 条 · ${modeLabel}`
                : `${selectedCount} 台节点 · ${modeLabel}`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClearAndClose}
              className="h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
            >
              清空选择
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              关闭
            </button>
          </div>
        </div>

        {/* 运营商筛选条（固定字重零顶歪） */}
        {compare && ispList.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-100 dark:border-zinc-800/70 px-5 py-2.5 text-xs">
            <span className="mr-1 text-[11px] text-zinc-400">运营商</span>
            {["all", ...ispList].map((isp) => {
              const active = ispFilter === isp;
              return (
                <button
                  key={isp}
                  type="button"
                  onClick={() => setIspFilter(isp)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                      : "border-transparent bg-zinc-100/80 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
                  }`}
                >
                  {isp === "all" ? "全部" : isp}
                </button>
              );
            })}
          </div>
        )}

        {/* 主内容滚动区 */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!compare ? (
            !compareRes || compareRes.phase === "loading" ? (
              <div className="py-12 text-center text-xs text-zinc-400">
                正在加载多节点对比数据…
              </div>
            ) : compareRes.availability !== "ok" ? (
              <div className="py-12 text-center space-y-1.5">
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {fm.availability(compareRes.availability, compareRes.error?.code).text}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  所选节点的多节点对比数据暂不可访问。
                </p>
              </div>
            ) : compareRes.error ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  多节点对比加载失败
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {fm.error(compareRes.error).text}
                </p>
                <button
                  type="button"
                  onClick={() => void compareRes.refresh()}
                  className="mt-2 inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  重新加载
                </button>
              </div>
            ) : (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  暂无可对比的多节点数据
                </p>
                <button
                  type="button"
                  onClick={() => void compareRes.refresh()}
                  className="mt-2 inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  重新加载
                </button>
              </div>
            )
          ) : (
            <>
              {/* 一句话结论条 */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 px-4 py-3 text-xs">
                {visibleTargets.length > 0 && leader ? (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                    <span className="font-semibold text-zinc-950 dark:text-zinc-50">
                      {leader.node.name}
                    </span>
                    <span className="text-zinc-600 dark:text-zinc-300">
                      在 {visibleTargets.length} 条共同线路中{" "}
                      <strong className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {winsBySid.get(leader.node.sid) ?? 0} 条最快
                      </strong>
                    </span>
                    {ranked.length > 1 && (
                      <span className="text-zinc-400">
                        （其余：
                        {ranked
                          .slice(1)
                          .map((n) => `${n.node.name} ${winsBySid.get(n.node.sid) ?? 0} 条`)
                          .join(" · ")}
                        ）
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-zinc-500">当前筛选下没有共同监测线路。</span>
                )}
              </div>

              {/* 真实多节点叠加延迟曲线 */}
              <section className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    共同线路平均延迟叠加
                  </h3>
                  <span className="text-[11px] text-zinc-400">每台节点一条曲线，悬停同步对比各节点时刻读数</span>
                </div>
                <div className="rounded-xl border border-zinc-200/70 dark:border-zinc-800 p-3.5 space-y-2">
                  {chartModel ? (
                    <>
                      <InteractiveChart
                        labels={chartModel.labels}
                        series={chartModel.series}
                        min={0}
                        height={210}
                        formatValue={(v) => fm.latency(v).text}
                      />
                      {failedSeriesNodes.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                          <span>
                            部分节点曲线加载失败（
                            {failedSeriesNodes.map((n) => n.node.name).join("、")}）
                          </span>
                          <button
                            type="button"
                            onClick={() => void compareRes?.refresh()}
                            className="shrink-0 font-medium underline underline-offset-2 cursor-pointer"
                          >
                            重试
                          </button>
                        </div>
                      )}
                    </>
                  ) : anySeriesLoading ? (
                    <p className="py-10 text-center text-xs text-zinc-400">
                      正在加载多节点同窗对比曲线…
                    </p>
                  ) : failedSeriesNodes.length > 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        曲线加载失败
                      </p>
                      <button
                        type="button"
                        onClick={() => void compareRes?.refresh()}
                        className="inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        重新加载
                      </button>
                    </div>
                  ) : (
                    <p className="py-10 text-center text-xs text-zinc-400">
                      所选窗口内暂无共同线路延迟样本
                    </p>
                  )}
                </div>
              </section>

              {/* 逐线路对比矩阵 */}
              {visibleTargets.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      逐线路表现明细
                    </h3>
                    <span className="text-[11px] text-zinc-400">标「优」为该线路综合最优</span>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-zinc-200/70 dark:border-zinc-800">
                    <table className="w-full min-w-[560px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-zinc-200/80 dark:border-zinc-800 text-[11px] text-zinc-500">
                          <th className="py-2.5 pl-4 pr-3 font-medium">监测线路</th>
                          {ranked.map((item) => (
                            <th key={item.node.sid} className="px-3 py-2.5 font-medium">
                              <span className="text-zinc-900 dark:text-zinc-100">{item.node.name}</span>
                              <span className="ml-1.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                                {winsBySid.get(item.node.sid) ?? 0} 胜
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 font-mono">
                        {visibleTargets.map((t) => {
                          const bestSid = bestSidByTarget.get(t.id);
                          const maxL = maxLatByTarget.get(t.id) ?? 1;
                          return (
                            <tr key={t.id}>
                              <td className="py-2.5 pl-4 pr-3 font-sans">
                                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                                  {t.name}
                                </span>
                                {(t.isp || t.group) && (
                                  <span className="ml-1.5 text-[10px] text-zinc-400">
                                    {t.isp || t.group}
                                  </span>
                                )}
                              </td>
                              {ranked.map((item) => {
                                const r = item.node.readings[t.id];
                                const isWinner = bestSid === item.node.sid;
                                const barPct =
                                  r && r.state !== "unresponsive" && typeof r.latencyMs === "number"
                                    ? Math.max(8, Math.min(100, Math.round((r.latencyMs / maxL) * 100)))
                                    : 0;
                                return (
                                  <td key={item.node.sid} className="px-3 py-2.5">
                                    {r ? (
                                      r.state === "unresponsive" ? (
                                        <span className="text-rose-500">无响应</span>
                                      ) : (
                                        <div className="space-y-1">
                                          <div className="flex items-center gap-1.5">
                                            <span
                                              className={
                                                isWinner
                                                  ? "font-medium text-emerald-600 dark:text-emerald-400"
                                                  : "font-medium text-zinc-800 dark:text-zinc-200"
                                              }
                                            >
                                              {fm.latency(r.latencyMs).text}
                                            </span>
                                            <span className={`text-[10px] ${lossTextClass(r.lossPct)}`}>
                                              {fm.loss(r.lossPct).text}
                                            </span>
                                            {isWinner && (
                                              <span className="rounded bg-emerald-500/15 px-1 text-[9px] font-sans font-medium text-emerald-600 dark:text-emerald-400">
                                                优
                                              </span>
                                            )}
                                          </div>
                                          <div className="h-1 w-24 sm:w-32 lg:w-36 overflow-hidden rounded-full bg-zinc-200/70 dark:bg-zinc-800">
                                            <div
                                              className={`h-full rounded-full ${
                                                isWinner
                                                  ? "bg-emerald-500"
                                                  : "bg-zinc-400/70 dark:bg-zinc-600"
                                              }`}
                                              style={{ width: `${barPct}%` }}
                                            />
                                          </div>
                                        </div>
                                      )
                                    ) : (
                                      <span className="text-zinc-400">未监测</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** 单线路跨节点视角弹层（对标官方 TargetView：可排序排名 + 专属健康条 + 勾选多节点曲线叠加） */
export function NqTargetModal({
  targetRes,
  targetMeta,
  boardNodesBySid,
  range,
  modeLabel,
  activeSlot,
  peakMode,
  peakHours,
  onOpenNode,
  onClose
}: {
  targetRes: ResourceHandle<NetworkTargetValue> | null;
  targetMeta?: NetworkTarget | null;
  boardNodesBySid: Map<string, NetworkQualityNode>;
  range: NetworkQualityRange;
  modeLabel: string;
  activeSlot: number | null;
  peakMode: boolean;
  peakHours: [number, number];
  onOpenNode: (sid: string) => void;
  onClose: () => void;
}) {
  const fm = getSdk().format;
  const cfg = useConfig();
  const maxPick = cfg.networkQuality.maxCurves && cfg.networkQuality.maxCurves > 0
    ? cfg.networkQuality.maxCurves
    : 6;

  const targetData = targetRes?.data ?? null;
  const [sortBy, setSortBy] = useState<"score" | "latency" | "loss">("score");
  const [sortAsc, setSortAsc] = useState(true);
  const [pickedSids, setPickedSids] = useState<string[]>([]);
  const initTargetIdRef = useRef<string | null>(null);

  // 数据就绪后默认自动勾选排名最前（最优优先）的 3 台有效节点
  useEffect(() => {
    if (!targetData) return;
    if (initTargetIdRef.current === targetData.target.id) return;
    initTargetIdRef.current = targetData.target.id;
    const defaults = [...targetData.nodes]
      .filter((n) => n.reading.state !== "unresponsive" && n.reading.state !== "no-data")
      .sort((a, b) => {
        const sa = (a.reading.lossPct ?? 0) * 1000 + (a.reading.latencyMs ?? 9999);
        const sb = (b.reading.lossPct ?? 0) * 1000 + (b.reading.latencyMs ?? 9999);
        return sa - sb;
      })
      .slice(0, Math.min(3, maxPick))
      .map((n) => n.sid);
    setPickedSids(defaults);
  }, [targetData, maxPick]);

  const sortedNodes = useMemo(() => {
    if (!targetData) return [];
    return [...targetData.nodes].sort((a, b) => {
      const val = (r: typeof a.reading) => {
        if (!r || r.state === "no-data") return 1e9;
        if (r.state === "unresponsive") return 5e8;
        if (sortBy === "latency") return r.latencyMs ?? 99999;
        if (sortBy === "loss") return (r.lossPct ?? 0) * 1000 + (r.latencyMs ?? 0) * 0.001;
        return (r.lossPct ?? 0) * 1000 + (r.latencyMs ?? 9999);
      };
      const diff = val(a.reading) - val(b.reading);
      return sortAsc ? diff : -diff;
    });
  }, [targetData, sortBy, sortAsc]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const togglePick = (sid: string) => {
    setPickedSids((prev) =>
      prev.includes(sid)
        ? prev.filter((x) => x !== sid)
        : prev.length < maxPick
          ? [...prev, sid]
          : prev
    );
  };

  const toggleSort = (col: "score" | "latency" | "loss") => {
    if (sortBy === col) setSortAsc((v) => !v);
    else {
      setSortBy(col);
      setSortAsc(col !== "loss");
    }
  };

  const abnormalCount = useMemo(
    () =>
      targetData
        ? targetData.nodes.filter(
            (n) =>
              n.reading.state === "unresponsive" ||
              (n.reading.lossPct ?? 0) >= 3 ||
              n.reading.latencySeverity === "critical"
          ).length
        : 0,
    [targetData]
  );

  const pickedItems = useMemo(
    () => (targetData ? targetData.nodes.filter((n) => pickedSids.includes(n.sid)) : []),
    [targetData, pickedSids]
  );
  const anyPickedLoading = pickedItems.some((n) => n.series.phase === "loading" && !n.series.data);
  const failedPicked = pickedItems.filter((n) => Boolean(n.series.error) && !n.series.data);

  // 叠加勾选节点在本目标上的真实延迟曲线
  const chartModel = useMemo(() => {
    if (!targetData) return null;
    const firstSeries = pickedItems.find((n) => n.series.data && n.series.data.t.length > 0)?.series.data;
    if (!firstSeries) return null;
    const labels = firstSeries.t.map((ms) =>
      fm.dateTime(Math.floor(ms / 1000), range === "1h" || range === "6h" ? "time" : "datetime").text
    );
    const series = pickedItems.flatMap((item, idx) => {
      const line = item.series.data?.lines.find((l) => l.targetId === targetData.target.id);
      if (!line) return [];
      return [
        {
          id: item.sid,
          label: item.name,
          values: line.latencyMs,
          color: NQ_LINE_COLORS[idx % NQ_LINE_COLORS.length]
        }
      ];
    });
    const hasPoints = series.some((s) => s.values.some((v) => v !== null));
    return hasPoints ? { labels, series } : null;
  }, [targetData, pickedItems, fm, range]);

  const titleName = targetData?.target.name ?? targetMeta?.name ?? "线路跨节点视角";
  const subtitleText = [
    targetData?.target.isp ?? targetMeta?.isp,
    targetData?.target.group ?? targetMeta?.group,
    modeLabel
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-3 pt-6 pb-6 sm:px-6 sm:pt-12 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`线路跨节点视角：${titleName}`}
        onClick={(e) => e.stopPropagation()}
        className="ds-drawer flex max-h-[calc(100vh-3rem)] sm:max-h-[calc(100vh-6rem)] w-full max-w-[min(94vw,1440px)] flex-col overflow-hidden rounded-2xl border shadow-2xl"
      >
        {/* 顶栏 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 dark:border-zinc-800 px-5 py-3.5">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
              {titleName}
            </h2>
            {subtitleText && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {subtitleText}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            关闭
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!targetData ? (
            !targetRes || targetRes.phase === "loading" ? (
              <div className="py-12 text-center text-xs text-zinc-400">
                正在加载该线路的跨节点排名与走势…
              </div>
            ) : targetRes.availability !== "ok" ? (
              <div className="py-12 text-center space-y-1.5">
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {fm.availability(targetRes.availability, targetRes.error?.code).text}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  该线路的跨节点数据暂不可访问。
                </p>
              </div>
            ) : targetRes.error ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  线路排名加载失败
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {fm.error(targetRes.error).text}
                </p>
                <button
                  type="button"
                  onClick={() => void targetRes.refresh()}
                  className="mt-2 inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  重新加载
                </button>
              </div>
            ) : (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  暂无该线路的跨节点监测数据
                </p>
                <button
                  type="button"
                  onClick={() => void targetRes.refresh()}
                  className="mt-2 inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  重新加载
                </button>
              </div>
            )
          ) : (
            <>
              {/* 跨节点诊断摘要 */}
              <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 px-4 py-3 space-y-1">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                  <span>
                    中位延迟{" "}
                    <strong className="font-semibold text-zinc-950 dark:text-zinc-50">
                      {fm.latency(targetData.median.latencyMs).text}
                    </strong>
                  </span>
                  <span>
                    中位丢包{" "}
                    <strong className={`font-semibold ${lossTextClass(targetData.median.lossPct)}`}>
                      {fm.loss(targetData.median.lossPct).text}
                    </strong>
                  </span>
                  <span>
                    异常节点{" "}
                    <strong
                      className={
                        abnormalCount > 0
                          ? "font-semibold text-amber-600 dark:text-amber-400"
                          : "font-semibold text-zinc-900 dark:text-zinc-100"
                      }
                    >
                      {abnormalCount} / {targetData.nodes.length}
                    </strong>
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  同一目标在各节点的同步表现；若多台节点同时劣化，通常指向目标本身或共同上游线路。
                </p>
              </div>

              {/* 跨节点排名表与叠加曲线（大屏左右分栏：左表独立滚动，右图粘滞实时对照） */}
              <div
                className={
                  pickedSids.length > 0
                    ? "grid grid-cols-1 xl:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)] gap-5 items-start"
                    : ""
                }
              >
              <section className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    节点排名（勾选叠加对比曲线 {pickedSids.length}/{maxPick}）
                  </h3>
                  <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setSortBy("score");
                        setSortAsc(true);
                      }}
                      className={`rounded-md px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                        sortBy === "score" && sortAsc
                          ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                          : "text-zinc-500"
                      }`}
                    >
                      最优优先
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSortBy("score");
                        setSortAsc(false);
                      }}
                      className={`rounded-md px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                        sortBy === "score" && !sortAsc
                          ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                          : "text-zinc-500"
                      }`}
                    >
                      最差优先
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto xl:max-h-[60vh] xl:overflow-y-auto rounded-xl border border-zinc-200/70 dark:border-zinc-800">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200/80 dark:border-zinc-800 text-[11px] text-zinc-500">
                        <th className="py-2 pl-3 pr-2 font-medium w-8" />
                        <th className="px-2 py-2 font-medium">节点</th>
                        <th className="px-2 py-2 font-medium">
                          <button
                            type="button"
                            onClick={() => toggleSort("latency")}
                            className="inline-flex items-center gap-0.5 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                          >
                            <span>延迟</span>
                            <span className="inline-block w-2.5 text-center text-[10px]">
                              {sortBy === "latency" ? (sortAsc ? "↑" : "↓") : ""}
                            </span>
                          </button>
                        </th>
                        <th className="px-2 py-2 font-medium">
                          <button
                            type="button"
                            onClick={() => toggleSort("loss")}
                            className="inline-flex items-center gap-0.5 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                          >
                            <span>丢包</span>
                            <span className="inline-block w-2.5 text-center text-[10px]">
                              {sortBy === "loss" ? (sortAsc ? "↑" : "↓") : ""}
                            </span>
                          </button>
                        </th>
                        <th className="px-2 py-2 font-medium">抖动</th>
                        <th className="py-2 pl-2 pr-4 font-medium w-44">该线路走势</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                      {sortedNodes.map((item, idx) => {
                        const boardNode = boardNodesBySid.get(item.sid);
                        const picked = pickedSids.includes(item.sid);
                        const disabledPick = !picked && pickedSids.length >= maxPick;
                        const health =
                          boardNode?.targetHealth?.[targetData.target.id] ?? boardNode?.health ?? [];
                        const isUnresp = item.reading.state === "unresponsive";
                        return (
                          <tr
                            key={item.sid}
                            className="hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50 transition-colors"
                          >
                            <td className="py-2 pl-3 pr-2">
                              <input
                                type="checkbox"
                                checked={picked}
                                disabled={disabledPick}
                                onChange={() => togglePick(item.sid)}
                                aria-label={`叠加 ${item.name} 曲线`}
                                className="accent-zinc-900 dark:accent-zinc-100 cursor-pointer disabled:opacity-40"
                              />
                            </td>
                            <td className="px-2 py-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenNode(item.sid);
                                }}
                                className="inline-flex items-center gap-2 text-left cursor-pointer group"
                              >
                                <span className="w-5 font-mono text-[10px] text-zinc-400">
                                  #{idx + 1}
                                </span>
                                <RegionIcon region={boardNode?.region ?? {}} size="sm" />
                                <span className="font-medium text-zinc-900 dark:text-zinc-100 group-hover:underline underline-offset-4">
                                  {item.name}
                                </span>
                              </button>
                            </td>
                            <td className="px-2 py-2 font-mono">
                              <span
                                className={`font-medium ${latencyTextClass(
                                  item.reading.latencySeverity,
                                  isUnresp
                                )}`}
                              >
                                {isUnresp ? "无响应" : fm.latency(item.reading.latencyMs).text}
                              </span>
                            </td>
                            <td className={`px-2 py-2 font-mono ${lossTextClass(item.reading.lossPct)}`}>
                              {isUnresp ? "100 %" : fm.loss(item.reading.lossPct).text}
                            </td>
                            <td className="px-2 py-2 font-mono text-zinc-500 dark:text-zinc-400">
                              {isUnresp ? "--" : fm.latency(item.reading.jitterMs).text}
                            </td>
                            <td className="py-2 pl-2 pr-4">
                              <NqHealthBar
                                buckets={health}
                                activeSlot={activeSlot}
                                peakMode={peakMode}
                                peakHours={peakHours}
                                heightClass="h-3"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 跨节点延迟叠加曲线 */}
              {pickedSids.length > 0 && (
                <section className="min-w-0 space-y-2 xl:sticky xl:top-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      已选节点同线路延迟叠加
                    </h3>
                    <span className="text-[11px] text-zinc-400">
                      勾选左侧节点实时增删对比曲线
                    </span>
                  </div>
                  <div className="rounded-xl border border-zinc-200/70 dark:border-zinc-800 p-3.5 space-y-2">
                    {chartModel ? (
                      <>
                        <InteractiveChart
                          labels={chartModel.labels}
                          series={chartModel.series}
                          min={0}
                          height={240}
                          formatValue={(v) => fm.latency(v).text}
                        />
                        {failedPicked.length > 0 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                            <span>
                              部分节点曲线加载失败（
                              {failedPicked.map((n) => n.name).join("、")}）
                            </span>
                            <button
                              type="button"
                              onClick={() => void targetRes?.refresh()}
                              className="shrink-0 font-medium underline underline-offset-2 cursor-pointer"
                            >
                              重试
                            </button>
                          </div>
                        )}
                      </>
                    ) : anyPickedLoading ? (
                      <p className="py-8 text-center text-xs text-zinc-400">
                        正在加载已选节点同窗曲线…
                      </p>
                    ) : failedPicked.length > 0 ? (
                      <div className="py-8 text-center space-y-2">
                        <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          曲线加载失败
                        </p>
                        <button
                          type="button"
                          onClick={() => void targetRes?.refresh()}
                          className="inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          重新加载
                        </button>
                      </div>
                    ) : (
                      <p className="py-8 text-center text-xs text-zinc-400">
                        所选节点在该窗口内暂无有效延迟样本
                      </p>
                    )}
                  </div>
                </section>
              )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** 节点网络质量侧滑抽屉（固定头部防跳动 + ↑/↓ 切节点 + 抽屉内切范围 + ISP Solo 聚焦 + 完整 IP 与流媒体） */
export function NqNodeDrawer({
  node,
  position,
  range,
  endAt,
  peakMode,
  peakSupported,
  peakHours,
  activeSlot,
  targets,
  isCompared,
  onToggleCompare,
  onRangeChange,
  onTogglePeak,
  onStepNode,
  onOpenTarget,
  onClose
}: {
  node: NetworkQualityNode;
  position: { index: number; total: number };
  range: NetworkQualityRange;
  endAt: number;
  peakMode: boolean;
  peakSupported: boolean;
  peakHours: [number, number];
  activeSlot: number | null;
  targets: NetworkTarget[];
  isCompared: boolean;
  onToggleCompare: () => void;
  onRangeChange: (r: NetworkQualityRange) => void;
  onTogglePeak: () => void;
  onStepNode: (delta: -1 | 1) => void;
  onOpenTarget: (targetId: string) => void;
  onClose: () => void;
}) {
  const ds = getSdk();
  const fm = ds.format;
  const cfg = useConfig();
  const rangesVal = useStore(ds.networkQuality.ranges);

  const [tab, setTab] = useState<"network" | "ip">("network");
  const [expanded, setExpanded] = useState(false);
  const [curveMode, setCurveMode] = useState<"isp" | "target">("isp");
  const [solo, setSolo] = useState<{ kind: "isp"; name: string } | { kind: "target"; id: string } | null>(null);
  const [streamCat, setStreamCat] = useState<"popular" | "all" | "ai">("popular");
  const [streamFamily, setStreamFamily] = useState<string>("");

  // 切换节点时清空单机聚焦状态
  useEffect(() => {
    setSolo(null);
    setStreamFamily("");
  }, [node.sid]);

  // 键盘支持：Esc 关闭，ArrowUp / ArrowDown 快速切换上/下一台节点
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      if (e.key === "ArrowUp" && position.index > 0) {
        e.preventDefault();
        onStepNode(-1);
      } else if (e.key === "ArrowDown" && position.index >= 0 && position.index < position.total - 1) {
        e.preventDefault();
        onStepNode(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onStepNode, position.index, position.total]);

  const seriesStore = useMemo(
    () => ds.networkQuality.series(node.sid, range, endAt),
    [ds, node.sid, range, endAt]
  );
  const seriesRes = useResource(seriesStore);
  const handle = useMemo(() => ds.node(node.sid), [ds, node.sid]);
  const ipRes = useResource(handle.ipInfo);
  const streamRes = useResource(handle.streamingUnlock);

  const targetById = useMemo(() => new Map(targets.map((t) => [t.id, t])), [targets]);

  // 切换同一节点时间范围时保留上一次有效曲线防止图表区塌陷，换节点或失权立即清空
  const lastSeriesRef = useRef<{ sid: string; data: NetworkQualitySeries } | null>(null);
  if (seriesRes.availability !== "ok") {
    if (lastSeriesRef.current?.sid === node.sid) lastSeriesRef.current = null;
  } else if (seriesRes.data) {
    lastSeriesRef.current = { sid: node.sid, data: seriesRes.data };
  }
  const series =
    seriesRes.data ??
    (seriesRes.phase === "loading" && lastSeriesRef.current?.sid === node.sid
      ? lastSeriesRef.current.data
      : null);
  const isSeriesLoading = seriesRes.phase === "loading" && Boolean(series);

  // 按官方 targets 目录顺序排列逐线路明细，不遗漏未入目录的读数
  const orderedTargetEntries = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<[string, NetworkQualityReading]> = [];
    for (const t of targets) {
      const r = node.readings[t.id];
      if (r) {
        list.push([t.id, r]);
        seen.add(t.id);
      }
    }
    for (const [tid, r] of Object.entries(node.readings)) {
      if (!seen.has(tid)) list.push([tid, r]);
    }
    return list;
  }, [targets, node.readings]);

  const labels = useMemo(
    () =>
      (series?.t ?? []).map((ms) =>
        fm.dateTime(Math.floor(ms / 1000), range === "1h" || range === "6h" ? "time" : "datetime")
          .text
      ),
    [series?.t, fm, range]
  );

  // 根据「按运营商 / 按线路」与 Solo 聚焦筛选延迟曲线（尊重 maxCurves）
  const activeLines = useMemo(() => {
    if (!series) return [];
    const cap =
      cfg.networkQuality.maxCurves && cfg.networkQuality.maxCurves > 0
        ? cfg.networkQuality.maxCurves
        : 12;

    if (solo?.kind === "target") {
      const line = series.lines.find((l) => l.targetId === solo.id);
      return line
        ? [{ id: line.targetId, label: targetById.get(line.targetId)?.name || line.targetId, line }]
        : [];
    }
    if (solo?.kind === "isp") {
      const ispLine = series.ispLines.find((l) => l.isp === solo.name);
      const memberLines = series.lines.filter(
        (l) => targetById.get(l.targetId)?.isp === solo.name
      );
      if (memberLines.length > 0) {
        return memberLines.slice(0, cap).map((line) => ({
          id: line.targetId,
          label: targetById.get(line.targetId)?.name || line.targetId,
          line
        }));
      }
      return ispLine ? [{ id: ispLine.isp, label: ispLine.isp, line: ispLine }] : [];
    }
    if (curveMode === "isp" && series.ispLines.length > 0) {
      return series.ispLines.slice(0, cap).map((line) => ({
        id: line.isp,
        label: line.isp,
        line
      }));
    }
    return series.lines.slice(0, cap).map((line) => ({
      id: line.targetId,
      label: targetById.get(line.targetId)?.name || line.targetId,
      line
    }));
  }, [series, solo, curveMode, cfg.networkQuality.maxCurves, targetById]);

  // 智能丢包与首包重传：低于 1% 的轻微背景毛刺收成一行平静确认（仍显示真实峰值），出现真实波动才展开自适应纵轴图
  const lossModel = useMemo(() => {
    if (!activeLines.length) return { hasAny: false, peakVal: 0, maxPct: 5, series: [] };
    let maxVal = 0;
    const out: Array<{
      id: string;
      label: string;
      values: (number | null)[];
      color: string;
      dashed?: boolean;
    }> = [];
    const threshold = solo ? 0.5 : 1;
    activeLines.slice(0, 4).forEach((item, idx) => {
      const color = NQ_LINE_COLORS[idx % NQ_LINE_COLORS.length];
      const lossMax = item.line.lossPct.reduce<number>(
        (m, v) => (typeof v === "number" && v > m ? v : m),
        0
      );
      const retMax = (item.line.retransPct ?? []).reduce<number>(
        (m, v) => (typeof v === "number" && v > m ? v : m),
        0
      );
      if (lossMax > maxVal) maxVal = lossMax;
      if (retMax > maxVal) maxVal = retMax;
      if (lossMax >= threshold) {
        out.push({
          id: `loss-${item.id}`,
          label: `${item.label} 丢包`,
          values: item.line.lossPct,
          color
        });
      }
      if (retMax >= threshold && item.line.retransPct) {
        out.push({
          id: `ret-${item.id}`,
          label: `${item.label} 重传`,
          values: item.line.retransPct,
          color,
          dashed: true
        });
      }
    });
    return {
      hasAny: out.length > 0 && maxVal >= threshold,
      peakVal: Number(maxVal.toFixed(1)),
      maxPct: Math.min(100, Math.max(5, Math.ceil(maxVal * 1.3))),
      series: out
    };
  }, [activeLines, solo]);

  // 流媒体与 AI 解锁（支持 IPv4 / IPv6 切换，默认优先首个未跳过且存在结果的出口族）
  const streamFamilies = streamRes.data?.families ?? [];
  const hasUsableStreamFamily = (f: (typeof streamFamilies)[number]) =>
    !f.skipped && (Boolean(f.report) || f.platforms.length > 0);
  const activeStreamFamily =
    streamFamilies.find((f) => f.family === streamFamily && hasUsableStreamFamily(f)) ??
    streamFamilies.find((f) => hasUsableStreamFamily(f)) ??
    streamFamilies[0] ??
    null;
  const hasStreamContent = Boolean(
    streamRes.data &&
      (streamRes.data.report ||
        streamRes.data.platforms.length > 0 ||
        streamFamilies.some((f) => !f.skipped && (Boolean(f.report) || f.platforms.length > 0)))
  );
  const rawPlatforms = activeStreamFamily?.platforms ?? streamRes.data?.platforms ?? [];
  const activePopularCounts = useMemo(() => {
    if (activeStreamFamily?.popularCounts) return activeStreamFamily.popularCounts;
    if (!activeStreamFamily && streamRes.data?.popularCounts) return streamRes.data.popularCounts;
    const pop = rawPlatforms.filter((p) => p.popular);
    return {
      available: pop.filter((p) => p.current.kind === "ok").length,
      total: pop.length
    };
  }, [activeStreamFamily, streamRes.data?.popularCounts, rawPlatforms]);
  const filteredPlatforms = useMemo(() => {
    if (streamCat === "popular") return rawPlatforms.filter((p) => p.popular);
    if (streamCat === "ai") return rawPlatforms.filter((p) => p.ai);
    return rawPlatforms;
  }, [rawPlatforms, streamCat]);

  const canNodeDetail = cfg.pages.includes("node");

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${node.name} 网络质量详情`}
        onClick={(e) => e.stopPropagation()}
        className={`ds-drawer flex h-full w-full flex-col border-l shadow-2xl ${
          expanded ? "max-w-[min(92vw,1380px)]" : "max-w-2xl xl:max-w-3xl 2xl:max-w-[920px]"
        }`}
      >
        {/* 锁定头部：切节点 / 切页签时高度恒定，内容起点纹丝不动 */}
        <header className="shrink-0 border-b border-zinc-200/80 dark:border-zinc-800 px-5 pt-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <RegionIcon region={node.region} size="md" />
              <h2 className="truncate text-base font-semibold text-zinc-950 dark:text-zinc-50">
                {node.name}
              </h2>
              {!node.online && (
                <span className="shrink-0 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400">
                  离线
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {/* 上/下一台切节点器（同步键盘 ↑/↓） */}
              <div className="inline-flex h-7 items-center rounded-lg border border-zinc-200 dark:border-zinc-800 text-[11px]">
                <button
                  type="button"
                  disabled={position.index <= 0}
                  onClick={() => onStepNode(-1)}
                  title="上一台节点（↑）"
                  aria-label="上一台节点"
                  className="h-full px-1.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 cursor-pointer disabled:cursor-default"
                >
                  ↑
                </button>
                <span className="px-1.5 font-mono text-[10px] tabular-nums text-zinc-500">
                  {position.index >= 0 ? `${position.index + 1}/${position.total}` : "—"}
                </span>
                <button
                  type="button"
                  disabled={position.index < 0 || position.index >= position.total - 1}
                  onClick={() => onStepNode(1)}
                  title="下一台节点（↓）"
                  aria-label="下一台节点"
                  className="h-full px-1.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 cursor-pointer disabled:cursor-default"
                >
                  ↓
                </button>
              </div>

              {/* 固定宽度对比按钮（零顶歪） */}
              <button
                type="button"
                onClick={onToggleCompare}
                className={`h-7 w-[68px] rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  isCompared
                    ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                    : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                {isCompared ? "已加对比" : "加入对比"}
              </button>

              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? "还原抽屉宽度" : "加宽抽屉"}
                aria-label={expanded ? "还原抽屉宽度" : "加宽抽屉"}
                className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
              >
                {expanded ? (
                  <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 10l-4 4m0 0h3.5M2 14v-3.5M10 6l4-4m0 0h-3.5M14 2v3.5" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M9.5 6.5L14 2m0 0h-3.5M14 2v3.5M6.5 9.5L2 14m0 0h3.5M2 14v-3.5" />
                  </svg>
                )}
              </button>

              {canNodeDetail && (
                <a
                  href={ds.router.href("node", { sid: node.sid, tab: "network-quality" })}
                  className="hidden sm:inline-flex h-7 items-center rounded-lg border border-zinc-200 dark:border-zinc-800 px-2 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  详情 ↗
                </a>
              )}

              <button
                type="button"
                onClick={onClose}
                className="h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2 text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
              >
                关闭
              </button>
            </div>
          </div>

          {/* 抽屉内时间窗与晚高峰切换（锁死单行高度，↑/↓ 切节点零跳动） */}
          <div className="mt-2.5 flex h-7 items-center justify-between gap-2 text-xs">
            <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {node.groups.map((g) => g.name).join(" / ") || "默认分组"}
              {node.summary.lastIssueAt
                ? ` · 最近异常 ${fm.relative(node.summary.lastIssueAt).text}`
                : ""}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <div className="inline-flex rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[11px]">
                {NQ_RANGES.map((r) => {
                  const denied = rangesVal.denied.find((d) => d.range === r);
                  return (
                    <button
                      key={r}
                      type="button"
                      disabled={Boolean(denied)}
                      onClick={() => onRangeChange(r)}
                      className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer disabled:opacity-30 ${
                        range === r
                          ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                          : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                      }`}
                    >
                      {fm.networkRange(r).text}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={!peakSupported}
                onClick={onTogglePeak}
                className={`h-6 rounded-md border px-2 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-35 ${
                  peakMode
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                晚高峰
              </button>
            </div>
          </div>

          {/* 零顶歪抽屉页签（未激活态预留透明底边，切换零高度跳动） */}
          <div role="tablist" aria-label="节点详情页签" className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "network"}
              onClick={() => setTab("network")}
              className={`border-b-2 px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                tab === "network"
                  ? "border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50"
                  : "border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              三网与线路走势
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ip"}
              onClick={() => setTab("ip")}
              className={`border-b-2 px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                tab === "ip"
                  ? "border-zinc-950 dark:border-zinc-50 text-zinc-950 dark:text-zinc-50"
                  : "border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              IP 质量与流媒体
            </button>
          </div>
        </header>

        {/* 抽屉内容滚动体 */}
        <div className="@container/drawer flex-1 overflow-y-auto p-5">
          {tab === "network" ? (
            <div className="space-y-4">
              {/* 运营商成绩卡：自适应列数（3 运营商铺满 3 列无残缺），点击可 Solo 聚焦 */}
              {node.summary.isps.length > 0 && (
                <div
                  className={`grid grid-cols-2 gap-2 ${
                    node.summary.isps.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-4"
                  }`}
                >
                  {node.summary.isps.map((item) => {
                    const isSolo = solo?.kind === "isp" && solo.name === item.isp;
                    const isUnresp = item.reading.state === "unresponsive";
                    return (
                      <button
                        key={item.isp}
                        type="button"
                        onClick={() =>
                          setSolo((cur) =>
                            cur?.kind === "isp" && cur.name === item.isp
                              ? null
                              : { kind: "isp", name: item.isp }
                          )
                        }
                        title="点击聚焦查看该运营商线路曲线"
                        className={`rounded-xl border p-2.5 text-left text-xs transition-colors cursor-pointer ${
                          isSolo
                            ? "border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-900"
                            : "border-zinc-200/75 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                          <span>{item.isp}</span>
                          <span
                            aria-hidden={!isSolo}
                            className={`text-[10px] text-zinc-900 dark:text-zinc-100 transition-opacity ${
                              isSolo ? "opacity-100" : "opacity-0"
                            }`}
                          >
                            聚焦中
                          </span>
                        </div>
                        <div className="mt-1 flex items-baseline justify-between gap-1 font-mono">
                          <span
                            className={`font-semibold ${latencyTextClass(
                              item.reading.latencySeverity,
                              isUnresp
                            )}`}
                          >
                            {isUnresp ? "无响应" : fm.latency(item.reading.latencyMs).text}
                          </span>
                          <span className={`text-[10px] ${lossTextClass(item.reading.lossPct)}`}>
                            {fm.loss(item.reading.lossPct).text}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* 延迟曲线（支持 按运营商 / 按线路 切换与 Solo 聚焦） */}
              <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-3.5 space-y-2">
                <div className="flex h-7 items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      延迟走势
                    </span>
                    {solo && (
                      <button
                        type="button"
                        onClick={() => setSolo(null)}
                        className="truncate rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                      >
                        聚焦：
                        {solo.kind === "isp"
                          ? solo.name
                          : targetById.get(solo.id)?.name || solo.id}{" "}
                        ×
                      </button>
                    )}
                  </div>
                  {!solo && (
                    <div className="inline-flex rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setCurveMode("isp")}
                        className={`rounded px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                          curveMode === "isp"
                            ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                            : "text-zinc-500"
                        }`}
                      >
                        按运营商
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurveMode("target")}
                        className={`rounded px-2 py-0.5 font-medium cursor-pointer transition-colors ${
                          curveMode === "target"
                            ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                            : "text-zinc-500"
                        }`}
                      >
                        逐线路
                      </button>
                    </div>
                  )}
                </div>

                {series ? (
                  <div className={`transition-opacity duration-150 ${isSeriesLoading ? "opacity-60" : "opacity-100"}`}>
                    <InteractiveChart
                      key={`${node.sid}:${curveMode}:${solo ? (solo.kind === "isp" ? `isp:${solo.name}` : `t:${solo.id}`) : "all"}`}
                      labels={labels}
                      series={activeLines.map((item, idx) => ({
                        id: item.id,
                        label: item.label,
                        values: item.line.latencyMs,
                        color: NQ_LINE_COLORS[idx % NQ_LINE_COLORS.length]
                      }))}
                      min={0}
                      height={175}
                      formatValue={(v) => fm.latency(v).text}
                    />
                  </div>
                ) : seriesRes.availability !== "ok" ? (
                  <p className="py-8 text-center text-xs text-zinc-400">
                    {fm.availability(seriesRes.availability, seriesRes.error?.code).text}
                  </p>
                ) : seriesRes.error ? (
                  <div className="py-8 text-center space-y-2">
                    <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      曲线加载失败（{fm.error(seriesRes.error).text}）
                    </p>
                    <button
                      type="button"
                      onClick={() => void seriesRes.refresh()}
                      className="inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      重试
                    </button>
                  </div>
                ) : seriesRes.phase === "ready" ? (
                  <p className="py-8 text-center text-xs text-zinc-400">
                    所选时间范围暂无延迟采样曲线
                  </p>
                ) : (
                  <p className="py-8 text-center text-xs text-zinc-400">正在加载曲线…</p>
                )}
              </div>

              {/* 智能丢包与首包重传区：全 0% 时收成一行平静确认，有真实丢包/重传才展开自适应纵轴图 */}
              {series &&
                (lossModel.hasAny ? (
                  <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                        丢包与首包重传
                      </span>
                      <span className="text-[11px] text-zinc-400">仅展示出现波动的线路</span>
                    </div>
                    <InteractiveChart
                      key={`${node.sid}:${curveMode}:${solo ? (solo.kind === "isp" ? `isp:${solo.name}` : `t:${solo.id}`) : "all"}`}
                      labels={labels}
                      series={lossModel.series}
                      min={0}
                      max={lossModel.maxPct}
                      height={120}
                      formatValue={(v) => fm.loss(v).text}
                    />
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-xl border border-zinc-200/70 dark:border-zinc-800/80 px-3.5 py-2.5 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span>丢包与首包 SYN 重传</span>
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {lossModel.peakVal > 0
                        ? `峰值 ${lossModel.peakVal} % · 链路稳定`
                        : "所选范围 0 % · 链路稳定"}
                    </span>
                  </div>
                ))}

              {/* 异常时段 */}
              {series && series.incidents.length > 0 && (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-3.5">
                  <p className="mb-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    异常时段 ({series.incidents.length})
                  </p>
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
                    {series.incidents.slice(0, 6).map((inc, i) => (
                      <div
                        key={`${inc.targetId}-${inc.startAt}-${i}`}
                        className="flex items-center justify-between gap-2 py-1.5"
                      >
                        <span className="truncate text-zinc-700 dark:text-zinc-300">
                          {targetById.get(inc.targetId)?.name || inc.targetId} ·{" "}
                          <span
                            className={
                              inc.kind === "unresponsive" || inc.kind === "loss"
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-amber-600 dark:text-amber-400"
                            }
                          >
                            {inc.kind === "unresponsive"
                              ? "无响应"
                              : inc.kind === "loss"
                                ? `最高丢包 ${fm.loss(inc.worstLossPct).text}`
                                : `延迟突增 ${fm.latency(inc.maxLatencyMs).text}`}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-zinc-400">
                          {fm.dateTimeRange(inc.startAt, inc.endAt).text}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 逐线路明细表（附每条线路专属 24 段健康条 + 点击聚焦 + 直达跨节点排名） */}
              <div className="overflow-x-auto rounded-xl border border-zinc-200/75 dark:border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200/80 dark:border-zinc-800 text-[11px] text-zinc-500">
                      <th className="py-2 pl-3.5 pr-2 font-medium">监测线路</th>
                      <th className="px-2 py-2 font-medium w-28">走势</th>
                      <th className="px-2 py-2 font-medium">均延迟</th>
                      <th className="px-2 py-2 font-medium">抖动</th>
                      <th className="px-2 py-2 font-medium">丢包</th>
                      <th className="py-2 pl-2 pr-3.5 text-right font-medium">下钻</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 font-mono">
                    {orderedTargetEntries.map(([tid, r]) => {
                      const tMeta = targetById.get(tid);
                      const isSolo = solo?.kind === "target" && solo.id === tid;
                      const isUnresp = r.state === "unresponsive";
                      const tHealth = node.targetHealth?.[tid] ?? [];
                      return (
                        <tr
                          key={tid}
                          tabIndex={0}
                          onClick={() =>
                            setSolo((cur) =>
                              cur?.kind === "target" && cur.id === tid
                                ? null
                                : { kind: "target", id: tid }
                            )
                          }
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSolo((cur) =>
                                cur?.kind === "target" && cur.id === tid
                                  ? null
                                  : { kind: "target", id: tid }
                              );
                            }
                          }}
                          className={`cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-400 dark:focus-visible:ring-zinc-600 ${
                            isSolo
                              ? "bg-zinc-100/80 dark:bg-zinc-800/60"
                              : "hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50"
                          }`}
                        >
                          <td className="py-2 pl-3.5 pr-2 font-sans font-medium text-zinc-800 dark:text-zinc-200">
                            {tMeta?.name || tid}
                          </td>
                          <td className="px-2 py-2">
                            <NqHealthBar
                              buckets={tHealth}
                              activeSlot={activeSlot}
                              peakMode={peakMode}
                              peakHours={peakHours}
                              heightClass="h-2.5"
                            />
                          </td>
                          <td
                            className={`px-2 py-2 font-medium ${latencyTextClass(
                              r.latencySeverity,
                              isUnresp
                            )}`}
                          >
                            {isUnresp ? "无响应" : fm.latency(r.latencyMs).text}
                          </td>
                          <td className="px-2 py-2 text-zinc-500 dark:text-zinc-400">
                            {isUnresp ? "--" : fm.latency(r.jitterMs).text}
                          </td>
                          <td className={`px-2 py-2 ${lossTextClass(r.lossPct)}`}>
                            {isUnresp ? "100 %" : fm.loss(r.lossPct).text}
                          </td>
                          <td
                            className="py-2 pl-2 pr-3.5 text-right font-sans"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onOpenTarget(tid)}
                                title="查看该线路在所有节点的跨节点排名"
                                className="text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                              >
                                排名 ↗
                              </button>
                              {canNodeDetail && (
                                <a
                                  href={ds.router.href("node", {
                                    sid: node.sid,
                                    tab: "network-quality",
                                    query: { target: tid }
                                  })}
                                  className="text-[11px] text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100"
                                >
                                  归档
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* Tab 2: 完整 IP 质量九项风险信号 + IPv4/IPv6 流媒体与 AI 解锁矩阵 */
            <div className="grid grid-cols-1 @[960px]/drawer:grid-cols-[minmax(320px,0.82fr)_minmax(0,1.45fr)] gap-4 items-start text-xs">
              {ipRes.data ? (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                        {[
                          ipRes.data.location.countryName,
                          ipRes.data.location.region,
                          ipRes.data.location.city
                        ]
                          .filter(Boolean)
                          .join(" · ") || "未知位置"}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                        {ipRes.data.location.timezone || "时区未知"}
                        {ipRes.data.queriedAt
                          ? ` · 更新于 ${fm.relative(ipRes.data.queriedAt).text}`
                          : ""}
                      </p>
                    </div>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                        ipRes.data.risk.level === "high"
                          ? severityTone("critical").badge
                          : ipRes.data.risk.level === "medium"
                            ? severityTone("warn").badge
                            : "border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300"
                      }`}
                    >
                      风险分 {ipRes.data.risk.score ?? "--"} ·{" "}
                      {fm.state("risk", ipRes.data.risk.level).text}
                    </span>
                  </div>

                  {ipRes.data.signals.length > 0 && (
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 pt-1">
                      {ipRes.data.signals
                        .filter(
                          (sig, idx, arr) =>
                            sig.kind !== "hosting" ||
                            !arr.some(
                              (o, oi) =>
                                oi < idx &&
                                o.kind === "datacenter" &&
                                fm.state("ipSignal", o.kind).text ===
                                  fm.state("ipSignal", sig.kind).text
                            )
                        )
                        .map((sig) => (
                          <div
                            key={sig.kind}
                            className="flex items-center justify-between gap-1.5 rounded-lg border border-zinc-100 dark:border-zinc-800/80 px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="truncate text-zinc-600 dark:text-zinc-400">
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
              ) : ipRes.availability !== "ok" ? (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-4 text-zinc-500 dark:text-zinc-400">
                  <p className="font-medium text-zinc-700 dark:text-zinc-300">
                    {fm.availability(ipRes.availability, ipRes.error?.code).text}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-400">该节点的 IP 质量信息暂不可访问。</p>
                </div>
              ) : ipRes.error ? (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-zinc-800 dark:text-zinc-200">
                      IP 质量信息加载失败
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {fm.error(ipRes.error).text}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void ipRes.refresh()}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    重试
                  </button>
                </div>
              ) : ipRes.phase === "loading" ? (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-4 text-zinc-400">
                  正在加载 IP 质量信息…
                </div>
              ) : (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-4 text-zinc-400">
                  暂无公开 IP 质量信息。
                </div>
              )}

              {hasStreamContent ? (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        流媒体与 AI 解锁
                      </span>
                      <span className="text-[11px] tabular-nums text-zinc-400">
                        常用可用 {activePopularCounts.available}/{activePopularCounts.total}
                      </span>
                    </div>

                    {streamFamilies.length > 1 && (
                      <div className="inline-flex rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5 text-[10px]">
                        {streamFamilies.map((f) => {
                          const active = (activeStreamFamily?.family ?? "") === f.family;
                          return (
                            <button
                              key={f.family}
                              type="button"
                              disabled={Boolean(f.skipped) || (!f.report && f.platforms.length === 0)}
                              onClick={() => setStreamFamily(f.family)}
                              className={`rounded px-2 py-0.5 font-medium uppercase cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                                active
                                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                                  : "text-zinc-500"
                              }`}
                            >
                              {f.family}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 分类筛选（固定字重零顶歪） */}
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: "popular", label: "常用" },
                        { id: "all", label: "全部" },
                        { id: "ai", label: "AI 服务" }
                      ] as const
                    ).map((c) => {
                      const active = streamCat === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setStreamCat(c.id)}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                              : "border-transparent bg-zinc-100/80 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
                          }`}
                        >
                          {c.label}
                        </button>
                      );
                    })}
                  </div>

                  {filteredPlatforms.length === 0 ? (
                    <p className="py-4 text-center text-xs text-zinc-400">
                      当前筛选下暂无平台结果
                    </p>
                  ) : (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,180px),1fr))] gap-2">
                      {filteredPlatforms.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-zinc-100 dark:border-zinc-800/80 px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                              {p.name}
                            </div>
                            {p.current.region && (
                              <div className="truncate text-[10px] text-zinc-400">
                                {p.current.region}
                              </div>
                            )}
                          </div>
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                              p.current.kind === "ok"
                                ? "border-zinc-200/90 dark:border-zinc-700/80 bg-zinc-50/90 dark:bg-zinc-800/70 text-zinc-900 dark:text-zinc-100"
                                : p.current.kind === "partial"
                                  ? "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                  : "border-transparent bg-zinc-100 dark:bg-zinc-800 text-zinc-500"
                            }`}
                          >
                            {fm.state("platform", p.current.status).text}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : streamRes.availability !== "ok" ? (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-4 text-zinc-500 dark:text-zinc-400">
                  <p className="font-medium text-zinc-700 dark:text-zinc-300">
                    {fm.availability(streamRes.availability, streamRes.error?.code).text}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    该节点的流媒体解锁检测暂不可访问。
                  </p>
                </div>
              ) : streamRes.error ? (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-zinc-800 dark:text-zinc-200">
                      流媒体解锁报告加载失败
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {fm.error(streamRes.error).text}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void streamRes.refresh()}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    重试
                  </button>
                </div>
              ) : streamRes.phase === "loading" ? (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-4 text-zinc-400">
                  正在加载流媒体解锁报告…
                </div>
              ) : (
                <div className="rounded-xl border border-zinc-200/75 dark:border-zinc-800 p-4 text-zinc-400">
                  暂无流媒体解锁报告。
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
