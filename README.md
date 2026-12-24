# DStatus GlassOps

本主题基于 **Schmidt（[@Schmidttt](https://github.com/Schmidttt)）** 的 [Komari GlassOps](https://github.com/Schmidttt/komari-glassops) 移植，将原版的毛玻璃运维界面带入 DStatus 原生访客前台，保留青蓝渐变背景、通透玻璃卡片、写实昼夜地球与宽屏信息密度，节点、图表和访问权限沿用当前 DStatus 面板。

> 原主题仓库：[github.com/Schmidttt/komari-glassops](https://github.com/Schmidttt/komari-glassops)  
> 原作者：Schmidt（[GitHub @Schmidttt](https://github.com/Schmidttt)）  
> 许可：[MIT](LICENSE)，版权署名为 Tony Liu（[tony-liu.com](https://tony-liu.com)）；感谢原作者的视觉设计与实现。

![DStatus GlassOps 迷你卡：三网延迟与丢包（暗色）](docs/screenshots/three-isp-dark.webp)

上图是「节点卡片尺寸 = mini + 三网」视图：每张节点卡按电信 / 联通 / 移动分行显示延迟与丢包，下方为 24 小时等高色带；浅色效果见 [three-isp-light.webp](docs/screenshots/three-isp-light.webp)，首页明暗对照见文末「界面预览」。

## 安装

1. 下载 [glassops-dstatus-2.12.5.zip](downloads/glassops-dstatus-2.12.5.zip)。
2. 在支持主题 SDK 的 DStatus 主控（Web 2.26.12.009 或以上）后台「插件」中选择「上传自制主题」，上传 ZIP。
3. 点击「预览」检查首页、节点详情、网络质量和服务状态，再按需「启用」。浏览器访问 `?ds_theme=off` 可以查看官方前台。

## v2.12.5 更新

- 修复节点详情「延迟走势」线路选择框选中后看不出打勾：选中态此前靠 Tailwind 深浅色工具类叠加，深色模式下实底未绘制、只剩黑勾压在深底上。现改专用样式显式实底（浅色黑底白勾、深色白底黑勾）+ SVG 对勾，未选中为空框，一眼可辨。
- 全站复选框统一：网络质量页节点对比选择、线路弹窗叠加选择、节点详情「桥接断点」原生复选框统一尺寸与 accent 色，明暗模式选中都实底打勾。

## v2.12.4 更新

- 首页节点工具栏文字在亮壁纸上看不清修复（与网络质量页同款）：「节点 N」标题与计数加阴影加深，分组未选中 pill（默认分组等）、搜索框、排序、筛选、三网/综合与卡片/列表切换的未选中控件改玻璃实底+近黑/近白字，搜索 placeholder 与快捷键标记加深，选中态不变；小控件不加 backdrop-filter，避免 iOS Safari 首帧同排元素不绘制。
- 顺带扫首页其他浮在壁纸上的文字：地区快筛 pill 计数与展开按钮加深/实底，地球 3D/2D 切换改玻璃实底（去掉小控件毛玻璃），页脚版本号与链接字加深并加强阴影；总览卡、节点卡本身有玻璃实底，未动。

## v2.12.3 更新

- 修复网络质量页横屏首屏缺元素：标题「网络质量 / 在线数 / 线路数」、时间选择「24 小时」、工具栏「按运营商」与表格/卡片切换图标在 iPad Safari 横屏首次打开时不显示，转竖屏再转回才出现。原因是 v2.12.2 给每个小控件加了 backdrop-filter 毛玻璃，iOS Safari 首帧合成时同排无 blur 的兄弟元素整批不绘制。现去掉小控件的 backdrop-filter（玻璃实底不透明度足够，视觉几乎无差），分段选择器容器与选中态改显式实底，标题行与工具栏独立合成层，首屏横屏直接完整显示。

## v2.12.2 更新

- 网络质量页工具栏（时间选择、全部节点、只看问题、综合质量、对比、按运营商/按线路等）控件加玻璃实底与近黑/近白字，标题行统计字加阴影加深：此前控件为透明底+淡字直接浮在壁纸上，亮壁纸下整排像消失（横屏尤其明显），现在明暗模式都清晰可读，选中态不变。

## v2.12.1 更新

- 去掉节点卡片、列表与详情页的置顶五角星按钮，国旗移到卡片右上角最右位置。

## v2.12.0 更新

- 厂商图标库从 5 家扩充到 71 家（移植 Komari 主题厂商库，按节点名关键词自动匹配，图标内嵌不请求第三方）：WAWO、NewNB、NexRoute、PPFlight、Cloudnium、Vultr、Akamai (Linode)、DigitalOcean、Amazon AWS、Google Cloud、Microsoft Azure、Cloudflare、Hetzner、OVHcloud、Contabo、Oracle Cloud、IBM Cloud、Scaleway、腾讯云、阿里云、华为云、China Mobile (CMI)、China Unicom、China Telecom、RackNerd、GreenCloudVPS、HostHatch、HostDare、VirMach、Servarica、ByteVirt、SpartanHost、LightNode、Netcup、Time4VPS、Aeza、PQ.Hosting、V.PS (xTom)、DMIT、Akile、Misaka、Cloudie、GigsGigsCloud、Evolution Host、NexusBytes、HostSlick、BuyVM、BandwagonHost、ColoCrossing、Path.net、Alice Networks、Psychz Networks、M247、Zenlayer、Leaseweb、Gcore、Kamatera、Clouvider、InterServer、CloudCone、Crunchbits、AlphaVPS、WebHorizon、TerraHost、Advin Servers、DataPacket、Hivelocity、WorldStream、HostPapa、Hytron、Hurricane Electric。其中 64 家为真实图标（simple-icons / 官网 favicon），中国移动、中国联通、Cloudie、BandwagonHost、M247、TerraHost、Hivelocity 暂无图标，显示首字母占位。
- 新增 `customProviderIcons` 自定义厂商图标设置（`节点名=图标URL`，分号分隔）：没有自动图标或想换图标的节点，站长填图床 https 直链即可显示在首页卡片、列表与详情标题，优先于自动匹配；主题设置不支持上传文件，只能填 URL。访客浏览器会直接请求该图床（泄露 IP 与来源），设置内容公开下发。

## v2.11.7 更新

- 顶栏未选中导航（网络质量 / 网络拓扑等）与「退出」文字加深：深色模式改近白、浅色模式改近黑并加强文字阴影，亮壁纸上不再看不清（选中态不变）。

## v2.11.6 更新

- 顶栏恢复透明底 + 6px 毛玻璃模糊 + 文字阴影，深色模式亮壁纸上导航文字更清晰。

## v2.11.5 更新

- 深色模式壁纸不再压暗，亮度与浅色一致（卡片仍为深色）。

## v2.11.4 更新

- 浅色模式下延迟 / 丢包黄绿、黄两档数值文字加深（格子颜色保持 Komari 亮色不变，暗色不变），白卡上更易读。
- 页脚文字提高对比并加文字阴影，自定义亮背景下 GitHub / 版本号 / Powered by 更清晰。

## v2.11.3 更新

- 累计流量标题去掉「在线开机 / 开机」口径标注，总览与节点卡片统一显示「累计流量」（口径说明保留在悬浮提示）。

## v2.11.2 更新

- 延迟 / 丢包信号色换成 Komari 主题亮色五档（鲜绿 → 亮绿 → 黄绿 → 黄 → 玫红），格子与数值同色，亮 / 暗两套。

## v2.11.1 更新

- 价格 pill 自动折算年价去掉 `≈` 前缀，与手动价格 / 公开报价显示一致（折算口径说明保留在悬浮提示）。

## v2.11.0 更新

- 节点卡片名字旁新增 VPS 厂商图标（WAWO / NewNB / NexRoute / PPFlight / Cloudnium 按节点名自动匹配），覆盖首页卡片、列表视图与详情页标题；节点卡片尺寸默认改为 `mini`。
- 新增自定义背景图设置（`backgroundEnabled` / `backgroundLight` / `backgroundDark`）：默认关闭，亮 / 暗图地址预填随机壁纸 `https://t.alcy.cc/ycy`，站长开启后生效；开启后访客浏览器会直接向第三方图床请求图片（泄露访客 IP 与来源站点），请确认可接受再开启。背景地址仅接受 `https://` 或 `data:image/`，非法地址回退渐变背景。
- 地球国旗标记按节点 IP 实际坐标定位（同城多台合并为一个国旗并带数量角标），拿不到坐标时回退国家中心；地球顶部与左侧总览卡第一行顶部对齐；竖屏总览卡上移盖住地球底部，与横屏层叠感一致。
- 卡片名字前圆点改为在线状态（在线绿 / 离线灰），不再按健康等级变色。
- 卡片续费小卡改为「剩余价值 / 剩余天数 / ¥金额」；价格 pill 显示续费价格（公开报价原币优先，其次人民币年化折算），新增 `priceOverrides` 手动价格设置（`节点名=显示文本`，分号分隔，按填写原文显示年 / 月付与币种；内容会公开下发给所有访客，勿填敏感信息）；手动价格不再被到期字段门控。
- 顶栏改为完全透明，背景直接透出。
- 延迟 / 丢包数值与格子颜色全站统一五档 signal 色阶（延迟 ≤60/100/160/200/>200ms，丢包 ≤1/3/6/9/>9%），首页、网络质量页、详情页与弹窗同数值同颜色；延迟 / 丢包格子大小一致。
- 总览「当前剩余价值」数字与其它总览卡同字号规格。
- 代码审查修复：地球 WebGL 上下文丢失真回退 Canvas 2D、纹理失败重试、RAF 限帧约 30fps、减弱动效停转、切换 2D/3D 释放 WebGL 上下文、地图数据加载失败可重试、国旗加载失败回退地区代码；到期提醒文案一致；配额未读不再误标不限；总览卡不再整块消失；累计流量 / 配额 / 今日流量 / 内存硬盘口径标注与同口径统计；首页数据拉取失败有提示与重试；SVG 图标注入净化；强调色默认留空跟随玻璃预设（填合法颜色才覆盖）；订阅合并去重；删除无用代码与 `three` 依赖。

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
| `accentColor` | 十六进制颜色 | 空 | 留空跟随玻璃预设，填合法颜色才覆盖预设强调色 |
| `glassBlur` | 0–28 | `14` | 毛玻璃背景模糊半径 |
| `glassBackground` | 开 / 关 | 开 | 显示青蓝 → 紫 → 青绿的渐变网格背景 |
| `reducedMotion` | 开 / 关 | 关 | 关闭模糊与绝大多数过渡动效 |
| `cardSize` | `mini` / `compact` / `comfortable` / `large` | `mini` | 节点卡片尺寸与密度 |
| `layoutWidth` | `adaptive` / `focused` / `full` | `adaptive` | 桌面内容区最大宽度（1536px / 1152px / 最高 2560px） |
| `showIspRoutes` | 开 / 关 | 开 | 三网模式下显示电信、联通、移动的回程线路档位标签 |
| `showSparklines` | 开 / 关 | 开 | 24 小时网络趋势条与节点详情历史图表是否默认展开 |
| `overviewCardOrder` | 逗号分隔的卡片标识 | 六卡默认排布 | 首页总览卡片顺序 |
| `overviewShow*` | 开 / 关（共 10 项） | 前六项开 | 首页总览逐卡显示开关 |
| `backgroundEnabled` | 开 / 关 | 关 | 自定义背景图开关；开启后访客浏览器向第三方图床请求（泄露 IP 与来源），确认可接受再开 |
| `backgroundLight` / `backgroundDark` | 图片 URL | `https://t.alcy.cc/ycy` | 亮 / 暗自定义背景图，仅接受 `https://` 或 `data:image/` |
| `priceOverrides` | `节点名=显示文本` 分号分隔 | 空 | 手动价格，按填写原文显示（如 `$0.79/月`）；内容公开下发访客，勿填敏感信息 |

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
