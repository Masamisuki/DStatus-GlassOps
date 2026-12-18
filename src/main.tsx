import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import { App } from "./App";

async function bootstrap() {
  const ds = window.DStatusTheme;
  if (!ds) {
    const el = document.getElementById("app");
    if (el) {
      el.textContent = "未检测到 DStatus 主题运行环境，请通过主控或 dstatus theme dev 访问。";
    }
    return;
  }

  try {
    await ds.init();
  } catch (error) {
    const el = document.getElementById("app");
    if (el) {
      el.textContent = `主题初始化失败：${error instanceof Error ? error.message : String(error)}`;
    }
    return;
  }

  // 启用 SDK 路由（含官方方向视图过渡），由 React 通过 ds.router.route 驱动视图渲染
  ds.router.start(
    {
      home: () => undefined,
      node: () => undefined,
      "network-quality": () => undefined,
      "service-status": () => undefined,
      notFound: () => undefined
    },
    { viewTransition: true }
  );

  const rootEl = document.getElementById("app");
  if (!rootEl) return;

  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  );

  requestAnimationFrame(() => ds.ready());
}

bootstrap();
