import { useEffect, useRef, useState } from "react";
import type { ColorPreference } from "../dstatus-theme";
import {
  getSdk,
  type LayoutWidthMode,
  useConfig,
  useLayoutWidth,
  useStore,
  useThemeSettings
} from "../sdk";

const COLOR_OPTIONS: Array<{ id: ColorPreference; label: string }> = [
  { id: "light", label: "浅色" },
  { id: "dark", label: "深色" },
  { id: "system", label: "跟随系统" }
];

const WIDTH_OPTIONS: Array<{ id: LayoutWidthMode; label: string }> = [
  { id: "focused", label: "紧凑" },
  { id: "adaptive", label: "默认" },
  { id: "full", label: "超宽" }
];

/**
 * 极简 3 态明暗与页面宽度切换器：
 * - 明暗仅同步官方 ds.colorMode，与官方默认主题配色/壁纸/毛玻璃完全解耦
 * - 页面宽度使用本主题私有 ds.storage，未覆盖时跟随站长 layoutWidth 配置
 */
export function AppearanceMenu() {
  const ds = getSdk();
  const cfg = useConfig();
  const settings = useThemeSettings();
  const color = useStore(ds.colorMode);
  const { effective: layoutWidth, setOverride: setLayoutWidth, resetOverride } = useLayoutWidth();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const isDark = color.mode === "dark";

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="切换显示模式"
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
      >
        {isDark ? (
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
            className="shrink-0 text-zinc-400"
          >
            <path d="M13.5 9.8A5.5 5.5 0 0 1 6.2 2.5a5.5 5.5 0 1 0 7.3 7.3Z" />
          </svg>
        ) : (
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
            className="shrink-0 text-zinc-500"
          >
            <circle cx="8" cy="8" r="3" />
            <path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.58 3.58l1.06 1.06M11.36 11.36l1.06 1.06M12.42 3.58l-1.06 1.06M4.64 11.36l-1.06 1.06" />
          </svg>
        )}
        <span className="inline-block w-7 text-center">{isDark ? "深色" : "浅色"}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="显示模式"
          className="ds-popover absolute right-0 top-10 z-50 w-60 rounded-xl border p-3 shadow-2xl shadow-black/15 dark:shadow-black/60"
        >
          <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">显示模式</p>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5">
            {COLOR_OPTIONS.map((opt) => {
              const active = color.preference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => ds.colorMode.set(opt.id)}
                  className={`rounded-md py-1 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "ds-seg-active"
                      : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="mt-3">
            <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">页面宽度</p>
            <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5">
              {WIDTH_OPTIONS.map((opt) => {
                const active = layoutWidth === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-ds-layout-toggle="1"
                    onClick={() =>
                      setLayoutWidth(opt.id === settings.layoutWidth ? "default" : opt.id)
                    }
                    className={`rounded-md py-1 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-xs"
                        : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-3 border-t border-zinc-100 dark:border-zinc-800 pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => {
                ds.colorMode.set(cfg.appearance.defaultMode);
                resetOverride();
              }}
              className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
            >
              恢复站点默认
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
