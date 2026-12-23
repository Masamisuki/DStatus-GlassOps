import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { NodeTab } from "../dstatus-theme";
import { getSdk, RegionIcon, severityTone, useConfig, useResource, useStore } from "../sdk";

/**
 * 节点详情顶部快速切换器：
 * - 分享模式下自动隐藏，避免越界跳转
 * - 切换节点时保留当前所在详情页签（activeTab / route.params.tab）
 * - 支持 `[` / `]` 键盘快捷切换上一台 / 下一台节点
 * - 下拉支持按名称、地区、分组或标签即时搜索
 */
export function NodeSwitcher({
  currentSid,
  activeTab
}: {
  currentSid: string;
  activeTab?: NodeTab;
}) {
  const cfg = useConfig();
  if (cfg.viewer.access.kind === "share") return null;
  return <NodeSwitcherInner currentSid={currentSid} activeTab={activeTab} />;
}

function NodeSwitcherInner({
  currentSid,
  activeTab
}: {
  currentSid: string;
  activeTab?: NodeTab;
}) {
  const ds = getSdk();
  const route = useStore(ds.router.route);
  const nodesRes = useResource(ds.nodes);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const boxRef = useRef<HTMLDivElement | null>(null);

  const targetTab = activeTab ?? route.params.tab;
  const list = nodesRes.data?.list ?? [];
  const idx = list.findIndex((n) => n.sid === currentSid);
  const prevNode = idx > 0 ? list[idx - 1] : null;
  const nextNode = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    if (!kw) return list;
    return list.filter(
      (n) =>
        n.name.toLowerCase().includes(kw) ||
        (n.region.name || "").toLowerCase().includes(kw) ||
        (n.region.code || "").toLowerCase().includes(kw) ||
        n.groups.some((g) => g.name.toLowerCase().includes(kw)) ||
        n.tags.some((t) => t.name.toLowerCase().includes(kw))
    );
  }, [list, q]);

  const go = useCallback(
    (sid: string) => {
      setOpen(false);
      setQ("");
      ds.router.navigate(
        ds.router.href(
          "node",
          targetTab && targetTab !== "mtr-monitor" ? { sid, tab: targetTab } : { sid }
        )
      );
    },
    [ds, targetTab]
  );

  useEffect(() => {
    if (list.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "[" && prevNode) {
        e.preventDefault();
        go(prevNode.sid);
      } else if (e.key === "]" && nextNode) {
        e.preventDefault();
        go(nextNode.sid);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [list.length, prevNode, nextNode, go]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  if (list.length <= 1) return null;

  return (
    <div ref={boxRef} className="relative flex items-center gap-1">
      <button
        type="button"
        disabled={!prevNode}
        onClick={() => prevNode && go(prevNode.sid)}
        title={prevNode ? `上一台：${prevNode.name}（快捷键 [）` : "已是第一台"}
        aria-label="上一台节点"
        className="h-7 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer disabled:cursor-default"
      >
        ←
      </button>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        className="h-7 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2.5 text-xs font-medium tabular-nums text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
      >
        切换节点 ({idx >= 0 ? `${idx + 1}/${list.length}` : list.length})
      </button>
      <button
        type="button"
        disabled={!nextNode}
        onClick={() => nextNode && go(nextNode.sid)}
        title={nextNode ? `下一台：${nextNode.name}（快捷键 ]）` : "已是最后一台"}
        aria-label="下一台节点"
        className="h-7 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer disabled:cursor-default"
      >
        →
      </button>

      {open && (
        <div className="ds-popover absolute right-0 top-9 z-40 w-68 rounded-xl border p-2 shadow-2xl shadow-black/15 dark:shadow-black/60">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜索节点、地区、分组或标签…"
            autoFocus
            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-zinc-400"
          />
          <div role="listbox" className="mt-1.5 max-h-60 overflow-y-auto space-y-0.5">
            {filtered.map((n) => {
              const active = n.sid === currentSid;
              const tone = severityTone(n.online ? "ok" : "offline");
              return (
                <button
                  key={n.sid}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => go(n.sid)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50"
                      : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/70"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} />
                    <RegionIcon region={n.region} size="xs" />
                    <span className="truncate">{n.name}</span>
                  </span>
                  <span
                    className={`shrink-0 text-[10px] ${
                      n.online ? "text-zinc-400 dark:text-zinc-500" : "text-rose-500 dark:text-rose-400"
                    }`}
                  >
                    {n.online ? "在线" : "离线"}
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="py-4 text-center text-xs text-zinc-400">未找到匹配节点</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
