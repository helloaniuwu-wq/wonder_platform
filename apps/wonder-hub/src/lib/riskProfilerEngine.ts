/**
 * Wonder Behavioral Risk Profiler v2.0 - 核心题库与三轴分离评估引擎
 * 迁移自原商业项目 risk-profiler.html，保留完整 22 题、7 大矛盾预警、4 类行为原型与 fis_lab_constraints 契约。
 */

export const RISK_PROFILER_STORAGE_KEY = "wonder_risk_profiler_v2";

export interface ProfilerSection {
  id: number;
  shortTitle: string;
  title: string;
  desc: string;
}

export interface QuestionOption {
  key: string;
  main: string;
  note?: string;
}

export interface QuestionGroup {
  key: "Q21A" | "Q21B";
  label: string;
  options: QuestionOption[];
}

export interface ProfilerQuestion {
  id: string;
  section: number;
  type: "single" | "multi_group";
  tag: string;
  title: string;
  hint?: string;
  options?: QuestionOption[];
  groups?: QuestionGroup[];
}

export type AnswersState = Record<string, string | string[]>;

export interface RoleAllocationItem {
  name: string;
  pct: string;
  mid: number;
  color: string;
  note: string;
}

export interface LevelMetaItem {
  code: string;
  name: string;
  ipsTier: string;
  eqRange: string;
  volRef: string;
  ddRef: string;
  color: string;
  roles: RoleAllocationItem[];
}

export interface ProfileWarning {
  code: string;
  severity: "high" | "medium";
  title: string;
  detail: string;
}

export interface ProfileEvaluation {
  capScore: number;
  capLevel: number;
  capPenalties: string[];
  capCaps: string[];
  tolScore: number;
  tolLevel: number;
  tolPenalties: string[];
  tolCaps: string[];
  reqScore: number;
  reqLevel: number;
  effectiveLevel: number;
  meta: LevelMetaItem;
  horizonInfo: { cap: number; label: string };
  bottleneck: string;
  warnings: ProfileWarning[];
  archetype: string;
  archetypeBadge: string;
  archetypeDesc: string;
  ipsType: string;
}

export interface RiskProfileExportPayload {
  schema_version: string;
  assessed_at: string;
  axes: {
    capacity: { score: number; level: number; label: string; caps_applied: string[] };
    tolerance: { score: number; level: number; label: string; caps_applied: string[] };
    required: { level: number; label: string };
    effective: { level: number; label: string; ips_b3_tier: string; bottleneck: string };
  };
  ips_prefill: {
    A2_return_mission: string;
    B1_tolerance_level: string;
    B2_capacity_level: string;
    B3_effective_budget: string;
    B4_target_volatility_ref: string;
    B5_horizon_equity_cap_pct: number;
    C5_emergency_months: string;
    D1_D3_external_concentration: string;
    D2_human_capital: string;
    D6_liability_currency: string;
    E3_preferences: string[];
    E4_rebalance_pact: string;
    E5_simplicity_cap: boolean;
    triangle_choice: string;
    ips_recommended_type: string;
  };
  fis_lab_constraints: {
    effective_level: number;
    ips_b3_tier: string;
    max_equity_pct: number;
    horizon_equity_cap_pct: number;
    horizon_years_min: number;
    target_vol_min_pct: number;
    target_vol_max_pct: number;
    max_drawdown_budget_pct: number;
    insomnia_drawdown_pct: number;
    underwater_tolerance_months: number;
    cashflow_mode: string;
    external_concentration: string;
    liability_currency: string;
    warnings: string[];
    archetype: string;
    ips_type: string;
  };
  warnings: string[];
  archetype: string;
  answers: AnswersState;
}

export const SECTIONS: ProfilerSection[] = [
  {
    id: 1,
    shortTitle: "一 · 财务底盘 (Q1-Q7)",
    title: "第一部分：客观财务承受能力与场外结构（Q1–Q7）",
    desc: "测量这笔资金在真实财务世界里“输不输得起”，与主观情绪完全分离。",
  },
  {
    id: 2,
    shortTitle: "二 · 目标与三角 (Q8-Q12)",
    title: "第二部分：核心目标、不可兼得三角与币种锚点（Q8–Q12）",
    desc: "厘清这笔资金的首要使命，以及在现金流、长期增值与波动控制之间的优先取舍。",
  },
  {
    id: 3,
    shortTitle: "三 · 风险心理 (Q13-Q20)",
    title: "第三部分：深层风险心理与行为偏差画像（Q13–Q20）",
    desc: "基于前景理论与行为金融学，探测损失厌恶、水下时长忍耐、亏损域冲动与家庭协作压力。",
  },
  {
    id: 4,
    shortTitle: "四 · 经验与契约 (Q21-Q22)",
    title: "第四部分：经验边界、结构偏好与冷静期契约（Q21–Q22）",
    desc: "确认真实跨周期持有经验、流动性/币种硬约束，并在冷静期预先设定极端行情应对纪律。",
  },
];

export const QUESTIONS: ProfilerQuestion[] = [
  {
    id: "Q1",
    section: 1,
    type: "single",
    tag: "资金期限 · 硬约束",
    title: "这笔拟配置资金，在可预见的未来，最早可能被大额动用（超过本金 20%）用于刚性支出的时间是？",
    hint: "例如购房首付、子女留学学费、退休生活费或企业周转。",
    options: [
      { key: "A", main: "1 年以内，或随时可能需要动用", note: "极短期限：权益暴露参考上限约 0%–10%" },
      { key: "B", main: "1–3 年内", note: "短期资金：权益暴露参考上限约 20%" },
      { key: "C", main: "3–5 年内", note: "中短期资金：权益暴露参考上限约 35%" },
      { key: "D", main: "5–10 年内", note: "中长期资金：权益暴露参考上限约 60%" },
      { key: "E", main: "10–20 年内", note: "长期复利资金：权益暴露参考上限约 80%" },
      { key: "F", main: "20 年以上，属于纯粹的跨代或终身压舱资金", note: "超长久期：权益暴露参考上限约 90%" },
    ],
  },
  {
    id: "Q2",
    section: 1,
    type: "single",
    tag: "日常应急流动垫",
    title: "刨除本次拟配置资金后，您和家庭随时可动用的现金、货币基金或活期存款，能够覆盖家庭日常刚性开支多久？",
    options: [
      { key: "A", main: "不足 3 个月", note: "应急垫偏薄：需优先巩固流动性缓冲" },
      { key: "B", main: "3–6 个月" },
      { key: "C", main: "6–12 个月" },
      { key: "D", main: "1–2 年" },
      { key: "E", main: "2 年以上（或已有稳定退休金/房租等被动现金流完全覆盖日常开支）" },
    ],
  },
  {
    id: "Q3",
    section: 1,
    type: "single",
    tag: "组合抗压缓冲比",
    title: "除本次拟配置资金外，您手中可快速变现且不影响正常生活的低风险储备（现金、存单、国债等），大约相当于「本次拟配置总金额」的多少比例？",
    hint: "用于衡量“绝不在市场低点被迫割肉变现”的财务缓冲厚度。",
    options: [
      { key: "A", main: "不足 15%（几乎没有额外低风险缓冲）" },
      { key: "B", main: "15%–35%（有一定缓冲，但仍较薄）" },
      { key: "C", main: "35%–70%（中等缓冲水平）" },
      { key: "D", main: "70%–120%（缓冲较为充裕）" },
      { key: "E", main: "120% 以上（极其充裕，完全无需在低谷动用本组合）" },
    ],
  },
  {
    id: "Q4",
    section: 1,
    type: "single",
    tag: "资产占比浓度",
    title: "这笔拟配置资金，大约占您家庭「金融可投资总资产」（不含自住房产）的比例是多少？",
    options: [
      { key: "A", main: "70% 以上（几乎是全部金融身家）" },
      { key: "B", main: "50%–70%" },
      { key: "C", main: "30%–50%" },
      { key: "D", main: "10%–30%" },
      { key: "E", main: "10% 以下" },
    ],
  },
  {
    id: "Q5",
    section: 1,
    type: "single",
    tag: "场外人力资本",
    title: "如果未来 1–2 年宏观经济陷入衰退、股票市场整体下跌 30%，您的主要职业收入或企业经营现金流最可能出现哪种情况？",
    hint: "经济学上“稳定的职业收入相当于隐形债券，强周期企业收入相当于隐形高波动股票”。",
    options: [
      { key: "A", main: "高度同步受损", note: "收入来自创业/企业经营、股权激励或强周期佣金，经济差时甚至可能从账户抽血应急" },
      { key: "B", main: "有一定承压", note: "基本薪资较稳，但年终奖、提成或岗位稳定性会明显受影响" },
      { key: "C", main: "基本脱钩", note: "体制内、刚需行业、专业技术岗或已领取稳定退休金，现金流受金融波动影响极小" },
      { key: "D", main: "逆周期或极强缓冲", note: "收入来源高度多元且具备强韧性，宏观波动不影响生活品质与持续投入能力" },
    ],
  },
  {
    id: "Q6",
    section: 1,
    type: "single",
    tag: "外部资产集中度",
    title: "除本次拟配置资金外，您家庭的存量总财富（含自住/投资房产、非上市股权、大额理财）是否存在明显的「单一资产过度集中」？",
    options: [
      { key: "A", main: "是，60% 以上家庭总财富集中在房产或地产相关产业链" },
      { key: "B", main: "是，60% 以上家庭总财富集中在自有企业股权或单一公司股票/期权" },
      { key: "C", main: "是，60% 以上集中在单一本币存款、货币类或固定回报储备" },
      { key: "D", main: "否，家庭财富已跨地域、跨资产类别较均衡分散" },
      { key: "E", main: "几乎没有其他大额外部资产，本组合即为核心主体" },
    ],
  },
  {
    id: "Q7",
    section: 1,
    type: "single",
    tag: "账户现金流方向",
    title: "未来 3–5 年，您对这个配置组合的资金进出规划是？",
    options: [
      { key: "A", main: "刚性净流出", note: "每年需要从账户定期提取一定金额（可能动用部分本金）补贴生活或养老" },
      { key: "B", main: "稳定派息型", note: "希望定期获得派息/分红改善生活，但原则上不动用原始本金" },
      { key: "C", main: "静默滚存型", note: "一次性配置后不追加也不提取，让收益在组合内部自然复利累积" },
      { key: "D", main: "持续净流入", note: "除初始资金外，未来每年还会持续有新结余定期追加投入" },
    ],
  },
  {
    id: "Q8",
    section: 2,
    type: "single",
    tag: "核心财务使命",
    title: "如果只能为这笔资金设定一个「最高优先级财务使命」，您会选择哪一项？",
    options: [
      { key: "A", main: "防守保本", note: "尽量避免年度账面亏损，稳稳跑赢定期存款与基础通胀即可" },
      { key: "B", main: "稳定现金流", note: "优先追求稳定、可预期的定期派息/分红，同时希望净值起伏温和" },
      { key: "C", main: "平衡复利", note: "愿意接受中等程度的净值波动，追求中长期年化 6%–8% 左右的稳健增值" },
      { key: "D", main: "积极成长", note: "以长期资本大幅增值为主要目标，愿意承受权益市场级波动，力争长期年化 9%–12%+" },
      { key: "E", main: "长期传承与跨币种保存", note: "跨代际或跨地域保全购买力，看重多币种分散与结构省心" },
    ],
  },
  {
    id: "Q9",
    section: 2,
    type: "single",
    tag: "不可兼得三角",
    title: "在资产配置中，「高当期现金流」「高长期增值」「低回撤波动」三者无法同时兼得。您最愿意优先锁定哪两项（并坦然接受第三项的代价）？",
    options: [
      { key: "A", main: "高当期现金流 + 低回撤波动", note: "对应代价：十年后账户名义本金增长较慢，主要靠稳定票息/派息运行" },
      { key: "B", main: "高当期现金流 + 高长期增值", note: "对应代价：市场波动年份账面净值可能出现两位数以上较大起伏" },
      { key: "C", main: "高长期增值 + 低回撤波动", note: "对应代价：前多年几乎不派发现金流，回报主要留存在净值内滚存" },
      { key: "D", main: "我希望三者尽量同时实现", note: "系统将为您展开四条风险后置代价路径，协助做明确取舍" },
    ],
  },
  {
    id: "Q10",
    section: 2,
    type: "single",
    tag: "收益-亏损锥体",
    title: "假设投入 100 万元并持有 1 年，以下是 5 类组合基于历史统计特征测算的「典型年度分布（好年份 / 正常年份 / 糟糕年份）」，您最认同哪一个？",
    options: [
      { key: "A", main: "好年份 +5 万 ｜ 正常年份 +3 万 ｜ 糟糕年份 -2 万" },
      { key: "B", main: "好年份 +11 万 ｜ 正常年份 +5 万 ｜ 糟糕年份 -7 万" },
      { key: "C", main: "好年份 +18 万 ｜ 正常年份 +7 万 ｜ 糟糕年份 -14 万" },
      { key: "D", main: "好年份 +26 万 ｜ 正常年份 +8.5 万 ｜ 糟糕年份 -22 万" },
      { key: "E", main: "好年份 +38 万 ｜ 正常年份 +10 万 ｜ 糟糕年份 -32 万" },
    ],
  },
  {
    id: "Q11",
    section: 2,
    type: "single",
    tag: "成功锚定尺",
    title: "一年后您打开年度账单，以下哪一种结果最让您由衷觉得「这次配置是成功的」？",
    options: [
      { key: "A", main: "账户全年几乎没有出现账面浮亏，稳稳高于银行稳健存款" },
      { key: "B", main: "账面净值虽有小幅起落，但每月/每季到账的派息现金流稳定达标" },
      { key: "C", main: "符合设定的长期复利轨道，短期即使阶段性回调一点也能坦然接受" },
      { key: "D", main: "市场走强时跟上了主流指数或热门主线，没有明显落后身边做配置的朋友" },
    ],
  },
  {
    id: "Q12",
    section: 2,
    type: "single",
    tag: "消费与负债币种",
    title: "未来 5–10 年，这笔资金大概率服务于哪种货币环境下的生活消费、教育、养老或债务偿还？",
    options: [
      { key: "A", main: "几乎全部为人民币日常支出或境内生活需求" },
      { key: "B", main: "人民币为主，但未来有海外教育、旅居或外币储备需求" },
      { key: "C", main: "以美元、港币或其他外币刚性支出为主" },
      { key: "D", main: "跨国多币种分散使用，不绑定单一货币购买力" },
    ],
  },
  {
    id: "Q13",
    section: 3,
    type: "single",
    tag: "确定性等价博弈",
    title: "假设您投入 100 万元满 1 年，现在有四种完全透明的结果机制供您选择（概率严格如实执行），您会选哪一种？",
    hint: "本情景题源自前景理论（Prospect Theory），用于测量损失厌恶心理系数。",
    options: [
      { key: "A", main: "100% 确定拿回 103.5 万元（稳赚 3.5 万）" },
      { key: "B", main: "50% 概率变成 112 万元（赚 12 万），50% 概率变成 96 万元（亏 4 万）" },
      { key: "C", main: "50% 概率变成 122 万元（赚 22 万），50% 概率变成 90 万元（亏 10 万）" },
      { key: "D", main: "50% 概率变成 138 万元（赚 38 万），50% 概率变成 80 万元（亏 20 万）" },
    ],
  },
  {
    id: "Q14",
    section: 3,
    type: "single",
    tag: "情绪失眠线",
    title: "抛开“长期总会涨回来”的理性道理，当这笔投资的账面浮亏达到以下哪个程度时，您会开始明显焦虑、影响日常情绪或睡眠？",
    options: [
      { key: "A", main: "浮亏 3%–5%（相当于少了一笔日常消费/零花钱），心里就会很不踏实" },
      { key: "B", main: "浮亏 8%–10%（相当于白干了 1–2 个月收入），就会频繁查看账户并怀疑策略" },
      { key: "C", main: "浮亏 15%–20%（相当于损失了半年左右的家庭结余），才会感到明显肉痛" },
      { key: "D", main: "浮亏 25%–30%（相当于损失了一年以上的家庭结余），才会进入高度警惕状态" },
      { key: "E", main: "只要底层资产现金流逻辑没坏，即使阶段性回撤 -35% 以上，情绪也不会失控" },
    ],
  },
  {
    id: "Q15",
    section: 3,
    type: "single",
    tag: "水下回撤时长",
    title: "很多人能扛住“急跌”，却扛不住“漫长阴跌”。假设组合从高点回撤了 15%，且一直在水面以下震荡未回本，您最多能保持耐心、不更换这套方案多久？",
    options: [
      { key: "A", main: "不超过 3 个月，超过就会认为这套方法已经失效" },
      { key: "B", main: "6 个月左右，半年还没起色就会考虑大幅调整或退出" },
      { key: "C", main: "1 年左右，一年是一个重要心理大关" },
      { key: "D", main: "2–3 年，理解市场周期通常需要跨年消化" },
      { key: "E", main: "3 年以上，只要配置框架与底层资产质量未变，愿意长期熬过周期" },
    ],
  },
  {
    id: "Q16",
    section: 3,
    type: "single",
    tag: "历史肌肉记忆",
    title: "回想您过去亲历过最惨痛的一次市场下跌亏损（股票、基金、房产或理财均可），当时您「实际」采取的动作是什么？",
    options: [
      { key: "A", main: "我从未持有过会出现明显本金亏损的产品（以存款/国债/储蓄类为主）" },
      { key: "B", main: "跌到心理防线崩溃时，最终选择认亏离场或大幅缩减权益比例" },
      { key: "C", main: "选择“装死不看账户”，但内心极为煎熬，一回到成本线附近就立刻全部卖出" },
      { key: "D", main: "虽然难受，但忍住没有卖出，按原定计划持有度过了低谷" },
      { key: "E", main: "在市场恐慌期，按既定纪律执行了股债再平衡或逆周期分批投入" },
    ],
  },
  {
    id: "Q17",
    section: 3,
    type: "single",
    tag: "亏损域直觉",
    title: "假如某类资产因市场风格切换已经出现 -25% 深度浮亏，此时您内心冒出的第一股直觉冲动最接近哪一种？",
    hint: "行为金融学研究发现，部分平时保守的人在深亏后反而容易产生“博一把翻本”的冒险冲动。",
    options: [
      { key: "A", main: "极度懊恼，只想趁小幅反弹或干脆立刻离场换成现金类产品" },
      { key: "B", main: "麻木回避，干脆卸载软件不再查看，等将来某天自然回本再说" },
      { key: "C", main: "极度不甘心“慢慢回本”，很想换成弹性更大、波动更猛的热门品种博一把快速翻盘" },
      { key: "D", main: "强制自己冷静，对照原定基本面与再平衡纪律决定下一步动作" },
    ],
  },
  {
    id: "Q18",
    section: 3,
    type: "single",
    tag: "踏空焦虑 FOMO",
    title: "假设您配置了一套稳健组合，今年稳稳赚了 +7%，完全达成年初设定目标；但同期某个热门赛道暴涨 +45%，身边朋友都在晒截图。您的真实反应是？",
    options: [
      { key: "A", main: "非常踏实，赚自己看得懂、睡得着的回报就够了，完全不受干扰" },
      { key: "B", main: "心里会有点羡慕，但冷静下来知道追涨热门风险极大，不会打乱现有架构" },
      { key: "C", main: "会明显感到焦躁，觉得自己资金效率太低，很想抽出一部分去追热门方向" },
      { key: "D", main: "会强烈怀疑当前架构过于保守，倾向于大幅调高高弹性权益比例" },
    ],
  },
  {
    id: "Q19",
    section: 3,
    type: "single",
    tag: "看盘与噪音频率",
    title: "方案正式运行后，您预计自己查看账户盈亏、或浏览市场涨跌新闻的真实频率会是？",
    hint: "高频率关注短期波动会显著放大“短视损失厌恶（Myopic Loss Aversion）”。",
    options: [
      { key: "A", main: "几乎每天看，甚至盘中看多次" },
      { key: "B", main: "每周看 1–2 次" },
      { key: "C", main: "每月看 1 次左右" },
      { key: "D", main: "每季度或半年才做一次整体复盘检视" },
    ],
  },
  {
    id: "Q20",
    section: 3,
    type: "single",
    tag: "家庭共同决策",
    title: "如果这笔资金在未来某一年出现 15%–20% 的阶段性账面浮亏，您的配偶或家人知道后，最可能发生什么？",
    options: [
      { key: "A", main: "这笔钱完全由我独立决策，家人充分信任，不会干预" },
      { key: "B", main: "家人会担心并询问原因，但我能够沟通解释并稳住局面" },
      { key: "C", main: "家人会非常焦虑，大概率会反复抱怨甚至施压要求止损退出" },
      { key: "D", main: "这笔钱本身就是家庭高度依赖的核心安全钱，家人绝不能接受这种幅度的浮亏" },
    ],
  },
  {
    id: "Q21",
    section: 4,
    type: "multi_group",
    tag: "经验边界与硬约束",
    title: "请勾选您真实的资产持有经验，以及对组合运作机制的明确偏好（可多选，均不强制）：",
    groups: [
      {
        key: "Q21A",
        label: "21A. 您曾经真金白银持有超过 2 年、并经历过一轮完整涨跌的资产有：",
        options: [
          { key: "A", main: "银行存款、货币基金、国债或储蓄类工具" },
          { key: "B", main: "债券基金、固收+ 或中低风险银行理财" },
          { key: "C", main: "宽基指数基金、股债平衡/多资产配置基金" },
          { key: "D", main: "主动权益基金、行业主题基金或股票资产" },
          { key: "E", main: "海外多币种基金、REITs、黄金或大宗商品" },
        ],
      },
      {
        key: "Q21B",
        label: "21B. 在构建组合与挑选配置载体时，您的明确要求或偏好有：",
        options: [
          { key: "A", main: "定期现金流偏好：希望具备定期派息/分红机制，带来落袋安心感" },
          { key: "B", main: "汇率波动敏感：希望尽量控制非生活币种汇率风险（或采用对冲份额）" },
          { key: "C", main: "高流动性红线：不接受封闭期过长或赎回受限的结构" },
          { key: "D", main: "纪律自动化：希望采用定期定投、阈值自动再平衡，减少主观择时" },
          { key: "E", main: "透明简洁：底层标的数量精简清晰（如 4–6 只内），看懂每一块钱的作用" },
        ],
      },
    ],
  },
  {
    id: "Q22",
    section: 4,
    type: "single",
    tag: "冷静期事前契约",
    title: "【尤利西斯契约】趁现在头脑冷静，如果未来市场出现剧烈暴跌并触发组合回撤预警线，您预先希望自己（或协助工具）如何应对？",
    options: [
      { key: "A", main: "事前防线优先", note: "一开始就把权益上限与波动控制在温和区间，宁可少赚，也尽量避免经历深跌" },
      { key: "B", main: "透明归因复盘", note: "第一时间拆解下跌来自市场情绪还是底层逻辑，若基本面完好则坚定稳住" },
      { key: "C", main: "72 小时冷静刹车", note: "若自己情绪上头想在低位恐慌割肉，调出今日问卷记录并强制冷静 72 小时后再决策" },
      { key: "D", main: "纪律再平衡执行", note: "提前设定股债比例偏离触发阈值，跌破区间时按规则执行逆周期再平衡" },
    ],
  },
];

export const DEMO_PROFILES: Record<string, { label: string; answers: AnswersState }> = {
  conflict_owner: {
    label: "企业主·预期错配与集中暴露画像",
    answers: {
      Q1: "D", Q2: "C", Q3: "B", Q4: "B", Q5: "A", Q6: "A", Q7: "C",
      Q8: "D", Q9: "D", Q10: "D", Q11: "D", Q12: "B",
      Q13: "B", Q14: "C", Q15: "B", Q16: "C", Q17: "C", Q18: "C", Q19: "A", Q20: "C",
      Q21A: ["A", "B", "D"], Q21B: ["A", "B", "E"], Q22: "C",
    },
  },
  rational_compounder: {
    label: "理性长期复利画像",
    answers: {
      Q1: "E", Q2: "D", Q3: "D", Q4: "D", Q5: "C", Q6: "D", Q7: "D",
      Q8: "C", Q9: "C", Q10: "C", Q11: "C", Q12: "D",
      Q13: "C", Q14: "D", Q15: "D", Q16: "E", Q17: "D", Q18: "A", Q19: "D", Q20: "A",
      Q21A: ["A", "B", "C", "E"], Q21B: ["D", "E"], Q22: "D",
    },
  },
};

export const LEVEL_META: Record<number, LevelMetaItem> = {
  1: {
    code: "L1", name: "L1 防守保值型", ipsTier: "低档",
    eqRange: "0%–15%", volRef: "2%–4%", ddRef: "-2% ~ -5%",
    color: "#0F4C81",
    roles: [
      { name: "稳定器（短债/现金类）", pct: "55%–70%", mid: 62, color: "#0F4C81", note: "压低净值波动，守住本金防线" },
      { name: "流动性垫（货币工具）", pct: "15%–25%", mid: 20, color: "#64748B", note: "应对随时可能发生的支出需求" },
      { name: "现金流引擎（中短久期优质债）", pct: "10%–20%", mid: 13, color: "#1B4D3E", note: "提供稳健票息收入" },
      { name: "增长引擎（宽基/低波红利）", pct: "0%–10%", mid: 5, color: "#C5A059", note: "极少量长期抗通胀微调" },
      { name: "对冲腿", pct: "0%", mid: 0, color: "#8B263E", note: "通常并入稳定器，按需单列" },
    ],
  },
  2: {
    code: "L2", name: "L2 稳健现金流型", ipsTier: "低档",
    eqRange: "15%–35%", volRef: "4%–6%", ddRef: "-5% ~ -10%",
    color: "#1B4D3E",
    roles: [
      { name: "现金流引擎（派息债/红利资产）", pct: "35%–45%", mid: 40, color: "#1B4D3E", note: "构建可持续现金分派，核查真实派息覆盖" },
      { name: "稳定器（中短债）", pct: "20%–35%", mid: 25, color: "#0F4C81", note: "缓冲权益回撤，稳定季度体验" },
      { name: "增长引擎（全球红利/均衡权益）", pct: "15%–25%", mid: 20, color: "#C5A059", note: "抵御长期通胀侵蚀" },
      { name: "流动性垫（货币基金）", pct: "10%", mid: 10, color: "#64748B", note: "隔离刚性应急开支" },
      { name: "对冲腿（黄金/低相关资产）", pct: "0%–10%", mid: 5, color: "#8B263E", note: "按外部暴露或汇率需要选配" },
    ],
  },
  3: {
    code: "L3", name: "L3 平衡复利型", ipsTier: "中档",
    eqRange: "40%–60%", volRef: "7%–10%", ddRef: "-10% ~ -16%",
    color: "#B45309",
    roles: [
      { name: "增长引擎（全球宽基/复合复利权益）", pct: "40%–55%", mid: 48, color: "#C5A059", note: "承担中长期复利主动力" },
      { name: "稳定器（综合债/中短债）", pct: "20%–30%", mid: 25, color: "#0F4C81", note: "降低组合波动，提供再平衡弹药" },
      { name: "现金流引擎（高息债/红利）", pct: "10%–20%", mid: 15, color: "#1B4D3E", note: "提供派息缓冲与心理镇静" },
      { name: "流动性垫", pct: "5%–10%", mid: 7, color: "#64748B", note: "保证生活与再平衡机动性" },
      { name: "对冲腿", pct: "0%–10%", mid: 5, color: "#8B263E", note: "针对已识别外部风险配置" },
    ],
  },
  4: {
    code: "L4", name: "L4 成长进取型", ipsTier: "高档",
    eqRange: "65%–80%", volRef: "11%–14%", ddRef: "-18% ~ -25%",
    color: "#B45309",
    roles: [
      { name: "增长引擎（全球核心权益 + 卫星）", pct: "65%–80%", mid: 72, color: "#C5A059", note: "长期股权风险溢价复利核心" },
      { name: "稳定器（高信用债/短债）", pct: "10%–20%", mid: 15, color: "#0F4C81", note: "极端熊市下的再平衡资金来源" },
      { name: "对冲腿（低相关资产）", pct: "0%–10%", mid: 8, color: "#8B263E", note: "缓释单一市场或通胀冲击" },
      { name: "流动性垫", pct: "5%", mid: 5, color: "#64748B", note: "基础现金缓冲" },
      { name: "现金流引擎", pct: "0%–10%", mid: 0, color: "#1B4D3E", note: "成长期通常以累积型为主" },
    ],
  },
  5: {
    code: "L5", name: "L5 积极权益型", ipsTier: "高档",
    eqRange: "80%–100%", volRef: "15%+", ddRef: "-25% ~ -35%+",
    color: "#8B263E",
    roles: [
      { name: "增长引擎（全球多风格权益）", pct: "80%–90%", mid: 85, color: "#C5A059", note: "跨周期高权益暴露，严守期限硬顶" },
      { name: "稳定器 / 再平衡储备", pct: "5%–15%", mid: 10, color: "#0F4C81", note: "大跌时用于逆周期再平衡" },
      { name: "流动性垫", pct: "5%", mid: 5, color: "#64748B", note: "不因生活开支扰动长钱" },
      { name: "现金流引擎", pct: "0%", mid: 0, color: "#1B4D3E", note: "优先累积滚存减少分红税负" },
      { name: "对冲腿", pct: "0%–5%", mid: 0, color: "#8B263E", note: "按集中度需要选配" },
    ],
  },
};

export const HORIZON_EQUITY_CAP: Record<string, { cap: number; label: string }> = {
  A: { cap: 10, label: "< 1 年 (0%–10%)" },
  B: { cap: 20, label: "1–3 年 (20%)" },
  C: { cap: 35, label: "3–5 年 (35%)" },
  D: { cap: 60, label: "5–10 年 (60%)" },
  E: { cap: 80, label: "10–20 年 (80%)" },
  F: { cap: 90, label: "> 20 年 / 终身 (90%)" },
};

function scoreToLevel(s: number): number {
  if (s < 25) return 1;
  if (s < 45) return 2;
  if (s < 65) return 3;
  if (s < 83) return 4;
  return 5;
}

function strAns(ans: AnswersState, key: string): string {
  const v = ans[key];
  return typeof v === "string" ? v : "";
}

function arrAns(ans: AnswersState, key: string): string[] {
  const v = ans[key];
  return Array.isArray(v) ? v : [];
}

export function getRequiredQuestionIds(sectionId: number | null = null): string[] {
  return QUESTIONS.filter((q) => q.type === "single" && (!sectionId || q.section === sectionId)).map(
    (q) => q.id
  );
}

export function findMissingInScope(answers: AnswersState, sectionId: number | null = null): string[] {
  return getRequiredQuestionIds(sectionId).filter((id) => !strAns(answers, id));
}

export function countAnswered(answers: AnswersState): number {
  let cnt = 0;
  QUESTIONS.forEach((q) => {
    if (q.type === "single") {
      if (strAns(answers, q.id)) cnt++;
    } else if (q.type === "multi_group" && q.groups) {
      const hasAny = q.groups.some((g) => arrAns(answers, g.key).length > 0);
      if (hasAny) cnt++;
    }
  });
  return cnt;
}

export function evaluateProfile(ans: AnswersState): ProfileEvaluation {
  const capMap: Record<string, Record<string, number>> = {
    Q1: { A: 5, B: 22, C: 42, D: 65, E: 85, F: 100 },
    Q2: { A: 10, B: 30, C: 55, D: 80, E: 100 },
    Q3: { A: 10, B: 30, C: 55, D: 80, E: 100 },
    Q4: { A: 15, B: 35, C: 55, D: 80, E: 100 },
    Q5: { A: 15, B: 45, C: 80, D: 100 },
    Q7: { A: 15, B: 45, C: 75, D: 100 },
  };
  let capScore =
    (capMap.Q1[strAns(ans, "Q1")] ?? 0) * 0.25 +
    (capMap.Q2[strAns(ans, "Q2")] ?? 0) * 0.15 +
    (capMap.Q3[strAns(ans, "Q3")] ?? 0) * 0.25 +
    (capMap.Q4[strAns(ans, "Q4")] ?? 0) * 0.15 +
    (capMap.Q5[strAns(ans, "Q5")] ?? 0) * 0.1 +
    (capMap.Q7[strAns(ans, "Q7")] ?? 0) * 0.1;

  const capPenalties: string[] = [];
  if (strAns(ans, "Q5") === "A" && (strAns(ans, "Q6") === "A" || strAns(ans, "Q6") === "B")) {
    capScore -= 12;
    capPenalties.push("强周期人力资本 + 外部集中暴露 (-12分)");
  }
  if (strAns(ans, "Q7") === "A") {
    capScore -= 10;
    capPenalties.push("刚性净提领现金流 (-10分)");
  }
  capScore = Math.max(0, Math.min(100, Math.round(capScore)));
  let capLevel = scoreToLevel(capScore);

  const capCaps: string[] = [];
  if (strAns(ans, "Q1") === "A" && capLevel > 1) {
    capLevel = 1;
    capCaps.push("Q1 资金期限不足 1 年 → 封顶 L1");
  } else if (strAns(ans, "Q1") === "B" && capLevel > 2) {
    capLevel = 2;
    capCaps.push("Q1 资金期限 1–3 年 → 封顶 L2");
  }
  if (strAns(ans, "Q2") === "A" && capLevel > 2) {
    capLevel = 2;
    capCaps.push("Q2 日常应急垫不足 3 月 → 封顶 L2");
  }
  if (strAns(ans, "Q3") === "A" && capLevel > 2) {
    capLevel = 2;
    capCaps.push("Q3 组合抗压缓冲不足 15% → 封顶 L2");
  }

  const tolMap: Record<string, Record<string, number>> = {
    Q13: { A: 15, B: 40, C: 70, D: 95 },
    Q14: { A: 10, B: 30, C: 55, D: 80, E: 100 },
    Q15: { A: 10, B: 30, C: 55, D: 80, E: 100 },
    Q16: { A: 25, B: 15, C: 40, D: 75, E: 100 },
    Q17: { A: 15, B: 40, C: 35, D: 90 },
    Q18: { A: 95, B: 75, C: 40, D: 20 },
    Q19: { A: 20, B: 45, C: 75, D: 95 },
    Q20: { A: 95, B: 75, C: 35, D: 15 },
  };
  let tolScore =
    (tolMap.Q13[strAns(ans, "Q13")] ?? 0) * 0.14 +
    (tolMap.Q14[strAns(ans, "Q14")] ?? 0) * 0.22 +
    (tolMap.Q15[strAns(ans, "Q15")] ?? 0) * 0.18 +
    (tolMap.Q16[strAns(ans, "Q16")] ?? 0) * 0.14 +
    (tolMap.Q17[strAns(ans, "Q17")] ?? 0) * 0.08 +
    (tolMap.Q18[strAns(ans, "Q18")] ?? 0) * 0.08 +
    (tolMap.Q19[strAns(ans, "Q19")] ?? 0) * 0.08 +
    (tolMap.Q20[strAns(ans, "Q20")] ?? 0) * 0.08;

  const tolPenalties: string[] = [];
  if (strAns(ans, "Q19") === "A") {
    tolScore -= 8;
    tolPenalties.push("每天高频看盘引发短视损失厌恶 (-8分)");
  }
  tolScore = Math.max(0, Math.min(100, Math.round(tolScore)));
  let tolLevel = scoreToLevel(tolScore);

  const tolCaps: string[] = [];
  if ((strAns(ans, "Q14") === "A" || strAns(ans, "Q20") === "D") && tolLevel > 1) {
    tolLevel = 1;
    tolCaps.push(
      strAns(ans, "Q14") === "A" ? "Q14 失眠线 3%–5% → 情绪封顶 L1" : "Q20 家人绝不接受浮亏 → 封顶 L1"
    );
  }
  if ((strAns(ans, "Q14") === "B" || strAns(ans, "Q15") === "A") && tolLevel > 2) {
    tolLevel = 2;
    tolCaps.push(
      strAns(ans, "Q14") === "B" ? "Q14 失眠线 8%–10% → 情绪封顶 L2" : "Q15 水下耐受 <3 月 → 情绪封顶 L2"
    );
  }
  if (strAns(ans, "Q20") === "C" && tolLevel > 3) {
    tolLevel = 3;
    tolCaps.push("Q20 家庭成员焦虑施压风险 → 封顶 L3");
  }

  const reqQ8 = ({ A: 1, B: 2, C: 3, D: 5, E: 3 } as Record<string, number>)[strAns(ans, "Q8")] ?? 3;
  const reqQ10 = ({ A: 1, B: 2, C: 3, D: 4, E: 5 } as Record<string, number>)[strAns(ans, "Q10")] ?? 3;
  const reqLevel = Math.round((reqQ8 + reqQ10) / 2);
  const reqScore = Math.round((reqLevel - 1) * 22 + 12);

  const effectiveLevel = Math.min(capLevel, tolLevel);
  const horizonInfo = HORIZON_EQUITY_CAP[strAns(ans, "Q1")] || HORIZON_EQUITY_CAP.C;
  const bottleneck =
    capLevel < tolLevel ? "客观财务能力受限" : tolLevel < capLevel ? "主观心理情绪受限" : "能力与心理基本匹配";

  const warnings: ProfileWarning[] = [];
  if (
    reqLevel - effectiveLevel >= 2 ||
    (["D", "E"].includes(strAns(ans, "Q10")) && ["A", "B"].includes(strAns(ans, "Q14")))
  ) {
    warnings.push({
      code: "GAP_EXPECTATION",
      severity: "high",
      title: "⚠️ 预期错配预警 (Expectation Gap)",
      detail: `您的收益目标处于 L${reqLevel}，但有效风险预算受限于 L${effectiveLevel}（${bottleneck}）。这相当于希望获得偏股级别的长期收益，却只愿意承受债券级别的波动。建议优先对齐：下调收益期望 / 拉长资金闲置期限 / 预先演练可承受波动幅度。`,
    });
  }
  if (
    ["D", "E", "F"].includes(strAns(ans, "Q1")) &&
    ["A", "B"].includes(strAns(ans, "Q15")) &&
    strAns(ans, "Q19") === "A"
  ) {
    warnings.push({
      code: "PAPER_LONG_TERM",
      severity: "high",
      title: "⚠️ 伪长期主义者预警 (Paper Long-Termism)",
      detail:
        "您的资金期限在 5 年以上，属于长钱；但水下回撤耐受不超过半年，且预计每天查看净值。长钱配短心极易在磨底第 6–8 个月情绪崩溃。应对建议：适当调低权益占比，增加定期派息类资产作为心理稳定锚，并减少看盘频率。",
    });
  }
  if (tolLevel >= 4 && strAns(ans, "Q5") === "A" && ["A", "B"].includes(strAns(ans, "Q4"))) {
    warnings.push({
      code: "HIDDEN_DOUBLE_BETA",
      severity: "high",
      title: "⚠️ 隐性双倍高波动预警 (Hidden Double-Beta)",
      detail:
        "您主观心态较为勇敢，但本组合占金融总资产 ≥50% 且您的职业/企业现金流与经济周期高度同步。经济下行期可能面临“事业抽血 + 组合深跌”双重冲击。按配置纪律，同龄企业主的金融组合应比稳定薪资人士更保守一档。",
    });
  }
  if (strAns(ans, "Q6") === "A" || strAns(ans, "Q6") === "B") {
    const src = strAns(ans, "Q6") === "A" ? "房产与地产链" : "自有企业或单一公司股权";
    warnings.push({
      code: "CONCENTRATED_EXTERNAL",
      severity: "medium",
      title: "⚠️ 外部资产重复暴露预警 (Concentrated External Exposure)",
      detail: `您超过 60% 的家庭财富已集中在「${src}」。搭建组合时，重点不应只看组合内部表现，而应防止与外部资产在利率、信用或单一行业因子上重复押注（建议升格审视合并因子敞口与低相关防御资产）。`,
    });
  }
  if (
    ["A", "B"].includes(strAns(ans, "Q8")) &&
    (["C", "D"].includes(strAns(ans, "Q18")) || strAns(ans, "Q11") === "D")
  ) {
    warnings.push({
      code: "FOMO_DEFECTOR",
      severity: "medium",
      title: "⚠️ 牛市踏空漂移预警 (FOMO Drift Risk)",
      detail:
        "您的初心是防守保本或稳健现金流，但在社会比较与热门赛道暴涨下容易产生踏空焦虑。应对建议：采用「核心基石 85%–90% + 独立主题实验 10%–15%」结构，把追逐热点的冲动关进制度边界内。",
    });
  }
  if (["C", "D", "E"].includes(strAns(ans, "Q14")) && ["C", "D"].includes(strAns(ans, "Q20"))) {
    warnings.push({
      code: "SPOUSAL_VETO",
      severity: "high",
      title: "⚠️ 家庭否决权陷阱预警 (Spousal Veto Risk)",
      detail:
        "您本人心理承受度尚可，但家庭共同决策人面对 15%–20% 浮亏时极易焦虑施压。实务中大量方案并非败于市场，而是败于低谷期家庭内部逼迫退出。组合波动边界须向家庭中更保守的一方妥协。",
    });
  }
  if (strAns(ans, "Q9") === "D" || strAns(ans, "Q17") === "C") {
    const reasons: string[] = [];
    if (strAns(ans, "Q9") === "D") reasons.push("您在不可兼得三角中选择了“三者都想要”");
    if (strAns(ans, "Q17") === "C") {
      reasons.push("在深度浮亏 -25% 情景下存在“换高波动品种快速博翻本”的风险寻求倾向");
    }
    warnings.push({
      code: "TRIANGLE_GREED",
      severity: "high",
      title: "⚠️ 三角贪心 / 亏损域赌博冲动预警",
      detail: `${reasons.join("，同时")}。当同时要求高现金流、高增值与低回撤时，本质只能把风险后置（如拉长久期、信用下沉、加杠杆或靠本金返还撑派息）。请务必审阅下方四条风险后置代价并亲口确认取舍。`,
    });
  }

  let archetype = "理性复利型";
  let archetypeBadge = "🧭";
  let archetypeDesc =
    "能力与意愿相对匹配，能理解周期消化时间与再平衡纪律，适合以核心-卫星结构长期执行。";
  if (
    warnings.some((w) => w.code === "FOMO_DEFECTOR") ||
    strAns(ans, "Q18") === "C" ||
    strAns(ans, "Q18") === "D"
  ) {
    archetype = "踏空焦虑型";
    archetypeBadge = "🔥";
    archetypeDesc =
      "容易受高频行情与同辈比较刺激而动摇既定计划，最需要“核心不动 + 有限卫星边界 + 72小时冷静锁”制度约束。";
  } else if (
    tolLevel >= 4 &&
    warnings.some((w) =>
      ["HIDDEN_DOUBLE_BETA", "TRIANGLE_GREED", "CONCENTRATED_EXTERNAL"].includes(w.code)
    )
  ) {
    archetype = "自信博弈型";
    archetypeBadge = "⚡";
    archetypeDesc =
      "主观胆识较高，但容易低估外部职业/房产风险共振或深亏时的博弈冲动，须严格执行期限硬顶与分散上限。";
  } else if (effectiveLevel <= 2 || strAns(ans, "Q11") === "A" || strAns(ans, "Q11") === "B") {
    archetype = "守成避险型";
    archetypeBadge = "🛡️";
    archetypeDesc =
      "高度重视本金完整与现金流可预期性，损失厌恶显著。应优先筑牢应急流动垫、派息覆盖安全度与回撤防线。";
  }

  const ipsTypeMap: Record<string, string> = {
    A: "保本防亏型",
    B: "收入提领型",
    C: "长期增值型",
    D: "长期增值型",
    E: "传承 / 税务隔离型",
  };
  let ipsType = ipsTypeMap[strAns(ans, "Q8")] || "长期增值型";
  if (strAns(ans, "Q6") === "A" || strAns(ans, "Q6") === "B") {
    ipsType = "企业主 / 资产已集中型（叠加 " + ipsType + "）";
  }

  return {
    capScore,
    capLevel,
    capPenalties,
    capCaps,
    tolScore,
    tolLevel,
    tolPenalties,
    tolCaps,
    reqScore,
    reqLevel,
    effectiveLevel,
    meta: LEVEL_META[effectiveLevel],
    horizonInfo,
    bottleneck,
    warnings,
    archetype,
    archetypeBadge,
    archetypeDesc,
    ipsType,
  };
}

export function buildExportPayload(
  ans: AnswersState,
  res: ProfileEvaluation
): RiskProfileExportPayload {
  const optionText = (qId: string, key: string) => {
    const q = QUESTIONS.find((x) => x.id === qId);
    const o = q && q.options ? q.options.find((x) => x.key === key) : null;
    return o ? o.main : key;
  };
  const extConcMap: Record<string, string> = {
    A: "CONCENTRATED_REAL_ESTATE",
    B: "CONCENTRATED_OWN_ENTERPRISE",
    C: "CONCENTRATED_LOCAL_FIXED_INCOME",
    D: "DIVERSIFIED_EXTERNAL",
    E: "MINIMAL_EXTERNAL_ASSETS",
  };
  const hcMap: Record<string, string> = {
    A: "HIGH_BETA_CYCLICAL",
    B: "MODERATE_CYCLICAL",
    C: "BOND_LIKE_STABLE",
    D: "COUNTER_CYCLICAL_DIVERSE",
  };
  const ccyMap: Record<string, string> = {
    A: "CNY_ONLY",
    B: "CNY_PLUS_OVERSEAS",
    C: "USD_HKD_DOMINANT",
    D: "MULTI_CURRENCY",
  };
  const pactMap: Record<string, string> = {
    A: "PREEMPTIVE_LOW_VOL",
    B: "TRANSPARENT_ATTRIBUTION",
    C: "COOLING_72H",
    D: "RULE_BASED_REBALANCE",
  };

  const levelEqUpperMap: Record<number, number> = { 1: 15, 2: 35, 3: 60, 4: 80, 5: 100 };
  const volBoundsMap: Record<number, [number, number]> = {
    1: [2, 4],
    2: [4, 6],
    3: [7, 10],
    4: [11, 14],
    5: [15, 22],
  };
  const ddBudgetMap: Record<number, number> = { 1: 5, 2: 10, 3: 16, 4: 25, 5: 35 };
  const horizonYearsMap: Record<string, number> = { A: 0, B: 1, C: 3, D: 5, E: 10, F: 20 };
  const insomniaMap: Record<string, number> = { A: 5, B: 10, C: 20, D: 30, E: 40 };
  const underwaterMonthsMap: Record<string, number> = { A: 3, B: 6, C: 12, D: 30, E: 48 };
  const cashflowModeMap: Record<string, string> = {
    A: "WITHDRAWAL",
    B: "INCOME",
    C: "ACCUMULATE",
    D: "DCA_INFLOW",
  };

  const volBounds = volBoundsMap[res.effectiveLevel] || [4, 6];
  const maxEquityPct = Math.min(levelEqUpperMap[res.effectiveLevel] || 35, res.horizonInfo.cap);
  const q21b = arrAns(ans, "Q21B");

  return {
    schema_version: "wonder-risk-profiler-v2.0",
    assessed_at: new Date().toISOString(),
    axes: {
      capacity: {
        score: res.capScore,
        level: res.capLevel,
        label: `L${res.capLevel}`,
        caps_applied: res.capCaps,
      },
      tolerance: {
        score: res.tolScore,
        level: res.tolLevel,
        label: `L${res.tolLevel}`,
        caps_applied: res.tolCaps,
      },
      required: {
        level: res.reqLevel,
        label: `L${res.reqLevel}`,
      },
      effective: {
        level: res.effectiveLevel,
        label: res.meta.name,
        ips_b3_tier: res.meta.ipsTier,
        bottleneck: res.bottleneck,
      },
    },
    ips_prefill: {
      A2_return_mission: optionText("Q8", strAns(ans, "Q8")),
      B1_tolerance_level: `L${res.tolLevel}`,
      B2_capacity_level: `L${res.capLevel}`,
      B3_effective_budget: `${res.meta.code} (${res.meta.ipsTier})`,
      B4_target_volatility_ref: res.meta.volRef,
      B5_horizon_equity_cap_pct: res.horizonInfo.cap,
      C5_emergency_months: optionText("Q2", strAns(ans, "Q2")),
      D1_D3_external_concentration: extConcMap[strAns(ans, "Q6")] || "DIVERSIFIED_EXTERNAL",
      D2_human_capital: hcMap[strAns(ans, "Q5")] || "BOND_LIKE_STABLE",
      D6_liability_currency: ccyMap[strAns(ans, "Q12")] || "MULTI_CURRENCY",
      E3_preferences: q21b,
      E4_rebalance_pact: pactMap[strAns(ans, "Q22")] || "TRANSPARENT_ATTRIBUTION",
      E5_simplicity_cap: q21b.includes("E"),
      triangle_choice: strAns(ans, "Q9"),
      ips_recommended_type: res.ipsType,
    },
    fis_lab_constraints: {
      effective_level: res.effectiveLevel,
      ips_b3_tier: res.meta.ipsTier,
      max_equity_pct: maxEquityPct,
      horizon_equity_cap_pct: res.horizonInfo.cap,
      horizon_years_min: horizonYearsMap[strAns(ans, "Q1")] ?? 1,
      target_vol_min_pct: volBounds[0],
      target_vol_max_pct: volBounds[1],
      max_drawdown_budget_pct: ddBudgetMap[res.effectiveLevel] || 10,
      insomnia_drawdown_pct: insomniaMap[strAns(ans, "Q14")] || 15,
      underwater_tolerance_months: underwaterMonthsMap[strAns(ans, "Q15")] || 12,
      cashflow_mode: cashflowModeMap[strAns(ans, "Q7")] || "ACCUMULATE",
      external_concentration: extConcMap[strAns(ans, "Q6")] || "DIVERSIFIED_EXTERNAL",
      liability_currency: ccyMap[strAns(ans, "Q12")] || "MULTI_CURRENCY",
      warnings: res.warnings.map((w) => w.code),
      archetype: res.archetype,
      ips_type: res.ipsType,
    },
    warnings: res.warnings.map((w) => w.code),
    archetype: res.archetype,
    answers: ans,
  };
}

export function buildMarkdownSummary(ans: AnswersState, res: ProfileEvaluation): string {
  const payload = buildExportPayload(ans, res);
  const warnText = res.warnings.length
    ? res.warnings.map((w) => `- ${w.title}：${w.detail}`).join("\n")
    : "- 三维状态高度自洽，未触发明显知行背离预警。";

  return [
    "# 三维风险心理与目标特征自评摘要（v2.0）",
    `- **测评时间**：${new Date().toLocaleString("zh-CN")}`,
    `- **有效风险预算档位**：**${res.meta.name}**（IPS 对应：${res.meta.ipsTier}｜短板因素：${res.bottleneck}）`,
    `- **行为投资者原型**：${res.archetypeBadge} ${res.archetype}`,
    `- **IPS 建议分类**：${res.ipsType}`,
    "",
    "## 1. 三轴分离测算",
    `- **客观承受能力 (B2)**：${res.capScore} 分 → **L${res.capLevel}**${res.capCaps.length ? "（触发约束：" + res.capCaps.join("；") + "）" : ""}`,
    `- **主观心理容忍 (B1)**：${res.tolScore} 分 → **L${res.tolLevel}**${res.tolCaps.length ? "（触发约束：" + res.tolCaps.join("；") + "）" : ""}`,
    `- **收益期望强度 (Required)**：**L${res.reqLevel}**`,
    `- **期限权益参考上限 (B5)**：**${res.horizonInfo.cap}%**（${res.horizonInfo.label}）`,
    `- **统计波动 / 极端回撤区间参考**：${res.meta.volRef} / ${res.meta.ddRef}`,
    "",
    "## 2. 行为与结构矛盾预警雷达",
    warnText,
    "",
    "## 3. 关键约束预填字段",
    `- **不可兼得三角取舍 (Q9)**：${strAns(ans, "Q9")}`,
    `- **应急流动性垫 (C5)**：${payload.ips_prefill.C5_emergency_months}`,
    `- **人力资本特征 (D2)**：${payload.ips_prefill.D2_human_capital}`,
    `- **外部集中度 (D1/D3)**：${payload.ips_prefill.D1_D3_external_concentration}`,
    `- **消费负债币种 (D6)**：${payload.ips_prefill.D6_liability_currency}`,
    `- **冷静期事前契约 (E4)**：${payload.ips_prefill.E4_rebalance_pact}`,
  ].join("\n");
}
