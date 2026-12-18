// 由 theme-kit/contract.ts 生成，请勿手改。
/** 可重复调用的取消函数；取消后不再回调，也不重启该订阅的数据源。 */
export type Unsubscribe = () => void;
/** 无框架只读仓；对象不变时保持引用，不因调用 get 而联网或写入。 */
export interface Store<T> {
    /** 同步当前值；内联数据在 SDK 初始化时归一化，无内联时返回明确加载状态。 */
    get(): T;
    /** 首次回调在 subscribe 返回前同步发生；之后仅变化时通知。
       * 回调第二参数与返回值是同一个幂等取消函数，可在首次回调内安全调用：
       * store.subscribe((value, cancel) => { if (满足条件) cancel(); });
       * 不可在同步首回调里读取尚未赋值的 const off = subscribe(...) 的 off。
       * 最后订阅取消即释放请求/连接/计时器；隐藏时暂停（节点实时连接隐藏 30 秒后才断开，短暂切走不重连），恢复时按同一资源键重取。
       * 同一键共享来源；首页精简帧不得冒充详情完整帧，分享节点可独立存在。
       */
    subscribe(listener: (value: T, cancel: Unsubscribe) => void): Unsubscribe;
}
/** 功能门禁：可用、站长关闭、访客无权、权益锁定、宿主不支持。 */
export type Availability = 'ok' | 'disabled' | 'denied' | 'locked' | 'unsupported';
/** 指标读取结果；缺数、等待边界样本、失败、源不支持分别表达。 */
export type ReadState = 'ok' | 'loading' | 'pending' | 'no-data' | 'error' | 'unsupported';
/** 统一提醒档；unknown 为无可判定值，绝不是正常。阈值来自对应官方业务模型。 */
export type Severity = 'ok' | 'warn' | 'critical' | 'unknown';
/** 公开错误；拒绝的 Promise 在运行时使用 Error 子类，保留 code/message 与本地堆栈。
 * JSON 仅输出 code/message；不包含后端原文、请求地址或服务端堆栈，显示交给 format.error。 */
export interface PublicError {
    /** 稳定错误码；NOT_FOUND 不泄露节点存在性，DENIED 表示已知访问被拒绝。 */
    code: string;
    /** 经游客投影的安全说明；空串表示仅使用错误码的内置说明。 */
    message: string;
}
/** 同一资源键的读取状态；资源键包含对象、范围、窗口和查询条件。 */
export interface Resource<T> {
    /** 最近成功结果；首次未就绪、换键、撤权/404/禁用后为 null；普通刷新失败保留同键旧值。 */
    data: T | null;
    /** loading 读取中；ready 本轮已结束（不代表成功）。 */
    phase: 'loading' | 'ready';
    /** live 最近取数成功；stale 断线、过期或失败；不替代内部指标各自的读状态。 */
    freshness: 'live' | 'stale';
    /** 门禁独立于数据是否为空；非 ok 时停止订阅源并清除旧数据。 */
    availability: Availability;
    /** 读取失败的公开错误；成功/未开始为 null。 */
    error: PublicError | null;
    /** 最近成功接收时刻，秒时间戳；尚无成功结果或清空后为 null。 */
    receivedAt: number | null;
}
/** 可重读资源；所有失败均反馈在 Resource，不能以空数组或 0 冒充成功。 */
export interface ResourceStore<T> extends Store<Resource<T>> {
    /** 重读现有游客结果，不执行检测/校准；同键并发去重，隐藏时等可见。
       * 无订阅可做一次读取，完成后释放；非 ok 不绕过门禁。Promise 以最终状态兑现，不以业务失败拒绝。
       */
    refresh(): Promise<Resource<T>>;
}
/** 局部数据可用性；让同一节点的流量/IP/网络失败互不掩盖。 */
export interface ReadValue {
    /** 局部读状态，ok 仍允许个别指标未知。 */
    readState: ReadState;
    /** 局部门禁；与页面入口隐藏不同。 */
    availability: Availability;
    /** 局部安全错误；未失败为 null。 */
    error: PublicError | null;
}
/** 起止时刻为秒；半开区间 [startAt, endAt)，历史以服务端真实边界为准。 */
export interface TimeWindow {
    /** 区间开始，秒时间戳。 */
    startAt: number;
    /** 区间结束，秒时间戳。 */
    endAt: number;
}
/** 等距曲线的共享横轴，空洞补 null，禁止把插值当采样。 */
export interface SeriesAxis extends TimeWindow {
    /** 递增毫秒时间戳；所有数值数组与 t 等长，t[i+1]-t[i] = step*1000。 */
    t: number[];
    /** 此范围最终采用的固定点间隔，秒，必须 >0；实时尾部合并到同一网格。 */
    step: number;
}
/** 真实连接状态；断线保留同键已授权旧结果，不能用帧年龄猜测传输状态。 */
export interface ConnectionValue {
    /** idle 无实时订阅；connecting 首次尝试（尚无成功连接）；live 推送；reconnecting 重连且无可用兜底；fallback-http HTTP 正常；offline 两路均失败。 */
    state: 'idle' | 'connecting' | 'live' | 'reconnecting' | 'fallback-http' | 'offline';
    /** 进入当前状态的秒时间戳。 */
    since: number;
    /** 最后收到业务数据的秒时间戳；从未收到为 null。 */
    lastReceivedAt: number | null;
    /** 隐藏暂停与网络故障分开表达。 */
    paused: boolean;
}
/** 官方计费周期语义；未知不默认为月付。 */
export type BillingCycle = 'monthly' | 'quarterly' | 'yearly' | 'two-yearly' | 'three-yearly' | 'custom' | 'one-time' | 'unknown';
/** 流量统计周期；名称和重置说明经 format.trafficPeriod。 */
export interface TrafficPeriod {
    /** 按自然月、账单周期、自定周期或一次性统计；unknown 表示边界未确定。 */
    kind: 'monthly' | 'billing' | 'custom' | 'one-time' | 'unknown';
    /** 计费周期；非账单来源或未知为 null。 */
    billingCycle: BillingCycle | null;
    /** 自定周期天数；不适用为 null。 */
    days: number | null;
    /** 每月重置日 1–31；非按月重置为 null。 */
    resetDay: number | null;
    /** 每日重置分钟 0–1439；不适用/未知 null。 */
    resetMinute: number | null;
    /** 周期重置 IANA 时区；无独立设置 null。 */
    timeZone: string | null;
    /** 实际开始秒时间戳；边界未知 null，不用 0 哨兵。 */
    startAt: number | null;
    /** 实际结束秒时间戳；无限期或未知 null。 */
    endAt: number | null;
}
/** 流量精度说明；由现有账本边界规则产生，主题不自行推测。 */
export interface TrafficPrecision {
    /** 精确、等待有效样本、降级估计、未知。 */
    state: 'exact' | 'pending' | 'scheduled' | 'degraded' | 'legacy' | 'unknown';
    /** 周期起点质量；尚不可判断为 unknown。 */
    boundaryQuality: 'exact' | 'degraded' | 'legacy' | 'unknown';
    /** 服务端无数据或故障类别；正常可用结果为 null。 */
    category: 'offline-no-data' | 'awaiting-report' | 'data-error' | 'time-zone-changed' | null;
    /** 服务端直接给出的说明文字；未提供时为 null，由 format.trafficPrecision 按类别兜底。 */
    message: string | null;
    /** 当前有效起算时刻，秒；未产生为 null。 */
    effectiveAt: number | null;
    /** 顺序与官方 trafficNote 一致，可同时显示精度、周期回退、新设置待生效三类提示。 */
    notices: ('offline-no-data' | 'awaiting-report' | 'boundary-estimated' | 'history-incomplete' | 'time-zone-changed' | 'data-unavailable' | 'billing-expired' | 'billing-missing' | 'reset-scheduled')[];
    /** “本期从此时开始有数据”的秒时间戳；没有该说明 null，不混为新配置生效时间。 */
    countedSince: number | null;
}
/** 首页/详情共用流量摘要；未配置由 availability 表达，失败不得补零。 */
export interface TrafficSummary extends ReadValue {
    /** 本节点流量换成 KB/GB/TB 的进位（站长按商家计费方式设置，默认 1024）；传给 format.bytes 的第二个参数。累计流量同样按它。 */
    unitBase: 1024 | 1000;
    /** 已用 B；不可读为 null。 */
    used: number | null;
    /** 配额 B；不限量或未配置/未知为 null，由 unlimited 区分。 */
    limit: number | null;
    /** 剩余 B（最低为 0）；不限量或不可读为 null。 */
    remaining: number | null;
    /** 进度百分数 0–100；不限量、配额无效或不可读为 null，不画进度。 */
    usage: number | null;
    /** 已用/配额原始比值，1 为 100%，可大于 1；不限量/不可算为 null。 */
    usedToLimitRatio: number | null;
    /** 已超额；无法判断为 null。 */
    overLimit: boolean | null;
    /** 明确不限量；配置未读到为 null。 */
    unlimited: boolean | null;
    /** 本期下载 B；方向数据未读到为 null。 */
    inUsed: number | null;
    /** 本期上传 B；方向数据未读到为 null。 */
    outUsed: number | null;
    /** 业务时区自然日用量 B；沿用服务端小时桶计算，未知为 null。 */
    todayUsed: number | null;
    /** 本周期定义；尚无有效边界为 null。 */
    period: TrafficPeriod | null;
    /** 下次重置秒时间戳；不重置或未知为 null。 */
    resetAt: number | null;
    /** 重置时区 IANA 名；无独立时区时为 null，format 只显示日期。 */
    resetTimeZone: string | null;
    /** 精度及提示；尚无精度结果为 null。 */
    precision: TrafficPrecision | null;
    /** 提醒档沿用官方流量阈值；不可读为 unknown。 */
    severity: Severity;
}
/** 可切换的流量摘要视图。 */
export type TrafficView = 'monthly' | 'period';
/** 详情月度/当期模型，SDK 吸收锚点、账单周期、URL 与有效回退规则。 */
export interface NodeTrafficValue {
    /** 月度读取状态独立于当期。 */
    monthly: TrafficSummary;
    /** 当期读取状态独立于月度。 */
    period: TrafficSummary;
    /** 当前允许切换的视图，保留顺序。 */
    availableViews: TrafficView[];
    /** 无访客选择时的默认视图。 */
    defaultView: TrafficView;
    /** 已结合 URL 选择和返回结果回退的最终视图。 */
    effectiveView: TrafficView;
}
/** 小时、日、月流量桶粒度；不假定一天或一月恒定秒数。 */
export type TrafficGranularity = 'hour' | 'day' | 'month';
/** 保留旧历史真实边界的流量桶。 */
export interface TrafficBucket extends TimeWindow {
    /** 下载 B；缺数/失败为 null。 */
    in: number | null;
    /** 上传 B；缺数/失败为 null。 */
    out: number | null;
    /** 业务桶的 IANA 时区，未知为 null，不重标历史边界。 */
    timeZone: string | null;
    /** 有效、部分、缺数、等待或失败，不能以空柱冒充零用量。 */
    state: 'ok' | 'partial' | 'no-data' | 'pending' | 'error';
    /** 当前尚未结束的桶。 */
    current: boolean;
}
/** 一种粒度的流量图；桶顺序即时间顺序。 */
export interface TrafficHistoryValue extends ReadValue {
    /** 实际粒度。 */
    granularity: TrafficGranularity;
    /** 完整区间数组；成功且确无历史时才可为空。 */
    buckets: TrafficBucket[];
}
/** 到期业务语义；哨兵 999/-1 在模型层消化。 */
export interface ExpiryView {
    /** 未设置、永久、正常、今日、已到期；不使用日期数字代替状态。 */
    state: 'unset' | 'permanent' | 'active' | 'today' | 'expired';
    /** 到期秒时间戳；未设置或永久为 null。 */
    at: number | null;
    /** 官方天数口径的剩余天数，可负；未设置或永久为 null。 */
    daysLeft: number | null;
    /** 已过期 critical、7 天内 warn，其余 ok；未设置 unknown。 */
    severity: Severity;
}
/** 游客授权的单节点价值；账单权限和购买报价权限分离。 */
export interface NodeValue extends ReadValue {
    /** 可计算、缺汇率、缺账单、周期无效。 */
    state: 'ready' | 'missing-rate' | 'no-billing' | 'invalid-period';
    /** 剩余价值 CNY 元；不可算为 null。 */
    remaining: number | null;
    /** 统一估值币种。 */
    currency: 'CNY';
    /** 剩余价值每秒减少 CNY 元/s；不可算为 null，已过期为 0。 */
    ratePerSecond: number | null;
    /** 计算时刻，秒；没有计算为 null。模型仓负责时钟更新，主题无需重算。 */
    calculatedAt: number | null;
}
/** 全站游客资产汇总；仅资产开关及游客权限均允许时读取。 */
export interface AssetPreviewValue extends ReadValue {
    /** 已成功换算节点的剩余价值 CNY 元；全不可算为 null，空集合为 0。 */
    remaining: number | null;
    /** 已成功换算节点的已创造价值 CNY 元；全不可算为 null。 */
    created: number | null;
    /** 按 30 天换算的资产月均成本 CNY 元；不是购买参考月价。 */
    monthlyCost30d: number | null;
    /** 当前可见节点的一次性收机溢价，未公开或没有记录时为 null。缺汇率的节点仅计数，全部缺失时合计为 null。 */
    purchasePremium: {
        count: number;
        missing: number;
        totalCny: number | null;
    } | null;
    /** 汇总币种。 */
    currency: 'CNY';
    /** 有账单金额和到期信息的节点数，不因缺汇率减少。 */
    billingNodeCount: number;
    /** 成功换算的计费节点数。 */
    convertedNodeCount: number;
    /** 缺汇率未计入金额的节点数。 */
    missingRateNodeCount: number;
    /** 周期等资料无效而未计入金额的节点数。 */
    invalidNodeCount: number;
    /** complete 全覆盖、partial 少算已显式计数、unavailable 完全不可算、empty 无计费节点。 */
    coverage: 'complete' | 'partial' | 'unavailable' | 'empty';
    /** 已过期、3 天内到期（不含已过期）、两者总数，按所有可见节点到期信息算。 */
    renewal: {
        /** 已过期台数。 */
        expired: number;
        /** 3 天内台数。 */
        dueSoon: number;
        /** 待续费总台数。 */
        total: number;
    };
    /** 剩余价值每秒减少 CNY 元/s；不可算为 null。 */
    ratePerSecond: number | null;
    /** 计算时刻，秒；不可算为 null。 */
    calculatedAt: number | null;
}
/** 公开购买参考价，生产端提供结构化金额，不反解析已有显示字符串。 */
export interface PriceReference {
    /** 金额（对应 currency 的主币单位）。 */
    amount: number;
    /** ISO 币种代码。 */
    currency: string;
    /** 年/参考月/天/一次性换汇；官方年使用 365 天，月使用 30.4375 天。 */
    period: 'year' | 'reference-month' | 'day' | 'one-time';
    /** 此参考价换算天数，月恒为 30.4375；一次性仅换汇时 null，不作年化。 */
    basisDays: number | null;
    /** 是否为折算近似值。 */
    approximate: boolean;
}
/** 独立于资产可见性的游客购买入口；只有有效公开 AFF 才存在。 */
export interface PurchaseOffer {
    /** 已校验的本站购买跳转地址，不暴露后台链接。 */
    href: string;
    /** 商家公开名称；未设置为 null。 */
    merchantName: string | null;
    /** 公开报价主币金额；未设置为 null。 */
    price: number | null;
    /** ISO 币种；无报价为 null。 */
    currency: string | null;
    /** 报价周期；未知为 unknown。 */
    cycle: BillingCycle;
    /** 自定义周期天数；不适用为 null。 */
    periodDays: number | null;
    /** 已结构化的参考价；未能折算时为空，不代表免费。 */
    referencePrices: PriceReference[];
    /** 规格中的核数、内存/磁盘/流量 B；未知为 null。不限量独立表达。 */
    specs: {
        /** CPU 核数；未知 null。 */
        cores: number | null;
        /** 内存 B；未知 null。 */
        memory: number | null;
        /** 主容量 B；未知 null。 */
        disk: number | null;
        /** 周期流量 B；未知/不限量 null。 */
        trafficLimit: number | null;
        /** 流量不限量；未知 null。 */
        trafficUnlimited: boolean | null;
    };
    /** 稳定运行秒数；离线或无有效 uptime 为 null。 */
    stableFor: number | null;
}
/** 分组身份；只显示 name，id 仅用于关联与筛选。 */
export interface GroupView {
    /** 稳定分组 ID；未分组归入官方默认组。 */
    id: string;
    /** 服务端名称，不展示 ID。 */
    name: string;
}
/** 地区模型，LO/OT 使用语义图标而非国家旗帜。 */
export interface RegionView {
    /** 国家、本地、其他、未知。 */
    kind: 'country' | 'local' | 'other' | 'unknown';
    /** 地区代码；无法判定为 null。 */
    code: string | null;
    /** 归一化地区名称；无法判定为 null。 */
    name: string | null;
    /** 内置国旗地址；非国家或无素材为 null。 */
    flagUrl: string | null;
    /** 语义图标键；无图标为 null。 */
    icon: string | null;
}
/** 普通标签与公开购买标签，共用安全链接投影。 */
export interface TagView {
    /** 原始业务名称，不是计算状态文案。 */
    name: string;
    /** 已校验的颜色；未设为 null。 */
    color: string | null;
    /** 图标键；未设为 null。 */
    icon: string | null;
    /** 安全地址；无链接或地址不合法为 null。 */
    href: string | null;
    /** 是否新窗口打开。 */
    newWindow: boolean;
    /** purchase 不受普通标签游客显隐开关影响。 */
    kind: 'normal' | 'purchase';
}
/** 容量数值；部分字段未采到为 null，不用 0 兜底。 */
export interface UsageValue {
    /** 已用 B。 */
    used: number | null;
    /** 总量 B。 */
    total: number | null;
    /** 占用百分数 0–100；不可计算为 null。 */
    usage: number | null;
    /** 可用 B：内存优先 available，缺失时 max(0,total-used)；磁盘为 free；不可算 null。 */
    available: number | null;
    /** 空闲 B；源未提供且无法按同口径派生为 null。 */
    free: number | null;
    /** 首页提醒档；详情磁盘另使用 DiskView.severity。 */
    severity: Severity;
}
/** 节点健康原因；只引用官方阈值，不采用主题反馈自拟的 95% 等阈值。 */
export interface HealthReason {
    /** 触发健康状态的指标/原因。 */
    kind: 'offline' | 'cpu' | 'memory' | 'disk' | 'latency' | 'loss' | 'measurement-unavailable';
    /** 此原因的严重度；无法测量为 warn，不伪装健康。 */
    level: 'warn' | 'critical' | 'offline';
    /** 相关目标 ID；非网络目标原因为 null。 */
    targetId: string | null;
    /** 实测数：资源/丢包为百分数、延迟为 ms；无有效值为 null。 */
    value: number | null;
}
/** 所有节点消费者共同使用的语义模型；仅含本次访客可见数据。 */
export interface NodeView {
    /** 节点稳定 ID。 */
    sid: string;
    /** 节点公开名称。 */
    name: string;
    /** 进入详情的权限结果，不能从是否在列表推断。 */
    detailAvailability: Availability;
    /** 多组归属：节点自己的主分组在前，其余按目录顺序；无显式组时包含默认组。 */
    groups: GroupView[];
    /** 地区及素材。 */
    region: RegionView;
    /** 官方在线判定结果。 */
    online: boolean;
    /** 最后在线秒时间戳；未知为 null。 */
    lastOnlineAt: number | null;
    /** 离线秒数；在线或未知最后在线时刻为 null。 */
    offlineFor: number | null;
    /** 四态；离线优先，其余取官方资源/网络提醒最严重值；禁用的指标不参与。
       * 所有可用指标均不可判定时为 warn + measurement-unavailable，ok 只表示已观测项无异常。
       */
    health: {
        /** 总体档。 */
        level: 'ok' | 'warn' | 'critical' | 'offline';
        /** 已排序且去重的原因；ok 时为空。 */
        reasons: HealthReason[];
    };
    /** 系统原始名称与版本可为 null；显示组合统一由 format.os 生成。 */
    os: {
        /** 发行版；未知 null。 */
        platform: string | null;
        /** 版本；未知 null。 */
        version: string | null;
        /** 内置图标地址，未知 null。 */
        iconUrl: string | null;
    };
    /** 协议徽标；没有有效协议为 null；文字由 format.protocol 提供。 */
    protocol: 'ipv4' | 'ipv6' | 'dual' | null;
    /** CPU 数值，缺数为 null；perCore 缺样本时整体为 null。 */
    cpu: {
        /** 百分数 0–100。 */
        usage: number | null;
        /** 首页核数口径。 */
        cores: number | null;
        /** 详情逻辑核数，优先 cores_logical 再每核数组长度；未知 null。 */
        logicalCores: number | null;
        /** CPU 型号；未知 null。 */
        model: string | null;
        /** 每核百分数 0–100；某核缺数为 null。 */
        perCore: (number | null)[] | null;
        /** 首页 CPU 阈值的提醒档。 */
        severity: Severity;
    };
    /** 内存；无有效采样为 null。 */
    memory: UsageValue | null;
    /** 交换空间；未开启或无采样为 null，原因见 swapState。 */
    swap: UsageValue | null;
    /** 交换空间可用、未开启、未知。 */
    swapState: 'available' | 'disabled' | 'unknown';
    /** 服务端磁盘汇总；无值为 null，禁止主题加总挂载。 */
    disk: UsageValue | null;
    /** 主列表中使用率最高的硬盘，旧面板可能没有此字段。used / total 是这一块盘的容量（旧面板为空）；total 与 disk.total 不同说明不止一块盘，容量要和百分比一起显示时用它。 */
    fullestDisk?: {
        mount: string | null;
        percent: number;
        used?: number | null;
        total?: number | null;
    } | null;
    /** 1/5/15 分钟 Load Average；不能从 CPU 使用率替代，无值为 null。 */
    load: [
        number,
        number,
        number
    ] | null;
    /** Load 读取/支持状态。 */
    loadState: ReadValue;
    /** 诊断提取后的温度与风扇。 */
    diagnostics: NodeDiagnostics;
    /** 速度 B/s、累计 B；均缺数为 null，累计限定为开机以来。 */
    net: {
        /** 下载速度。 */
        inSpeed: number | null;
        /** 上传速度。 */
        outSpeed: number | null;
        /** 累计下载。 */
        inTotal: number | null;
        /** 累计上传。 */
        outTotal: number | null;
    };
    /** 运行秒数；未知为 null，首页/详情文字分别经 format.uptime。 */
    uptime: number | null;
    /** 流量独立状态，未配置也返回明确状态。 */
    traffic: TrafficSummary;
    /** 到期语义；首页字段显隐由 config.home.fields.expireTime 决定。 */
    expiry: ExpiryView;
    /** 已按普通标签游客开关与购买标签独立规则过滤。 */
    tags: TagView[];
    /** 有效公开购买报价；未开放为 null，不以资产权限决定。 */
    purchase: PurchaseOffer | null;
}
/** 传感器优先级、有效值选择由官方模型负责。 */
export interface NodeDiagnostics {
    /** 各传感器支持及读取状态。 */
    readState: ReadValue;
    /** 主温度；不支持/无值为 null。 */
    temperature: {
        /** 摄氏度，可负。 */
        valueC: number;
        /** 来源类型。 */
        kind: 'cpu' | 'soc' | 'system' | 'other';
        /** 传感器业务名称，未命名 null。 */
        name: string | null;
    } | null;
    /** 首个有效风扇；不支持/无正转速为 null。 */
    fan: {
        /** 转/分。 */
        rpm: number;
    } | null;
}
/** 全站首页公开集合的增量；分享节点不得因此混入首页。 */
export interface NodesValue {
    /** 站长顺序，已应用离线后置。 */
    list: NodeView[];
    /** 与 list 同集合、同对象引用。 */
    bySid: Record<string, NodeView>;
    /** 共享值为相对上一已发布帧的新增或字段改变 sid，不含 removed；未变对象保持引用。每个订阅者首次同步回调为当前 list 顺序的全部 sid。 */
    changed: string[];
    /** 共享值为本帧新增 sid，是 changed 的子集；每个订阅者首次同步回调为当前 list 顺序的全部 sid。 */
    added: string[];
    /** 共享值为上帧有、本帧无的 sid；每个订阅者首次同步回调为空。 */
    removed: string[];
    /** 帧秒时间戳。 */
    timestamp: number;
}
/** 官方首页 14 个排序键；traffic 专指开机以来上下行之和。
 * remainingTraffic 按剩余配额比例排序（不限量/不可读后置），todayTraffic 按自然日已用 B；
 * cpu/memory/disk 为百分数，inSpeed/outSpeed 为 B/s，expiry 为剩余天数，uptime 为秒，
 * latency 为 ms，loss 为丢包百分数；default 沿用站长顺序，name 沿用官方名称排序。
 */
export type SortKey = 'default' | 'name' | 'cpu' | 'memory' | 'disk' | 'inSpeed' | 'outSpeed' | 'traffic' | 'expiry' | 'uptime' | 'latency' | 'loss' | 'remainingTraffic' | 'todayTraffic';
/** 排序方向与键；缺失值总在有效值之后。 */
export interface SortValue {
    /** 排序指标。 */
    by: SortKey;
    /** 升/降序。 */
    dir: 'asc' | 'desc';
}
/** 到期筛选；within 不含 expired，官方按最终剩余天数判定。 */
export type ExpiryFilter = 'all' | 'expired' | 'within3d' | 'within7d' | 'within30d';
/** 首页查询；同类多选任一命中，跨类别同时满足。 */
export interface NodeQuery {
    /** 可选节点名称搜索；省略为空，不冒充分组目录搜索。 */
    search?: string;
    /** 分组 ID；省略/空为不限。 */
    groups?: string[];
    /** 地区代码；省略/空为不限。 */
    regions?: string[];
    /** 在线筛选；省略为 all。 */
    status?: 'all' | 'online' | 'offline';
    /** 健康状态多选；省略/空为不限，与在线状态等其他类别取交集。 */
    health?: Array<NodeView['health']['level']>;
    /** 本机置顶优先；各分区内仍按当前排序，实时数值重排最快 10 秒一次。 */
    pinnedFirst?: boolean;
    /** 标签名称；省略/空为不限；不泄露隐藏普通标签。 */
    tags?: string[];
    /** 到期筛选；省略为 all。 */
    expiry?: ExpiryFilter;
    /** 排序；省略使用官方偏好。 */
    sort?: SortValue;
    /** 缺省 false：冻结数值排序，换条件/增删节点/首份网络值/离线后置边界变化时重排。
       * true 按最新值最快 10 秒一次重排；稳定同值顺序由 SDK 管理。
       */
    realtimeSort?: boolean;
}
/** 首页查询状态，与临时节点查询使用同一契约。 */
export type HomeQueryValue = NodeQuery;
/** 筛选目录条目，两个计数用途分开，供搜索菜单与当前筛选按钮使用。 */
export interface QueryOption {
    /** 稳定标识（标签为标签名）。 */
    id: string;
    /** 业务名称。 */
    name: string;
    /** 全部可见节点去重计数。 */
    catalogCount: number;
    /** 当前其他类别条件下去重计数。 */
    matchedCount: number;
}
/** 分组目录项，默认组和顺序由服务端给出。 */
export interface GroupOption extends QueryOption {
    /** 是否默认组。 */
    isDefault: boolean;
    /** 目录顺序，数值越小越靠前。 */
    order: number;
}
/** 查询结果；目录搜索不改变节点查询，SDK 统一计算数量。 */
export interface QueryValue {
    /** 过滤且稳定排序后的节点。 */
    list: NodeView[];
    /** 当前其他类别条件下的状态数量。 */
    counts: {
        /** 忽略 health 本身、保留其他筛选后的四态数量。 */
        health: Record<NodeView['health']['level'], number>;
        /** 忽略到期本身、保留其他筛选后的各到期档数量（all 即其他条件下的总数）。 */
        expiry: Record<ExpiryFilter, number>;
        /** 当前全部筛选结果中，本机置顶节点的数量；无权/已移除节点不计。 */
        pinned: number;
        /** 状态分项。 */
        status: {
            /** 所有。 */
            all: number;
            /** 在线。 */
            online: number;
            /** 离线。 */
            offline: number;
        };
    };
    /** 分组搜索目录。 */
    groups: GroupOption[];
    /** 地区搜索目录。 */
    regions: QueryOption[];
    /** 标签搜索目录。 */
    tags: QueryOption[];
}
/** 全站汇总，所有计数基于完整游客首页集合，不受主题筛选影响。 */
export interface OverviewValue {
    /** 总台数。 */
    total: number;
    /** 在线台数。 */
    online: number;
    /** 离线台数。 */
    offline: number;
    /** 四态数量。 */
    healthCounts: Record<NodeView['health']['level'], number>;
    /** 当前可见且在线节点的有效当前网络值均值；每项独立取样，无样本 null。 */
    network: NetworkAverage;
    /** 服务端自然日口径，所有可见节点（含离线、不限量）可安全相加。 */
    todayTraffic: TrafficAggregate & {
        /** 今日用量最多的可读节点；同值沿源顺序，零也可上榜，无样本 null。 */
        top: {
            sid: string;
            name: string;
            used: number;
        } | null;
    };
    /** 所有可见节点当前账期已用之和，含不限量、离线节点。
     * 各节点账期可能不同，不是全站统一月流量，展示文案不要写成本月全站。
     */
    periodUsedAll: TrafficAggregate;
    /** 仅当前在线且对应值有效的节点，速度 B/s；无有效样本 null，空集合 0。 */
    speed: {
        /** 下载。 */
        in: number | null;
        /** 上传。 */
        out: number | null;
    };
    /** 仅当前在线节点，开机以来累计 B；无有效样本 null，空集合 0。 */
    traffic: {
        /** 下载。 */
        in: number | null;
        /** 上传。 */
        out: number | null;
    };
    /** 自动档位；内部管理回滞。 */
    speedScale: {
        /** 档位基线 B/s；未知 null。 */
        baselineBytesPerSecond: number | null;
        /** 占用比例 0–1；未知 null。 */
        ratio: number | null;
    };
    /** 到期数量；三个窗口累积计数但均不含已过期，永久/未设不计。 */
    expiryCounts: {
        /** 已过期。 */
        expired: number;
        /** 3 天内。 */
        within3d: number;
        /** 7 天内。 */
        within7d: number;
        /** 30 天内。 */
        within30d: number;
    };
    /** 7 天内未过期节点，按剩余天数升序。 */
    expiringSoon: {
        /** 节点 ID。 */
        sid: string;
        /** 名称。 */
        name: string;
        /** 剩余天数。 */
        daysLeft: number;
    }[];
    /** 只合计有正配额且用量可读节点，各节点周期可能不同，不能称全站统一月流量。 */
    periodTraffic: {
        /** 读取状态；全部不可读为 no-data/error，成功空集合才为 ok。 */
        readState: ReadState;
        /** 已用 B；全部不可读 null，成功空集合 0。 */
        used: number | null;
        /** 配额 B；全部不可读 null。 */
        limit: number | null;
        /** 参与台数。 */
        nodeCount: number;
        /** 被排除的不可读台数。 */
        unreadableCount: number;
        /** 已读节点中使用率 >=80 的台数。 */
        highUsageCount: number;
        /** 官方引导排序键。 */
        suggestedSort: 'remainingTraffic';
    };
    /** 在线且有效值均值与负载提醒，百分数 0–100；均值无样本为 null。 */
    resources: {
        /** CPU 均值。 */
        cpuAvg: number | null;
        /** 内存均值。 */
        memoryAvg: number | null;
        /** CPU >=80 台数。 */
        cpuHighCount: number;
        /** 内存 >=80 台数。 */
        memoryHighCount: number;
        /** 两者最大值，不是去重台数。 */
        highLoadDisplayCount: number;
        /** 建议跳转排序。 */
        suggestedSort: 'cpu' | 'memory';
    };
    /** 地区汇总。 */
    regions: RegionSummary[];
    /** 分组汇总；多组节点分别计入，不能把各组数量相加当全站总数。 */
    groups: (GroupView & {
        /** 台数。 */
        total: number;
        /** 在线台数。 */
        online: number;
    })[];
}
/** 地区地图与标签共用业务模型。 */
export interface RegionSummary extends RegionView {
    /** 地区节点集合。 */
    sids: string[];
    /** 台数。 */
    total: number;
    /** 在线台数。 */
    online: number;
    /** 全在线、部分在线、全部离线。 */
    health: 'ok' | 'partial' | 'down';
    /** 在线节点速度 B/s；无有效样本 null。 */
    speed: {
        /** 下载。 */
        in: number | null;
        /** 上传。 */
        out: number | null;
    };
    /** 有效当前网络值均值；无样本 null。 */
    network: NetworkAverage;
}
/** 网络均值分档复用官方阈值，缺数为 unknown。 */
export interface NetworkAverage {
    /** ms。 */
    latencyMs: number | null;
    /** 百分数。 */
    lossPct: number | null;
    /** 延迟严重度。 */
    latencySeverity: Severity;
    /** 丢包严重度。 */
    lossSeverity: Severity;
}
/** 流量汇总：部分可读时只加可读值，nodeCount 明示参与数。 */
export interface TrafficAggregate {
    /** 有样本或成功空集合 ok；全不可读且含失败为 error，否则 no-data。 */
    readState: ReadState;
    /** 已用 B；全不可读 null，成功空集合 0。 */
    used: number | null;
    /** 实际参与求和的节点数量。 */
    nodeCount: number;
}
/** 首页查询仓，目录与排序均由 SDK 管理。 */
export interface NodesStore extends ResourceStore<NodesValue> {
    /** 每个订阅者首次同步回调：有 data 时 added/changed 为 list 顺序的全部 sid，removed 为空。
     * 首回调可浅拷贝 Resource/data，只替换三个差量数组；list/bySid/节点对象仍共享。
     * get() 与后续回调返回共享值及逐帧增量，不再次为该订阅者补全部新增；data=null 时仍原样通知。
     * 首回调的 cancel 与返回值相同，立即取消不启动来源。
     */
    subscribe(listener: (value: Resource<NodesValue>, cancel: Unsubscribe) => void): Unsubscribe;
    /** 主题自定义临时查询；不改变 homeQuery 状态，同键与 homeQuery.results 共享计算。
     * 结果沿用节点资源的门禁、读取失败与新鲜度。
     */
    query(query: NodeQuery): ResourceStore<QueryValue>;
    /** 仅搜索目录名；不更改节点筛选。未指定类别返回对应完整目录。 */
    queryOptions(query?: {
        /** 分组搜索词。 */
        groups?: string;
        /** 标签搜索词。 */
        tags?: string;
    }): ResourceStore<{
        /** 分组。 */
        groups: GroupOption[];
        /** 标签。 */
        tags: QueryOption[];
    }>;
    /** 14 项目录，文字经 format.sort。 */
    sortOptions: {
        /** 排序键。 */
        key: SortKey;
        /** 官方默认方向。 */
        defaultDirection: SortValue['dir'];
    }[];
}
/** 网络测量状态；保留新鲜度、无样本和观察端失败的区别。 */
export type NetworkState = 'loading' | 'fresh' | 'partial' | 'stale' | 'no-data' | 'observer-failed' | 'refresh-failed';
/** 官方网络质量细分档：-1 无数据，0–4 从好到差；不是百分数。 */
export type NetworkTier = -1 | 0 | 1 | 2 | 3 | 4;
/** 可供游客显示的目标目录项；不暴露探测地址。 */
export interface NetworkTarget {
    /** 稳定目标 ID。 */
    id: string;
    /** 目标业务名称。 */
    name: string;
    /** 目标分组名；未设为 null。 */
    group: string | null;
    /** 运营商归类名；无法归类为 null。 */
    isp: string | null;
    /** 探测类型；源未返回为 unknown。 */
    probeType: 'ping' | 'tcping' | 'unknown';
    /** 官方目录顺序。 */
    order: number;
}
/** 当前或区间网络读数；无响应时延迟 null、丢包 100，缺数两者均 null。 */
export interface NetworkQualityReading {
    /** 有数据、无响应、无数据。 */
    state: 'measured' | 'unresponsive' | 'no-data';
    /** 平均延迟 ms；无成功样本为 null。 */
    latencyMs: number | null;
    /** 丢包百分数 0–100；无任何样本为 null。 */
    lossPct: number | null;
    /** 抖动 ms，按官方断点规则计算；无相邻有效点 null。 */
    jitterMs: number | null;
    /** 最高延迟 ms；无样本 null。 */
    maxLatencyMs: number | null;
    /** 延迟提醒档；阈值来自官方网络质量规则。 */
    latencySeverity: Severity;
    /** 丢包提醒档；阈值来自官方网络质量规则。 */
    lossSeverity: Severity;
    /** 延迟细分档。 */
    latencyTier: NetworkTier;
    /** 丢包细分档。 */
    lossTier: NetworkTier;
    /** 官方综合排序分；越低越好，不是百分数；缺数 null，绝不输出 Infinity。 */
    score: number | null;
    /** 排序分方向。 */
    scoreDirection: 'lower';
    /** 综合质量档；取官方模型结果。 */
    tier: NetworkTier;
}
/** 运营商代码；主控按手动设置、名称、探测地址归类，主题不要自己识别。顺序同网络质量页「按运营商」。 */
export type NetworkIspCode = 'telecom' | 'unicom' | 'mobile' | 'edu' | 'intl' | 'other';
/** 当前网络的目标提示项。 */
export interface CurrentTargetValue {
    /** 目标 ID。 */
    targetId: string;
    /** 目标名称。 */
    name: string;
    /** 运营商显示名（电信、联通、移动、教育网、海外、其他），与看板 NetworkTarget.isp 同义；主题里恒有值。 */
    isp: string | null;
    /** 运营商代码；分组、挂样式用它，不要比较显示名。主题里恒有值。 */
    ispCode: NetworkIspCode | null;
    /** 是否当前选定目标；综合模式按服务端选择范围给出。 */
    selected: boolean;
    /** 目标测量/刷新状态。 */
    state: NetworkState;
    /** 当前延迟 ms；无有效样本 null。 */
    latencyMs: number | null;
    /** 当前丢包百分数；无有效样本 null。 */
    lossPct: number | null;
    /** 最后采样秒时间戳；未知 null。 */
    sampledAt: number | null;
    /** 测量年龄，秒；未知 null。 */
    ageSec: number | null;
    /** 目标状态年龄，秒；未知 null，不与测量年龄混用。 */
    statusAgeSec: number | null;
    /** 目标综合提醒档。 */
    severity: Severity;
}
/** 三网单格的回程线路档位：精品 / 优化 / 普通 / 国际绕行。 */
export type IspRouteTier = 'premium' | 'optimized' | 'standard' | 'weak';
/** 三网单格的回程线路标签（手动覆盖优先，其次 MTR 自动择优）。 */
export interface NetworkIspRoute {
    /** 完整线路名（如 CN2 GIA / 9929 / CMIN2 / 4837 / NTT）。 */
    label: string;
    /** 窄屏简短缩写（如 GIA / GT / CTG）。 */
    short: string;
    /** 线路档位，用于中性极简层级样式区分。 */
    tier: IspRouteTier;
    /** 来源：manual 手动指定 / auto-best 多探针自动择优 / auto 单探针自动识别。 */
    source: 'manual' | 'auto-best' | 'auto';
    /** MTR 识别出的原始标签（访客与手动覆盖时省略）。 */
    tag?: string | null;
    /** 最近一次 MTR 采样秒时间戳（访客视角省略）。 */
    sampledAt?: number | null;
    /** 同运营商探测到的候选线路总数（多探针时存在）。 */
    candidateCount?: number;
    /** 候选探测详情（访客视角已脱敏，不含源目标主机名）。 */
    candidates?: Array<{
        targetHost?: string;
        targetName: string;
        tag?: string | null;
        label: string;
        tier: IspRouteTier;
        sampledAt?: number | null;
    }>;
}
/**
 * 节点在电信、联通、移动其中一网的当前读数（三网显示用）。
 * 与节点综合同一规则，只限定在这一网的线路：新鲜线路等权平均，失败线路不算延迟、算丢包。
 * 不受节点指定线路影响；丢包是平均值，不是看板摘要 isps 里的「最差线路丢包」。
 */
export interface NetworkIspCurrent {
    /** 运营商代码。 */
    code: 'telecom' | 'unicom' | 'mobile';
    /** 显示名：智能汇总为电信、联通、移动；全站指定或单台锁定目标时为对应目标/网络显示名。 */
    isp: string;
    /** 这一网的测量状态，含义同节点综合（获取中、刷新失败时三格同节点一起变）。 */
    state: NetworkState;
    /** 当前延迟 ms；无成功样本或过期为 null。 */
    latencyMs: number | null;
    /** 最近一个完整小时的丢包百分数（与 trend24h 最后一格一致）；无样本或过期为 null。 */
    lossPct: number | null;
    /** 最新探测周期全部失败（无可用延迟样本）；用于区分「无响应」与「暂无」。 */
    unresponsive?: boolean;
    /** 最后采样秒时间戳；未知 null。 */
    sampledAt: number | null;
    /** 延迟提醒档。 */
    latencySeverity: Severity;
    /** 丢包提醒档。 */
    lossSeverity: Severity;
    /** 该节点这一网的线路数；读数已到（state 不是 loading / refresh-failed）而为 0，表示没有这一网的线路，显示未配置而不是暂无数据。 */
    targetCount: number;
    /** 本次读数用到的新鲜线路数。 */
    freshTargetCount: number;
    /** 这一网的线路，引用同一 NetworkView.targets 的 targetId。 */
    targetIds: string[];
    /** 当前生效的目标来源：auto 智能汇总 / global 全站默认 / override 单台锁定 / fallback 自动退回智能。 */
    source?: 'auto' | 'global' | 'override' | 'fallback';
    /** 当前这一网实际汇总的目标显示名（按访客脱敏策略处理）。 */
    targetNames?: string[];
    /** 当前这一网的回程线路标签（存在手动设置或有效 MTR 时出现）。 */
    route?: NetworkIspRoute;
    /** 这一网最近 24 个完整小时，形状与口径同 NetworkView.trend24h（当前小时不进图）；没数据的小时为 no-data，新机器早期如实为空。约每小时更新一次。 */
    trend24h: NetworkBucket[];
}
/** 一段网络趋势；按模型指定时窗，不让主题自己补桶。 */
export interface NetworkBucket extends TimeWindow {
    /** 延迟 ms；缺样本 null。 */
    latencyMs: number | null;
    /** 丢包百分数；缺样本 null。 */
    lossPct: number | null;
    /** 此段测量结果。 */
    state: 'measured' | 'unresponsive' | 'no-data';
    /** 综合提醒档。 */
    severity: Severity;
}
/** 首页/详情共用当前网络，外层批量请求成功不代表每个节点成功。 */
export interface NetworkView extends ReadValue {
    /** 本节点的实时状态。 */
    state: NetworkState;
    /** 当前延迟 ms；过期/无有效样本 null。 */
    latencyMs: number | null;
    /** 最近一个完整小时的丢包百分数（与 trend24h 最后一格一致）；过期/无有效样本 null。 */
    lossPct: number | null;
    /** 最新探测周期全部失败（无可用延迟样本）。 */
    unresponsive?: boolean;
    /** 最后采样秒时间戳；未知 null。 */
    sampledAt: number | null;
    /** 延迟提醒档。 */
    latencySeverity: Severity;
    /** 丢包提醒档。 */
    lossSeverity: Severity;
    /** 当前选择范围；SDK 不提供修改站点默认目标的能力。 */
    scope: {
        /** 综合/单目标。 */
        mode: 'aggregate' | 'target';
        /** 请求目标，综合 null。 */
        requestedTargetId: string | null;
        /** 实际目标，综合/无效 null。 */
        targetId: string | null;
        /** 实际目标名称，综合/无效 null。 */
        targetName: string | null;
    };
    /** 新鲜度和覆盖率，不能由主题重新猜测超时阈值。 */
    freshness: {
        /** 测量年龄秒，未知 null。 */
        ageSec: number | null;
        /** 过期线秒，未知 null。 */
        staleAfterSec: number | null;
        /** 本轮刷新失败。 */
        refreshFailed: boolean;
        /** 是否仍用同键旧成功值。 */
        usingLastSuccess: boolean;
        /** 新鲜目标数。 */
        freshTargetCount: number;
        /** 应参与目标数。 */
        eligibleTargetCount: number;
    };
    /** 实时、探测和历史读状态分别保留。 */
    readStatus: {
        /** 当前值读取。 */
        current: ReadValue;
        /** 探测状态读取。 */
        probe: ReadValue;
        /** 24 小时历史读取。 */
        history24h: ReadValue;
    };
    /** 目标提示列表，成功且无目标才为空。 */
    targets: CurrentTargetValue[];
    /** 三网当前读数，主题里恒为电信、联通、移动三项（顺序固定）；教育网、海外、其他线路不进三网，仍计入综合。 */
    isps: NetworkIspCurrent[];
    /** 近 24 小时均值 ms/百分数；尚无有效历史为 null。 */
    avg24h: {
        /** ms。 */
        latencyMs: number | null;
        /** 百分数。 */
        lossPct: number | null;
    } | null;
    /** 恒定 24 个完整小时桶，结束于当前整点，升序、缺小时补 null/no-data，不包含当前未完小时；按综合范围，不分三网。 */
    trend24h: NetworkBucket[];
}
/** 网络质量页面与节点页签共有时间范围。 */
export type NetworkQualityRange = '1h' | '6h' | '24h' | '7d' | '30d';
/** 官方归档粒度偏好；month 仅表达已有保存值，能否使用看 available。 */
export type NetworkGranularity = 'default' | 'm' | '5m' | 'h' | 'd' | 'month';
/** 可选范围及主控返回的门禁，不在浏览器推测套餐。 */
export interface NetworkRangesValue {
    /** 可选范围，按官方顺序。 */
    available: NetworkQualityRange[];
    /** 被拒绝的范围；原因由 format.availability/format.error 输出。 */
    denied: {
        /** 被拒绝范围。 */
        range: NetworkQualityRange;
        /** 门禁结果。 */
        availability: Availability;
        /** 安全原因码。 */
        reason: string;
    }[];
}
/** 已解码的健康条格，时间点为秒。 */
export interface NetworkHealthBucket extends TimeWindow {
    /** 沿用官方 24 段编码语义，SDK 完成解码。 */
    state: 'no-data' | 'ok' | 'latency-spike' | 'loss-warning' | 'loss-critical';
}
/** 看板单节点的摘要，防止主题重算“最近异常/三网快慢”。 */
export interface NetworkQualityNodeSummary {
    /** 最近异常秒时间戳；从未观察到为 null。 */
    lastIssueAt: number | null;
    /** 当前统计口径下的问题线路 ID。 */
    issues: string[];
    /** 各运营商已聚合读数；各线路均值，丢包按官方最差值口径。 */
    isps: {
        /** 运营商名。 */
        isp: string;
        /** 读数。 */
        reading: NetworkQualityReading;
    }[];
    /** 最快有效线路 ID；无有效读数 null。 */
    fastestTarget: string | null;
    /** 节点综合评分与分档。 */
    reading: NetworkQualityReading;
}
/** 网络看板节点模型，不能从看板可见推断 IP 详情可见。 */
export interface NetworkQualityNode {
    /** 节点 ID。 */
    sid: string;
    /** 名称。 */
    name: string;
    /** 地区。 */
    region: RegionView;
    /** 分组目录名称。 */
    groups: GroupView[];
    /** 在线状态。 */
    online: boolean;
    /** 本节点取数状态，批量请求内分别表达。 */
    readState: ReadValue;
    /** 按目标 ID 关联的当前口径读数；缺适用目标不制造假值。 */
    readings: Record<string, NetworkQualityReading>;
    /** 同一看板窗口下的 24 段健康。 */
    health: NetworkHealthBucket[];
    /** 每条适用线路自己的 24 段健康，不能把节点健康条复制到所有目标。 */
    targetHealth: Record<string, NetworkHealthBucket[]>;
    /** 已归纳的摘要。 */
    summary: NetworkQualityNodeSummary;
}
/** 看板顶部计数；查询结果给过滤后的计数，board 给全可见集合。 */
export interface NetworkQualitySummary {
    /** 总节点数。 */
    total: number;
    /** 在线节点数。 */
    online: number;
    /** 离线节点数。 */
    offline: number;
    /** 节点×目标适用线路数。 */
    lineCount: number;
    /** 在线节点中的问题线路数。 */
    issueLineCount: number;
}
/** 晚高峰支持情况及实际时区，不以开关掩盖历史不足。 */
export interface NetworkPeakValue {
    /** 此范围可计算晚高峰。 */
    supported: boolean;
    /** 北京时间开始/结束小时，官方 K8 固定 20:00–24:00。 */
    hours: [
        20,
        24
    ];
    /** K8 固定时区，与站点时区无关。 */
    timeZone: 'Asia/Shanghai';
    /** 不可用原因；支持时为 null。 */
    reason: 'insufficient-hourly-history' | 'unsupported' | null;
}
/** 运营商线路分组。 */
export interface NetworkIspGroup {
    /** 组稳定键。 */
    id: string;
    /** 运营商显示名称。 */
    name: string;
    /** 原始目标 ID，按官方顺序。 */
    targetIds: string[];
}
/** 网络看板完整模型；传输压缩元组不进入契约。 */
export interface NetworkQualityBoard extends TimeWindow {
    /** 所选范围。 */
    range: NetworkQualityRange;
    /** 生成秒时间戳。 */
    generatedAt: number;
    /** 24 段的间隔秒数。 */
    slotSeconds: number;
    /** 主控刷新看板节拍（秒）；旧主控 null。 */
    refreshSec?: number | null;
    /** 数据截至秒时间戳；旧主控 null。 */
    dataAsOf?: number | null;
    /** 目标目录。 */
    targets: NetworkTarget[];
    /** 全部当前可见节点。 */
    nodes: NetworkQualityNode[];
    /** 晚高峰语义。 */
    peak: NetworkPeakValue;
    /** 运营商展开目录。 */
    groupsByIsp: NetworkIspGroup[];
    /** 全站计数。 */
    summary: NetworkQualitySummary;
    /** SDK 已聚合的全网走势。 */
    fleetTrend: (NetworkHealthBucket & {
        /** 在线节点数。 */
        onlineCount: number;
        /** 丢包节点数。 */
        lossCount: number;
        /** 延迟突增节点数。 */
        spikeCount: number;
        /** 基线，ms；无有效值 null。 */
        baselineMs: number | null;
        /** 平时丢包节点中位基线（台数）；无基线 null。 */
        base?: number | null;
        /** 归一化柱高（0–1）。 */
        height?: number;
        /** 提醒档。 */
        severity: Severity;
    })[];
}
/** 已固定窗口的回看格；用于回看和播放，播放计时属于主题交互。 */
export interface NetworkQualitySlots extends TimeWindow {
    /** 所选范围。 */
    range: NetworkQualityRange;
    /** 每格秒数。 */
    step: number;
    /** 各格按同一时间窗口及目标 ID 对齐。 */
    slots: (TimeWindow & {
        /** 节点 ID → 目标 ID → 读数。 */
        readings: Record<string, Record<string, NetworkQualityReading>>;
    })[];
}
/** 看板读数模式；slot 的结束时刻必须来自同一 board.endAt。 */
export type NetworkReadMode = {
    /** 全区间。 */
    kind: 'all';
} | {
    /** 晚高峰。 */
    kind: 'peak';
} | {
    /** 回看格。 */
    kind: 'slot';
    /** 格序号 0–23。 */
    index: number;
    /** 固定窗口结束秒时间戳。 */
    endAt: number;
};
/** 看板过滤/分组/排序，SDK 负责业务计算和窗口对齐。 */
export interface NetworkQualityQuery {
    /** 名称/分组/线路搜索，省略为空。 */
    search?: string;
    /** 节点 ID 子集，省略全部，支持精确 sid。 */
    sids?: string[];
    /** 在线范围，省略站点默认。 */
    status?: 'all' | 'online' | 'offline';
    /** 只看问题；省略 false。 */
    issuesOnly?: boolean;
    /** 目标后台分组名；省略全部。 */
    targetGroup?: string;
    /** 列按运营商合并或按目标展开；省略 target。 */
    groupBy?: 'isp' | 'target';
    /** 排序列；目标/运营商列需要 id，缺值始终后置。 */
    sort?: {
        /** 指标。 */
        by: 'name' | 'score' | 'latency' | 'loss' | 'jitter' | 'lastIssue';
        /** 目标/组 ID，省略节点综合值。 */
        id?: string;
        /** 方向。 */
        dir: 'asc' | 'desc';
    };
    /** 统计模式，省略 all。 */
    mode?: NetworkReadMode;
}
/** 查询后看板模型；以同一窗口/模式重新计算摘要，非单纯过滤原始数组。 */
export interface NetworkQualityQueryValue extends NetworkQualityBoard {
    /** 实际生效统计模式；不支持 peak 时外层 availability=unsupported，不静默换口径。 */
    mode: NetworkReadMode;
    /** 当前展示列及成员目标，读数已合并，不要求主题按 ISP 求均值。 */
    columns: NetworkIspGroup[];
    /** 节点 ID → 展示列 ID → 合并读数。 */
    columnReadings: Record<string, Record<string, NetworkQualityReading>>;
}
/** 单目标曲线，所有数组与所属轴等长。 */
export interface NetworkQualityLine {
    /** 稳定目标 ID。 */
    targetId: string;
    /** 平均延迟 ms；缺样本 null。 */
    latencyMs: (number | null)[];
    /** 区间丢包百分数；缺样本 null。 */
    lossPct: (number | null)[];
    /** 最小延迟 ms；未请求范围带时整体 null。 */
    minLatencyMs: (number | null)[] | null;
    /** 最大延迟 ms；未请求范围带时整体 null。 */
    maxLatencyMs: (number | null)[] | null;
    /** 每桶丢包峰值百分数；缺数 null，不能替代区间均值。 */
    lossPeakPct: (number | null)[];
    /** 每桶首包 SYN 重传率（0–100%）；旧探针或未返回时 null。 */
    retransPct?: (number | null)[] | null;
    /** 整段最高丢包百分数；无数据 null。 */
    peakLossPct: number | null;
    /** 最后丢包秒时间戳；未观察到 null。 */
    lastLossAt: number | null;
}
/** SDK 合并后的异常时段；没有管理员告警事件。 */
export interface NetworkIncident extends TimeWindow {
    /** 异常种类。 */
    kind: 'loss' | 'latency-spike' | 'unresponsive';
    /** 相关目标。 */
    targetId: string;
    /** 最差丢包百分数；无该指标 null。 */
    worstLossPct: number | null;
    /** 延迟基线 ms；无法算基线 null。 */
    baselineMs: number | null;
    /** 最高延迟 ms；无成功点 null。 */
    maxLatencyMs: number | null;
}
/** 节点曲线（看板/卡片/抽屉共用）；只订阅已展示节点，批量与并发留 SDK。 */
export interface NetworkQualitySeries extends SeriesAxis {
    /** 节点 ID。 */
    sid: string;
    /** 所选范围。 */
    range: NetworkQualityRange;
    /** 各目标曲线。 */
    lines: NetworkQualityLine[];
    /** 按运营商合并的曲线；不要求主题再次聚合。 */
    ispLines: (NetworkQualityLine & {
        /** 运营商名。 */
        isp: string;
        /** 原始目标 ID。 */
        targetIds: string[];
    })[];
    /** 已合并异常时段。 */
    incidents: NetworkIncident[];
}
/** 多节点比较；最多 6 个，超限明确报 INVALID_QUERY，不静默截断。 */
export interface NetworkCompareValue extends TimeWindow {
    /** 共同适用目标。 */
    commonTargets: NetworkTarget[];
    /** 节点汇总、胜出数及同窗曲线。 */
    nodes: {
        /** 看板模型。 */
        node: NetworkQualityNode;
        /** 共同目标内最佳读数次数，同值沿用官方规则。 */
        wins: number;
        /** 节点曲线及其独立状态。 */
        series: Resource<NetworkQualitySeries>;
    }[];
}
/** 单目标跨节点比较；中位数由 SDK 求，不由主题拼接。 */
export interface NetworkTargetValue extends TimeWindow {
    /** 被比较目标。 */
    target: NetworkTarget;
    /** 跨节点中位数读数。 */
    median: NetworkQualityReading;
    /** 按官方排名排列的节点及同窗曲线。 */
    nodes: {
        /** 节点 ID。 */
        sid: string;
        /** 节点名称。 */
        name: string;
        /** 本目标读数。 */
        reading: NetworkQualityReading;
        /** 独立曲线状态。 */
        series: Resource<NetworkQualitySeries>;
    }[];
}
/** 网络质量页面入口；所有 endAt 参数为秒，省略时同一 range 会话共用最新 board.endAt。 */
export interface NetworkQualityApi {
    /** 时间范围权限。 */
    ranges: Store<NetworkRangesValue>;
    /** 看板，endAt 固定回看窗口。 */
    board(range: NetworkQualityRange, endAt?: number): ResourceStore<NetworkQualityBoard>;
    /** 回看格；复用 board 的 endAt，避免跨请求漂移。 */
    slots(range: NetworkQualityRange, endAt?: number): ResourceStore<NetworkQualitySlots>;
    /** 单节点同窗曲线，自动批量去重。 */
    series(sid: string, range: NetworkQualityRange, endAt?: number): ResourceStore<NetworkQualitySeries>;
    /** 业务过滤、分组与排序结果。 */
    query(range: NetworkQualityRange, query: NetworkQualityQuery): ResourceStore<NetworkQualityQueryValue>;
    /** 最多 6 节点共同线路对比。 */
    compare(sids: string[], range: NetworkQualityRange, endAt?: number): ResourceStore<NetworkCompareValue>;
    /** 一个目标跨节点结果。 */
    target(targetId: string, range: NetworkQualityRange, endAt?: number): ResourceStore<NetworkTargetValue>;
}
/** 节点归档统计，先每目标计算再等权，不把失败探测当缺数。 */
export interface NodeNetworkSummary {
    /** 平均延迟 ms；无成功点 null。 */
    latencyMs: number | null;
    /** 平均丢包百分数；无样本 null。 */
    lossPct: number | null;
    /** 平均成功百分数，输出 0–100；无样本 null。 */
    successPct: number | null;
    /** 相邻有效延迟差绝对值均值 ms，缺口/失败断开；不可算 null。 */
    jitterMs: number | null;
    /** 延迟分位数 ms 与有效样本数。 */
    percentiles: {
        /** P50，无样本 null。 */
        p50: number | null;
        /** P95。 */
        p95: number | null;
        /** P99。 */
        p99: number | null;
        /** 有效样本个数。 */
        count: number;
    };
}
/** 归档极值与连续失败，文字交给 format.networkAnomaly。 */
export interface NetworkAnomaly extends TimeWindow {
    /** 异常类型。 */
    kind: 'max-latency' | 'max-loss' | 'consecutive-failure';
    /** 目标 ID。 */
    targetId: string;
    /** 延迟 ms / 丢包百分数 / 连续失败点数，按 kind 区分。 */
    value: number;
}
/** 单目标节点归档曲线与趋势。 */
export interface NodeNetworkTargetValue {
    /** 目录项。 */
    target: NetworkTarget;
    /** 有有效采样、全失败、无数据。 */
    state: 'measured' | 'unresponsive' | 'no-data';
    /** 延迟 ms，缺数/失败 null。 */
    latencyMs: (number | null)[];
    /** 成功百分数，失败为 0、缺数 null。 */
    successPct: (number | null)[];
    /** 最小延迟 ms，缺数 null。 */
    minLatencyMs: (number | null)[];
    /** 最大延迟 ms，缺数 null。 */
    maxLatencyMs: (number | null)[];
    /** 该目标统计。 */
    summary: NodeNetworkSummary;
    /** 所选范围等分 24 段，缺桶显式补空，不等同恒定 24 小时。 */
    buckets: NetworkBucket[];
}
/** 归档查询，图表缩放/导出不属于此契约。 */
export interface NodeNetworkQuery {
    /** 时间范围。 */
    range: NetworkQualityRange;
    /** 仅某目标；省略为全部。 */
    targetId?: string;
    /** 请求粒度；省略 default。 */
    granularity?: NetworkGranularity;
    /** 最差 10 目标；省略 false。 */
    worst?: boolean;
    /** 对比目标，最多 3 个；超限报 INVALID_QUERY。 */
    targets?: string[];
}
/** 节点归档结果；筛选及排序已完成。 */
export interface NodeNetworkHistoryValue extends SeriesAxis {
    /** 当前范围。 */
    range: NetworkQualityRange;
    /** 粒度可用性与实际采用值；保存偏好不可用不能悄悄覆盖保存值。 */
    granularity: {
        /** 请求偏好。 */
        requested: NetworkGranularity;
        /** 当前可选。 */
        available: NetworkGranularity[];
        /** 实际粒度。 */
        effective: NetworkGranularity;
        /** 此请求偏好能否使用。 */
        requestedAvailable: boolean;
    };
    /** 已过滤/排序目标。 */
    targets: NodeNetworkTargetValue[];
    /** 所选目标统计。 */
    summary: NodeNetworkSummary;
    /** 极值及连续失败。 */
    anomalies: NetworkAnomaly[];
}
/** 节点网络页签独立门禁与归档能力。 */
export interface NodeNetworkQualityApi {
    /** Ping/TCPing 目标目录。 */
    targets: ResourceStore<NetworkTarget[]>;
    /** 单/全目标、粒度、最差目标及对比共同查询入口。 */
    history(query: NodeNetworkQuery): ResourceStore<NodeNetworkHistoryValue>;
}
/** 风险等级；未知不当作低风险。 */
export type IpRiskLevel = 'low' | 'medium' | 'high' | 'unknown';
/** 一次已保存的游客 IP 风险评分，秒时间统一由模型层转换。 */
export interface IpRiskSample {
    /** 查询秒时间戳；未记录为 null。 */
    queriedAt: number | null;
    /** 风险分 0–100；未知等级且无置信度时为 null。 */
    score: number | null;
    /** 风险等级。 */
    level: IpRiskLevel;
    /** 置信度 0–100；未知 null。 */
    confidence: number | null;
}
/** IP 属性判断；只公开已投影的三态，不公开服务商原始证据。 */
export interface IpSignal {
    /** 官方合并的属性类别。 */
    kind: 'datacenter' | 'hosting' | 'proxy' | 'vpn' | 'tor' | 'anonymous' | 'threat' | 'attacker' | 'abuser';
    /** 检出、明确未检出、未知。 */
    state: 'detected' | 'not-detected' | 'unknown';
}
/** IP 地理与风险模型，须同时有节点详情及 IP 页签权限；不含真实 IP/hostname/ASN。 */
export interface IpInfoValue extends ReadValue {
    /** 最近结果查询秒时间戳；未知 null。 */
    queriedAt: number | null;
    /** 公开近似位置，点位许可由同一模型决定。 */
    location: {
        /** 国家码；未知 null。 */
        countryCode: string | null;
        /** 中文国家名；未知 null。 */
        countryName: string | null;
        /** 地区名称；未知 null。 */
        region: string | null;
        /** 城市名称；未知 null。 */
        city: string | null;
        /** 纬度 °；未确认/不可公开 null。 */
        latitude: number | null;
        /** 经度 °；未确认/不可公开 null。 */
        longitude: number | null;
        /** 位置有效、待确认或未知。 */
        state: 'confirmed' | 'unconfirmed' | 'unknown';
        /** 是否可绘点，避免主题自行根据坐标猜有效性。 */
        canPlot: boolean;
        /** 与面板地区标注是否一致；任一无法判定 null。 */
        matchesNodeRegion: boolean | null;
        /** 公开城市级 IANA 时区名称（如 Asia/Hong_Kong）；未知 null。 */
        timezone?: string | null;
    };
    /** 地理数据署名，不含查询参数/身份信息。 */
    attributions: {
        /** 署名文字。 */
        text: string;
        /** 安全来源地址；无可用地址 null。 */
        href: string | null;
    }[];
    /** 风险分、变化与历史，未知结果不能冒充有效 0 分。 */
    risk: IpRiskSample & {
        /** 评分可用性。 */
        state: 'known' | 'unknown';
        /** 已保存历史，按时间升序；没有历史为空。 */
        history: IpRiskSample[];
        /** 较上次有效分数变化（百分点）；不可比 null。 */
        deltaFromPrevious: number | null;
    };
    /** 属性与风险依据。 */
    signals: IpSignal[];
    /** 已投影的多来源冲突标志；不能判断 null。 */
    hasConflict: boolean | null;
}
/** 平台原始诊断已去除，只保留公开结果状态。 */
export type PlatformStatus = 'unlocked' | 'restricted' | 'blocked' | 'banned' | 'failed' | 'unexpected' | 'network-error' | 'error' | 'unknown';
/** 平台显示归类；由 status 映射，不让各主题自定。 */
export type PlatformKind = 'ok' | 'partial' | 'no' | 'unknown';
/** 公开平台单次结果。 */
export interface PlatformResult {
    /** 检测秒时间戳；未知 null。 */
    checkedAt: number | null;
    /** 公开结果状态。 */
    status: PlatformStatus;
    /** 归一化种类。 */
    kind: PlatformKind;
    /** 识别的地区名称；无地区信息 null。 */
    region: string | null;
}
/** 平台分类/计数模型。 */
export interface PlatformCounts {
    /** 全部平台数。 */
    total: number;
    /** 可用数。 */
    available: number;
    /** 受限数。 */
    restricted: number;
    /** 未解锁/被封禁数。 */
    unavailable: number;
    /** 未知或检测错误数。 */
    unknown: number;
}
/** 一个公开平台，保留地区检测的独立 ID，不混成一项。 */
export interface PlatformView {
    /** 稳定平台 ID。 */
    id: string;
    /** 业务名称。 */
    name: string;
    /** 品牌图标语义键；无素材 null。 */
    brand: string | null;
    /** 服务分类键。 */
    group: string;
    /** 官方分类名称，主题不需要再维护分组键到文字的映射。 */
    groupName: string;
    /** 是否常用平台。 */
    popular: boolean;
    /** 是否 AI 服务分类（平台检测结果，不是内置 AI 能力）。 */
    ai: boolean;
    /** 本次结果。 */
    current: PlatformResult;
    /** 上次同范围结果；不可比 null。 */
    previous: PlatformResult | null;
    /** 变化种类；不具可比历史为 incomparable。 */
    change: 'same' | 'gained' | 'lost' | 'other' | 'incomparable';
    /** 最多 7 次同范围时间线；某次未出现此平台的结果为 null。 */
    timeline: {
        /** 秒时间戳。 */
        checkedAt: number;
        /** 那次结果。 */
        result: PlatformResult | null;
    }[];
}
/** 保存的检测报告摘要；禁止以正在检测状态覆盖旧报告时间。 */
export interface PlatformReportValue {
    /** 公开报告标识。 */
    id: string;
    /** 检测秒时间戳。 */
    checkedAt: number;
    /** 协议族；旧报告未知时 unknown。 */
    family: 'ipv4' | 'ipv6' | 'dual' | 'unknown';
    /** 检测覆盖的分组键。 */
    groups: string[];
    /** 检测平台 ID 集合，用于判定范围可比。 */
    platformIds: string[];
    /** 本次计数。 */
    counts: PlatformCounts;
}
/** 单个出口协议族（IPv4 / IPv6）的公开流媒体检测结果。 */
export interface StreamingFamilyValue {
    /** 出口协议族。 */
    family: 'ipv4' | 'ipv6' | 'dual' | 'unknown';
    /** 该出口最近一次成功报告；无报告 null。 */
    report: PlatformReportValue | null;
    /** 该出口各平台结果。 */
    platforms: PlatformView[];
    /** 全部平台计数。 */
    counts: PlatformCounts;
    /** 常用平台计数。 */
    popularCounts: PlatformCounts;
    /** 最近一次检测是否跳过该出口。 */
    skipped: boolean;
}
/** 平台公开报告；与 IP 数据分开请求、分开失败、分开刷新。 */
export interface StreamingUnlockValue extends ReadValue {
    /** 最新成功公开报告；从无报告 null，最近尝试失败可保留旧报告。 */
    report: PlatformReportValue | null;
    /** 平台业务模型；无成功报告时为空但不能当作本轮检测成功。 */
    platforms: PlatformView[];
    /** 全部平台计数。 */
    counts: PlatformCounts;
    /** 常用平台计数。 */
    popularCounts: PlatformCounts;
    /** 多出口节点（如同时具备 IPv4 与 IPv6 出口）的按出口拆分结果；单出口或旧主控省略。 */
    families?: StreamingFamilyValue[];
    /** 同 family、同分组、同平台集合的上次报告比较。 */
    comparison: {
        /** 是否可比。 */
        available: boolean;
        /** 变化总数，不可比 null。 */
        changes: number | null;
        /** 恢复数，不可比 null。 */
        gained: number | null;
        /** 变不可用数，不可比 null。 */
        lost: number | null;
        /** 其他变化数，不可比 null。 */
        other: number | null;
    };
    /** 最多 7 次公开历史，时间升序。 */
    history: PlatformReportValue[];
    /** 与当前范围一致的历史子集。 */
    comparableHistory: PlatformReportValue[];
    /** 最新尝试的安全状态；未尝试 null，不含 info/error 原文。 */
    lastAttempt: {
        /** 执行结果。 */
        state: 'running' | 'completed' | 'failed' | 'cancelled' | 'unknown';
        /** 完成秒时间戳；未完成/未知 null。 */
        finishedAt: number | null;
    } | null;
}
/** 平台筛选，不触发检测或外部重查。 */
export interface StreamingQuery {
    /** 分类；省略 popular。 */
    category?: 'popular' | 'all' | 'ai' | 'changes';
    /** 状态筛选；省略 all。 */
    status?: 'all' | PlatformKind;
    /** 平台名/地区搜索；省略空。 */
    search?: string;
}
/** 过滤平台与菜单计数。 */
export interface StreamingQueryValue {
    /** 结果平台。 */
    platforms: PlatformView[];
    /** 在其他筛选条件下各类别数量。 */
    categoryCounts: Record<NonNullable<StreamingQuery['category']>, number>;
    /** 在其他筛选条件下各状态数量。 */
    statusCounts: Record<'all' | PlatformKind, number>;
    /** 当前报告摘要；无报告 null。 */
    report: PlatformReportValue | null;
}
/** 平台资源的查询派生仓，与母仓共享读取和门禁。 */
export interface StreamingUnlockStore extends ResourceStore<StreamingUnlockValue> {
    /** 按分类/状态/文字搜索，保留母仓失败与过期状态。 */
    query(query: StreamingQuery): ResourceStore<StreamingQueryValue>;
}
/** 游客网卡，名称已按官方规则掩码。 */
export interface NetworkDeviceView {
    /** 本节点内稳定的公开设备标识，不承诺原始网卡名。 */
    id: string;
    /** 可显示的掩码名称。 */
    displayName: string;
    /** 开机以来下载 B；无采样 null。 */
    inTotal: number | null;
    /** 开机以来上传 B；无采样 null。 */
    outTotal: number | null;
    /** 两方向总计 B；任一未知时 null。 */
    total: number | null;
    /** 虚拟接口分类。 */
    isVirtual: boolean;
    /** 是否计入当前统计。 */
    selected: boolean;
}
/** 分区 inode 使用情况。 */
export interface InodeValue {
    /** 已用个数；未知 null。 */
    used: number | null;
    /** 总个数；未知 null。 */
    total: number | null;
    /** 百分数；无法计算 null。 */
    usage: number | null;
}
/** 服务器分类后的磁盘分区，不允许主题重复挂载去重/汇总。 */
export interface DiskView extends UsageValue {
    /** 公开挂载标识。 */
    mountId?: string;
    mount: string;
    /** 文件系统；未知 null。 */
    filesystem: string | null;
    /** ZFS 池公开名称；不适用 null。 */
    pool: string | null;
    /** 主分区/启动/镜像/小分区/数据集/其他。 */
    kind: 'main' | 'boot' | 'image' | 'small' | 'dataset' | 'other';
    /** 服务端磁盘告警标志。 */
    alert: boolean;
    /** 硬盘详情提醒档，与首页同为 80% 起警告、90% 起危险。 */
    severity: Severity;
    /** inode；不支持或无数据为 null。 */
    inodes: InodeValue | null;
    /** 是否展示 inode 警告，按官方 isAlert/有效 inode 规则。 */
    showInodeWarning: boolean;
}
/** 磁盘 I/O 指标。 */
export interface DiskIo extends ReadValue {
    /** 读速度 B/s；无值 null。 */
    readSpeed: number | null;
    /** 写速度 B/s；无值 null。 */
    writeSpeed: number | null;
    /** 读写操作次数/s；无值 null。 */
    iops: number | null;
    /** 平均等待 ms；无值 null。 */
    awaitMs: number | null;
}
/** 详情扩展，独立详情源完整帧与首屏由 SDK 合并。 */
export interface NodeDetailValue {
    /** 与首页同口径，缺值显式，不要求主题自行补全。 */
    view: NodeView;
    /** 主列表磁盘。 */
    disks: DiskView[];
    /** 主分区；无有效主分区 null。 */
    principalDisk: DiskView | null;
    /** 其他挂载。 */
    otherDisks: DiskView[];
    /** 其他挂载按分类计数。 */
    otherDiskCounts: Partial<Record<DiskView['kind'], number>>;
    /** 容器环境提示标志。 */
    containerLike: boolean;
    /** I/O 独立读取状态。 */
    diskIo: DiskIo;
    /** 游客网卡及统计选择。 */
    networkDevices: {
        /** 设备列表；读取失败见 readState。 */
        items: NetworkDeviceView[];
        /** 物理接口 ID，用于展开分组。 */
        physicalIds: string[];
        /** 虚拟接口 ID。 */
        virtualIds: string[];
        /** 物理数。 */
        physicalCount: number;
        /** 虚拟数。 */
        virtualCount: number;
        /** 读取状态。 */
        readState: ReadValue;
        /** 自动/手动和配置未解析的兜底状态。 */
        selection: {
            /** 选择方式。 */
            mode: 'auto' | 'manual' | 'unknown';
            /** 已掩码设备名称。 */
            displayNames: string[];
            /** 最终有效性。 */
            state: 'selected' | 'fallback' | 'unresolved' | 'unknown';
        };
    };
    /** 连接数；某项无采样为 null。 */
    connections: {
        /** TCP 总数。 */
        tcp: number | null;
        /** UDP 总数。 */
        udp: number | null;
        /** TCP 已建立。 */
        tcpEstablished: number | null;
        /** TCP 监听。 */
        tcpListen: number | null;
    };
    /** 带宽仪表统一使用 B/s，bits/bytes 显示只由 format.speed 转换。 */
    networkGauge: {
        /** 当前总速度 B/s；未知 null。 */
        value: number | null;
        /** 自动档位上限 B/s；未知 null。 */
        max: number | null;
        /** 固定数值单位。 */
        unit: 'B/s';
    };
}
/** 资源历史范围，与官方一致。 */
export type HistoryRange = '10min' | '1h' | '24h' | '7d' | '30d' | '60d';
/** 曲线缺口/短桥接提示；仅元数据，不能改写真实 null。 */
export interface HistoryGap {
    /** 起点毫秒。 */
    from: number;
    /** 终点毫秒。 */
    to: number;
    /** 是否仅可作为短桥接显示。 */
    bridgeAllowed: boolean;
}
/** 带宽或资源历史，load 指使用率而非 Load Average。 */
export interface HistorySeries extends SeriesAxis {
    /** 当前范围。 */
    range: HistoryRange;
    /** 曲线用途。 */
    kind: 'speed' | 'load';
    /** 速度 B/s；非 speed 为 null，点缺数为 null。 */
    inSpeed: (number | null)[] | null;
    /** 速度 B/s；非 speed 为 null。 */
    outSpeed: (number | null)[] | null;
    /** CPU 百分数；非 load 为 null。 */
    cpu: (number | null)[] | null;
    /** 内存百分数；非 load 为 null。 */
    memory: (number | null)[] | null;
    /** SWAP 百分数；非 load 为 null，未开 SWAP 的点为 null。 */
    swap: (number | null)[] | null;
    /** 原始采样与窗口信息。 */
    meta: {
        /** 窗口秒数。 */
        windowSeconds: number;
        /** 来源实际采样间隔 ms；未知 null。 */
        sampleIntervalMs: number | null;
        /** 最近有效采样秒时间戳；无样本 null。 */
        lastSampleAt: number | null;
    };
    /** 缺口，保留离线前真实记录；桥接只是显示提示。 */
    gaps: HistoryGap[];
}
/** 硬盘历史范围。 */
export type DiskHistoryRange = '7d' | '30d' | '90d' | 'all';
/** 已按共同横轴对齐的多分区历史。 */
export interface DiskHistoryValue extends SeriesAxis {
    /** 主分区标识；无主分区 null。 */
    principalMount: string | null;
    principalMountId?: string | null;
    /** 各分区曲线；不可读由外层资源表达。 */
    series: {
        /** 分区标识。 */
        mountId?: string;
        mount: string;
        /** 百分数数组，缺口 null。 */
        usage: (number | null)[];
        /** 各时刻总量 B，未知 null。 */
        total: (number | null)[];
        /** 实际可写空间（字节），旧点及缺口为 null。 */
        available?: (number | null)[];
        /** 是否沿用旧算法，缺口为 null。 */
        legacyCalculation?: (boolean | null)[];
        /** 缺口/桥接元数据。 */
        gaps: HistoryGap[];
    }[];
}
/** 单节点独立仓；可用于不在首页集合中的有效分享节点。 */
export interface NodeHandle {
    /** 实时公共模型；同步消费详情首屏；首页订阅不足以替代详情源。 */
    view: ResourceStore<NodeView>;
    /** 完整详情，撤权或 404 时立即清空并停源。 */
    detail: ResourceStore<NodeDetailValue>;
    /** 当前网络，沿用本节点独立读状态。 */
    network: ResourceStore<NetworkView>;
    /** 单节点资产；资产不可见时门禁非 ok。 */
    value: ResourceStore<NodeValue>;
    /** 月度/当期流量模型。 */
    traffic: ResourceStore<NodeTrafficValue> & {
        /** 切换当前视图并同步本页 URL；不写后端配置。 */
        setView(view: TrafficView): void;
    };
    /** 等距带宽/资源历史；同参数共享资源。 */
    history(range: HistoryRange, kind: 'speed' | 'load'): ResourceStore<HistorySeries>;
    /** 小时/日/月流量历史，保留时区和真实桶边界。 */
    trafficHistory(granularity: TrafficGranularity): ResourceStore<TrafficHistoryValue>;
    /** 硬盘历史及主分区映射。 */
    diskHistory(range: DiskHistoryRange): ResourceStore<DiskHistoryValue>;
    /** 网络归档与派生分析。 */
    networkQuality: NodeNetworkQualityApi;
    /** IP 公开结果；详情与 IP 页签均允许才可用。 */
    ipInfo: ResourceStore<IpInfoValue>;
    /** 平台公开检测结果；另受插件门禁。 */
    streamingUnlock: StreamingUnlockStore;
}
/** 公开服务总体状态。 */
export type ServiceState = 'operational' | 'degraded' | 'outage' | 'unknown';
/** 历史桶的质量，与当前服务状态维度分开。 */
export type ServiceQuality = 'stable' | 'degraded' | 'critical' | 'no-data';
/** 单服务可选范围；默认 7d。 */
export type ServiceRange = '24h' | '7d' | '90d';
/** 服务历史桶，仅成功探测参与平均响应。 */
export interface ServiceHistoryBucket extends TimeWindow {
    /** 此桶状态。 */
    state: ServiceState;
    /** 此桶质量。 */
    quality: ServiceQuality;
    /** 可用率百分数；无有效统计 null。 */
    availabilityPct: number | null;
    /** 覆盖率百分数；无有效分母 null。 */
    coveragePct: number | null;
    /** 平均响应 ms；无成功探测 null。 */
    latencyMs: number | null;
}
/** 已投影的服务事件，不含管理员通知/告警规则。 */
export interface ServiceIncident {
    /** 服务公开 key。 */
    serviceKey: string;
    /** 服务名称。 */
    serviceName: string;
    /** 事件当前状态。 */
    status: 'ongoing' | 'resolved';
    /** 事件种类，标题/解释统一经 format.serviceIncident。 */
    kind: 'degraded' | 'outage' | 'unknown';
    /** 开始秒时间戳。 */
    startedAt: number;
    /** 恢复秒时间戳；未恢复 null。 */
    resolvedAt: number | null;
    /** 持续秒数，进行中的事件由仓更新。 */
    duration: number;
    /** 恢复且持续 <300 秒，沿用服务端判定。 */
    brief: boolean;
}
/** 仅启用且主动公开的 HTTP 服务。 */
export interface PublicServiceValue {
    /** 服务公开 key，不是内部目标 ID。 */
    key: string;
    /** 站长配置的业务名称。 */
    name: string;
    /** 站长配置的说明；未填写为空串。 */
    description: string;
    /** 当前状态，显示文案经 format.serviceState。 */
    state: ServiceState;
    /** 官方状态解释所需的语义；不能只用 degraded 丢掉异常确认/恢复确认区别。 */
    statusReason: 'normal' | 'partial-failure' | 'confirming-failure' | 'recovering' | 'unreachable' | 'awaiting-data';
    /** 服务详情公开地址，与 router.href('service-status', { key }) 相同；主题未接管时是官方页面。 */
    href: string;
    /** 90 天可用率百分数；无有效统计 null。 */
    availabilityPct: number | null;
    /** 90 天覆盖率百分数；未知 null。 */
    coveragePct: number | null;
    /** 最近一次检测秒时间戳；未知 null。 */
    checkedAt?: number | null;
    /** 最近一次成功响应延迟 ms；无样本 null。 */
    latencyMs?: number | null;
    /** 90 天平均响应延迟 ms；无样本 null。 */
    avgLatency90d?: number | null;
    /** 90 天历史健康条，保留质量和状态。 */
    history: ServiceHistoryBucket[];
}
/** 总体可用率由服务端统计分子/分母汇总，不能平均各服务百分比。 */
export interface ServiceStatusOverview {
    /** 服务状态站点名称。 */
    siteName: string;
    /** 总体状态，标题和说明经 format.serviceOverall。 */
    state: ServiceState;
    /** 公开服务总数。 */
    serviceCount: number;
    /** 正常服务数。 */
    operationalCount: number;
    /** 90 天总体可用率百分数；无可靠数据 null。 */
    availabilityPct: number | null;
    /** 总体覆盖率百分数；未知 null。 */
    coveragePct: number | null;
    /** 覆盖率 >=80% 为 true，沿用官方“具有代表性”规则。 */
    representative: boolean;
    /** 数据质量状态，不与服务总体状态混用。 */
    coverageState: 'representative' | 'accumulating' | 'no-data';
    /** 所有公开服务。 */
    services: PublicServiceValue[];
    /** 当前优先展示的未恢复事件；无事件 null。 */
    currentIncident: ServiceIncident | null;
    /** 近 30 天非短暂事件，最多 5 条。 */
    recentIncidents: ServiceIncident[];
    /** 同条件全部事件数，供“更多”展示。 */
    recentIncidentTotal: number;
    /** 探测间隔秒数；未知 null。 */
    intervalSec?: number | null;
    /** 生成秒时间戳。 */
    generatedAt: number;
}
/** 单服务所选区间的汇总，主题无需计算故障次数。 */
export interface ServiceSummary {
    /** 可用率百分数；无可靠数据 null。 */
    availabilityPct: number | null;
    /** 覆盖率百分数；未知 null。 */
    coveragePct: number | null;
    /** 平均成功响应 ms；无成功点 null。 */
    latencyMs: number | null;
    /** 覆盖是否具有代表性。 */
    representative: boolean;
    /** 非 brief 且开始时刻在所选窗口内的故障数。 */
    incidentCount: number;
}
/** 单服务详情，范围之间不得复用错误旧数据。 */
export interface ServiceStatusDetail extends TimeWindow {
    /** 服务公开信息。 */
    service: PublicServiceValue;
    /** 实际范围。 */
    range: ServiceRange;
    /** 所选区间汇总。 */
    summary: ServiceSummary;
    /** 完整质量桶。 */
    history: ServiceHistoryBucket[];
    /** 等距响应时间曲线；缺数据/失败 null，不画成 0 ms。 */
    latencySeries: SeriesAxis & {
        /** 响应 ms，和 t 等长。 */
        latencyMs: (number | null)[];
    };
    /** 全部公开事件，含短暂波动。 */
    incidents: ServiceIncident[];
    /** 排除短暂波动后的主要事件，供默认展开前 10 条。 */
    notableIncidents: ServiceIncident[];
    /** 被合并显示的短暂事件数。 */
    briefIncidentCount: number;
    /** 生成秒时间戳。 */
    generatedAt: number;
}
/** 服务状态数据；主题声明 service-status 即接管总览与单服务详情页，不声明也可把数据放进自己的页面。 */
export interface ServiceStatusApi {
    /** 页面可见时按现有每分钟周期刷新，隐藏/最后取消即停止；失败保留同键旧结果。 */
    overview: ResourceStore<ServiceStatusOverview>;
    /** 有效公开 key 对应的服务仓；404 清空，不能沿用上一服务。 */
    service(key: string): {
        /** 默认 7d，所选范围共享来源。 */
        history(range?: ServiceRange): ResourceStore<ServiceStatusDetail>;
    };
}
/** 可接管页面名；service-status 含服务状态总览与单服务详情（params.key）。 */
export type ThemePage = 'home' | 'node' | 'network-quality' | 'service-status';
/** 可描述门禁的公开页面名（与可接管页面同一集合；是否接管看 config.pages）。 */
export type PublicPage = ThemePage;
/** 节点公开页签；路由监控仅实验占位，不承诺稳定数据。 */
export type NodeTab = 'overview' | 'network-quality' | 'ip-info' | 'mtr-monitor';
/** 首页视图。 */
export type HomeView = 'card' | 'list';
/** 亮暗选择。 */
export type ColorPreference = 'light' | 'dark' | 'system';
/** 已按游客权限、顺序与链接安全规则解析的导航项。 */
export interface NavItem {
    /** 稳定项 ID。 */
    id: string;
    /** 站长/服务端业务名称。 */
    label: string;
    /** 站内绝对路径或安全站外地址。 */
    href: string;
    /** Tabler/语义图标键；未设 null。 */
    icon: string | null;
    /** 是否新窗口。 */
    newWindow: boolean;
    /** 导航项种类：内置页或站长自定义链接。 */
    kind?: 'builtin' | 'link';
    /** 当前主题接管时为 true，否则整页跳转。 */
    themeRoute: boolean;
}
/** 公开页脚链接。 */
export interface FooterLink {
    /** 业务名称。 */
    text: string;
    /** 已校验地址。 */
    url: string;
    /** 图标；未设 null。 */
    icon: string | null;
    /** 新窗口打开。 */
    newWindow: boolean;
}
/** 壁纸当前设备/亮暗的默认解析配置，不包含代理协议细节。 */
export interface WallpaperConfig {
    /** 站长默认开关。 */
    enabled: boolean;
    /** 解析的壁纸地址；无壁纸 null。 */
    url: string | null;
    /** 亮度百分数 0–100。 */
    brightness: number;
    /** 模糊 px。 */
    blurPx: number;
    /** 是否固定背景。 */
    fixed: boolean;
    /** 铺法。 */
    size: 'cover' | 'contain' | 'repeat';
    /** 加载前底色；未设空串。 */
    dominantColor: string;
}
/** 壁纸资源状态；请求、取消、随机来源及代理解析均由 SDK 负责。 */
export interface WallpaperValue extends WallpaperConfig {
    /** 无壁纸、图片、视频。 */
    kind: 'none' | 'image' | 'video';
    /** 加载阶段，不以未加载图片冒充 ready。 */
    state: 'disabled' | 'loading' | 'ready' | 'error';
    /** 已解析且可显示的最终地址；未就绪 null。 */
    readyUrl: string | null;
    /** 视频封面；没有 null。 */
    poster: string | null;
}
/** 毛玻璃最终语义，百分数归一；饱和度使用倍率避免 200% 与指标百分数混淆。 */
export interface GlassValue {
    /** 是否启用。 */
    enabled: boolean;
    /** 模糊 px，0–30。 */
    blurPx: number;
    /** 亮色不透明度百分数 0–100。 */
    lightOpacity: number;
    /** 暗色不透明度百分数 0–100。 */
    darkOpacity: number;
    /** 饱和度倍率 0–2，1 为原色。 */
    saturationRatio: number;
    /** 日间自动提亮。 */
    dayAutoLift: boolean;
}
/** 配色预设，来源为官方同一目录。 */
export interface BrandingPreset {
    /** 稳定 ID。 */
    id: string;
    /** 预设名称。 */
    name: string;
    /** 品牌颜色。 */
    brandColor: string;
    /** 亮色表面色。 */
    surfaceColor: string;
    /** 暗色表面色。 */
    surfaceColorDark: string;
}
/** 最终生效外观；变化包括设备、明暗、站点默认和访客本机覆盖。 */
export interface AppearanceValue {
    /** 实际亮暗。 */
    mode: 'light' | 'dark';
    /** 最终品牌色。 */
    brandColor: string;
    /** 亮色表面色。 */
    surfaceColor: string;
    /** 暗色表面色。 */
    surfaceColorDark: string;
    /** 深色强调色覆盖；未覆盖 null。 */
    darkAccentOverride: string | null;
    /** 当前预设 ID；自定义或未知 null。 */
    brandingPresetId: string | null;
    /** 生效玻璃设置。 */
    glass: GlassValue;
    /** 生效壁纸，包含加载状态。 */
    wallpaper: WallpaperValue;
    /** 公开 CSS 原文；站长未配置 null，主题可选采用，无须解析官方选择器。 */
    customCss: string | null;
    /** 本机是否关闭公开 CSS。 */
    customCssOff: boolean;
    /** 页面过渡开关。 */
    pageTransitions: boolean;
}
/** 本机外观选择；不写站点配置，也不包含账号偏好。 */
export interface AppearancePreferences {
    /** 选择的预设；null 使用站点默认。 */
    brandingPresetId: string | null;
    /** 壁纸本机开关；null 使用站点默认。 */
    wallpaperEnabled: boolean | null;
    /** 玻璃本机开关；null 使用站点默认。 */
    glassEnabled: boolean | null;
    /** 本机关闭公开 CSS；null 使用站点默认。 */
    customCssOff: boolean | null;
}
/** 外观仓；外观仅由主题选择采用，不强行注入官方 DOM/CSS。 */
export interface AppearanceApi extends Store<AppearanceValue> {
    /** 修改本机覆盖，未传键不变。 */
    setPreferences(patch: Partial<AppearancePreferences>): void;
    /** 恢复站点外观；清除官方游客外观覆盖，不删除主题私有 storage。 */
    resetPreferences(): void;
}
/** 盘点中的游客功能/插件固定键；不透传任意插件 ID 或管理员插件。
 * 表示当前游客上下文的可用性；节点/分享门禁仍由各资源独立表达。
 * 字段显隐、地图装饰、页脚链接等展示细项继续读 ThemeConfig，不作为独立功能。
 */
export type FeatureKey = 
/** 游客资产预览。 */
'asset-preview'
/** 普通标签；不控制购买同款入口。 */
 | 'tags'
/** IP 地理与风险信息。 */
 | 'ip-info'
/** 流媒体解锁插件，须同时满足 IP 信息门禁。 */
 | 'streaming-unlock'
/** 网络质量看板；节点网络门禁另见 nodePage 与节点资源。 */
 | 'network-quality'
/** 公开服务状态。 */
 | 'service-status'
/** 首页节点情况区。 */
 | 'nodes-overview'
/** 首页网络情况区，独立于网络探测门禁。 */
 | 'network-overview'
/** 地区标签区。 */
 | 'region'
/** 地区地图，合成设备显隐；不承诺 3D 绘制能力。 */
 | 'region-map'
/** 公开路由监控；数据契约仍属 experimental。 */
 | 'route-monitor'
/** 生效壁纸。 */
 | 'wallpaper'
/** 生效毛玻璃。 */
 | 'glass'
/** 公开自定义 CSS，合成本机关闭选择。 */
 | 'custom-css'
/** 页面过渡。 */
 | 'page-transitions';
/** 单项功能门禁；理由是稳定码，文字经 format.availability。 */
export interface FeatureValue {
    /** 当前可用性。 */
    availability: Availability;
    /** 安全原因码；没有附加原因 null。 */
    reason: string | null;
}
/** 管理员预览与测试模式只描述当前上下文，不扩大数据权限。 */
export interface PreviewValue {
    /** 当前请求是否为宿主授权的私有主题预览；不能从 URL 自行宣称。 */
    active: boolean;
    /** 预览主题 ID；非预览 null。 */
    themeId: string | null;
    /** 是否仅本次访问生效，不改变全站已启用主题。 */
    isolated: boolean;
    /** 数据来自真实游客视图（已移除运行时模拟引擎，`mock` 字段仅作类型向后兼容保留）。 */
    dataMode: 'live' | 'mock';
    /** 向后兼容占位类型，运行期恒为 null。 */
    mock: {
        /** 历史模拟场景联合类型，运行期不再激活。 */
        scenario: 'offline' | 'empty' | 'error' | 'disconnect' | 'nodes' | 'network-off' | 'warning' | 'expiring' | 'unlimited' | 'denied';
        /** 放大节点数；非 nodes null。 */
        nodeCount: number | null;
    } | null;
}
/** 站点默认配置；静态同步快照，变更使用 DStatusTheme.configuration 订阅。
 * 入口先 await DStatusTheme.init()；无内联时等启动配置读取成功，不以安全默认值冒充真实设置。
 */
export interface ThemeConfig {
    /** 站点公开身份。 */
    site: {
        /** 名称。 */
        name: string;
        /** 页脚站点地址，未配为 /。 */
        url: string;
        /** Logo，未配 null。 */
        logoUrl: string | null;
        /** favicon，未配 null。 */
        iconUrl: string | null;
        /** 当前版本显示值。 */
        version: string;
    };
    /** 过滤后的导航；隐藏入口不意味着禁止直达。 */
    navigation: {
        /** 有序项。 */
        items: NavItem[];
        /** Logo 跳转地址。 */
        logoHref: string;
        /** 导航固定或随滚动。 */
        scroll: 'fixed' | 'scroll';
    };
    /** 页脚；GitHub 地址与开关分开，不让主题猜仓库地址。 */
    footer: {
        /** 是否显示页脚（站长可在后台隐藏整条页脚；缺失按 true）。 */
        showFooter?: boolean;
        /** 站长文字。 */
        customText: string;
        /** 安全链接。 */
        links: FooterLink[];
        /** GitHub 开关。 */
        showGithub: boolean;
        /** 官方公开 GitHub 地址；未提供 null，不得暴露私有仓地址。 */
        githubUrl: string | null;
        /** 版本开关。 */
        showVersion: boolean;
    };
    /** 强制品牌规则必须遵守，服务端权益计算后的结果。 */
    branding: {
        /** 是否必须显示 DStatus 链接。 */
        showDStatusLink: boolean;
        /** 品牌地址（配置页脚推广码时自动附带推广参数）。 */
        href: string;
        /** 品牌名称。 */
        text: string;
    };
    /** 站点外观默认值；主题可选采用，最终生效值读 appearance 仓。 */
    appearance: {
        /** 默认亮暗选择。 */
        defaultMode: ColorPreference;
        /** 品牌色。 */
        brandColor: string;
        /** 亮表面色。 */
        surfaceColor: string;
        /** 暗表面色。 */
        surfaceColorDark: string;
        /** 暗强调色，未设 null。 */
        darkAccentOverride: string | null;
        /** 预设 ID，自定义 null。 */
        brandingPresetId: string | null;
        /** 默认玻璃。 */
        glass: GlassValue;
        /** 默认壁纸。 */
        wallpaper: WallpaperConfig;
        /** 过渡。 */
        pageTransitions: boolean;
        /** 公开 CSS，未设 null。 */
        customCss: string | null;
    };
    /** 首页展示意图，不可用某个显隐开关推断接口权限。 */
    home: {
        /** 速度文字默认单位，原始值仍为 B/s。 */
        speedUnit: 'bits' | 'bytes';
        /** 离线节点后置。 */
        offlineNodesLast: boolean;
        /** 普通标签可见；购买标签独立。 */
        tagsVisible: boolean;
        /** 三网回程线路标签全局开关（站长可在后台关闭回程标签显示；缺失按 true）。 */
        ispRouteEnabled?: boolean;
        /** 默认节点情况区显示。 */
        nodesEnabled: boolean;
        /** 默认网络概况区显示，不等于网络探测开关。 */
        networkEnabled: boolean;
        /** 是否存在适用于游客节点的监测目标；首屏配置就绪时已知，避免异步加列。 */
        networkHasTargets: boolean;
        /** 本次设备默认视图。 */
        defaultView: HomeView;
        /** 两种设备默认视图。 */
        views: {
            /** 桌面。 */
            desktop: HomeView;
            /** 手机。 */
            mobile: HomeView;
        };
        /** 列表外观。 */
        listStyle: 'framed' | 'split';
        /** 指标胶囊外观，可选采用。 */
        metricPill: 'auto' | 'on' | 'off';
        /** 字段显隐意图。 */
        fields: {
            /** 延迟。 */
            latency: boolean;
            /** 丢包。 */
            packetLoss: boolean;
            /** 到期。 */
            expireTime: boolean;
            /** 运行时长。 */
            uptime: boolean;
            /** 资源明细。 */
            resourceValues: boolean;
        };
        /** 地区标签独立开关。 */
        region: {
            /** 地区区块。 */
            enabled: boolean;
        };
        /** 站点默认地图视图意图；主题可结合 LazyModules.map（2D 裁切与 3D 球面投影）渲染。 */
        regionMap: {
            /** 地图最终显隐（含设备条件）。 */
            enabled: boolean;
            /** 站点选择，不表示 SDK 提供对应绘制工具。 */
            view: '2d' | '3d';
            /** 站点是否要求地图。 */
            showMap: boolean;
            /** 手机隐藏地图。 */
            hideMobile: boolean;
            /** 显示国旗。 */
            flags: boolean;
            /** 地区速度。 */
            speed: boolean;
            /** 装饰连线。 */
            arcs: boolean;
        };
        /** 资产已合成游客权限。 */
        assetPreview: {
            /** 可见。 */
            visible: boolean;
            /** 默认金额视图。 */
            valueDisplayMode: 'remaining' | 'created';
            /** 小数位 0–5。 */
            digits: number;
            /** 是否允许数值动画。 */
            animation: boolean;
        };
    };
    /** 节点详情入口，列表与 allowed 分开。 */
    nodePage: {
        /** IP 允许读取。 */
        ipInfo: boolean;
        /** 网络允许读取。 */
        networkQuality: boolean;
        /** 按官方顺序的游客页签，隐藏仍可能允许直达。 */
        tabs: {
            /** 页签 ID。 */
            id: NodeTab;
            /** 业务名称。 */
            label: string;
            /** 是否显示入口。 */
            visible: boolean;
            /** 直达门禁。 */
            availability: Availability;
        }[];
    };
    /** 网络看板默认节点范围、曲线配置及模块门禁。 */
    networkQuality: FeatureValue & {
        /** 默认范围。 */
        defaultNodeScope: 'all' | 'online';
        /** 每张曲线卡片默认展示条数（0 表示全部）。 */
        maxCurves?: number;
        /** 曲线悬浮提示最多列出条数（0 表示全部）。 */
        tooltipLimit?: number;
        /** 曲线默认排序策略。 */
        curvePriority?: 'default' | 'latency-asc' | 'latency-desc' | 'name' | 'region' | 'problem-first';
    };
    /** 服务状态独立布局意图；不改变接管范围。 */
    serviceStatus: {
        /** 独立布局。 */
        standalone: boolean;
        /** 页面站点名。 */
        siteName: string;
    };
    /** 此访客实际由主题接管的页面。 */
    pages: ThemePage[];
    /** 公开页面门禁，独立于菜单入口是否存在。 */
    pageAccess: Record<PublicPage, FeatureValue>;
    /** 当前访问者上下文。数据按访问者身份给：游客看游客能看的，登录站长看全部可读数据；登录、终端与管理功能不经 SDK。 */
    viewer: {
        /** 站长已登录（可显示进入后台的入口）；不含账号信息。 */
        signedIn: boolean;
        /** 登录入口可见。 */
        canLogin: boolean;
        /** 登录路径。 */
        loginHref: string;
        /** 退出登录路径（整页跳转请带 data-reload）。 */
        logoutHref?: string;
        /** 管理后台路径（整页跳转请带 data-reload）。 */
        adminHref?: string;
        /** 有效分享仅作用于该 sid，不扩大首页集合。 */
        access: {
            /** 来源。 */
            kind: 'public' | 'share';
            /** 仅 share 有值。 */
            sid: string | null;
        };
    };
    /** 当前私有预览/模拟上下文；相关能力未接入时 active=false、dataMode=live。 */
    preview: PreviewValue;
    /** 当前主题自定义设置（来自 manifest.json 声明的 theme.settingsSchema 与站长后台保存值合并后的公开配置；未声明时为空对象）。 */
    themeSettings: Readonly<Record<string, unknown>>;
}
/** 官方游客偏好仓；访客本机 → 站点默认 → 内置默认；与主题私有 storage 分开。 */
export interface PreferenceStore<T> extends Store<T> {
    /** 写本机（或存储不可用时仅内存），不发后端写请求。 */
    set(value: T): void;
    /** 删除该项本机覆盖，恢复当前站点默认。 */
    reset(): void;
}
/** 节点当前网络的看法：综合（一个延迟、一个丢包）或三网（电信、联通、移动各一格，读 NetworkView.isps）。 */
export type HomeNetworkMode = 'aggregate' | 'isp';
/** 首页内存显示选择。 */
export interface HomeMemoryValue {
    /** 主值为百分数或已用量。 */
    value: 'percent' | 'used';
    /** 明细为物理内存或 SWAP。 */
    detail: 'memory' | 'swap';
}
/** 官方首页查询状态，恢复 URL 与旧本机格式（30 分钟 TTL）由 SDK 吸收。 */
export interface HomeQueryApi extends Store<NodeQuery> {
    /** 随当前筛选状态和节点数据自动更新；与 nodes.query() 同一资源键共享计算及生命周期。
     * 沿用节点资源的门禁、读取失败与新鲜度，无须主题自行串联订阅与查询。
     */
    results: ResourceStore<QueryValue>;
    /** 合并变更并同步受支持的 URL 筛选；不发管理请求。 */
    set(patch: Partial<NodeQuery>): void;
    /** 清除筛选及其 URL 参数，保留排序偏好。 */
    reset(): void;
}
/** 网络看板本机偏好，不决定数据权限。 */
export interface NetworkPreferencesValue {
    /** 展示模式。 */
    view: 'table' | 'cards';
    /** 桌面卡片列数；null 自动。 */
    columns: number | null;
    /** 显示目标集合；null 全部，空数组表示全部隐藏。 */
    targetIds: string[] | null;
    /** 单独突出目标；非独显 null。 */
    soloTargetId: string | null;
    /** 目标列归类。 */
    groupBy: 'isp' | 'target';
}
/** 统一偏好入口；旧存储键、校验、失败回退与跨标签同步由实现负责。 */
export interface PreferencesApi {
    /** 只记本机的置顶 sid，跨主题共享；不写账号/站点，官方前端不消费。 */
    pinned: PreferenceStore<string[]> & {
        /** 切换单个节点；空或非法 sid 忽略。 */
        toggle(sid: string): void;
    };
    /** 卡片/列表本机选择。 */
    homeView: PreferenceStore<HomeView>;
    /** 首页排序的官方优先级。 */
    homeSort: PreferenceStore<SortValue>;
    /** 当前网络看综合还是三网：访客自己的选择记本机（官方与主题共用）；没选过时取站长给访客的默认（站点设置），再没有为综合。首页与节点详情都可用。 */
    homeNetwork: PreferenceStore<HomeNetworkMode>;
    /** 首页实时排序开关。 */
    homeRealtimeSort: PreferenceStore<boolean>;
    /** 内存主值与明细。 */
    homeMemory: PreferenceStore<HomeMemoryValue>;
    /** 分组菜单多选模式。 */
    homeGroupSelection: PreferenceStore<'single' | 'multiple'>;
    /** 资产展示剩余/已创造。 */
    assetDisplay: PreferenceStore<'remaining' | 'created'>;
    /** 网络看板布局/曲线选择。 */
    networkQuality: PreferenceStore<NetworkPreferencesValue>;
    /** 节点网络粒度偏好；当前范围有效性看 NodeNetworkHistoryValue.granularity。 */
    nodeNetworkGranularity: PreferenceStore<NetworkGranularity>;
    /** 是否允许绘制单独桥接；不改数据中的真实 null。 */
    nodeNetworkConnectNulls: PreferenceStore<boolean>;
    /** 详情页签恢复，先 URL、再本机会话、再首个可访问项；失权项自动回退。 */
    nodeTab(sid: string): PreferenceStore<NodeTab>;
}
/** 全站配置初始化仓，refresh 重读公开配置，不扩展为站点设置写接口。 */
export type ConfigurationStore = ResourceStore<ThemeConfig>;
/** 路由生成参数，不接受授权令牌；敏感入口必须走宿主原有换票流程。 */
export interface RouteParams {
    /** node 必填；network-quality 可用于节点抽屉。 */
    sid?: string;
    /** service-status 的单服务公开 key；省略为服务状态总览。 */
    key?: string;
    /** 详情页签；省略使用默认/恢复结果。 */
    tab?: NodeTab;
    /** 受支持的公开 URL 状态；拒绝其他键，不作为任意参数透传器。 */
    query?: {
        /** 网络/详情/服务详情所选范围。 */
        range?: string;
        /** 月度/当期。 */
        view?: 'monthly' | 'period';
        /** 首页在线筛选。 */
        status?: 'all' | 'online' | 'offline';
        /** 到期天数筛选。 */
        expiry?: string;
        /** 地区。 */
        region?: string;
        /** 分组。 */
        group?: string;
        /** 网络质量目标 ID（从网络质量抽屉跳转至节点详情对应目标）。 */
        target?: string;
    };
}
/** 路由当前值；不可访问页面仍保留宿主拒绝页语义。 */
export interface RouteValue {
    /** 当前主题公开页，未接管为 other。 */
    page: ThemePage | 'other';
    /** 已校验的公开参数。 */
    params: RouteParams;
    /** 归一化安全 URL，不保留授权参数。 */
    url: string;
    /** 这一页的外框，SDK 按站长设置判断。site：站点导航、登录入口、站点页脚。standalone：站长在「监控设置 › 公开状态页」选了独立单页时的
     * 服务状态总览与单服务详情——不显示站点导航、登录入口和站点页脚，页头写「{serviceStatus.siteName} 服务状态」并链回服务状态总览，
     * DStatus 链接仍按 branding。同步写在 <html data-ds-layout="standalone">（site 时没有该属性），站长改设置后随配置推送更新。 */
    layout: 'site' | 'standalone';
}
/** 页面进入时的参数；离开回调用于销毁该页订阅/事件。 */
export type PageHandler = (ctx: {
    /** 路由参数。 */
    params: RouteParams;
    /** 公开 URL。 */
    url: URL;
}) => void | (() => void);
/** 主题路由，未声明页面必须整页跳转。 */
export interface Router {
    /** 当前路由仓。 */
    route: Store<RouteValue>;
    /** 注册渲染器，管理点击/前进后退/锚点/滚动恢复/标题；渲染器返回清理函数。 */
    start(handlers: Partial<Record<ThemePage, PageHandler>> & {
        /** 未匹配时的渲染器。 */
        notFound?: PageHandler;
    }, options?: {
        /** 换页走浏览器视图过渡（document.startViewTransition），默认关。打开后，旧页截图之后才清理旧页、调渲染器、回顶或恢复滚动，
         * 长页后退不会先跳顶再淡入；过渡期间（从换页开始到动画结束）<html data-ds-nav="forward|back">。
         * 首屏、只换锚点、浏览器不支持、系统开了减少动态效果、站长在个性化里关了「页面切换动画」（appearance.pageTransitions）时照常直接切换。
         * 动画由主题用 ::view-transition-* 与 view-transition-name 写。 */
        viewTransition?: boolean;
    }): void;
    /** 主题已接管时站内切换，否则整页跳转；带特殊宿主入口参数时不拦截。 */
    navigate(href: string, options?: {
        /** 替换本条历史。 */
        replace?: boolean;
    }): void;
    /** 按 page/sid/key/tab/query 生成公开链接，负责编码；不存在的必需参数明确报错。 */
    href(page: ThemePage, params?: RouteParams): string;
}
/** 实际亮暗与保存选择。 */
export interface ColorModeValue {
    /** 实际模式。 */
    mode: 'light' | 'dark';
    /** 用户选择。 */
    preference: ColorPreference;
}
/** 与官方页面共用首帧脚本及本机亮暗选择。 */
export interface ColorModeApi extends Store<ColorModeValue> {
    /** 设置本机亮暗；主控首帧前已把结果应用到文档。 */
    set(preference: ColorPreference): void;
}
/** 主题专属本机存储，不替代官方 typed preferences。 */
export interface StorageApi {
    /** 主题 ID 隔离；不可读/不存在/JSON 无效使用 fallback，不联网。 */
    get<T>(key: string, fallback: T): T;
    /** 只接受可序列化值，存储不可用时留内存。 */
    set<T>(key: string, value: T): void;
    /** 同 Store 的同步首回调与安全取消保证。 */
    subscribe<T>(key: string, fallback: T, listener: (value: T, cancel: Unsubscribe) => void): Unsubscribe;
}
/** 可分别放入数字格/单位格的格式化文字。 */
export interface FormatParts {
    /** 整段显示文字。 */
    text: string;
    /** 数字或主文字部分。 */
    num: string;
    /** 单位文字；无单位为空串。 */
    unit: string;
}
/** 每种格式化方法都同时返回占位字符串，包括 null 输入和状态说明。 */
export interface Formatted extends FormatParts {
    /** 当前格式/精度/单位在文档合理范围内的最长示例，覆盖缺数，不随实时数值变化。
       * 字节/速度为 1.00 + 最长单位；百分数 0–100、金额绝对值小于一百万等上限见宿主前台主题文档。
       * 名称类以当前对象的截断文字测量；服务事件标题另预留最长状态后缀。
       * 实现须给有界显示：超大数用科学计数/量级上限，超长说明省略；完整内容在 fullText。
       * 占位使用同字体测量并预留宽度、数字使用等宽数字；不承诺任意字体/主题布局自动零位移。
       */
    placeholder: FormatParts;
    /** 未截断的安全文字，供标题/无障碍说明；不是定宽主值。 */
    fullText: string;
}
/** 可格式化状态域；枚举词由 format 输出，模型不携带另一份拼接文案。 */
export interface FormatStateMap {
    /** IP 属性/风险种类；与官方 IP 质量页共用中文文案。 */
    ipSignal: IpSignal['kind'];
    /** IP 信号结果：已检出、未检出、未确定，未知不当作未检出。 */
    ipSignalState: IpSignal['state'];
    /** 局部读取状态。 */
    read: ReadState;
    /** 通用提醒。 */
    severity: Severity;
    /** 网络读状态。 */
    network: NetworkState;
    /** 网络细分档。 */
    networkTier: NetworkTier;
    /** 资产覆盖。 */
    assetCoverage: 'complete' | 'partial' | 'unavailable' | 'empty';
    /** IP 风险。 */
    risk: IpRiskLevel;
    /** 平台结果。 */
    platform: PlatformStatus;
    /** 服务质量。 */
    serviceQuality: ServiceQuality;
    /** 节点健康档。 */
    health: NodeView['health']['level'] | 'unknown' | null;
    /** 交换空间。 */
    swap: NodeView['swapState'];
}
/** 数值、时间、状态文字唯一格式化入口；所有方法（含状态方法）返回同一 Formatted/placeholder。
 * null/undefined/非有限数输出明确缺数文案，不补 0；名称、站长说明、已校验 URL 是业务文本，不须格式化。
 * 时间点默认秒，图表 t 是毫秒（调用 dateTime 前由仓提供秒语义或除 1000）；业务日期使用官方时区。
 */
export interface FormatApi {
    /** B；3 位有效数字，B/KB/MB/GB/TB，超上限使用有界科学记数。节点流量传 TrafficSummary.unitBase（默认 1024）；内存、硬盘不传。 */
    bytes(value: number | null | undefined, unitBase?: 1024 | 1000): Formatted;
    /** 输入 B/s；输出依官方生效单位 bits/bytes，3 位有效数字。 */
    speed(bytesPerSecond: number | null | undefined): Formatted;
    /** 输入百分数 0–100；digits 缺省时与官方列表一致：100 以下一位小数、以上取整；显式值裁到 0–5 位小数。 */
    percent(value: number | null | undefined, digits?: number): Formatted;
    /** 未截断比值，1 表示 100%；用于流量超额文字，不与进度 percent 混用。 */
    ratio(value: number | null | undefined, digits?: number): Formatted;
    /** 延迟 ms；与官方网络质量一致：100 以下最多一位小数（22.7、1）、以上取整。 */
    latency(ms: number | null | undefined): Formatted;
    /** 丢包百分数，与官方各页同一写法：一位小数，真为 0 写「0」，有丢但不到 0.1 写「<0.1」，没全丢最多「99.9」，全丢「100」。 */
    loss(pct: number | null | undefined): Formatted;
    /** 时长秒，最多显示两级单位。 */
    duration(seconds: number | null | undefined): Formatted;
    /** 秒时间戳相对当前时间；由仓触发更新时间，不要求主题自己定时。 */
    relative(timestampSec: number | null | undefined): Formatted;
    /** 秒时间戳转业务日期/时间；指定时区用于真实历史桶/重置边界。 */
    dateTime(timestampSec: number | null | undefined, style?: 'date' | 'time' | 'datetime', timeZone?: string): Formatted;
    /** 秒时间戳窗口，默认业务时区、分钟精度；同日省结束日期，同年省结束年份。
     * 任一端缺失/无效或时区无效输出 --；四位年份范围内完整显示，占位覆盖跨年最长输出。 */
    dateTimeRange(startAt: number | null | undefined, endAt: number | null | undefined, timeZone?: string): Formatted;
    /** 离线时刻；超过 30 天转日期，未知输出缺数。 */
    offline(lastOnlineAt: number | null): Formatted;
    /** 运行秒数；首页不足一天显示 1 天，详情用完整时长。 */
    uptime(seconds: number | null, options: {
        /** 官方显示用途。 */
        style: 'home' | 'detail';
    }): Formatted;
    /** 到期状态、剩余天数或日期的统一文案。 */
    expiry(value: ExpiryView, style?: 'remaining' | 'date'): Formatted;
    /** 金额为 currency 主币单位；digits 0–5，缺省采用资产配置；不负责换汇。 */
    money(amount: number | null, currency: string, digits?: number): Formatted;
    /** 账单周期与自定义天数；未识别输出未知，不擅自默认月付。 */
    billingCycle(cycle: BillingCycle, periodDays?: number | null): Formatted;
    /** 购买参考价，month 与资产月均明确分开。 */
    priceReference(value: PriceReference): Formatted;
    /** 流量周期简称/完整说明；无有效周期输出缺数。 */
    trafficPeriod(value: TrafficPeriod | null, style?: 'short' | 'description'): Formatted;
    /** 下次重置；按 resetTimeZone 输出时间，无独立时区只输出日期。 */
    trafficReset(value: TrafficSummary): Formatted;
    /** 精度/回退/等待说明，无说明返回空 text 但仍给固定的实际说明示例 placeholder。 */
    trafficPrecision(value: TrafficPrecision | null): Formatted;
    /** 流量失败/等待/暂无/不限量/正常的状态文字，保持 readState 优先。 */
    trafficState(value: TrafficSummary): Formatted;
    /** 系统名与版本组合，避免主题自行拼接重复发行版名。 */
    os(value: NodeView['os']): Formatted;
    /** 国家/本地/其他/未知地区名称，名称缺失使用官方语义兜底；style='short' 输出短名（如 香港、马来、本地）。 */
    region(value: RegionView, style?: 'full' | 'short'): Formatted;
    /** 协议徽标文字；null 表示无徽标。 */
    protocol(value: NodeView['protocol']): Formatted;
    /** 温度 ℃；缺值输出缺数。 */
    temperature(valueC: number | null): Formatted;
    /** 转速 RPM；缺值输出缺数。 */
    rpm(value: number | null): Formatted;
    /** 次数/数量，IOPS 使用 unit=iops；十万以下千位分隔（7,400），更大按 k/M/B/T 取三位有效数字（161k、6.96M）；只做文字，不判业务状态。 */
    count(value: number | null, unit?: 'count' | 'iops'): Formatted;
    /** Load Average 三值；null 为缺数。 */
    load(value: NodeView['load']): Formatted;
    /** 健康原因文字，数据阈值不由 format 重新判定。 */
    healthReason(value: HealthReason): Formatted;
    /** 排序目录名称。 */
    sort(key: SortKey): Formatted;
    /** 分区分类/ZFS池说明。 */
    disk(value: DiskView): Formatted;
    /** 网络归档异常摘要。 */
    networkAnomaly(value: NetworkAnomaly): Formatted;
    /** 节点历史范围的中文显示名。 */
    historyRange(range: HistoryRange): Formatted;
    /** 网络质量时间范围名称。 */
    networkRange(value: NetworkQualityRange): Formatted;
    /** 粒度名称。 */
    networkGranularity(value: NetworkGranularity): Formatted;
    /** 泛型状态词，域和值必须匹配。 */
    state<K extends keyof FormatStateMap>(domain: K, value: FormatStateMap[K]): Formatted;
    /** 门禁及安全原因说明；不能把菜单隐藏解释成 denied。 */
    availability(value: Availability, reason?: string | null): Formatted;
    /** 公开错误；null 为无错误，禁止透传原始后端响应。 */
    error(value: PublicError | null): Formatted;
    /** 服务状态名称。 */
    serviceState(value: ServiceState): Formatted;
    /** 单服务状态名称/解释，含异常确认中与恢复确认中。 */
    serviceStatus(value: PublicServiceValue, style?: 'label' | 'message'): Formatted;
    /** 服务总览标题/说明；由状态和业务数量生成，不复制后端拼接文案。 */
    serviceOverall(value: ServiceStatusOverview, style: 'title' | 'message'): Formatted;
    /** 服务事件，与官方事件行一致：title「{服务} 中断 {时长}」（总览这类列出多个服务的地方）、short「服务中断 {时长}」（单服务详情，页头已是服务名）、
     * message「已自动恢复」或「尚未恢复」、span「{起} 至 {止}」。 */
    serviceIncident(value: ServiceIncident, style?: 'title' | 'short' | 'message' | 'span'): Formatted;
}
/** 原生主题可选 DOM 小工具；不强制使用官方渲染结构。 */
export interface DomApi {
    /** 值变了才写文字。 */
    text(el: Element, value: string): void;
    /** 同帧 DOM 更新合并到 requestAnimationFrame。 */
    batch(task: () => void): void;
}
/** 迷你线参数；同一曲线复用同一 options 对象以保留已有回滞范围。 */
export interface SparklineOptions {
    /** 宽度 px。 */
    width: number;
    /** 高度 px。 */
    height: number;
    /** 固定最小值；省略自动。 */
    min?: number;
    /** 固定最大值；省略自动。 */
    max?: number;
}
/** 内置素材元信息，供主题在请求前预留宽高。 */
export interface AssetDimensions {
    /** 像素宽度。 */
    width: number;
    /** 像素高度。 */
    height: number;
}
/** 素材 URL 来自宿主，不让主题猜静态目录。 */
export interface AssetsApi {
    /** 国旗地址；无该国家素材/LO/OT/未知返回 null。 */
    flag(code: string | null | undefined): string | null;
    /** 与 flag 对应的固有宽高（SVG viewBox，例如 640×480），用于预留宽高比，不是建议显示尺寸。
     * 可用于 aspect-ratio，或设置 img 的 width/height 属性后用 CSS 控制显示宽度、height:auto；无素材 null。 */
    flagDimensions(code: string | null | undefined): AssetDimensions | null;
    /** 系统图标尺寸；未知平台使用内置通用图标尺寸。 */
    osDimensions(platform: string | null): AssetDimensions;
    /** 按平台名称或图标键返回内置系统图标地址；无法识别返回 null。 */
    os?(platform: string | null | undefined): string | null;
    /** 官方壁纸预设。 */
    wallpaperPresets(): {
        /** ID。 */
        id: string;
        /** 名称。 */
        name: string;
        /** 地址。 */
        url: string;
    }[];
    /** 官方配色预设。 */
    brandingPresets(): BrandingPreset[];
}
/** 2D 地图经纬坐标，角度单位 °；闭环轮廓首尾点相同。 */
export type MapCoordinate = [
    longitude: number,
    latitude: number
];
/** 一国多面几何：面 → 环（首环外轮廓，其余孔洞）→ 点。 */
export interface MapGeometry {
    /** 国家码。 */
    code: string;
    /** 多面经纬度。 */
    polygons: MapCoordinate[][][];
}
/** 世界轮廓按需下载，无 unknown 几何。 */
export interface MapOutline {
    /** 国家几何，排除无有效轮廓项。 */
    countries: MapGeometry[];
}
/** 2D 裁切等比投影视图参数（纬度 76° 至 -50°，与官方 2D 世界地图同源）。 */
export interface MapFlatView {
    /** 每度对应像素比例。 */
    scale: number;
    /** 左上角水平偏移 px。 */
    ox: number;
    /** 左上角垂直偏移 px。 */
    oy: number;
}
/** 3D 正交地球投影视图参数（经纬度单位 °）。 */
export interface MapGlobeView {
    /** 球心横坐标 px。 */
    cx: number;
    /** 球心纵坐标 px。 */
    cy: number;
    /** 球体半径 px。 */
    r: number;
    /** 视角中心经度 °。 */
    lng0: number;
    /** 视角中心纬度 °。 */
    lat0: number;
}
/** 不用不下载的无框架工具，按需提供 2D/3D 地图投影与图标。 */
export interface LazyModules {
    /** 2D/3D 世界地图几何与投影工具，绘制和配色由主题决定。 */
    map: {
        /** 世界轮廓。 */
        outline(): Promise<MapOutline>;
        /** 全纬度（-90°..90°）线性投影：经度/纬度 ° 与画布 px → 像素坐标。 */
        project(lon: number, lat: number, width: number, height: number): [
            number,
            number
        ];
        /** 计算裁切极地后的等比 2D 地图视口（与官方 2D 地图同源）。 */
        fitFlat?(width: number, height: number): MapFlatView;
        /** 按 2D 裁切视口投影经纬度 → 像素坐标。 */
        projectFlat?(view: MapFlatView, lon: number, lat: number): [
            number,
            number
        ];
        /** 3D 球面正交投影：返回 [x, y, depth]，depth > 0 位于正面半球。 */
        projectGlobe?(lon: number, lat: number, view: MapGlobeView): [
            number,
            number,
            number
        ];
        /** 3D 球面反投影：屏幕像素坐标 → 经纬度，点在球外返回 null。 */
        unprojectGlobe?(x: number, y: number, view: MapGlobeView): MapCoordinate | null;
        /** 两地间大圆弧插值经纬度序列（用于 2D/3D 飞线绘制）。 */
        arcPoints?(from: MapCoordinate, to: MapCoordinate, steps?: number): MapCoordinate[];
        /** 国家锚点经纬度 °；没有 null（需先 await outline()）。 */
        anchor(code: string): MapCoordinate | null;
    };
    /** 按需 SVG 图标，颜色使用 currentColor。 */
    icons: {
        /** 图标名/语义键，不存在 null；size 为 px。 */
        svg(name: string, options?: {
            /** 像素尺寸。 */
            size?: number;
        }): Promise<string | null>;
    };
}
/** 已接入能力的稳定键；mock/preview 只有实际实现并可用时才出现，不承诺 URL 语法。 */
export type ThemeCapability = 'config' | 'configuration' | 'color-mode' | 'storage' | 'preferences' | 'appearance' | 'router' | 'format' | 'dom' | 'sparkline' | 'assets' | 'connection' | 'nodes' | 'overview' | 'network' | 'node' | 'asset-preview' | 'network-quality' | 'service-status' | 'features' | 'home-query' | 'theme-settings' | 'map' | 'icons' | 'mock' | 'preview' | 'experimental.routeMonitor';
/** P2 路由监控只保留位置和可用性；不冻结目标/逐跳/快照形状，不接受任意接口调用。 */
export interface ExperimentalApi {
    /** 本节点实验路由监控能力；仅定时公开投影，具体数据方法待独立版本契约，不承诺稳定。 */
    routeMonitor(sid: string): {
        /** 明确尚未接入或当前不可用，不用空快照冒充。 */
        availability: Availability;
        /** 实验契约标识，未提供数据契约为 null。 */
        contract: string | null;
    };
}
/** window.DStatusTheme。init() 完成前仅可用 version/contract/capabilities/hasCapability、init、colorMode、storage、dom、sparkline、ready/readyAt；其余成员须先 await init()。 */
export interface DStatusTheme {
    /** 实际 SDK 发行版本（遵循语义化版本，如 1.0.0）。 */
    version: string;
    /** 公开契约版本线（v1.x 始终保持向后兼容）。 */
    contract: '1.0';
    /** 真正已装配的能力清单，不以类型存在作为实现完成证据。 */
    capabilities: ThemeCapability[];
    /** 探测当前主控运行时是否已装配指定能力（支持传入未来新增能力名做前向探测，init() 前即可调用）。 */
    hasCapability(capability: ThemeCapability | (string & {})): boolean;
    /** 主题入口第一行须 await DStatusTheme.init()，兑现后所有同步读取均可用。
     * 主控出页已有内联启动配置时立即兑现；纯静态部署取 /api/public/bootstrap 后兑现。
     * 失败以 PublicError 拒绝，不以默认配置冒充成功；重复调用共享初始化，不重复请求。
     */
    init(): Promise<void>;
    /** init() 完成前不可读，否则抛 Error("请先 await DStatusTheme.init()")。成功后可同步读取的最新配置；不为 null，后续变更由 configuration 订阅。 */
    config: ThemeConfig;
    /** 配置等待、订阅、刷新；禁用功能时更新 features 并停止对应源。 */
    configuration: ConfigurationStore;
    /** 最终生效外观。 */
    appearance: AppearanceApi;
    /** 亮暗模式。 */
    colorMode: ColorModeApi;
    /** 本主题私有的本机存储，按主题 ID 隔离；官方共用偏好使用 preferences。 */
    storage: StorageApi;
    /** 与官方共用的 typed 游客偏好。 */
    preferences: PreferencesApi;
    /** 首页筛选状态、自动更新的结果、恢复与清除。 */
    homeQuery: HomeQueryApi;
    /** 游客功能/插件的实时可用性；关闭时对应仓立即停源清空。 */
    features: Store<Record<FeatureKey, FeatureValue>>;
    /** 当前页面路由。 */
    router: Router;
    /** 真实传输状态，托管/直连采用同一语义。 */
    connection: Store<ConnectionValue>;
    /** 全站游客节点及查询。 */
    nodes: NodesStore;
    /** 全站可见节点汇总。 */
    overview: ResourceStore<OverviewValue>;
    /** 全站各节点网络；每节点独立状态，不能以批量成功掩盖单节点失败。 */
    network: ResourceStore<Record<string, NetworkView>>;
    /** 游客资产汇总，资产权限不影响购买报价。 */
    assetPreview: ResourceStore<AssetPreviewValue>;
    /** 节点仓；分享节点不必存在于 nodes。 */
    node(sid: string): NodeHandle;
    /** 网络质量页业务能力。 */
    networkQuality: NetworkQualityApi;
    /** 服务状态数据能力；不扩大页面接管。 */
    serviceStatus: ServiceStatusApi;
    /** 实验入口，不与稳定模型混用。 */
    experimental: ExperimentalApi;
    /** init() 完成前不可读。格式化与最长占位。 */
    format: FormatApi;
    /** 可选 DOM 微工具。 */
    dom: DomApi;
    /** 纯路径输出；null 断线，孤立点输出一像素短线；不含交互/导出能力。 */
    sparkline(values: (number | null)[], options: SparklineOptions): string;
    /** 官方素材与预设。 */
    assets: AssetsApi;
    /** 按需模块加载，同模块去重。 */
    load<K extends keyof LazyModules>(name: K): Promise<LazyModules[K]>;
    /** ready() 首次调用的 Unix 毫秒时间戳；此前为 null，后续调用不覆盖，供截图/首屏守护读取。 */
    readonly readyAt: number | null;
    /** 首屏绘制完成通知，不表示所有懒加载资源成功。 */
    ready(): void;
}
declare global { interface Window { DStatusTheme: DStatusTheme } }
