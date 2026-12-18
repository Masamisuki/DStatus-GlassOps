# DStatus GlassOps

本主题基于 **Schmidt（[@Schmidttt](https://github.com/Schmidttt)）** 的 [Komari GlassOps](https://github.com/Schmidttt/komari-glassops) 移植，将原版的毛玻璃运维界面带入 DStatus 原生访客前台，保留青蓝渐变背景、通透玻璃卡片、写实昼夜地球与宽屏信息密度，节点、图表和访问权限沿用当前 DStatus 面板。

> 原主题仓库：[github.com/Schmidttt/komari-glassops](https://github.com/Schmidttt/komari-glassops)  
> 原作者：Schmidt（[GitHub @Schmidttt](https://github.com/Schmidttt)）  
> 许可：[MIT](LICENSE)，版权署名为 Tony Liu（[tony-liu.com](https://tony-liu.com)）；感谢原作者的视觉设计与实现。

![DStatus GlassOps 迷你卡：三网延迟与丢包（暗色）](docs/screenshots/three-isp-dark.webp)

上图是「节点卡片尺寸 = mini + 三网」视图：每张节点卡按电信 / 联通 / 移动分行显示延迟与丢包，下方为 24 小时等高色带；浅色效果见 [three-isp-light.webp](docs/screenshots/three-isp-light.webp)，首页明暗对照见文末「界面预览」。

## 安装

1. 下载 [glassops-dstatus-2.10.0.zip](downloads/glassops-dstatus-2.10.0.zip)。
2. 在支持主题 SDK 的 DStatus 主控（Web 2.26.12.009 或以上）后台「插件」中选择「上传自制主题」，上传 ZIP。
3. 点击「预览」检查首页、节点详情、网络质量和服务状态，再按需「启用」。浏览器访问 `?ds_theme=off` 可以查看官方前台。

## v2.10.0 更新

- 修复 640–1023px 竖屏设备（如 iPad 竖屏、手机 Safari 桌面模式）地球偏小的问题：地球舞台高度由固定 320px 改为 `min(60vw, 520px, max(320px, 100svh - 8rem))`，768px 宽下地球直径由约 294px 增至约 424px，并随视口高度收敛，横屏手机（844×390）保持原 320px 不受影响。

## v2.9.0 更新

- 手机竖屏（<640px）的 3D 地球舞台高度由固定 260px 改为 `min(86vw, 340px)`，地球直径从约 239px 放大到约 305px（390px 视口），首屏更饱满；横屏、平板与桌面的 `sm:h-[320px]` 及 `lg:` 尺寸均不变。
- 首页 2D 地图视图与桌面层叠布局不受影响。

## v2.8.0 更新

- 节点详情「网络质量 → 延迟走势」的线路选择面板新增「全选 / 取消全选」与「恢复默认前 6 条」，解除同屏 6 条上限：默认仍展示前 6 条，全选可展示全部线路（12 条时图例自动折行，颜色按线路固定分配）。
- 已选线路图例点击即可移出图表；下方健康卡增加同色圆点，与曲线一一对应。

## v2.7.0 更新

- 节点详情「网络质量 → 延迟走势」不再只展示前 6 条、后段线路看不到也选不了：新增全线路选择面板，逐条显示运营商 / 分组、平均延迟与丢包，可勾选任意线路进入图表。
- 「按问题排序」改为在全部线路上按无响应、丢包率、平均延迟、P95 客户端排序，不再裁掉线路；单线路走势与最多 3 条对比模式保持不变。

## v2.6.0 更新

- 首页总览、节点卡片与迷你卡的进度条配色对齐原版：占用低于 60% 为绿、60–79% 为琥珀、80% 及以上为红，离线节点为灰；底槽随明暗模式切换。
- 修复浅色模式下延迟、丢包色带与深色混用的问题，深浅色各自使用独立的信号色阶。

## v2.5.0 更新

- 迷你卡 CPU 副文本改为「负载 0.07 / 0.02 / 0.00」，悬浮显示 1 / 5 / 15 分钟平均负载。
- 延迟与丢包副文本改用等宽数字并弱化字号，密集卡片里更容易扫读。

## v2.4.0 更新

- 桌面 3D 地球尺寸收紧为 `min(36vw, 100svh - 9rem, 40rem)`，两侧留白增加，地球与节点卡片的层叠关系更接近原版。

## v2.3.0 更新

- 首页层叠布局重构：桌面（≥1024px）左侧 6 列（≥1800px 5 列）放总览卡片和地区快筛，右侧 6（7）列大地球从顶部对齐并向下延伸，底部渐隐，被下方节点卡片自然覆盖；关闭地图时卡片与地球各自居中，不再产生上下留白。
- 节点列表区置于地球图层上方，地球不遮挡节点卡；不同屏宽下地球随视口高度自适应。
- 收紧卡片内边距与最小高度，桌面信息密度更贴近原版。

## v2.2.0 更新

- 总览卡片高度、内边距与走势条间距调整，宽屏下更紧凑。
- 节点卡片的红 / 黄 / 绿状态点补充悬停说明，显示健康状态与具体原因。
- 嵌入态地球的半径比例上限提升至 300px，桌面地图更饱满。

## v2.1.0 更新

- 首页总览改为逐卡开关：内存用量、硬盘用量、剩余价值、累计流量、实时上行、实时下行、在线节点、配额流量、平均 CPU、到期提醒共 10 张卡片独立启停（默认显示前六张）。
- 新增 `overviewCardOrder` 设置，用英文逗号填写卡片标识即可自定义从左到右、从上到下的排列；未写出的卡片自动补在末尾。
- 网格列数随卡片数量自适应：1 张单列，2 或 4 张双列，其余 2/3 列。

## v1.9.0 更新

- 地球标记的国旗改为 DOM 图层绘制，解决 Safari 下 Canvas `drawImage` 被裁切的问题；没有国旗资源时回退显示地区代码。
- 补全深色模式的延迟 / 丢包信号色阶，浅色与深色分别定义。

## 更早版本

- 1.2.0–1.8.0：完成 GlassOps 主体移植。四套玻璃预设（emerald / midnight / soft / contrast）、主题强调色、模糊强度、渐变背景、减弱动效、四档节点卡片尺寸、画布宽度、三网回程标签与走势开关；搭建 WebGL 写实昼夜地球（线性光照与色调映射、太阳直射点、NASA 城市灯火、大气辉光）与 Canvas 2D 回退；适配首页、节点详情、网络质量、服务状态四页。

## 主题设置

在 DStatus 后台「插件 → 已安装 → 主题 → 设置」中调整，所有字段均有默认值：

| 设置项 | 可选 / 范围 | 默认 | 说明 |
| --- | --- | --- | --- |
| `glassPreset` | `emerald` / `midnight` / `soft` / `contrast` | `emerald` | 玻璃配色预设，明暗模式各自呈现 |
| `accentColor` | 十六进制颜色 | `#2f9e7d` | 覆盖预设的强调色，删除后跟随预设 |
| `glassBlur` | 0–28 | `14` | 毛玻璃背景模糊半径 |
| `glassBackground` | 开 / 关 | 开 | 显示青蓝 → 紫 → 青绿的渐变网格背景 |
| `reducedMotion` | 开 / 关 | 关 | 关闭模糊与绝大多数过渡动效 |
| `cardSize` | `mini` / `compact` / `comfortable` / `large` | `compact` | 节点卡片尺寸与密度 |
| `layoutWidth` | `adaptive` / `focused` / `full` | `adaptive` | 桌面内容区最大宽度（1536px / 1152px / 最高 2560px） |
| `showIspRoutes` | 开 / 关 | 开 | 三网模式下显示电信、联通、移动的回程线路档位标签 |
| `showSparklines` | 开 / 关 | 开 | 24 小时网络趋势条与节点详情历史图表是否默认展开 |
| `overviewCardOrder` | 逗号分隔的卡片标识 | 六卡默认排布 | 首页总览卡片顺序 |
| `overviewShow*` | 开 / 关（共 10 项） | 前六项开 | 首页总览逐卡显示开关 |

`overviewCardOrder` 可用标识：`memory` 内存用量、`disk` 硬盘用量、`remainingValue` 剩余价值、`totalTraffic` 累计流量、`uploadSpeed` 实时上行、`downloadSpeed` 实时下行、`onlineNodes` 在线节点、`trafficQuota` 配额流量、`avgCpu` 平均 CPU、`expiry` 到期提醒。默认值 `memory,remainingValue,uploadSpeed,disk,totalTraffic,downloadSpeed` 与原版首屏六格一致。

## 功能

- **首页总览**：内存 / 硬盘用量汇总全部节点的已用与总量；剩余价值卡片点击可在「当前剩余价值 / 累计已创造价值」间切换；实时上行、下行各带 30 格走势线，悬停可读历史值；在线节点、配额流量、平均 CPU、到期提醒卡片可按需开启。
- **3D 地球**：WebGL 写实昼夜地球，支持 3D / 2D 切换；2D 视图按地区高亮并联动地区快筛；无法使用 WebGL 时自动回退 Canvas 2D。
- **节点卡片**：四档密度；资源占用、实时速率、累计流量、续费信息、三网延迟 / 丢包色带、回程标签，以及离线、无探针、高负载等状态说明。
- **节点详情**：CPU、内存、磁盘、网络历史曲线与磁盘分区历史；网络质量延迟走势可自选、全选或取消任意线路（默认前 6 条，同色图例与健康卡色点对应），保留最多 3 条线路对比、时间范围与采样粒度切换。
- **网络质量**：看板支持按节点在线范围、线路分组与排序条件筛选，提供矩阵表格与卡片两种视图。
- **服务状态**：公开服务列表与单个服务详情，支持切换统计时间范围，样本覆盖率不足时会给出提示。

## 本地开发和打包

需要 Node.js 20 或以上版本。仓库使用 npm 管理依赖：

```sh
npm install
npm run dev            # 本地沙箱：http://localhost:5173
npm run check          # 静态体检
npm run check:browser  # 真实浏览器验收（桌面 / 手机、明暗模式、全边界沙箱）
npm run pack           # 生成 out/glassops-dstatus-<版本>.zip
```

开发预览默认使用内置全边界沙箱（11 台仿真节点）。需要连接其他主控时：

```sh
DSTATUS_TARGET=https://demo.vps.mom npm run dev
```

SDK 由 DStatus 宿主注入，直接打开 `dist/index.html` 无法加载面板数据。`npm run types` 可从 `dstatus` CLI 重新生成 `src/dstatus-theme.d.ts` 类型。

## 界面预览

| 首页 · 暗色 | 首页 · 浅色 | 迷你卡三网 · 浅色 |
| --- | --- | --- |
| ![首页暗色](docs/screenshots/home-dark.webp) | ![首页浅色](docs/screenshots/home-light.webp) | ![迷你卡三网浅色](docs/screenshots/three-isp-light.webp) |

## 来源与许可

- 视觉与交互源自原作者 **Schmidt（[@Schmidttt](https://github.com/Schmidttt)）** 的 [komari-glassops](https://github.com/Schmidttt/komari-glassops)，采用 MIT 许可，完整许可文本见 [LICENSE](LICENSE)（Copyright (c) 2025 Tony Liu (tonyliuzj, tony-liu.com)）。
- 本仓库是在原主题视觉与交互基础上针对 DStatus SDK 的独立移植与适配，不是原主题的官方 DStatus 版本，也不包含 Komari 管理后台、登录协议或 RPC 接口；原主题的版权与署名归原作者所有。
- 主题基于 DStatus 官方 `dstatus` React 模板开发，SDK 类型定义见 `src/dstatus-theme.d.ts`；DStatus 公开数据说明见[官方文档](https://docs.vps.mom/public-api)。
