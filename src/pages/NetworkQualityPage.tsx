import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type {
  NetworkQualityQuery,
  NetworkQualityRange,
  NetworkReadMode
} from "../dstatus-theme";
import {
  getSdk,
  NumCell,
  RegionIcon,
  ResourceBanner,
  signalLatencyClass,
  signalLatencyTier,
  signalLossClass,
  signalLossTier,
  signalTierColor,
  useConfig,
  useOptionalResource,
  useResource,
  useStore
} from "../sdk";
import {
  NQ_RANGES,
  NqCompareModal,
  NqHealthBar,
  NqNodeDrawer,
  NqTargetModal
} from "../components/NqDialogs";

/**
 * 网络质量看板（商业级零顶歪架构）：
 * - 极简开放式顶栏（不堆砌冗余全网大柱条或无用播放键；历史回看直接内化在每行 24 段走势条，悬停全表联动、点击锁定）
 * - 单行无框控制条（对比按钮常驻定宽零顶歪；`/` 快捷键直达搜索）
 * - 主矩阵表：延迟/丢包数值与多线路微点统一首页五档 signal 分档（延迟 ≤60/100/160/200、丢包 ≤1/3/6/9），无响应玫红一眼跳出；锁死双行等高；手机端自动切无截断卡片
 * - 多节点对比 / 单线路排名 / 节点抽屉全部走浮层或侧滑抽屉，绝不把主表向下顶砸
 */
export function NetworkQualityPage() {
  const ds = getSdk();
  const fm = ds.format;
  const cfg = useConfig();
  const route = useStore(ds.router.route);
  const rangesVal = useStore(ds.networkQuality.ranges);
  const pref = useStore(ds.preferences.networkQuality);

  const [range, setRange] = useState<NetworkQualityRange>(() =>
    rangesVal.available.includes("24h") ? "24h" : (rangesVal.available[0] ?? "24h")
  );
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "online" | "offline">(
    cfg.networkQuality.defaultNodeScope === "online" ? "online" : "all"
  );
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [targetGroup, setTargetGroup] = useState("");
  const [sortBy, setSortBy] = useState<NonNullable<NetworkQualityQuery["sort"]>["by"]>("score");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [colSort, setColSort] = useState<{ colId: string; dir: "asc" | "desc" } | null>(null);
  const [peakMode, setPeakMode] = useState(false);
  const [slotIndex, setSlotIndex] = useState<number | null>(null);
  const [slotEndAt, setSlotEndAt] = useState<number | null>(null);
  const [hoveredSlot, setHoveredSlot] = useState<number | null>(null);

  const [drawerSid, setDrawerSid] = useState<string | null>(route.params.sid ?? null);
  const [compareSids, setCompareSids] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [focusTargetId, setFocusTargetId] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const lastRouteSidRef = useRef<string | undefined>(route.params.sid);
  const widenedSidRef = useRef<string | null>(null);

  // `/` 快捷键直达搜索
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  // 响应路由 `?sid=` 变更
  useEffect(() => {
    if (route.params.sid && route.params.sid !== lastRouteSidRef.current) {
      lastRouteSidRef.current = route.params.sid;
      setDrawerSid(route.params.sid);
    }
  }, [route.params.sid]);

  const mode: NetworkReadMode = useMemo(() => {
    if (slotIndex !== null && slotEndAt !== null) {
      return { kind: "slot", index: slotIndex, endAt: slotEndAt };
    }
    if (peakMode) return { kind: "peak" };
    return { kind: "all" };
  }, [slotIndex, slotEndAt, peakMode]);

  const queryObj: NetworkQualityQuery = useMemo(
    () => ({
      search: search.trim() || undefined,
      status,
      issuesOnly,
      targetGroup: targetGroup || undefined,
      groupBy: pref.groupBy,
      sort: { by: sortBy, dir: sortDir },
      mode
    }),
    [search, status, issuesOnly, targetGroup, pref.groupBy, sortBy, sortDir, mode]
  );

  // 与 query() 共享同一底层 board 源（零额外请求），用于识别真实空看板与离线深链节点
  const rawBoardStore = useMemo(
    () => ds.networkQuality.board(range),
    [ds, range]
  );
  const rawBoardRes = useResource(rawBoardStore);

  const boardStore = useMemo(
    () => ds.networkQuality.query(range, queryObj),
    [ds, range, queryObj]
  );
  const boardRes = useResource(boardStore);

  // 支持 `?sid=` 深链直达离线节点：当默认范围为 online 且目标节点被过滤时自动放宽一次至 all
  useEffect(() => {
    const deepSid = route.params.sid;
    if (!deepSid || !boardRes.data) return;
    if (status !== "all" && widenedSidRef.current !== deepSid) {
      const inFiltered = boardRes.data.nodes.some((n) => n.sid === deepSid);
      if (!inFiltered) {
        const existsInRaw = rawBoardRes.data?.nodes.some((n) => n.sid === deepSid);
        if (existsInRaw !== false) {
          widenedSidRef.current = deepSid;
          setStatus("all");
        }
      }
    }
  }, [route.params.sid, boardRes.data, rawBoardRes.data, status]);

  const compareStore = useMemo(
    () =>
      compareOpen && compareSids.length >= 2 && boardRes.data
        ? ds.networkQuality.compare(compareSids, range, boardRes.data.endAt)
        : null,
    [ds, compareOpen, compareSids, range, boardRes.data?.endAt]
  );
  const compareRes = useOptionalResource(compareStore);

  const targetStore = useMemo(
    () =>
      focusTargetId && boardRes.data
        ? ds.networkQuality.target(focusTargetId, range, boardRes.data.endAt)
        : null,
    [ds, focusTargetId, range, boardRes.data?.endAt]
  );
  const targetRes = useOptionalResource(targetStore);

  // 列头排序（点击某运营商或某线路列按该列综合表现重排，再点切方向）
  const displayedNodes = useMemo(() => {
    const list = boardRes.data?.nodes ?? [];
    if (!colSort || !boardRes.data) return list;
    const readingsMap = boardRes.data.columnReadings;
    return [...list].sort((a, b) => {
      const ra = readingsMap[a.sid]?.[colSort.colId];
      const rb = readingsMap[b.sid]?.[colSort.colId];
      const score = (r: typeof ra) => {
        if (!r || r.state === "no-data") return 1e9;
        if (r.state === "unresponsive") return 5e8;
        return (r.lossPct ?? 0) * 1000 + (r.latencyMs ?? 9999);
      };
      const diff = score(ra) - score(rb);
      return colSort.dir === "asc" ? diff : -diff;
    });
  }, [boardRes.data, colSort]);

  const boardNodesBySid = useMemo(() => {
    const map = new Map((rawBoardRes.data?.nodes ?? []).map((n) => [n.sid, n]));
    for (const n of boardRes.data?.nodes ?? []) {
      map.set(n.sid, n);
    }
    return map;
  }, [rawBoardRes.data?.nodes, boardRes.data?.nodes]);

  if (boardRes.availability !== "ok" && !boardRes.data) {
    const fallbackRange = rangesVal.available.includes("24h")
      ? "24h"
      : (rangesVal.available[0] ?? null);
    const canRecoverRange = !peakMode && slotIndex === null && fallbackRange !== null && range !== fallbackRange;
    const recovery = peakMode
      ? {
          detail: "当前时间范围或历史样本暂不支持晚高峰切分。",
          actionLabel: "关闭晚高峰",
          onRetry: () => setPeakMode(false)
        }
      : slotIndex !== null
        ? {
            detail: "所选回看时段暂不可用。",
            actionLabel: "回到全时段",
            onRetry: () => {
              setSlotIndex(null);
              setSlotEndAt(null);
            }
          }
        : canRecoverRange && fallbackRange
          ? {
              detail: "所选时间范围超出当前可用权限。",
              actionLabel: `切换至${fm.networkRange(fallbackRange).text}`,
              onRetry: () => setRange(fallbackRange)
            }
          : {
              detail: "当前站点未开启网络质量看板或当前身份无权访问。",
              actionLabel: undefined,
              onRetry: undefined
            };
    return (
      <ResourceBanner
        title={fm.availability(boardRes.availability, boardRes.error?.code).text}
        detail={recovery.detail}
        actionLabel={recovery.actionLabel}
        onRetry={recovery.onRetry}
      />
    );
  }
  if (boardRes.error && !boardRes.data) {
    return (
      <ResourceBanner
        title="网络质量看板加载失败"
        detail={fm.error(boardRes.error).text}
        onRetry={() => void boardRes.refresh()}
      />
    );
  }
  if (!boardRes.data) {
    if (boardRes.phase === "ready") {
      return (
        <ResourceBanner
          title="暂无网络质量监测数据"
          detail="当前站点尚未配置网络质量监测节点或线路。"
          onRetry={() => void boardRes.refresh()}
        />
      );
    }
    return (
      <div className="min-h-[62vh] flex items-center justify-center text-xs text-zinc-400 ds-delayed-loading">
        正在加载网络质量看板…
      </div>
    );
  }

  const board = boardRes.data;
  const unfilteredTotal = rawBoardRes.data?.nodes.length ?? board.summary.total;
  const hasActiveFilters = Boolean(
    search.trim() ||
      issuesOnly ||
      Boolean(targetGroup) ||
      (status !== "all" && unfilteredTotal > 0)
  );
  const targetGroups = Array.from(
    new Set(board.targets.map((t) => t.group).filter((g): g is string => Boolean(g)))
  );
  const drawerIdx = drawerSid ? displayedNodes.findIndex((n) => n.sid === drawerSid) : -1;
  const drawerNode = drawerIdx >= 0 ? displayedNodes[drawerIdx] : drawerSid ? boardNodesBySid.get(drawerSid) ?? null : null;
  const focusTargetMeta = focusTargetId
    ? (board.targets.find((t) => t.id === focusTargetId) ??
      rawBoardRes.data?.targets.find((t) => t.id === focusTargetId) ??
      null)
    : null;

  const handleOpenRowKeyDown = (e: ReactKeyboardEvent, sid: string) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setDrawerSid(sid);
    }
  };

  const toggleCompareSid = (sid: string) => {
    setCompareSids((prev) =>
      prev.includes(sid)
        ? prev.filter((x) => x !== sid)
        : prev.length < 6
          ? [...prev, sid]
          : prev
    );
  };

  const enterSlot = (idx: number) => {
    if (slotIndex === idx) {
      exitSlot();
      return;
    }
    setPeakMode(false);
    setSlotEndAt(board.endAt);
    setSlotIndex(idx);
  };

  const exitSlot = () => {
    setSlotIndex(null);
    setSlotEndAt(null);
  };

  const changeRange = (r: NetworkQualityRange) => {
    exitSlot();
    if (r === "30d") setPeakMode(false);
    setRange(r);
  };

  const togglePeak = () => {
    exitSlot();
    setPeakMode((x) => !x);
  };

  const activeSlot = hoveredSlot ?? slotIndex;
  const refBuckets = board.fleetTrend.length > 0 ? board.fleetTrend : (board.nodes[0]?.health ?? []);
  const activeSeg = activeSlot !== null ? refBuckets[activeSlot] ?? null : null;
  const peakHours = board.peak.hours;
  const modeLabel =
    slotIndex !== null && board.fleetTrend[slotIndex]
      ? `回看 ${fm.dateTimeRange(board.fleetTrend[slotIndex].startAt, board.fleetTrend[slotIndex].endAt).text}`
      : peakMode
        ? `${fm.networkRange(range).text} · 晚高峰 (${peakHours[0]}–${peakHours[1]}h)`
        : `${fm.networkRange(range).text}全时段`;

  const toggleColumnSort = (colId: string) => {
    setColSort((prev) => {
      if (prev && prev.colId === colId) {
        return prev.dir === "asc" ? { colId, dir: "desc" } : null;
      }
      return { colId, dir: "asc" };
    });
  };

  const headerSummary = rawBoardRes.data?.summary ?? board.summary;

  return (
    <div className="space-y-4">
      {/* 极简开放式单行顶栏：标题摘要 + 时间窗；平时零冗余大横幅，点击行内任意走势格即原地切换回看 */}
      <section className="ds-nq-head flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 dark:border-zinc-800/80 pb-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            网络质量
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            <span>
              <strong className="font-medium text-zinc-900 dark:text-zinc-100">
                {headerSummary.online}
              </strong>
              /{headerSummary.total} 在线
            </span>
            <span className="text-zinc-300 dark:text-zinc-700">·</span>
            <span>{headerSummary.lineCount} 条线路</span>
            <span className="text-zinc-300 dark:text-zinc-700">·</span>
            {headerSummary.issueLineCount > 0 ? (
              <button
                type="button"
                onClick={() => setIssuesOnly((x) => !x)}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  issuesOnly
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "border-transparent bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                <span>{headerSummary.issueLineCount} 条问题</span>
              </button>
            ) : headerSummary.lineCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span>无丢包</span>
              </span>
            ) : null}
            {/* 桌面端固定尾槽：平时静音显示截至时间；悬停或点选行内走势格时原地切换为回看时刻与退出键，绝不折行顶歪页面 */}
            <span className="hidden lg:inline-flex items-center gap-1.5 whitespace-nowrap text-zinc-400">
              <span>·</span>
              {activeSeg ? (
                <>
                  <span
                    className="font-mono text-zinc-700 dark:text-zinc-200"
                    title={fm.dateTimeRange(activeSeg.startAt, activeSeg.endAt).text}
                  >
                    {slotIndex !== null ? "回看 " : ""}
                    {range === "24h"
                      ? `${fm.dateTime(activeSeg.startAt, "time").text}–${fm.dateTime(activeSeg.endAt, "time").text}`
                      : fm.dateTimeRange(activeSeg.startAt, activeSeg.endAt).text}
                  </span>
                  {slotIndex !== null && (
                    <button
                      type="button"
                      onClick={exitSlot}
                      className="rounded border border-zinc-200 dark:border-zinc-700 px-1.5 py-0 text-[10px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      回到现在
                    </button>
                  )}
                </>
              ) : board.dataAsOf ? (
                <span>截至 {fm.dateTime(board.dataAsOf, "time").text}</span>
              ) : null}
            </span>
          </div>
        </div>

        {/* 右侧固定高度时间窗与晚高峰（零字重跳动） */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex h-8 items-center rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-0.5 text-xs">
            {NQ_RANGES.map((r) => {
              const denied = rangesVal.denied.find((d) => d.range === r);
              return (
                <button
                  key={r}
                  type="button"
                  disabled={Boolean(denied)}
                  title={denied ? fm.availability(denied.availability, denied.reason).text : undefined}
                  onClick={() => changeRange(r)}
                  className={`h-full rounded-md px-2.5 font-medium transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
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
            disabled={!board.peak.supported}
            title={
              board.peak.supported
                ? `仅统计北京时间 ${peakHours[0]}:00–${peakHours[1]}:00 晚高峰`
                : "当前时间范围粒度不支持晚高峰切分"
            }
            onClick={togglePeak}
            className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              peakMode
                ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                : "border-zinc-200/90 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700"
            }`}
          >
            晚高峰
          </button>
        </div>
      </section>

      {/* 移动端紧凑回看提示条（置于顶栏底线下方，避免在手机端摘要行内折行顶歪） */}
      {slotIndex !== null && activeSeg && (
        <div className="flex md:hidden items-center justify-between gap-2 rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60 px-3 py-1.5 text-xs">
          <span className="truncate font-mono text-zinc-700 dark:text-zinc-200">
            回看 {fm.dateTimeRange(activeSeg.startAt, activeSeg.endAt).text}
          </span>
          <button
            type="button"
            onClick={exitSlot}
            className="shrink-0 rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            回到现在
          </button>
        </div>
      )}

      {boardRes.error && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2 text-xs text-amber-800 dark:text-amber-300"
        >
          <span>
            看板刷新失败（{fm.error(boardRes.error).text}），当前展示最近一次成功结果。
          </span>
          <button
            type="button"
            disabled={boardRes.phase === "loading"}
            onClick={() => void boardRes.refresh()}
            className="shrink-0 rounded-md border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-medium hover:bg-amber-500/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            {boardRes.phase === "loading" ? "刷新中…" : "立即刷新"}
          </button>
        </div>
      )}

      {/* 无框单行控制栏（对比按钮常驻定宽零顶歪，次级开关轻量化） */}
      <section aria-label="看板筛选与视图" className="ds-nq-toolbar flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索节点或分组…"
              className="h-8 w-40 sm:w-52 lg:w-60 rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-transparent px-2.5 pr-7 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
            />
            {!search && (
              <kbd className="pointer-events-none hidden sm:inline-flex absolute right-2 top-1/2 -translate-y-1/2 h-4 min-w-4 items-center justify-center rounded border border-zinc-200 dark:border-zinc-800 px-1 font-mono text-[10px] text-zinc-400">
                /
              </kbd>
            )}
          </div>

          <select
            aria-label="节点在线范围"
            value={status}
            onChange={(e) => setStatus(e.target.value as "all" | "online" | "offline")}
            className="h-8 rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-transparent px-2 text-xs text-zinc-700 dark:text-zinc-300 outline-none cursor-pointer"
          >
            <option value="all" className="bg-white dark:bg-zinc-900">全部节点</option>
            <option value="online" className="bg-white dark:bg-zinc-900">仅在线</option>
            <option value="offline" className="bg-white dark:bg-zinc-900">仅离线</option>
          </select>

          {targetGroups.length > 1 && (
            <select
              aria-label="线路分组"
              value={targetGroup}
              onChange={(e) => setTargetGroup(e.target.value)}
              className="h-8 rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-transparent px-2 text-xs text-zinc-700 dark:text-zinc-300 outline-none cursor-pointer"
            >
              <option value="" className="bg-white dark:bg-zinc-900">全部线路分组</option>
              {targetGroups.map((g) => (
                <option key={g} value={g} className="bg-white dark:bg-zinc-900">
                  {g}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setIssuesOnly((x) => !x)}
            className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
              issuesOnly
                ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                : "border-zinc-200/90 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700"
            }`}
          >
            只看问题
          </button>

          <div className="inline-flex h-8 items-center rounded-lg border border-zinc-200/90 dark:border-zinc-800 text-xs">
            <select
              aria-label="排序依据"
              value={sortBy}
              onChange={(e) => {
                setColSort(null);
                setSortBy(e.target.value as NonNullable<NetworkQualityQuery["sort"]>["by"]);
              }}
              className="h-full bg-transparent pl-2 pr-1 text-xs text-zinc-700 dark:text-zinc-300 outline-none cursor-pointer"
            >
              <option value="score" className="bg-white dark:bg-zinc-900">综合质量</option>
              <option value="latency" className="bg-white dark:bg-zinc-900">平均延迟</option>
              <option value="loss" className="bg-white dark:bg-zinc-900">丢包率</option>
              <option value="jitter" className="bg-white dark:bg-zinc-900">抖动</option>
              <option value="lastIssue" className="bg-white dark:bg-zinc-900">最近异常</option>
              <option value="name" className="bg-white dark:bg-zinc-900">节点名称</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setColSort(null);
                setSortDir((d) => (d === "asc" ? "desc" : "asc"));
              }}
              aria-label="切换排序方向"
              className="h-full border-l border-zinc-200/80 dark:border-zinc-800 px-2 text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
            >
              {sortDir === "asc" ? "↑" : "↓"}
            </button>
          </div>
        </div>

        {/* 右侧：常驻定宽对比按钮 + 按运营商/按线路 + 表格/卡片 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={compareSids.length < 2}
            title={
              compareSids.length < 2
                ? "在左侧勾选 2–6 台节点进行多节点横向对比"
                : "打开多节点横向对比视图"
            }
            onClick={() => setCompareOpen(true)}
            className={`h-8 w-[88px] rounded-lg border text-xs font-medium tabular-nums transition-colors ${
              compareSids.length >= 2
                ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 cursor-pointer"
                : "border-zinc-200/90 dark:border-zinc-800 text-zinc-400 dark:text-zinc-500 cursor-not-allowed"
            }`}
          >
            对比 ({compareSids.length}/6)
          </button>

          <div className="inline-flex h-8 items-center rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setColSort(null);
                ds.preferences.networkQuality.set({ ...pref, groupBy: "isp" });
              }}
              className={`h-full rounded-md px-2 font-medium transition-colors cursor-pointer ${
                pref.groupBy === "isp"
                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              按运营商
            </button>
            <button
              type="button"
              onClick={() => {
                setColSort(null);
                ds.preferences.networkQuality.set({ ...pref, groupBy: "target" });
              }}
              className={`h-full rounded-md px-2 font-medium transition-colors cursor-pointer ${
                pref.groupBy === "target"
                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              按线路
            </button>
          </div>

          <div className="hidden sm:inline-flex h-8 items-center rounded-lg border border-zinc-200/90 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-0.5">
            <button
              type="button"
              onClick={() => ds.preferences.networkQuality.set({ ...pref, view: "table" })}
              title="矩阵表格"
              aria-label="矩阵表格"
              className={`inline-flex h-full w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                pref.view === "table"
                  ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                  : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              }`}
            >
              <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => ds.preferences.networkQuality.set({ ...pref, view: "cards" })}
              title="卡片视图"
              aria-label="卡片视图"
              className={`inline-flex h-full w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
                pref.view === "cards"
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
          </div>
        </div>
      </section>

      {/* 主看板：窄屏（<640px）自动渲染无截断卡片视图；桌面端支持矩阵表格与卡片自由切换 */}
      {displayedNodes.length === 0 ? (
        hasActiveFilters ? (
          <ResourceBanner
            title="没有符合筛选条件的节点"
            actionLabel="重置条件"
            onRetry={() => {
              setSearch("");
              setStatus("all");
              setIssuesOnly(false);
              setTargetGroup("");
              setColSort(null);
            }}
          />
        ) : (
          <ResourceBanner title="暂无网络质量监测节点" />
        )
      ) : (
        <>
          <div className={`${pref.view === "cards" ? "grid" : "grid sm:hidden"} grid-cols-[repeat(auto-fill,minmax(min(100%,380px),1fr))] gap-3`}>
            {displayedNodes.map((node) => {
              const cols = board.columnReadings[node.sid] ?? {};
              const checked = compareSids.includes(node.sid);
              return (
                <article
                  key={node.sid}
                  tabIndex={0}
                  onClick={() => setDrawerSid(node.sid)}
                  onKeyDown={(e) => handleOpenRowKeyDown(e, node.sid)}
                  className="ds-surface rounded-xl border p-4 space-y-3 transition-colors hover:border-zinc-300 dark:hover:border-zinc-700 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 dark:focus-visible:ring-zinc-600"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <RegionIcon region={node.region} size="sm" />
                      <span className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                        {node.name}
                      </span>
                      {!node.online && (
                        <span className="shrink-0 text-[10px] font-medium text-rose-600 dark:text-rose-400">
                          离线
                        </span>
                      )}
                    </div>
                    {/* 固定宽度按钮（对比 / 已选），点击绝不变宽顶歪 */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompareSid(node.sid);
                      }}
                      className={`h-6 w-[52px] shrink-0 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                        checked
                          ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950"
                          : "border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:border-zinc-300 dark:hover:border-zinc-700"
                      }`}
                    >
                      {checked ? "已选" : "对比"}
                    </button>
                  </div>

                  {/* 同步 24 段健康条 */}
                  <NqHealthBar
                    buckets={node.health}
                    activeSlot={activeSlot}
                    peakMode={peakMode}
                    peakHours={peakHours}
                    heightClass="h-3"
                    onHoverSlot={setHoveredSlot}
                    onSelectSlot={enterSlot}
                  />

                  {/* 去盒化细线网格列读数 */}
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-zinc-100 dark:border-zinc-800/75 pt-2.5 sm:grid-cols-4 text-xs">
                    {board.columns.map((col) => {
                      const r = cols[col.id];
                      const isUnresp = r?.state === "unresponsive";
                      return (
                        <div key={col.id} className="min-w-0">
                          <span className="block truncate text-[10px] text-zinc-400">{col.name}</span>
                          <div className="mt-0.5 flex items-baseline gap-1 font-mono">
                            <span
                              className={`font-medium ${
                                isUnresp
                                  ? "text-rose-600 dark:text-rose-400"
                                  : signalLatencyClass(r?.latencyMs)
                              }`}
                            >
                              {isUnresp ? "无响应" : fm.latency(r?.latencyMs).text}
                            </span>
                            {r && !isUnresp && r.lossPct !== null && r.lossPct > 0 && (
                              <span className={`text-[10px] ${signalLossClass(r.lossPct)}`}>
                                {fm.loss(r.lossPct).text}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>

          {pref.view !== "cards" && (
            <div className="hidden sm:block ds-surface overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200/80 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <th className="py-2.5 pl-4 pr-2 font-medium w-[210px] xl:w-[250px] 2xl:w-[280px]">节点</th>
                    <th className="px-2 py-2.5 font-medium w-[156px] xl:w-[192px] 2xl:w-[224px]">24 段走势</th>
                    {board.columns.map((col) => {
                      const singleTarget = col.targetIds.length === 1 ? col.targetIds[0] : null;
                      const isSorted = colSort?.colId === col.id;
                      return (
                        <th key={col.id} className="px-2 py-2.5 font-medium">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => toggleColumnSort(col.id)}
                              title={`按「${col.name}」排序`}
                              className="inline-flex items-center gap-0.5 hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer"
                            >
                              <span>{col.name}</span>
                              <span className="inline-block w-2 text-center text-[10px] opacity-75">
                                {isSorted ? (colSort.dir === "asc" ? "↑" : "↓") : ""}
                              </span>
                            </button>
                            {singleTarget && (
                              <button
                                type="button"
                                onClick={() => setFocusTargetId(singleTarget)}
                                title={`查看「${col.name}」跨节点排名与叠加曲线`}
                                aria-label={`查看 ${col.name} 跨节点排名`}
                                className="rounded px-1 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer"
                              >
                                ↗
                              </button>
                            )}
                          </div>
                        </th>
                      );
                    })}
                    <th className="py-2.5 pl-1 pr-3 text-right font-medium w-8" aria-label="展开详情" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/75">
                  {displayedNodes.map((node) => {
                    const cols = board.columnReadings[node.sid] ?? {};
                    const checked = compareSids.includes(node.sid);
                    const isActiveRow = drawerSid === node.sid;
                    return (
                      <tr
                        key={node.sid}
                        tabIndex={0}
                        onClick={() => setDrawerSid(node.sid)}
                        onKeyDown={(e) => handleOpenRowKeyDown(e, node.sid)}
                        className={`group cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-400 dark:focus-visible:ring-zinc-600 ${
                          isActiveRow
                            ? "bg-zinc-100/80 dark:bg-zinc-800/60"
                            : "hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50"
                        } ${!node.online ? "opacity-75" : ""}`}
                      >
                        <td className="py-2.5 pl-4 pr-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() => toggleCompareSid(node.sid)}
                              aria-label={`选择 ${node.name} 参与对比`}
                              className="accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                            />
                            <RegionIcon region={node.region} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-medium text-zinc-950 dark:text-zinc-50">
                                  {node.name}
                                </span>
                                {!node.online && (
                                  <span className="shrink-0 text-[10px] text-rose-500">离线</span>
                                )}
                              </div>
                              <span className="block truncate text-[10px] text-zinc-400">
                                {node.groups.map((g) => g.name).join(" / ") || "默认分组"}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 同步 24 段健康条（悬停全表联动标亮同一时段，点击原地锁定回看） */}
                        <td className="px-2 py-2.5">
                          <div className="w-36 xl:w-44 2xl:w-52">
                            <NqHealthBar
                              buckets={node.health}
                              activeSlot={activeSlot}
                              peakMode={peakMode}
                              peakHours={peakHours}
                              heightClass="h-3.5"
                              onHoverSlot={setHoveredSlot}
                              onSelectSlot={enterSlot}
                            />
                          </div>
                        </td>

                        {/* 动态列：固定双行等高（无丢包时用透明占位锁高；多成员 ISP 列附微型质量状态点） */}
                        {board.columns.map((col) => {
                          const r = cols[col.id];
                          const isUnresp = r?.state === "unresponsive";
                          const hasLoss = Boolean(r && !isUnresp && r.lossPct !== null && r.lossPct >= 0.1);
                          const multiMembers = col.targetIds.length > 1;
                          return (
                            <td key={col.id} className="px-2 py-2.5 font-mono">
                              <div className="leading-tight">
                                <div
                                  className={`font-medium ${
                                    isUnresp
                                      ? "text-rose-600 dark:text-rose-400"
                                      : signalLatencyClass(r?.latencyMs)
                                  }`}
                                >
                                  {isUnresp ? (
                                    "无响应"
                                  ) : r && r.latencyMs !== null ? (
                                    <NumCell value={fm.latency(r.latencyMs)} align="left" />
                                  ) : (
                                    <span className="text-zinc-400">—</span>
                                  )}
                                </div>
                                <div className="mt-0.5 flex h-3.5 items-center gap-1.5 text-[10px]">
                                  {multiMembers && !isUnresp && (
                                    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                                      {col.targetIds.slice(0, 5).map((tid) => {
                                        const mr = node.readings[tid];
                                        // 成员微点取延迟/丢包五档中较差的一档，与数值同口径
                                        const tier = Math.max(
                                          signalLatencyTier(mr?.latencyMs) ?? 0,
                                          signalLossTier(mr?.lossPct) ?? 0
                                        ) as 0 | 1 | 2 | 3 | 4 | 5;
                                        const dotColor =
                                          mr?.state === "unresponsive"
                                            ? null
                                            : signalTierColor(tier === 0 ? null : tier);
                                        return (
                                          <span
                                            key={tid}
                                            className={`h-1.5 w-1.5 rounded-full ${
                                              mr?.state === "unresponsive"
                                                ? "bg-rose-500"
                                                : dotColor
                                                  ? ""
                                                  : "bg-zinc-300 dark:bg-zinc-700"
                                            }`}
                                            style={
                                              dotColor
                                                ? { backgroundColor: dotColor }
                                                : undefined
                                            }
                                          />
                                        );
                                      })}
                                    </span>
                                  )}
                                  {hasLoss ? (
                                    <span className={signalLossClass(r?.lossPct)}>
                                      {fm.loss(r?.lossPct).text}
                                    </span>
                                  ) : (
                                    <span className="invisible" aria-hidden="true">
                                      0%
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                          );
                        })}

                        <td className="py-2.5 pl-1 pr-3 text-right">
                          <span
                            aria-hidden="true"
                            className="inline-block text-sm leading-none text-zinc-300 dark:text-zinc-700 group-hover:text-zinc-900 dark:group-hover:text-zinc-200 transition-colors"
                          >
                            ›
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* 多节点对比浮层弹窗（点击立即打开，内部呈现加载/失败/重试态，不砸主表） */}
      {compareOpen && (
        <NqCompareModal
          compareRes={compareRes}
          selectedCount={compareSids.length}
          range={range}
          modeLabel={modeLabel}
          onClearAndClose={() => {
            setCompareOpen(false);
            setCompareSids([]);
          }}
          onClose={() => setCompareOpen(false)}
        />
      )}

      {/* 单线路跨节点排名与叠加曲线弹层（点击 ↗ 立即打开，内部呈现加载/失败/重试态，不砸主表） */}
      {focusTargetId && (
        <NqTargetModal
          targetRes={targetRes}
          targetMeta={focusTargetMeta}
          boardNodesBySid={boardNodesBySid}
          range={range}
          modeLabel={modeLabel}
          activeSlot={activeSlot}
          peakMode={peakMode}
          peakHours={peakHours}
          onOpenNode={(sid) => setDrawerSid(sid)}
          onClose={() => setFocusTargetId(null)}
        />
      )}

      {/* 节点详情侧滑抽屉（支持 ↑/↓ 切节点、抽屉内切范围/晚高峰、ISP Solo 聚焦、完整 IP 与流媒体） */}
      {drawerNode && (
        <NqNodeDrawer
          node={drawerNode}
          position={{ index: drawerIdx, total: displayedNodes.length }}
          range={range}
          endAt={board.endAt}
          peakMode={peakMode}
          peakSupported={board.peak.supported}
          peakHours={peakHours}
          activeSlot={activeSlot}
          targets={board.targets}
          isCompared={compareSids.includes(drawerNode.sid)}
          onToggleCompare={() => toggleCompareSid(drawerNode.sid)}
          onRangeChange={changeRange}
          onTogglePeak={togglePeak}
          onStepNode={(delta) => {
            const next = displayedNodes[drawerIdx + delta];
            if (next) setDrawerSid(next.sid);
          }}
          onOpenTarget={(tid) => {
            setDrawerSid(null);
            setFocusTargetId(tid);
          }}
          onClose={() => setDrawerSid(null)}
        />
      )}
    </div>
  );
}
