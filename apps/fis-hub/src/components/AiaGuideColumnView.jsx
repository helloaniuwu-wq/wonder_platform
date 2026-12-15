import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Download, Search, X, Sun, Moon, ArrowLeft } from 'lucide-react';
import { useTheme } from '../theme/themeCore';
import './AiaGuideColumnView.css';

const PDF_URL = '/docs/AIA-TMP2-Core-Satellite-Guide.pdf';

const CHAPTER_TABS = [
  { id: 'intro', label: '三层积木法' },
  { id: 'core', label: '核心底座精选' },
  { id: 'satellite', label: '卫星增强精选' },
  { id: 'payout', label: '派息与 ROC 体检' },
  { id: 'transit', label: '停泊池与红牌换仓' },
  { id: 'templates', label: '套用样板与防撞车' },
];

const CORE_GROUPS = [
  {
    id: 'global-eq',
    title: '全球股票核心（适合承担中等以上波动、分享全球大公司长期成长）',
    intro: '平台内的纯美股主动基金普遍表现欠佳，因此用本身已包含约六至七成优质美股、再配欧洲日本龙头的全球股票核心基金来当股票底座，是平台内更稳妥的选择。',
    rows: [
      {
        code: 'I17',
        twin: 'Z17',
        twinLabel: '美元月派 Z17',
        name: '贝莱德系统分析环球股票高息',
        what: '全球数百只大型蓝筹股（美股约占七成）加卖出指数期权增厚收益',
        temper: '中等偏稳（比普通股票抗跌，近 3 年年化约 +14.6%）',
        fee: '1.81%',
        advice: '股票底座主力首选（单只可配 10% 至 15%）。大跌时缓冲较好，大牛市涨幅比纯科技慢半拍；不领钱请选 I17 避开 Z17 吃本金。',
      },
      {
        code: 'A15',
        twin: null,
        twinLabel: '无派息版',
        name: '柏瑞环球焦点股票 "L"',
        what: '精选全球约 40 至 50 家高质量行业龙头（美欧日为主，偏成长与工业科技）',
        temper: '中等偏进攻（近 3 年年化约 +17.3%）',
        fee: '1.35%',
        advice: '平台内费率最实惠的全球主动股票基（比同类每年省约 0.3% 至 0.5%），适合与偏稳的 I17 搭档做双核心（可配 8% 至 12%）。',
      },
      {
        code: 'CG1',
        twin: null,
        twinLabel: '无派息版',
        name: '资本集团新视野基金 (LUX) B',
        what: '投资全球跨国巨头（须有相当比例海外营收），采用多位资深经理分段共管制度',
        temper: '中等波动（近 3 年年化约 +15.0%，长跑风格稳健）',
        fee: '1.61%',
        advice: '老牌跨国企业长跑底座，不赌单一明星经理，适合追求稳扎稳打的长期客户（可配 8% 至 12%）。',
      },
    ],
  },
  {
    id: 'balanced',
    title: '股债平衡核心（一基配齐股票加债券，适合稳健或平衡型客户省心打底）',
    intro: '',
    rows: [
      {
        code: 'R03',
        twin: 'Z33',
        twinLabel: '美元月派 Z33',
        name: '骏利亨德森平衡基金 A2',
        what: '经典约六成美国大盘股加四成美国优质债券，动态微调比例',
        temper: '中等偏稳（近 3 年年化约 +9.1%）',
        fee: '1.89%',
        advice: '用来替代纯美股基金的省心底座（可配 10% 至 15%）。既有美股科技消费龙头，又有美债做减震器。',
      },
      {
        code: 'W07',
        twin: 'Z77',
        twinLabel: '美元月派 Z77',
        name: '东方汇理收益机遇基金 A2',
        what: '全球价值股加结构化票据加债券与对冲保护，600 多项持仓极度分散',
        temper: '低至中等波动（2022 股债双杀年仅微跌 -1.3%，近 3 年年化约 +12.5%）',
        fee: '1.79%',
        advice: '抗跌能力突出的全球多资产底座（可配 8% 至 12%），与美股走势不完全同步，很适合怕大跌的客户（建议拿累积版 W07）。',
      },
      {
        code: 'F14',
        twin: 'Z03',
        twinLabel: '美元月派 Z03',
        name: '摩根亚太入息 A（累计）',
        what: '约一半亚太高息股票（台韩澳港新等）加一半亚洲美元债券',
        temper: '中等偏稳（波动明显小于纯亚洲股票）',
        fee: '1.80%',
        advice: '偏爱亚太区域客户的平衡备选（建议控制在 5% 至 8% 以内，作为全球底座的补充）。',
      },
    ],
  },
  {
    id: 'core-bond',
    title: '优质债券核心（压舱减震、赚取稳健票息，稳健型组合必备）',
    intro: '',
    rows: [
      {
        code: 'CG9',
        twin: 'Z29',
        twinLabel: '美元月派 Z29',
        name: '资本集团全球公司债券 B',
        what: '全球 300 多家高信用评级大企业发行的债券（平均评级达 A 级，几乎不碰垃圾债）',
        temper: '低波动（信用风险极低，组合到期收益率约 5.4%）',
        fee: '约 1.0%–1.1%',
        advice: '平台高评级债券压舱石首选（可配 15% 至 25%）。股市暴跌时能真正起到保护作用；要领月息选 Z29 也很稳健。',
      },
      {
        code: 'F16',
        twin: 'Z12',
        twinLabel: '美元月派 Z12',
        name: '摩根环球债券收益 A（累计）',
        what: '以美国房屋抵押债券（MBS）与多元企业债为主，由摩根固收核心团队灵活调配',
        temper: '低波动（利率波动控制好，组合毛收益率约 7.3%，近 3 年年化约 +5.7%）',
        fee: '1.00%–1.18%',
        advice: '兼顾稳健度与较高票息的核心债主力（可配 10% 至 20%），非常适合与高评级的 CG9 左右搭档。',
      },
      {
        code: 'M11',
        extraCode: 'N08',
        twin: null,
        twinLabel: '综合债双选',
        name: '富达环球债券 / 大摩环球债券',
        what: '全球政府国债加投资级企业债综合配置',
        temper: '低至中低波动（对各国利率升降较敏感）',
        fee: 'M11: 0.71% / N08: 1.03%',
        advice: '传统全球综合债备选（可配 5% 至 10%）。其中 M11 年费仅 0.71%，是平台内长久期债券里费率最低的一只，适合看多未来降息时配置。',
      },
    ],
  },
];

const SATELLITE_ITEMS = [
  {
    track: 'bond',
    trackLabel: '债息增强',
    code: 'NB1',
    twin: 'Z05',
    twinLabel: '月派 Z05',
    name: '路博迈新兴市场强势货币债',
    detail: '买新兴国家政府用美元发行的主权债（无本币贬值敞口），近 3 年年化约 +10.1%，组合毛到期收益率约 7.6%，团队实力在平台债基里名列前茅。',
    fee: '1.49%',
    cap: '≤ 8%–10%',
    note: '平台内综合素质最突出的高息债卫星。不领钱选累积版 NB1 滚复利；确需月月领息者选 Z05 也可行（扣费真实净收益达 6.09%）。',
  },
  {
    track: 'bond',
    trackLabel: '债息增强',
    code: 'PC4',
    twin: 'ZP4',
    twinLabel: '月派 ZP4',
    name: '信安优先证券基金 A',
    detail: '买欧美大型银行与保险公司发行的优先证券与混合资本债，发债主体实力强，组合毛收益率约 7.5%，近 3 年年化约 +7.2%。',
    fee: '1.07%',
    cap: '≤ 8%–10%',
    note: '费率实惠、息率扎实的金融优先债卫星。遇到极端银行危机时会有波动；务必选 PC4（ZP4 年费贵 0.30% 且吃本金）。',
  },
  {
    track: 'bond',
    trackLabel: '债息增强',
    code: 'X15',
    twin: 'Z15',
    twinLabel: '月派 Z15',
    name: '霸菱环球高收益债券 G',
    detail: '欧美高收益企业债，近半数为有资产抵押的优先担保债，抗风险好于普通高收益债，过去 3 年最大回撤仅约 -3.9%。',
    fee: '1.32%',
    cap: '≤ 6%–8%',
    note: '稳健度较高的企业高收益债代表。建议拿累积版 X15，避开月派版 Z15 激进超发切本金。',
  },
  {
    track: 'bond',
    trackLabel: '债息增强',
    code: 'N01',
    twin: null,
    twinLabel: '无派息版',
    name: '摩根士丹利环球可转换债券',
    detail: '买全球上市公司发行的可转债（涨了能转股票跟涨，跌了有债底缓冲），近 3 年年化约 +9.8%。',
    fee: '1.23%',
    cap: '≤ 5%',
    note: '特别提醒：名字叫债券，实际涨跌跟股票有一半同步，只能当作半股半债的温和进攻卫星，别当避险纯债买。',
  },
  {
    track: 'sector',
    trackLabel: '行业主题',
    code: 'H01',
    twin: null,
    twinLabel: '累积型',
    name: '骏利亨德森环球科技领先 A2',
    detail: '全球 AI 算力、芯片与软件巨头（约 75% 美股科技加台积电、三星等），2026 年初已正式取消 10% 表现费，近 3 年年化约 +31.1%。',
    fee: '1.87%',
    cap: '≤ 8%',
    note: '平台科技赛道主力卫星。冲劲强但回调也猛，适合进取客户分批配，注意别和亚洲芯片基叠太多。',
  },
  {
    track: 'sector',
    trackLabel: '行业主题',
    code: 'I31',
    twin: null,
    twinLabel: '累积型',
    name: '贝莱德世界健康科学 A2',
    detail: '全球大型制药、医疗器械与医疗服务龙头（礼来、联合健康等），刚需属性强、波动比科技股温和，近 3 年年化约 +10.5%。',
    fee: '1.81%',
    cap: '≤ 8%',
    note: '医疗健康赛道常规首选。攻守兼备，跟科技周期不完全同步，适合用来平衡科技股的高波动。',
  },
  {
    track: 'sector',
    trackLabel: '行业主题',
    code: 'D05',
    twin: null,
    twinLabel: '累积型',
    name: '富兰克林生物科技新领域 A',
    detail: '专注美国创新药与中小型生物科技公司，押注新药研发与并购，爆发力强但单年涨跌幅度极大。',
    fee: '1.81%',
    cap: '≤ 4%',
    note: '高弹性医药尖兵。只适合了解创新药风险的进取客户小仓位博弹性，普通客户配 I31 即可。',
  },
  {
    track: 'region',
    trackLabel: '区域与单国',
    code: 'F11',
    twin: null,
    twinLabel: '美元对冲累积',
    name: '摩根欧洲动力 A（美元对冲）',
    detail: '精选欧洲金融、工业与医疗优质大企业，自带美元汇率对冲（不怕欧元贬值，还能顺带吃一点美欧利差）。',
    fee: '1.76%',
    cap: '≤ 6%',
    note: '平台欧洲赛道首选，20 年老牌团队管理，适合用来分散美股比重。',
  },
  {
    track: 'region',
    trackLabel: '区域与单国',
    code: 'F07',
    twin: null,
    twinLabel: '近零派息滚存',
    name: '摩根日本股票 J（分派）',
    detail: '纯日本优质企业（半导体设备、工业自动化、金融与消费龙头），虽名带分派但实际几乎不派息，未对冲日元汇率。',
    fee: '1.81%',
    cap: '≤ 5%',
    note: '平台日本赛道优选，受益于日本企业治理改革与加息周期，需承受日元汇率波动。',
  },
  {
    track: 'region',
    trackLabel: '区域与单国',
    code: 'M06',
    twin: null,
    twinLabel: '累积型',
    name: '富达亚洲特殊机会 A-ACC',
    detail: '亚洲（除日本）大中盘成长龙头，目前近半仓位押注科技与四大芯片（台积电、三星、海力士、联发科），近 1 至 3 年业绩居平台纯亚洲股基第 1。',
    fee: '1.92%',
    cap: '≤ 6%',
    note: '平台亚洲（除日本）进攻首选。2025 至 2026 业绩反转极强，但年内曾出现 -30% 级别回撤，务必控仓分批入场。',
  },
  {
    track: 'region',
    trackLabel: '区域与单国',
    code: 'V02',
    twin: 'Z01',
    twinLabel: '月派 Z01',
    name: '惠理高息股票 A1',
    detail: '亚洲（中港台韩为主）高分红蓝筹加周期价值龙头，波动比 M06 略温和。',
    fee: '1.47% + 15%表现费',
    cap: '≤ 5%',
    note: '特别提醒费用结构：创新高年份会抽 15% 业绩提成，偏爱中港台高息风格的客户可小配。',
  },
  {
    track: 'region',
    trackLabel: '区域与单国',
    code: 'J14',
    twin: null,
    twinLabel: 'A1 累积型',
    name: '施罗德新兴市场优势 A1',
    detail: '全球新兴市场（中韩台约占六成半，另含巴西、印度、南非金矿等），两位老将合作近 20 年，在平台唯二全球新兴市场基里优于 X08。',
    fee: '2.35% (含0.5%分销费)',
    cap: '≤ 5%',
    note: '平台全球新兴市场唯一入围项。投研底子好（晨星 4 星），但挂接高费 A1 档，只宜小比例点缀。',
  },
  {
    track: 'region',
    trackLabel: '区域与单国',
    code: 'P03',
    twin: null,
    twinLabel: '累积型',
    name: '安联东方入息 "AT"',
    detail: '名字叫东方入息，实际近 99% 满仓股票（约三成日本加四成台韩芯片科技加一成中港），一分钱债息都不发。',
    fee: '1.86%',
    cap: '≤ 6%',
    note: '千万别被名字误导，本质是日本加台韩科技高弹性股票基，半年回撤也能达 -30%，绝不能给保守客户当收息基买。',
  },
  {
    track: 'region',
    trackLabel: '区域与单国',
    code: 'A29',
    twin: null,
    twinLabel: '累积型',
    name: '柏瑞（大都会）印度股票 A',
    detail: '纯印度市场（银行金融、IT 外包、基建消费），已更名为大都会印度股票，近年跑输印度大盘且有海外资金印度利得税损耗。',
    fee: '2.07%',
    cap: '≤ 4%',
    note: '仅作印度单国微量配置观察。客户若专门点名要配一点印度长期人口红利可用，不宜重仓。',
  },
  {
    track: 'alt',
    trackLabel: '抗通胀与风格',
    code: 'I07',
    twin: null,
    twinLabel: '累积型',
    name: '贝莱德世界黄金 A2',
    detail: '买全球大型黄金开采矿企股票（非实物金条，金价涨时金矿股往往放大 1.5 至 2 倍弹性，跌时也更猛，近 3 年年化约 +39.0%）。',
    fee: '2.06%',
    cap: '≤ 5%',
    note: '抗通胀、防地缘动荡与弱美元对冲利器。与普通股债相关性低，配 3% 至 5% 即可起到良好对冲效果。',
  },
  {
    track: 'alt',
    trackLabel: '抗通胀与风格',
    code: 'I04',
    twin: null,
    twinLabel: '累积型',
    name: '贝莱德世界矿业 A2',
    detail: '买全球铜矿、铁矿、金矿等综合资源巨头（受 AI 电网用铜与全球工业周期驱动），强周期大起大落。',
    fee: '2.07%',
    cap: '≤ 5%',
    note: '资源与大宗商品周期卫星。通常在 I07（纯黄金）和 I04（铜加综合矿）之间二选一即可，不必同时叠满。',
  },
  {
    track: 'alt',
    trackLabel: '抗通胀与风格',
    code: 'L52',
    twin: null,
    twinLabel: '累积型',
    name: 'FTGF Royce 美国小盘机会',
    detail: '平台唯一一只纯美股小盘股基金，分散买 200 多家美国细分工业、科技硬件小公司。',
    fee: '1.98%',
    cap: '≤ 3%',
    note: '降息与美国制造业回流轮动小工具。小公司波动大且交易磨损偏高，仅限进取组合微量搭配。',
  },
  {
    track: 'alt',
    trackLabel: '抗通胀与风格',
    code: 'N07',
    twin: null,
    twinLabel: '累积型',
    name: '摩根士丹利环球机会 A',
    detail: '约 30 多只股票高度集中押注全球互联网平台与科技消费，早年曾是热门基，但近年下跌抗跌性较弱、波动剧烈。',
    fee: '1.84%',
    cap: '≤ 3%',
    note: '从早年热门基收紧为高波观察仓。老客户若早年买得过重，建议趁反弹逐步挪一部分去更稳的 I17、A15 或 CG1。',
  },
];

const ROC_ROWS = [
  {
    tier: 'green',
    tierText: '绿灯 · 真造血头牌',
    code: 'Z12',
    accCode: 'F16',
    name: '摩根环球债券收益 A(mth)',
    payout: '约 6.0%–6.3%',
    fee: '1.00%–1.18%',
    truth: '报表会计 ROC 约 16.4%（因持有折价抵押债）；底层毛到期收益 7.31%，扣费后真实净收益高达 6.13%。2026 年中微调派息后，真实净收益已近 100% 覆盖派息（净值 7.37 是 2022 加息老痕，现已稳住）。',
    verdict: '当前高息环境下头号派息主力，真实票息加折价收益极厚实，月月领息几乎不伤当前本金。',
  },
  {
    tier: 'green',
    tierText: '绿灯 · 高评级稳健',
    code: 'Z29',
    accCode: 'CG9',
    name: '资本集团全球公司债（月派）',
    payout: '约 5.0%',
    fee: '约 1.0%–1.1%',
    truth: '报表会计 ROC 仅 0% 至 1%；底层 A 级企业债毛到期收益 5.40%，扣费后真实净收益约 4.3% 至 4.4%，真实本金温和摊薄仅约 0.6%/年。',
    verdict: '高信用评级稳健派息主力，与 Z12 左右搭档，安全性与现金流兼顾。',
  },
  {
    tier: 'green',
    tierText: '准绿灯 · 报表冤枉高息债',
    code: 'Z05',
    accCode: 'NB1',
    name: '路博迈新兴市场债（月派）',
    payout: '约 7.0%–7.4%',
    fee: '1.49%',
    truth: '平反标的：报表会计 ROC 虽写 61%，但底层毛到期收益达 7.58%、扣费后真实净收益高达 6.09%（近 3 年实际年化净赚 +10.1%）。三度调降派息至 7% 后，真实经济缺口仅约 0.9%/年。',
    verdict: '想要 7% 高月息客户的优质增强项。不领钱优先买 NB1；确需高月息可放心用 Z05 搭配。',
  },
  {
    tier: 'amber',
    tierText: '黄灯 · 报表冤枉短债',
    code: 'Z36',
    accCode: 'W06',
    name: '东方汇理美元短债 MTD3',
    payout: '约 5.2% (旧显4.6%)',
    fee: '0.72%',
    truth: '平反标的：过往一年报表会计 ROC 达 72.8%（贴现国库券与低票息老短债到期归面不算当期票息），但当前毛到期收益 4.96%、扣费真实净收益 4.24%，3 年累计净值仅微降 -3.9%（2026 年 9 月单月 ROC 已降至 0.81%），当前真实缺口仅约 1.0%/年。',
    verdict: '低波动月领现金流辅助工具。现阶段高利率下吃本金很轻；需留意未来若美联储大幅降息，短债收益会很快跟着回落。',
  },
  {
    tier: 'amber',
    tierText: '黄灯 · 靠股市涨填坑',
    code: 'Z33',
    accCode: 'R03',
    name: '骏利亨德森平衡 A6m',
    payout: '约 7.0%',
    fee: '1.89%',
    truth: '报表平均 32.4% ROC；股票无到期归面保护，底层股债扣费后纯自然净息仅约 1.0%，其余 6.0% 全靠六成美股长期上涨来补。',
    verdict: '美股慢牛年能靠股价涨补回净值；遇到股市下跌年净值会真缩水。可配但需搭配累积基金养本。',
  },
  {
    tier: 'amber',
    tierText: '黄灯 · 靠期权与股价填坑',
    code: 'Z17',
    accCode: 'I17',
    name: '贝莱德系统分析环球高息 A6',
    payout: '约 7.9%–8.0%',
    fee: '1.81%',
    truth: '报表近一年平均 33.9% ROC（单月最高 87%）；扣费扣税后纯内生造血约 3.5%，其余约 4.5% 靠期权策略与全球股市上涨补足。',
    verdict: '底层策略优秀，近 3 年总回报高所以撑住了净值；但熊市会真切本金，建议与累积版 I17 混搭。',
  },
  {
    tier: 'amber',
    tierText: '黄灯 · 暗扣费用靠价差',
    code: 'Z77',
    accCode: 'W07',
    name: '东方汇理收益机遇 MTD3',
    payout: '约 8.1%–8.3%',
    fee: '1.79%',
    truth: '表面直接 ROC 仅 0% 至 6%，实则把管理费扣在本金上且把已实现价差发掉，底层自然净现金流（含票据）仅约 2.8% 至 3.0%。',
    verdict: '底层抗跌稳，但 8.3% 高派息透支了未来净值增长空间；不急需高息者优先拿 W07。',
  },
  {
    tier: 'amber',
    tierText: '黄灯 · 提息超自然造血',
    code: 'Z03',
    extraCode: 'Z01',
    accCode: 'F14 / V02',
    name: '摩根亚太入息 / 惠理高息股票月派',
    payout: 'Z03: ~5.4% / Z01: ~4.8%',
    fee: '1.80% / 1.47%+表现费',
    truth: 'Z03 底层股债扣费后净造血约 2.76%，其余靠亚太股债升值；Z01 扣费后股息略低于 5% 月派且牛市抽 15% 表现费。',
    verdict: '仅适合偏好亚太资产且能接受净值随股市波动的收息客户小比例点缀。',
  },
  {
    tier: 'red',
    tierText: '红灯 · 额外加收冤枉费',
    code: 'ZP4',
    accCode: 'PC4',
    name: '信安优先证券 D2 添利',
    payout: '约 7.7%–8.0%',
    fee: '1.37% (贵0.3%)',
    truth: '虽然底层优先证券毛到期收益有 7.50%，但 ZP4 比累积版 PC4（1.07%）每年白白多收 0.30% 费用，按保守赎回收益算每年仍真磨本金约 2% 至 2.8%（净值已从 10.12 跌至 7.84）。',
    verdict: '因为派息版单独加价 0.30%/年而不划算，买优先证券请直接选便宜的累积版 PC4。',
  },
  {
    tier: 'red',
    tierText: '红灯 · 派息定得太激进',
    code: 'Z15',
    accCode: 'X15',
    name: '霸菱环球高收益债（月派）',
    payout: '约 9.9%–10.4%',
    fee: '1.32%',
    truth: '底层其实很好：毛收益率达 7.96%、扣费后真实净收益有 6.64%（好于报表 42% 至 52% 会计 ROC 表象）；坏在硬要派 10.4%，哪怕算足折价收益每年仍要真切掉约 3.8% 本金。',
    verdict: '底层是好债，但 10%+ 派息用力过猛导致本金真失血。优先买累积版 X15；若买 Z15 切不可把 10% 全花光。',
  },
  {
    tier: 'red',
    tierText: '红灯 · 违约虚高息真失血',
    code: 'Z08',
    extraCode: 'Z07',
    accCode: 'D18 / R01',
    name: '安联亚洲高收益 / 安联收益增长 / 富兰克林入息 Z18 / 骏利地产 Z31',
    payout: '6.0%–9.3%',
    fee: '1.55%–2.19%',
    truth: 'Z08 含 89% 非投资级亚洲债，账面 8.9% 收益率常被违约吞噬（近 5 年仍亏 -9.3%）；Z07 与 Z18 自然净息低于派息 3% 至 5%+；Z31 扣高费后净租息仅 1.46% 却硬派 6%（年缺口 4.5%）。',
    verdict: '全面回避。没有扎实信用或盈利托底的高派息，最终都会变成实打实的本金亏损。',
  },
];

const MODEL_TEMPLATES = [
  {
    id: 'conservative',
    title: '样板 A：稳健防守型（适合退休规划、厌恶大起大落，目标稳步跑赢定存与通胀）',
    segments: [
      { code: 'CG9', name: '资本集团全球公司债', pct: 30, color: '#1E4D3B', group: '核心债券 55%' },
      { code: 'F16', name: '摩根环球债券收益', pct: 25, color: '#2F6F55', group: '核心债券 55%' },
      { code: 'W07', name: '东方汇理收益机遇', pct: 15, color: '#1E4E79', group: '平衡与低波股 30%' },
      { code: 'I17', name: '贝莱德环球股票高息', pct: 15, color: '#3B729F', group: '平衡与低波股 30%' },
      { code: 'PC4', name: '信安优先证券', pct: 10, color: '#9A6F38', group: '增强与对冲 15%' },
      { code: 'I07', name: '贝莱德世界黄金', pct: 5, color: '#C59B5F', group: '增强与对冲 15%' },
    ],
  },
  {
    id: 'balanced',
    title: '样板 B：经典平衡型（适合大多数家庭中长期财富增值，攻守兼备）',
    segments: [
      { code: 'I17', name: '贝莱德环球股票高息', pct: 15, color: '#1E4E79', group: '全球股与平衡 45%' },
      { code: 'A15', name: '柏瑞环球焦点股票', pct: 15, color: '#2D689C', group: '全球股与平衡 45%' },
      { code: 'R03', name: '骏利亨德森平衡', pct: 15, color: '#4B83B5', group: '全球股与平衡 45%' },
      { code: 'CG9', name: '资本集团全球公司债', pct: 15, color: '#1E4D3B', group: '优质债券压舱 30%' },
      { code: 'F16', name: '摩根环球债券收益', pct: 15, color: '#2F6F55', group: '优质债券压舱 30%' },
      { code: 'NB1', name: '路博迈新兴市场债', pct: 8, color: '#9A6F38', group: '多元卫星增强 25%' },
      { code: 'I31', name: '贝莱德世界健康科学', pct: 7, color: '#B28448', group: '多元卫星增强 25%' },
      { code: 'F11', name: '摩根欧洲动力', pct: 5, color: '#6E7F5B', group: '多元卫星增强 25%' },
      { code: 'I07', name: '贝莱德世界黄金', pct: 5, color: '#C59B5F', group: '多元卫星增强 25%' },
    ],
  },
  {
    id: 'growth',
    title: '样板 C：进取成长型（适合 8 至 10 年以上长钱、能承受单年 15% 至 20% 账面波动的客户）',
    segments: [
      { code: 'A15', name: '柏瑞环球焦点股票', pct: 20, color: '#1E4E79', group: '全球股票核心 55%' },
      { code: 'I17', name: '贝莱德环球股票高息', pct: 20, color: '#2D689C', group: '全球股票核心 55%' },
      { code: 'CG1', name: '资本集团新视野', pct: 15, color: '#4B83B5', group: '全球股票核心 55%' },
      { code: 'F16', name: '摩根环球债券收益', pct: 10, color: '#1E4D3B', group: '底仓债券减震 15%' },
      { code: 'NB1', name: '路博迈新兴市场债', pct: 5, color: '#2F6F55', group: '底仓债券减震 15%' },
      { code: 'H01', name: '骏利环球科技领先', pct: 8, color: '#9A6F38', group: '进攻与对冲卫星 30%' },
      { code: 'I31', name: '贝莱德世界健康科学', pct: 7, color: '#B28448', group: '进攻与对冲卫星 30%' },
      { code: 'M06', name: '富达亚洲特殊机会', pct: 6, color: '#8A5A2B', group: '进攻与对冲卫星 30%' },
      { code: 'F07', name: '摩根日本股票', pct: 4, color: '#6E7F5B', group: '进攻与对冲卫星 30%' },
      { code: 'I07', name: '贝莱德世界黄金', pct: 5, color: '#C59B5F', group: '进攻与对冲卫星 30%' },
    ],
  },
];

/**
 * TabPanel using hidden="until-found" + beforematch sync so browser Ctrl+F
 * searches across inactive chapters and switches tabs automatically.
 */
const SearchableChapterPanel = ({ id, tabId, active, readAll, onBeforeMatch, children }) => {
  const panelRef = useRef(null);
  const visible = readAll || active;

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    if (visible) {
      el.removeAttribute('hidden');
    } else {
      el.setAttribute('hidden', 'until-found');
    }
  }, [visible]);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return undefined;
    const handler = () => {
      if (onBeforeMatch) onBeforeMatch(id);
    };
    el.addEventListener('beforematch', handler);
    return () => el.removeEventListener('beforematch', handler);
  }, [id, onBeforeMatch]);

  return (
    <section
      ref={panelRef}
      id={`aia-panel-${id}`}
      role={readAll ? 'region' : 'tabpanel'}
      aria-labelledby={tabId}
      className={readAll ? 'aia-section-block' : undefined}
    >
      <div className="aia-panel-inner">{children}</div>
    </section>
  );
};

const AiaGuideColumnView = ({
  standalone = false,
  onBackToWorkspace = null,
  onOpenFundDetail = null,
  onLoadTemplateToLab = null,
}) => {
  const { isDark, cycleTheme } = useTheme();
  const [activeChapter, setActiveChapter] = useState('intro');
  const [readMode, setReadMode] = useState('tabs'); // 'tabs' | 'all'
  const [query, setQuery] = useState('');
  const [satFilter, setSatFilter] = useState('all');
  const [rocFilter, setRocFilter] = useState('all');
  const [simCapitalWan, setSimCapitalWan] = useState(10);
  const [copiedLink, setCopiedLink] = useState(false);

  const tabRefs = useRef({});
  const normalizedQuery = query.trim().toLowerCase();
  const effectiveReadAll = readMode === 'all' || normalizedQuery.length > 0;

  const handleSelectChapter = (chapterId) => {
    setActiveChapter(chapterId);
    const btn = tabRefs.current[chapterId];
    if (btn && typeof btn.scrollIntoView === 'function') {
      try {
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {
        // ignore in older engines
      }
    }
  };

  const handleTabKeyDown = (e, idx) => {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % CHAPTER_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + CHAPTER_TABS.length) % CHAPTER_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = CHAPTER_TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const nextId = CHAPTER_TABS[nextIdx].id;
      handleSelectChapter(nextId);
      tabRefs.current[nextId]?.focus();
    }
  };

  const handleCopyColumnLink = () => {
    const shareUrl = `${window.location.origin}/?mode=aia-guide`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareUrl).then(() => {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2400);
      });
    }
  };

  const triggerFund = (code) => {
    if (!code) return;
    const clean = String(code).trim().toUpperCase();
    const slug = clean.endsWith('_F') ? clean : `${clean}_F`;
    if (onOpenFundDetail) {
      onOpenFundDetail(slug);
    } else {
      window.location.assign(`/?fund=${encodeURIComponent(slug)}`);
    }
  };

  const renderCodeBtn = (code) => (
    <button
      type="button"
      className="aia-code-btn"
      onClick={() => triggerFund(code)}
      title={`查看 ${code} 基金体检档案`}
    >
      {code}
    </button>
  );

  const matchesQuery = (obj) => {
    if (!normalizedQuery) return true;
    return Object.values(obj).some((val) =>
      String(val || '').toLowerCase().includes(normalizedQuery)
    );
  };

  const filteredSatellites = useMemo(
    () =>
      SATELLITE_ITEMS.filter(
        (item) => (satFilter === 'all' || item.track === satFilter) && matchesQuery(item)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [satFilter, normalizedQuery]
  );

  const filteredRocRows = useMemo(
    () =>
      ROC_ROWS.filter(
        (row) => (rocFilter === 'all' || row.tier === rocFilter) && matchesQuery(row)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rocFilter, normalizedQuery]
  );

  const capUsd = Math.max(1, Number(simCapitalWan) || 10) * 10000;
  // Plan 1: 35% Z12 (6.1%) + 35% Z29 (5.0%) + 10% Z05 (7.0%) + 20% I17 (0%) = 4.585%
  const plan1Annual = Math.round(capUsd * 0.04585);
  const plan1Monthly = Math.round(plan1Annual / 12);
  const plan1PureBondAnnual = Math.round(capUsd * 0.0573);
  // Plan 2: 25% Z12 (6.3%) + 20% Z17 (8.0%) + 15% Z29 (5.0%) = 3.925% (60% sleeve)
  const plan2Annual = Math.round(capUsd * 0.03925);
  const plan2Monthly = Math.round(plan2Annual / 12);

  const contentBody = (
    <div className="aia-col-shell">
      <header className="aia-masthead">
        <div className="aia-masthead-grid">
          <div className="aia-masthead-copy">
            <h1>AIA 投连险平台核心与卫星基金精选指引</h1>
            <p className="aia-masthead-desc">
              面向一线财富顾问的卓达智悦2（TMP2）实战配置手册。全程通俗易读、仅做平台在架 146 只基金池内部优选对比，并深度穿透 15 只主流派息基金的「报表会计 ROC 与底层真实造血」真相。
            </p>
          </div>
          <div className="aia-masthead-cta">
            <a
              href={PDF_URL}
              download="AIA投连险平台核心与卫星基金精选指引.pdf"
              className="aia-primary-download"
            >
              <Download size={17} aria-hidden="true" />
              <span>下载 PDF 分享手册</span>
            </a>
            <div className="aia-meta-line">
              <span>更新于 2026-12-15 · 覆盖 46 只深度穿透标的</span>
              <button type="button" className="aia-text-action" onClick={handleCopyColumnLink}>
                {copiedLink ? '已复制专栏分享链接' : '复制专栏直达链接'}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Interactive Workbench Controls */}
      <div className="aia-workbench-bar">
        <div className="aia-search-wrap">
          <Search size={16} className="aia-search-icon" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜代码或关键词（如 Z12、Z36、M06、芯片、养老）"
            aria-label="搜索基金代码或配置关键词"
            className="aia-search-input"
          />
          {query && (
            <button
              type="button"
              className="aia-search-clear"
              onClick={() => setQuery('')}
              aria-label="清除搜索关键词"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="aia-segmented" role="radiogroup" aria-label="阅读模式切换">
          <label>
            <input
              type="radio"
              name="aia-read-mode"
              value="tabs"
              checked={readMode === 'tabs'}
              onChange={() => setReadMode('tabs')}
            />
            <span>分章查阅</span>
          </label>
          <label>
            <input
              type="radio"
              name="aia-read-mode"
              value="all"
              checked={readMode === 'all'}
              onChange={() => setReadMode('all')}
            />
            <span>全文通读</span>
          </label>
        </div>
      </div>

      {/* Accessible Single-Row Scrolling Chapter Tablist */}
      {!effectiveReadAll && (
        <div role="tablist" aria-label="精选指引章节" className="aia-tablist">
          {CHAPTER_TABS.map((tab, idx) => {
            const selected = activeChapter === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                id={`aia-tab-${tab.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                className="aia-tab"
                onClick={() => handleSelectChapter(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Chapter 1: 3-Layer Building Blocks */}
      <SearchableChapterPanel
        id="intro"
        tabId="aia-tab-intro"
        active={activeChapter === 'intro'}
        readAll={effectiveReadAll}
        onBeforeMatch={handleSelectChapter}
      >
        <h2>给客户搭组合的三层积木法</h2>
        <p className="aia-prose aia-prose-wide">
          给任何客户配投连险基金，都可以把账户想象成搭三层积木：先把地基打牢，再加进攻模块，留一个临时中转站。点击表内任意基金代码即可在平台内打开对应体检详情。
        </p>

        <div tabIndex={0} role="region" aria-label="三层积木资产配置分工表" className="aia-table-region">
          <table className="aia-table">
            <thead>
              <tr>
                <th scope="col">积木层级</th>
                <th scope="col">建议占账户总比例</th>
                <th scope="col">它在组合里干什么</th>
                <th scope="col">选基铁律</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">核心底座</th>
                <td data-label="建议比例" className="aia-num">60% – 80%</td>
                <td data-label="核心作用">稳住基本盘、赚长期慢钱。买全球最主流的大企业股票、优质企业债或股债平衡基金，不赌单一国家或风口。</td>
                <td data-label="选基铁律">优先选投研团队稳、分散度高、平台内年费合理的全球型或平衡型品种，买定后少折腾。</td>
              </tr>
              <tr>
                <th scope="row">卫星增强</th>
                <td data-label="建议比例" className="aia-num">20% – 40%</td>
                <td data-label="核心作用">博取更高收益或分散单一市场风险，如加高息债提高票息、加科技与亚洲博弹性、加黄金防通胀。</td>
                <td data-label="选基铁律">单只卫星尽量不超过 5% 至 10%；同类型卫星别重复买，大涨超标后记得落袋一部分回核心。</td>
              </tr>
              <tr>
                <th scope="row">短期停泊池</th>
                <td data-label="建议比例" className="aia-num">0% – 15%（仅中转）</td>
                <td data-label="核心作用">临时放钱等机会、或大涨止盈后的安全岛，即平台里的美元现金基金与超短债基金。</td>
                <td data-label="选基铁律">切勿长期全仓躺在这里（长期收益抵消不了保单前期成本），只利用平台免费转换功能做分批建仓中转。</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="aia-note">
          <strong className="aia-note-lead">跟客户沟通必讲的三个平台实操常识</strong>
          <ol className="aia-list">
            <li>
              <strong>平台内转换 0 手续费，善用分批进出：</strong>
              换基金不收认购费和转换费。遇到科技、黄金、亚洲等波动大的卫星基金，先放停泊池分 2 至 3 批转入，客户持仓体验会平稳很多。
            </li>
            <li>
              <strong>保单适合长期资金（建议持有 5 至 8 年以上）：</strong>
              前 5 年保单有初始费用，提前退保或大额提款会触发递减退保费及迎新奖赏回扣；满 5 年进入第 6 年后，平台费大幅下降并享受最高每年 0.80% 的长期客户奖赏。
            </li>
            <li>
              <strong>累积版与派息版底层是同一锅饭：</strong>
              同一只基金的累积版与派息版买的是完全一样的资产。不需要每月领现金花的客户一律优先选累积版；确需领钱的客户请直接套用第四章派息方案。
            </li>
          </ol>
        </div>
      </SearchableChapterPanel>

      {/* Chapter 2: Core Base Picks */}
      <SearchableChapterPanel
        id="core"
        tabId="aia-tab-core"
        active={activeChapter === 'core'}
        readAll={effectiveReadAll}
        onBeforeMatch={handleSelectChapter}
      >
        <h2>核心底座精选：稳住账户六到八成基本盘</h2>
        <p className="aia-prose aia-prose-wide">
          同一底层基金只列一次主代码（累积版），下方小字注明平台上的美元派息版代码；表中年度费用均为基金层面每年自动从净值扣除的经常性总开支（OCF）。
        </p>

        {CORE_GROUPS.map((grp) => {
          const rows = grp.rows.filter(matchesQuery);
          if (rows.length === 0) return null;
          return (
            <div key={grp.id}>
              <h3>{grp.title}</h3>
              {grp.intro && <p className="aia-prose aia-prose-wide">{grp.intro}</p>}
              <div tabIndex={0} role="region" aria-label={grp.title} className="aia-table-region">
                <table className="aia-table">
                  <thead>
                    <tr>
                      <th scope="col">累积代码（派息码）</th>
                      <th scope="col">基金简称</th>
                      <th scope="col">主要投向</th>
                      <th scope="col">涨跌脾气与近 3 年参考</th>
                      <th scope="col">年度费用</th>
                      <th scope="col">配置建议</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.code}>
                        <th scope="row">
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {renderCodeBtn(r.code)}
                            {r.extraCode && renderCodeBtn(r.extraCode)}
                          </div>
                          <span className="aia-twin-sub">
                            {r.twin ? (
                              <>
                                美元月派：{renderCodeBtn(r.twin)}
                              </>
                            ) : (
                              r.twinLabel
                            )}
                          </span>
                        </th>
                        <td data-label="基金简称"><strong>{r.name}</strong></td>
                        <td data-label="主要投向">{r.what}</td>
                        <td data-label="涨跌脾气">{r.temper}</td>
                        <td data-label="年度费用" className="aia-num">{r.fee}</td>
                        <td data-label="配置建议">{r.advice}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </SearchableChapterPanel>

      {/* Chapter 3: Satellite Enhancers */}
      <SearchableChapterPanel
        id="satellite"
        tabId="aia-tab-satellite"
        active={activeChapter === 'satellite'}
        readAll={effectiveReadAll}
        onBeforeMatch={handleSelectChapter}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
          <h2 style={{ margin: 0 }}>卫星增强精选：按赛道挑两到四只点缀</h2>
          <div className="aia-segmented" role="radiogroup" aria-label="卫星赛道筛选">
            {[
              { id: 'all', label: '全部赛道' },
              { id: 'bond', label: '债息增强' },
              { id: 'sector', label: '行业主题' },
              { id: 'region', label: '区域与单国' },
              { id: 'alt', label: '抗通胀与风格' },
            ].map((opt) => (
              <label key={opt.id}>
                <input
                  type="radio"
                  name="aia-sat-filter"
                  value={opt.id}
                  checked={satFilter === opt.id}
                  onChange={() => setSatFilter(opt.id)}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="aia-note aia-note-warn">
          <strong className="aia-note-lead">卫星配置黄金法则</strong>
          <p className="aia-prose aia-prose-wide" style={{ marginBottom: 0 }}>
            卫星基金用来锦上添花，每只均标出了单只参考上限。切忌看哪只近一年涨得猛就给客户配三五成仓位，否则一个周期回调就会把前两年的利润全数吐回。
          </p>
        </div>

        <div tabIndex={0} role="region" aria-label="卫星增强基金精选表" className="aia-table-region">
          <table className="aia-table">
            <thead>
              <tr>
                <th scope="col">代码（派息码）</th>
                <th scope="col">赛道 / 简称</th>
                <th scope="col">底层特色与脾气</th>
                <th scope="col">年度费用</th>
                <th scope="col">单只上限</th>
                <th scope="col">实战点评</th>
              </tr>
            </thead>
            <tbody>
              {filteredSatellites.map((s) => (
                <tr key={s.code}>
                  <th scope="row">
                    {renderCodeBtn(s.code)}
                    <span className="aia-twin-sub">
                      {s.twin ? <>月派：{renderCodeBtn(s.twin)}</> : s.twinLabel}
                    </span>
                  </th>
                  <td data-label="赛道与简称">
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>{s.trackLabel}</div>
                    <strong>{s.name}</strong>
                  </td>
                  <td data-label="底层特色">{s.detail}</td>
                  <td data-label="年度费用" className="aia-num">{s.fee}</td>
                  <td data-label="单只上限" className="aia-num">{s.cap}</td>
                  <td data-label="实战点评">{s.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SearchableChapterPanel>

      {/* Chapter 4: Distributing Shares & ROC Deep Dive */}
      <SearchableChapterPanel
        id="payout"
        tabId="aia-tab-payout"
        active={activeChapter === 'payout'}
        readAll={effectiveReadAll}
        onBeforeMatch={handleSelectChapter}
      >
        <h2>派息基金深度体检：分清真吃本金与会计报表假象</h2>
        <p className="aia-prose aia-prose-wide">
          给客户选派息基金，不能只看表面年化派息率 8% 至 10%，也不能机械只看官方《派息成分表》上的 ROC 数字，必须算清「底层资产扣掉年费后真正能赚多少（真实净到期收益）」。
        </p>

        <div className="aia-note">
          <strong className="aia-note-lead">两类截然不同的 ROC 真相：谁是真吃本金，谁是被会计规则冤枉？</strong>
          <ul className="aia-list">
            <li>
              <strong>真吃本金（派息远超底层造血能力）：</strong>
              一种是明着切本金（如 Z15 扣费净赚 6.64% 却硬派 10.4%，每年真切 3.8% 本金）；另一种是暗扣本金（如 Z77、Z18 把管理费直接扣在本金净值上，或 Z17、Z33 靠股市上涨填坑，一旦遇上熊市净值便台阶式缩水）。
            </li>
            <li>
              <strong>被会计规则冤枉的假性高 ROC（典型如短债 Z36、折价好债 Z05 与 Z12）：</strong>
              前些年低利率期发行的 1% 至 2% 低票息老债及零息贴现国库券，如今以 96 至 97 元折价买入、到期稳拿 100 元面值，锁定的真实毛到期收益率高达 5.0% 至 7.6%。但基金会计报表算「可分派净收入」时只认当月现金票息减管理费，不认折价涨回 100 元的确定性收益（归入资本项），导致报表机械印出 60% 至 73% 会计 ROC，实盘净值却几乎不缩水（例如 Z36 三年累计净值仅微降 -3.9%，2026 年 9 月单月 ROC 已降至 0.81%）。
            </li>
            <li>
              <strong>信用硬前提与保单三重连锁反应：</strong>
              只有高评级或优质分散主权债（Z36、Z12、Z05）的折价归面才是真造血；高违约垃圾地产债（Z08）买在 70 元一旦违约就是真亏本。在投连险保单内若长期拿「真吃本金」基金并提走花掉，不仅削弱复利，还会直接缩小第 6 年起按 60 个月平均账户价值计算的最高 0.80%/年长期奖赏基数，并在高龄阶段放大净风险保额缺口与风险保费（COI）扣费占比。
            </li>
          </ul>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginTop: '20px' }}>
          <h3 style={{ margin: 0 }}>主流派息基金「报表会计 ROC vs 真实造血」红黄绿体检总表</h3>
          <div className="aia-segmented" role="radiogroup" aria-label="派息健康灯号筛选">
            {[
              { id: 'all', label: '全部派息基' },
              { id: 'green', label: '绿灯真造血' },
              { id: 'amber', label: '黄灯控比例' },
              { id: 'red', label: '红灯警示' },
            ].map((opt) => (
              <label key={opt.id}>
                <input
                  type="radio"
                  name="aia-roc-filter"
                  value={opt.id}
                  checked={rocFilter === opt.id}
                  onChange={() => setRocFilter(opt.id)}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div tabIndex={0} role="region" aria-label="派息基金会计ROC与真实造血体检表" className="aia-table-region">
          <table className="aia-table">
            <thead>
              <tr>
                <th scope="col">健康定级与代码</th>
                <th scope="col">基金简称（对应累积码）</th>
                <th scope="col">最新年化派息</th>
                <th scope="col">基金年费</th>
                <th scope="col">报表会计 ROC vs 底层扣费真实造血穿透</th>
                <th scope="col">使用建议</th>
              </tr>
            </thead>
            <tbody>
              {filteredRocRows.map((r) => (
                <tr key={r.code}>
                  <th scope="row">
                    <div className={`aia-signal aia-signal-${r.tier}`}>
                      <span className="aia-signal-dot" aria-hidden="true" />
                      <span>{r.tierText}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                      {renderCodeBtn(r.code)}
                      {r.extraCode && renderCodeBtn(r.extraCode)}
                    </div>
                  </th>
                  <td data-label="基金简称">
                    <strong>{r.name}</strong>
                    <span className="aia-twin-sub">对应累积码：{r.accCode}</span>
                  </td>
                  <td data-label="最新派息" className="aia-num">{r.payout}</td>
                  <td data-label="基金年费" className="aia-num">{r.fee}</td>
                  <td data-label="真实造血穿透">{r.truth}</td>
                  <td data-label="使用建议">{r.verdict}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="aia-note aia-note-danger">
          <strong className="aia-note-lead">特别避坑：尽量别碰人民币对冲派息版（如 Z37 / Z39 / Z32 / Z25 / Z27 / Z23 / Z21）</strong>
          <p className="aia-prose aia-prose-wide" style={{ marginBottom: 0 }}>
            由于目前美元利率明显高于人民币利率（存在中美负利差），做汇率对冲反而要倒贴利差成本，导致人民币对冲版的年化派息率普遍比同基金美元版直接少掉 2% 至 3%/年（如 Z17 美元派约 8%，Z37 仅派约 5%；Z12 美元派约 6.3%，Z32 仅派约 3%）。美元保单直接选美元份额最划算。
          </p>
        </div>

        <h3>客户月领现金流互动试算与三套实战派息方案</h3>
        <div className="aia-sim-surface">
          <div className="aia-sim-controls">
            <label className="aia-sim-input-group">
              <span>输入客户测算本金（万美元）：</span>
              <input
                type="number"
                min="1"
                max="5000"
                step="5"
                value={simCapitalWan}
                onChange={(e) => setSimCapitalWan(e.target.value)}
                className="aia-sim-input"
              />
            </label>
            <div className="aia-segmented" role="radiogroup" aria-label="快捷本金档位">
              {[10, 30, 50, 100].map((val) => (
                <label key={val}>
                  <input
                    type="radio"
                    name="aia-cap-preset"
                    value={val}
                    checked={Number(simCapitalWan) === val}
                    onChange={() => setSimCapitalWan(val)}
                  />
                  <span>{val} 万美元</span>
                </label>
              ))}
            </div>
          </div>

          <div className="aia-plan-split">
            <div className="aia-plan-col">
              <strong>方案一：稳健真造血月月领息（养老守本金首选）</strong>
              <div className="aia-plan-highlight">
                预计年领约 ${plan1Annual.toLocaleString()} 美元（平均每月约 ${plan1Monthly.toLocaleString()} 美元 · 综合现金流 4.6%）
              </div>
              <p className="aia-prose" style={{ marginBottom: '8px' }}>
                配比：35% {renderCodeBtn('Z12')} + 35% {renderCodeBtn('Z29')} + 10% {renderCodeBtn('Z05')} 负责真造血发工资，再留 20% {renderCodeBtn('I17')} 累积版在底层涨净值养大本金池（若 100% 配债券派息组合则年领约 ${plan1PureBondAnnual.toLocaleString()} 美元，约 5.7%）。
              </p>
              {onLoadTemplateToLab && (
                <button
                  type="button"
                  className="aia-text-action"
                  onClick={() =>
                    onLoadTemplateToLab(
                      ['Z12_F', 'Z29_F', 'Z05_F', 'I17_F'],
                      { Z12_F: 35, Z29_F: 35, Z05_F: 10, I17_F: 20 }
                    )
                  }
                >
                  载入策略实验室回测 →
                </button>
              )}
            </div>

            <div className="aia-plan-col">
              <strong>方案二：领钱加养本双轨平衡（兼顾月息与净值成长）</strong>
              <div className="aia-plan-highlight">
                领钱轨年派约 ${plan2Annual.toLocaleString()} 美元（平均每月约 ${plan2Monthly.toLocaleString()} 美元）+ 40% 累积轨复利回血
              </div>
              <p className="aia-prose" style={{ marginBottom: '8px' }}>
                领钱轨（60%）：25% {renderCodeBtn('Z12')} + 20% {renderCodeBtn('Z17')} + 15% {renderCodeBtn('Z29')}；养本轨（40%）：20% {renderCodeBtn('A15')} + 10% {renderCodeBtn('NB1')} + 10% {renderCodeBtn('R03')}，每隔一两年用免费转换拨利润回补领钱轨。
              </p>
              {onLoadTemplateToLab && (
                <button
                  type="button"
                  className="aia-text-action"
                  onClick={() =>
                    onLoadTemplateToLab(
                      ['Z12_F', 'Z17_F', 'Z29_F', 'A15_F', 'NB1_F', 'R03_F'],
                      { Z12_F: 25, Z17_F: 20, Z29_F: 15, A15_F: 20, NB1_F: 10, R03_F: 10 }
                    )
                  }
                >
                  载入策略实验室回测 →
                </button>
              )}
            </div>
          </div>

          <div style={{ marginTop: '18px', paddingTop: '14px', borderTop: '1px solid var(--border-subtle)' }}>
            <strong>方案三：满 5 年锁定期后的「全买累积版 + 按需自制派息」（老手省费无损法）</strong>
            <p className="aia-prose aia-prose-wide" style={{ marginTop: '6px', marginBottom: 0 }}>
              针对想配 {renderCodeBtn('PC4')}、{renderCodeBtn('X15')} 等优质资产又不想挨 ZP4 加价 0.30% 或 Z15 超发切本金的长单客户：全买累积版拿满复利与第 6 年起最高 0.80%/年长期奖赏；满 5 年锁定期及奖赏回扣期后，每年把赚到的利润免费转出 4% 至 5% 到 {renderCodeBtn('M13')} 现金池按需提取（头 5 年内请勿随意提款以免触发退保费与迎新奖赏回扣）。
            </p>
          </div>
        </div>
      </SearchableChapterPanel>

      {/* Chapter 5: Short-Term Transit Pool & Red-Card Avoid List */}
      <SearchableChapterPanel
        id="transit"
        tabId="aia-tab-transit"
        active={activeChapter === 'transit'}
        readAll={effectiveReadAll}
        onBeforeMatch={handleSelectChapter}
      >
        <h2>短期过渡停泊池与老保单红牌换仓清单</h2>
        <p className="aia-prose aia-prose-wide">
          现金和短债是「高速服务区」而非「终点站」：扣除基金年费与保单成本后长期净增值有限，仅用于大额入金等待分批建仓或阶段止盈暂存。
        </p>

        <div tabIndex={0} role="region" aria-label="短期过渡停泊池基金表" className="aia-table-region">
          <table className="aia-table">
            <thead>
              <tr>
                <th scope="col">代码</th>
                <th scope="col">基金简称</th>
                <th scope="col">底层资产与收益参考</th>
                <th scope="col">年度费用</th>
                <th scope="col">正确用法</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{renderCodeBtn('M13')}</th>
                <td data-label="基金简称"><strong>富达美元现金基金 A-Acc</strong></td>
                <td data-label="底层资产">高评级银行美元定存与短期票据（近期毛收益约 4.1% 上下）</td>
                <td data-label="年度费用" className="aia-num">0.30%</td>
                <td data-label="正确用法">平台纯现金停泊首选，费率全平台最低（比 W04 每年省 0.16%），适合 1 至 6 个月分批建仓中转。</td>
              </tr>
              <tr>
                <th scope="row">{renderCodeBtn('W04')}</th>
                <td data-label="基金简称"><strong>东方汇理美元现金 A2</strong></td>
                <td data-label="底层资产">美元货币市场存款与商业票据</td>
                <td data-label="年度费用" className="aia-num">0.46%</td>
                <td data-label="正确用法">现金池备选，平时优先用费率更低的 M13 即可。</td>
              </tr>
              <tr>
                <th scope="row">{renderCodeBtn('W06')}</th>
                <td data-label="基金简称"><strong>东方汇理美元短期债券 A2(C)</strong></td>
                <td data-label="底层资产">平均期限不到半年的美国 AA- 级高评级短债（近 3 年年化约 +4.9%）</td>
                <td data-label="年度费用" className="aia-num">0.72%</td>
                <td data-label="正确用法">3 至 12 个月中短期防守停泊首选，显著优于表现落后的 B01 短债（不领钱选 W06；短期低波领息可用 Z36）。</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3>老客户保单检视红牌避坑与平台内换仓对照表</h3>
        <div tabIndex={0} role="region" aria-label="平台避坑与换仓红牌清单" className="aia-table-region">
          <table className="aia-table">
            <thead>
              <tr>
                <th scope="col">避坑类别</th>
                <th scope="col">不建议继续重仓的代码</th>
                <th scope="col">大白话原因（为什么不划算）</th>
                <th scope="col">平台内免费转换替换方向</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">纯美股主动落后组</th>
                <td data-label="涉及代码">
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {renderCodeBtn('N06')} {renderCodeBtn('M01')} {renderCodeBtn('A22')} {renderCodeBtn('I23')}
                  </div>
                </td>
                <td data-label="不划算原因">
                  N06 持股不到 30 只极度激进，2022 暴跌 -55%，近 5 年年化仍为 -3.25%；M01 长期垫底、连续多年 0 派息且规模流失过半；A22 与 I23 长期扣费后跑输美股基准。
                </td>
                <td data-label="平台内替换">
                  稳健美股敞口换 {renderCodeBtn('I17')} / {renderCodeBtn('A15')} / {renderCodeBtn('CG1')} 或平衡基 {renderCodeBtn('R03')}；美股科技进攻换 {renderCodeBtn('H01')}。
                </td>
              </tr>
              <tr>
                <th scope="row">债券与收息踩雷组</th>
                <td data-label="涉及代码">
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {renderCodeBtn('B01')} {renderCodeBtn('Z08')} {renderCodeBtn('I27')} {renderCodeBtn('D18')} {renderCodeBtn('Z07')}
                  </div>
                </td>
                <td data-label="不划算原因">
                  B01 晨星已跌至 1 星且收益贴近货基却担债市波动；Z08 亚洲地产债违约重创近 5 年仍负收益；D18（及月派 Z18）全时段跑输自身基准且二号重仓债重组；Z07 净值长期失血。
                </td>
                <td data-label="平台内替换">
                  短债防守换 {renderCodeBtn('W06')} 或 {renderCodeBtn('M13')}；核心债换 {renderCodeBtn('CG9')} / {renderCodeBtn('F16')}；增强债换 {renderCodeBtn('NB1')} / {renderCodeBtn('PC4')} / {renderCodeBtn('X15')}；平衡换 {renderCodeBtn('W07')} / {renderCodeBtn('R03')}。
                </td>
              </tr>
              <tr>
                <th scope="row">高费高风险小众组</th>
                <td data-label="涉及代码">
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {renderCodeBtn('J03')} {renderCodeBtn('D08')} {renderCodeBtn('R01')}
                  </div>
                </td>
                <td data-label="不划算原因">
                  年费高达 2.19% 至 3.18%：J03 港股近 5 年年化 -4.0% 且含 0.50% 分销费；D08 东欧近 5 年年化 -6.7%；R01 地产 5 年近乎原地踏步（+0.2%）且月派 Z31 淡季 95% 切本金。
                </td>
                <td data-label="平台内替换">
                  亚太成长换 {renderCodeBtn('M06')}；全球新兴换 {renderCodeBtn('J14')}（≤5%）；收息替代换 {renderCodeBtn('PC4')} 或 {renderCodeBtn('F16')}。
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </SearchableChapterPanel>

      {/* Chapter 6: 3 Ready-to-Use Templates & 5 Anti-Collision Rules */}
      <SearchableChapterPanel
        id="templates"
        tabId="aia-tab-templates"
        active={activeChapter === 'templates'}
        readAll={effectiveReadAll}
        onBeforeMatch={handleSelectChapter}
      >
        <h2>三套直接套用样板与防撞车五条铁律</h2>
        <p className="aia-prose aia-prose-wide">
          以下三套为累积增长版标准积木。若客户需要每月领现金流，直接将样板中的 CG9 换为 Z29、F16 换为 Z12、NB1 换为 Z05 即可。
        </p>

        <div>
          {MODEL_TEMPLATES.map((tpl) => {
            const isins = tpl.segments.map((s) => `${s.code}_F`);
            const weights = Object.fromEntries(tpl.segments.map((s) => [`${s.code}_F`, s.pct]));
            const grouped = tpl.segments.reduce((acc, seg) => {
              acc[seg.group] = acc[seg.group] || [];
              acc[seg.group].push(seg);
              return acc;
            }, {});

            return (
              <div key={tpl.id} className="aia-template-band">
                <div className="aia-template-head">
                  <strong style={{ fontSize: '1.05rem' }}>{tpl.title}</strong>
                  {onLoadTemplateToLab && (
                    <button
                      type="button"
                      className="aia-text-action"
                      onClick={() => onLoadTemplateToLab(isins, weights)}
                    >
                      一键载入策略实验室 →
                    </button>
                  )}
                </div>

                <div className="aia-alloc-bar" aria-hidden="true">
                  {tpl.segments.map((seg) => (
                    <div
                      key={seg.code}
                      style={{ width: `${seg.pct}%`, backgroundColor: seg.color }}
                      title={`${seg.code} ${seg.name}: ${seg.pct}%`}
                    />
                  ))}
                </div>

                <div className="aia-alloc-lists">
                  {Object.entries(grouped).map(([gName, items]) => (
                    <div key={gName}>
                      <div style={{ fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                        {gName}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        {items.map((it) => (
                          <div key={it.code} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                            <span>
                              {renderCodeBtn(it.code)} <span style={{ marginLeft: '4px' }}>{it.name}</span>
                            </span>
                            <strong>{it.pct}%</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <h3>一线同事出方案前必核的防踩坑五条速查</h3>
        <ol className="aia-list">
          <li>
            <strong>严防芯片股假分散大撞车：</strong>
            H01（环球科技）、M06（富达亚洲）、P03（安联东方入息）、J14（施罗德新兴）、N07（大摩环球机会）五只基金底层全在重仓台积电、三星、SK 海力士（芯片占比达 25% 至 44%）。同一客户组合最多挑 1 至 2 只，合计勿超 12% 至 15%。
          </li>
          <li>
            <strong>切勿只看基金名字下菜碟：</strong>
            牢记三大反直觉名字：P03 安联东方入息实为 99% 满仓日台韩高波股票基；N01 大摩可转债走势一半跟股票跑；B01 联博短债仅 1 星且费后落后 W06。
          </li>
          <li>
            <strong>在平台内部养成同赛道比年费习惯：</strong>
            全球股里 A15（1.35%）比同类省约 0.50%/年；优先证券累积版 PC4（1.07%）比派息版 ZP4（1.37%）白省 0.30%/年；名字带 A1（如 J14、J03）均多收 0.50% 分销费，仓位务必克制。
          </li>
          <li>
            <strong>单只保单控制在 5 至 7 只基金最清爽：</strong>
            用 2 至 3 只核心底座加 2 至 4 只互补卫星即可，避免买成十五六只底层互相重叠的杂货铺。
          </li>
          <li>
            <strong>每年做一次削峰填谷免费再平衡：</strong>
            若某只高弹性卫星（如黄金 I07、科技 H01、亚洲 M06）当年大涨超标，利用平台 0 转换费把多赚的利润拨回核心债（CG9 / F16）或停泊池（M13）锁住胜果。
          </li>
        </ol>
      </SearchableChapterPanel>
    </div>
  );

  if (!standalone) {
    return contentBody;
  }

  return (
    <div className="aia-col-standalone">
      <header className="aia-col-topbar">
        <div className="aia-col-brand">
          <a href="/" className="aia-col-wordmark">
            Portfolio<span>Atelier</span>
          </a>
          <span className="aia-col-brand-sub">
            FIS 投连险研究专栏
          </span>
        </div>
        <div className="aia-col-topbar-actions">
          <button
            type="button"
            onClick={cycleTheme}
            className="action-btn-secondary aia-col-topbtn"
          >
            {isDark ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
            <span>{isDark ? '日间画廊' : '暗夜黑金'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (onBackToWorkspace) onBackToWorkspace();
              else window.location.assign('/');
            }}
            className="action-btn-secondary aia-col-topbtn"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>进入 FIS 工作台</span>
          </button>
        </div>
      </header>
      {contentBody}
    </div>
  );
};

export default AiaGuideColumnView;
