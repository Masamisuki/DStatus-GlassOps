import { useEffect, useRef } from "react";
import {
  getSdk,
  isSafeBackgroundUrl,
  ResourceBanner,
  useConfig,
  useLayoutWidth,
  useStore,
  useThemeSettings
} from "./sdk";
import { AppearanceMenu } from "./components/AppearanceMenu";
import { SdkIcon } from "./components/SdkIcon";
import { HomePage } from "./pages/HomePage";
import { NodePage } from "./pages/NodePage";
import { NetworkQualityPage } from "./pages/NetworkQualityPage";
import { ServiceStatusPage } from "./pages/ServiceStatusPage";

function normalizePathname(href: string): string | null {
  try {
    const parsed = new URL(href, window.location.origin);
    if (parsed.origin !== window.location.origin) return null;
    return parsed.pathname.replace(/\/+$/, "") || "/";
  } catch {
    return null;
  }
}

function ConnectionPill() {
  const ds = getSdk();
  const conn = useStore(ds.connection);
  if (conn.state === "idle") return null;

  const map: Record<typeof conn.state, { label: string; dot: string }> = {
    connecting: { label: "连接中", dot: "bg-amber-400" },
    live: { label: conn.paused ? "已暂停" : "实时", dot: conn.paused ? "bg-zinc-400" : "bg-emerald-500" },
    "fallback-http": { label: "轮询中", dot: "bg-sky-500" },
    reconnecting: { label: "重连中", dot: "bg-amber-500" },
    offline: { label: "连接断开", dot: "bg-rose-500" }
  };
  const info = map[conn.state];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-2.5 py-1 text-xs text-zinc-600 dark:text-zinc-400">
      <span className="relative inline-flex h-2 w-2 items-center justify-center">
        {conn.state === "live" && !conn.paused && (
          <span aria-hidden="true" className={`ds-live-breathe absolute inset-0 rounded-full ${info.dot}`} />
        )}
        <span className={`relative h-1.5 w-1.5 rounded-full ${info.dot}`} />
      </span>
      <span>{info.label}</span>
    </span>
  );
}

export function App() {
  const ds = getSdk();
  // 与 useThemeSettings/useLayoutWidth 共用同一条 configuration 订阅（sdk 内合并），不重复订阅
  const cfg = useConfig();
  const settings = useThemeSettings();
  const { effective: layoutWidth, resetOverride } = useLayoutWidth();
  const route = useStore(ds.router.route);
  const conn = useStore(ds.connection);

  // GlassOps：把玻璃配色预设、模糊强度、背景与动效偏好写到根节点，驱动全局 CSS
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--ds-accent", settings.accentColor || "#2f9e7d");
    root.dataset.glass = settings.glassPreset;
    root.style.setProperty("--glass-blur", `${settings.glassBlur}px`);
    if (settings.glassBackground) root.removeAttribute("data-glass-bg");
    else root.dataset.glassBg = "off";
    if (settings.backgroundEnabled) {
      root.dataset.customBg = "on";
      // sdk 解析处已校验（仅 https:// / data:image/，非法为空串）；这里再验一道，
      // 非法/为空写 none 回退渐变背景，绝不把未校验地址拼进 CSS url()
      const bgVar = (url: string) =>
        url && isSafeBackgroundUrl(url) ? `url(${JSON.stringify(url)})` : "none";
      root.style.setProperty("--custom-bg-light", bgVar(settings.backgroundLight));
      root.style.setProperty("--custom-bg-dark", bgVar(settings.backgroundDark));
    } else {
      root.removeAttribute("data-custom-bg");
      root.style.removeProperty("--custom-bg-light");
      root.style.removeProperty("--custom-bg-dark");
    }
    if (settings.reducedMotion) root.setAttribute("data-reduced-motion", "on");
    else root.removeAttribute("data-reduced-motion");
  }, [settings.accentColor, settings.glassPreset, settings.glassBlur, settings.glassBackground, settings.backgroundEnabled, settings.backgroundLight, settings.backgroundDark, settings.reducedMotion]);

  const prevSchemaWidthRef = useRef(settings.layoutWidth);
  useEffect(() => {
    if (prevSchemaWidthRef.current !== settings.layoutWidth) {
      prevSchemaWidthRef.current = settings.layoutWidth;
      resetOverride();
    }
  }, [settings.layoutWidth, resetOverride]);

  const isStandalone = route.layout === "standalone";
  const shellMaxW =
    layoutWidth === "focused"
      ? "max-w-6xl"
      : layoutWidth === "full"
        ? "max-w-[2560px]"
        : route.page === "network-quality"
          ? "max-w-[max(96rem,calc(100%-24rem))]"
          : isStandalone
            ? "max-w-6xl"
            : "max-w-[96rem]";
  const shellPadX =
    layoutWidth === "full" ? "px-4 sm:px-6 lg:px-8" : "px-4 sm:px-6";

  const adminHref = cfg.viewer.adminHref || "/admin";
  const logoutHref = cfg.viewer.logoutHref || "/logout";
  const currentPath = normalizePathname(route.url);

  const renderPage = () => {
    if (route.page === "home" && cfg.pages.includes("home")) return <HomePage />;
    if (route.page === "node" && route.params.sid && cfg.pages.includes("node")) {
      return <NodePage sid={route.params.sid} />;
    }
    if (route.page === "network-quality" && cfg.pages.includes("network-quality")) {
      return <NetworkQualityPage />;
    }
    if (route.page === "service-status" && cfg.pages.includes("service-status")) {
      return <ServiceStatusPage serviceKey={route.params.key} />;
    }
    return (
      <ResourceBanner
        title="页面未找到或暂不可访问"
        detail="该地址不存在或当前身份无权访问。"
        actionLabel={isStandalone ? "返回服务状态" : "返回首页"}
        onRetry={() => ds.router.navigate(ds.router.href(isStandalone ? "service-status" : "home"))}
      />
    );
  };

  const showFooter = isStandalone
    ? cfg.branding.showDStatusLink
    : cfg.footer.showFooter !== false || cfg.branding.showDStatusLink;

  return (
    <div className="relative min-h-screen flex flex-col text-zinc-950 dark:text-zinc-50">
      {/* GlassOps 渐变网格背景画布：固定铺底，所有毛玻璃卡片透出其色彩 */}
      <div aria-hidden="true" className="ds-glass-bg" />
      {/* 顶栏：独立单页模式只展示服务状态专属页头，严格隐藏站点导航与登录入口 */}
      <header
        className={`ds-header-bar ${cfg.navigation.scroll === "fixed" && !isStandalone ? "sticky top-0 z-30" : ""} border-b border-zinc-200/80 dark:border-zinc-800/80`}
      >
        <div className={`mx-auto flex h-14 w-full ${shellMaxW} items-center justify-between gap-3 ${shellPadX}`}>
          {isStandalone ? (
            <a
              href={ds.router.href("service-status")}
              className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50"
            >
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: "var(--ds-accent)" }}
              />
              <span className="truncate">{cfg.serviceStatus.siteName || cfg.site.name} 服务状态</span>
            </a>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-5">
              <a
                href={cfg.navigation.logoHref}
                className="flex max-w-full shrink-0 items-center gap-2 text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50 sm:max-w-2/5"
              >
                {cfg.site.logoUrl ? (
                  <img
                    src={cfg.site.logoUrl}
                    alt={cfg.site.name}
                    width={22}
                    height={22}
                    className="h-5.5 w-5.5 rounded object-contain"
                  />
                ) : (
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: "var(--ds-accent)" }}
                  />
                )}
                <span className="truncate max-w-[10rem] sm:max-w-none">
                  {cfg.site.name || "DStatus"}
                </span>
              </a>

              <nav aria-label="主导航" className="ds-no-scrollbar hidden items-center gap-1 overflow-x-auto sm:flex">
                {cfg.navigation.items.map((item) => {
                  const itemPath = normalizePathname(item.href);
                  const active = Boolean(currentPath && itemPath && currentPath === itemPath);
                  return (
                    <a
                      key={item.id}
                      href={item.href}
                      target={item.newWindow ? "_blank" : undefined}
                      rel={item.newWindow ? "noopener noreferrer" : undefined}
                      aria-current={active ? "page" : undefined}
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50"
                          : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/70 dark:hover:bg-zinc-900 hover:text-zinc-950 dark:hover:text-zinc-100"
                      }`}
                    >
                      {item.icon && <SdkIcon name={item.icon} size={13} className="opacity-75" />}
                      <span>{item.label}</span>
                    </a>
                  );
                })}
              </nav>
            </div>
          )}

          <div className="flex shrink-0 items-center gap-2">
            {!isStandalone && <ConnectionPill />}
            <AppearanceMenu />
            {!isStandalone && cfg.viewer.signedIn && (
              <>
                <a
                  href={adminHref}
                  data-reload=""
                  className="hidden sm:inline-flex h-8 items-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                >
                  管理后台
                </a>
                <a
                  href={logoutHref}
                  data-reload=""
                  className="hidden sm:inline-flex h-8 items-center rounded-lg px-2 text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
                >
                  退出
                </a>
              </>
            )}
            {!isStandalone && !cfg.viewer.signedIn && cfg.viewer.canLogin && (
              <a
                href={cfg.viewer.loginHref}
                data-reload=""
                className="hidden sm:inline-flex h-8 items-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
              >
                登录
              </a>
            )}
          </div>
        </div>

        {/* 移动端完整导航 + 登录/后台入口 */}
        {!isStandalone && (cfg.navigation.items.length > 0 || cfg.viewer.signedIn || cfg.viewer.canLogin) && (
          <nav
            aria-label="移动导航"
            className="flex sm:hidden items-center gap-2 border-t border-zinc-100 dark:border-zinc-800/80 px-4 py-1.5"
          >
            <div className="ds-no-scrollbar @container flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
              {cfg.navigation.items.map((item) => {
                const itemPath = normalizePathname(item.href);
                const active = Boolean(currentPath && itemPath && currentPath === itemPath);
                return (
                  <a
                    key={`m-${item.id}`}
                    href={item.href}
                    target={item.newWindow ? "_blank" : undefined}
                    rel={item.newWindow ? "noopener noreferrer" : undefined}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium @max-[13.5rem]:px-1 ${
                      active
                        ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50"
                        : "text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    {item.icon && <SdkIcon name={item.icon} size={12} className="opacity-70 @max-[16.5rem]:hidden" />}
                    <span>{item.label}</span>
                  </a>
                );
              })}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {cfg.viewer.signedIn ? (
                <>
                  <a
                    href={adminHref}
                    data-reload=""
                    className="whitespace-nowrap rounded-md border border-zinc-200 dark:border-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    后台
                  </a>
                  <a
                    href={logoutHref}
                    data-reload=""
                    className="whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
                  >
                    退出
                  </a>
                </>
              ) : cfg.viewer.canLogin ? (
                <a
                  href={cfg.viewer.loginHref}
                  data-reload=""
                  className="whitespace-nowrap rounded-md border border-zinc-200 dark:border-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300"
                >
                  登录
                </a>
              ) : null}
            </div>
          </nav>
        )}
      </header>

      {/* 断线提醒浮条：不占位避免触发主内容布局抖动（CLS=0），保留旧数据不清空 */}
      {(conn.state === "reconnecting" || conn.state === "offline") && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-xl border border-amber-500/30 bg-amber-50/95 dark:bg-amber-950/95 px-4 py-2.5 text-center text-xs font-medium text-amber-800 dark:text-amber-200 shadow-lg backdrop-blur-md"
        >
          {conn.state === "offline"
            ? "与主控的实时连接已中断，当前展示为最后一次成功接收的数据。"
            : "实时通道正在重连，恢复后将自动刷新最新状态。"}
        </div>
      )}

      {/* 主内容区：仅在路由视图过渡期间挂局部槽位，锁死顶栏与导航静止不动 */}
      <main
        data-ds-main=""
        className={`@container/main mx-auto w-full ${shellMaxW} flex-1 ${shellPadX} py-3.5 sm:py-4`}
      >
        {renderPage()}
      </main>

      {/* 页脚：遵循 showFooter、站点自定义链接/图标、版本号与 branding.showDStatusLink */}
      {showFooter && (
        <footer className="ds-footer-readable border-t border-zinc-300/70 dark:border-zinc-700/70 py-6">
          <div className={`mx-auto flex w-full ${shellMaxW} flex-col gap-3 ${shellPadX} text-xs font-medium text-zinc-700 dark:text-zinc-300 sm:flex-row sm:items-center sm:justify-between`}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {!isStandalone && cfg.footer.showFooter !== false && (
                <a
                  href={cfg.site.url || "/"}
                  className="font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-50 transition-colors"
                >
                  {cfg.site.name || "DStatus"}
                </a>
              )}
              {!isStandalone && cfg.footer.showFooter !== false && cfg.footer.customText && (
                <span className="whitespace-pre-line">{cfg.footer.customText}</span>
              )}
              {!isStandalone &&
                cfg.footer.showFooter !== false &&
                cfg.footer.links.map((link) => (
                  <a
                    key={`${link.text}-${link.url}`}
                    href={link.url}
                    target={link.newWindow ? "_blank" : undefined}
                    rel={link.newWindow ? "noopener noreferrer" : undefined}
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
                  >
                    {link.icon && <SdkIcon name={link.icon} size={12} className="opacity-70" />}
                    <span>{link.text}</span>
                  </a>
                ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {!isStandalone &&
                cfg.footer.showFooter !== false &&
                cfg.footer.showGithub &&
                cfg.footer.githubUrl && (
                  <a
                    href={cfg.footer.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
                  >
                    GitHub
                  </a>
                )}
              {!isStandalone &&
                cfg.footer.showFooter !== false &&
                cfg.footer.showVersion &&
                cfg.site.version && (
                  <span className="font-mono text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    v{cfg.site.version}
                  </span>
                )}
              {cfg.branding.showDStatusLink && (
                <a
                  href={cfg.branding.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-50 transition-colors"
                >
                  Powered by {cfg.branding.text}
                </a>
              )}
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
