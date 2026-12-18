import { useLayoutEffect, useMemo, useRef, useState } from "react";

export interface ChartSeries {
  id: string;
  label: string;
  values: (number | null)[];
  color: string;
  dashed?: boolean;
  area?: boolean;
}

interface InteractiveChartProps {
  /** 每个点对应的横轴毫秒或秒时间戳，或直接传标签数组 */
  labels: string[];
  series: ChartSeries[];
  mode?: "line" | "bar";
  height?: number;
  min?: number;
  max?: number;
  connectNulls?: boolean;
  formatValue: (value: number | null) => string;
  emptyText?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** 隐藏组件自带的图例栏（由调用方渲染自定义线路选择/图例时使用） */
  hideLegend?: boolean;
}

const PAD_L = 52;
const PAD_R = 14;
const PAD_T = 12;
const PAD_B = 24;
const DEFAULT_W = 680;

/**
 * 零依赖商业级交互式 SVG 图表（支持多曲线/柱状图、静态图例开关、零抖动固定高度读数条、悬浮与触摸滑动准线）
 */
export function InteractiveChart({
  labels,
  series,
  mode = "line",
  height = 176,
  min,
  max,
  connectNulls = false,
  formatValue,
  emptyText = "当前区间暂无可用采样数据",
  loading = false,
  error = null,
  onRetry,
  hideLegend = false
}: InteractiveChartProps) {
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [viewW, setViewW] = useState<number>(DEFAULT_W);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const applyWidth = (rawW: number) => {
      const w = Math.round(rawW);
      if (w >= 200) {
        setViewW((prev) => (Math.abs(w - prev) >= 2 ? w : prev));
      }
    };
    applyWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      applyWidth(entry ? entry.contentRect.width : el.getBoundingClientRect().width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const visibleSeries = useMemo(
    () => series.filter((s) => !hidden[s.id]),
    [series, hidden]
  );

  const count = labels.length;
  const safeHoverIdx = hoverIdx !== null && hoverIdx >= 0 && hoverIdx < count ? hoverIdx : null;

  const { yMin, yMax, hasData } = useMemo(() => {
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const s of visibleSeries) {
      for (const v of s.values) {
        if (typeof v === "number" && Number.isFinite(v)) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      return { yMin: min ?? 0, yMax: max ?? 100, hasData: false };
    }
    const finalMin = min !== undefined ? min : mode === "bar" ? 0 : Math.min(0, lo);
    const rawMax = max !== undefined ? max : hi;
    const span = rawMax - finalMin;
    const paddedMax = max !== undefined ? max : span <= 0 ? finalMin + 10 : rawMax + span * 0.12;
    return { yMin: finalMin, yMax: paddedMax, hasData: true };
  }, [visibleSeries, min, max, mode]);

  const plotW = viewW - PAD_L - PAD_R;
  const plotH = height - PAD_T - PAD_B;
  const xAt = (idx: number) => {
    if (mode === "bar") {
      const groupW = plotW / Math.max(1, count);
      return PAD_L + (idx + 0.5) * groupW;
    }
    return count <= 1 ? PAD_L + plotW / 2 : PAD_L + (idx / (count - 1)) * plotW;
  };
  const yAt = (val: number) => {
    const ratio = yMax === yMin ? 0 : (val - yMin) / (yMax - yMin);
    return PAD_T + plotH - Math.max(0, Math.min(1, ratio)) * plotH;
  };

  const yTicks = [yMax, yMin + (yMax - yMin) / 2, yMin];
  const xTickIndices = useMemo(() => {
    if (count <= 1) return [0];
    const maxLabelLen = Math.max(
      labels[0]?.length ?? 0,
      labels[Math.floor(count / 2)]?.length ?? 0,
      labels[count - 1]?.length ?? 0
    );
    const minPxPerTick = Math.max(120, maxLabelLen * 8 + 44);
    const desired = Math.min(
      count,
      Math.max(2, Math.min(7, Math.floor(plotW / minPxPerTick) + 1))
    );
    if (desired <= 2) return [0, count - 1];
    const set = new Set<number>();
    for (let k = 0; k < desired; k++) {
      set.add(Math.round((k * (count - 1)) / (desired - 1)));
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [count, labels, plotW]);

  const updateHoverFromClientX = (clientX: number, svgEl: SVGSVGElement) => {
    if (!count) return;
    const rect = svgEl.getBoundingClientRect();
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * viewW;
    const ratio = (relX - PAD_L) / Math.max(1, plotW);
    const idx =
      mode === "bar"
        ? Math.max(0, Math.min(count - 1, Math.floor(ratio * count)))
        : Math.max(0, Math.min(count - 1, Math.round(ratio * Math.max(1, count - 1))));
    setHoverIdx(idx);
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    updateHoverFromClientX(e.clientX, e.currentTarget);
  };

  const handleTouch = (e: React.TouchEvent<SVGSVGElement>) => {
    const touch = e.touches[0];
    if (touch) updateHoverFromClientX(touch.clientX, e.currentTarget);
  };

  const toggleSeries = (id: string) => {
    setHidden((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const canPlot = hasData && count > 0;
  const allHiddenByUser = series.length > 0 && visibleSeries.length === 0;
  const latestIdx = useMemo(() => {
    if (!canPlot) return null;
    for (let i = count - 1; i >= 0; i--) {
      if (visibleSeries.some((s) => typeof s.values[i] === "number" && Number.isFinite(s.values[i]))) {
        return i;
      }
    }
    return null;
  }, [canPlot, count, visibleSeries]);
  const readoutIdx = safeHoverIdx ?? latestIdx;

  return (
    <div ref={hostRef} className="w-full">
      {/* 静态图例切换栏（悬停永不改变按钮内容或宽度，杜绝折行顶歪） */}
      {!hideLegend && series.length > 0 && (
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
          {series.map((s) => {
            const active = !hidden[s.id];
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleSeries(s.id)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium transition-opacity cursor-pointer ${
                  active
                    ? "border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/70 opacity-100"
                    : "border-zinc-200 dark:border-zinc-800 opacity-40"
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: s.color }}
                  aria-hidden="true"
                />
                <span className="text-zinc-700 dark:text-zinc-300">{s.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 固定单行高度实时读数条（idle 显示最新点，hover 切为指向时刻；严格同高 20px，0.0px 布局抖动） */}
      <div className="mb-1.5 flex h-5 items-center justify-between gap-3 overflow-hidden whitespace-nowrap text-[11px] leading-5">
        {canPlot && safeHoverIdx !== null ? (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden whitespace-nowrap">
              {visibleSeries.map((s) => {
                const v = s.values[safeHoverIdx] ?? null;
                return (
                  <span key={s.id} className="inline-flex shrink-0 items-center gap-1">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: s.color }}
                      aria-hidden="true"
                    />
                    <span className="max-w-[6.5rem] sm:max-w-[12rem] truncate text-zinc-500 dark:text-zinc-400">
                      {s.label}
                    </span>
                    <span className="font-mono font-medium tabular-nums text-zinc-950 dark:text-zinc-50">
                      {formatValue(v)}
                    </span>
                  </span>
                );
              })}
            </div>
            {labels[safeHoverIdx] && (
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                {labels[safeHoverIdx]}
              </span>
            )}
          </>
        ) : canPlot && error ? (
          <>
            <span className="truncate text-rose-600 dark:text-rose-400">更新失败：{error}</span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="shrink-0 font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-50 underline underline-offset-2 cursor-pointer"
              >
                重试
              </button>
            )}
          </>
        ) : canPlot && loading ? (
          <span className="truncate text-zinc-400 dark:text-zinc-500">正在更新数据…</span>
        ) : canPlot && readoutIdx !== null ? (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden whitespace-nowrap">
              {visibleSeries.map((s) => {
                const v = s.values[readoutIdx] ?? null;
                return (
                  <span key={s.id} className="inline-flex shrink-0 items-center gap-1">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: s.color }}
                      aria-hidden="true"
                    />
                    <span className="max-w-[6.5rem] sm:max-w-[12rem] truncate text-zinc-500 dark:text-zinc-400">
                      {s.label}
                    </span>
                    <span className="font-mono font-medium tabular-nums text-zinc-700 dark:text-zinc-300">
                      {formatValue(v)}
                    </span>
                  </span>
                );
              })}
            </div>
            {labels[readoutIdx] && (
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                {labels[readoutIdx]}
              </span>
            )}
          </>
        ) : (
          <span className="invisible" aria-hidden="true">
            -
          </span>
        )}
      </div>

      {!canPlot && error ? (
        <div
          className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 px-4 text-center text-xs"
          style={{ height }}
        >
          <span className="text-rose-600 dark:text-rose-400">数据加载失败：{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              重新加载
            </button>
          )}
        </div>
      ) : !canPlot && loading ? (
        <div
          className="flex items-center justify-center rounded-lg border border-dashed border-zinc-200/80 dark:border-zinc-800 text-xs text-zinc-400 dark:text-zinc-500"
          style={{ height }}
        >
          正在加载采样数据…
        </div>
      ) : !canPlot ? (
        <div
          className="flex items-center justify-center rounded-lg border border-dashed border-zinc-200 dark:border-zinc-800 px-4 text-center text-xs text-zinc-400 dark:text-zinc-500"
          style={{ height }}
        >
          {allHiddenByUser ? "已隐藏全部系列，点击上方图例重新显示" : emptyText}
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${viewW} ${height}`}
          className={`w-full select-none overflow-visible touch-pan-y transition-opacity ${
            loading ? "opacity-65" : "opacity-100"
          }`}
          style={{ height }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          onTouchStart={handleTouch}
          onTouchMove={handleTouch}
          onTouchEnd={() => setHoverIdx(null)}
          onTouchCancel={() => setHoverIdx(null)}
          role="img"
          aria-label="趋势图表"
        >
          {/* 水平网格与 Y 轴刻度 */}
          {yTicks.map((tick, idx) => {
            const y = yAt(tick);
            return (
              <g key={idx}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={viewW - PAD_R}
                  y2={y}
                  className="stroke-zinc-200/80 dark:stroke-zinc-800"
                  strokeDasharray={idx === 2 ? undefined : "3 3"}
                  strokeWidth={1}
                />
                <text
                  x={PAD_L - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-zinc-400 dark:fill-zinc-500 text-[10px] font-mono"
                >
                  {formatValue(tick)}
                </text>
              </g>
            );
          })}

          {/* 曲线或柱状数据 */}
          {mode === "bar"
            ? (() => {
                const groupW = plotW / Math.max(1, count);
                const innerW = Math.max(2, (groupW * 0.76) / Math.max(1, visibleSeries.length));
                return visibleSeries.map((s, si) => (
                  <g key={s.id}>
                    {s.values.map((v, idx) => {
                      if (v === null || !Number.isFinite(v)) return null;
                      const x =
                        PAD_L +
                        idx * groupW +
                        groupW * 0.12 +
                        si * innerW;
                      const y = yAt(v);
                      const h = Math.max(1, PAD_T + plotH - y);
                      const active = safeHoverIdx === idx;
                      return (
                        <rect
                          key={idx}
                          x={x}
                          y={y}
                          width={Math.max(1.5, innerW - 1)}
                          height={h}
                          rx={1.5}
                          fill={s.color}
                          fillOpacity={active ? 1 : 0.78}
                        />
                      );
                    })}
                  </g>
                ));
              })()
            : visibleSeries.map((s) => {
                const segs: string[] = [];
                let pen = false;
                for (let i = 0; i < count; i++) {
                  const v = s.values[i];
                  if (v === null || !Number.isFinite(v)) {
                    if (!connectNulls) pen = false;
                    continue;
                  }
                  const x = xAt(i).toFixed(1);
                  const y = yAt(v).toFixed(1);
                  segs.push(`${pen ? "L" : "M"}${x},${y}`);
                  pen = true;
                }
                const d = segs.join(" ");
                return (
                  <g key={s.id}>
                    {d && (
                      <path
                        d={d}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={s.dashed ? 1.25 : 1.8}
                        strokeDasharray={s.dashed ? "4 3" : undefined}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {safeHoverIdx !== null &&
                      typeof s.values[safeHoverIdx] === "number" &&
                      Number.isFinite(s.values[safeHoverIdx]) && (
                        <circle
                          cx={xAt(safeHoverIdx)}
                          cy={yAt(s.values[safeHoverIdx] as number)}
                          r={3.5}
                          fill={s.color}
                          className="stroke-white dark:stroke-zinc-950"
                          strokeWidth={1.5}
                        />
                      )}
                  </g>
                );
              })}

          {/* 悬浮十字准线 */}
          {safeHoverIdx !== null && (
            <line
              x1={xAt(safeHoverIdx)}
              y1={PAD_T}
              x2={xAt(safeHoverIdx)}
              y2={PAD_T + plotH}
              className="stroke-zinc-400/70 dark:stroke-zinc-500/70"
              strokeWidth={1}
              strokeDasharray="2 2"
            />
          )}

          {/* X 轴起止与中点时间 */}
          {xTickIndices.map((idx, i) => (
            <text
              key={idx}
              x={xAt(idx)}
              y={height - 5}
              textAnchor={i === 0 ? "start" : i === xTickIndices.length - 1 ? "end" : "middle"}
              className="fill-zinc-400 dark:fill-zinc-500 text-[10px] font-mono"
            >
              {labels[idx] || ""}
            </text>
          ))}
        </svg>
      )}
    </div>
  );
}
