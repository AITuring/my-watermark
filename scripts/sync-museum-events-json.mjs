import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const OVERSEAS_SLUG_META = {
    tokyo: { city: "东京", area: "日本" },
    osaka: { city: "大阪", area: "日本" },
    "kyoto-nara": { city: "京都·奈良", area: "日本" },
    nagoya: { city: "名古屋", area: "日本" },
    singapore: { city: "新加坡", area: "新加坡" },
    paris: { city: "巴黎", area: "法国" },
    london: { city: "伦敦", area: "英国" },
    berlin: { city: "柏林", area: "德国" },
    zurich: { city: "苏黎世", area: "瑞士" },
    geneva: { city: "日内瓦", area: "瑞士" },
    newyork: { city: "纽约", area: "美国" },
    washington: { city: "华盛顿", area: "美国" },
    vancouver: { city: "温哥华", area: "加拿大" },
    sydney: { city: "悉尼", area: "澳大利亚" },
    seoul: { city: "首尔", area: "韩国" },
    rome: { city: "罗马", area: "意大利" },
    milan: { city: "米兰", area: "意大利" },
    florence: { city: "佛罗伦萨", area: "意大利" },
    madrid: { city: "马德里", area: "西班牙" },
    barcelona: { city: "巴塞罗那", area: "西班牙" },
    amsterdam: { city: "阿姆斯特丹", area: "荷兰" },
    vienna: { city: "维也纳", area: "奥地利" },
    melbourne: { city: "墨尔本", area: "澳大利亚" },
    losangeles: { city: "洛杉矶", area: "美国" },
    sanfrancisco: { city: "旧金山", area: "美国" },
    boston: { city: "波士顿", area: "美国" },
    chicago: { city: "芝加哥", area: "美国" },
    toronto: { city: "多伦多", area: "加拿大" },
};

const DOMESTIC_SLUG_FALLBACK = {
    beijing: "北京",
    shanghai: "上海",
    guangzhou: "广州",
    shenzhen: "深圳",
    hangzhou: "杭州",
    suzhou: "苏州",
    nanjing: "南京",
    ningbo: "宁波",
    chengdu: "成都",
    chongqing: "重庆",
    xian: "西安",
    wuhan: "武汉",
    changsha: "长沙",
    hefei: "合肥",
    tianjin: "天津",
    taiyuan: "太原",
    shenyang: "沈阳",
    changchun: "长春",
    kunming: "昆明",
    xiamen: "厦门",
    zhengzhou: "郑州",
    jinan: "济南",
    gansu: "兰州",
    guangxi: "南宁",
    hebei: "石家庄",
    jiangxi: "南昌",
    heilongjiang: "哈尔滨",
    hongkong: "香港",
    macao: "澳门",
    taipei: "台北",
};

const WEEKDAY_CHAR_TO_NUM = {
    日: 0,
    天: 0,
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
};

const WEEKDAY_NUM_TO_LABEL = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

const PERMANENT_RE = /常设展|常设陈列|长期陈列|长期展出|永久展|-\s*待定|至\s*待定/;
const COPYRIGHT_RE = /(?:展览现场\s*)?©\s*iDaily\s*Media.*$|版权所有[，,、\s]*未经授权禁止使用.*$/i;
const STATUS_PREFIX_RE = /^(?:(?:已结束|未开始|进行中|即将结束|闭馆中|暂停开放|暂闭|展讯)\s*[|｜·\-:：]?\s*)+/;

// Tier 4: National / World-class / Provincial flagship museums per city
const TIER_4_MUSEUMS = [
    "故宫博物院", "中国国家博物馆", "上海博物馆", "南京博物院", "陕西历史博物馆",
    "秦始皇帝陵博物院", "浙江省博物馆", "广东省博物馆", "湖北省博物馆", "湖南省博物馆",
    "河南博物院", "山西博物院", "山东博物馆", "辽宁省博物馆", "沈阳故宫博物院",
    "四川博物院", "三星堆博物馆", "苏州博物馆", "安徽博物院", "天津博物馆",
    "河北博物院", "江西省博物馆", "甘肃省博物馆", "敦煌研究院", "云南省博物馆",
    "广西壮族自治区博物馆", "吉林省博物院", "黑龙江省博物馆", "重庆中国三峡博物馆",
    "殷墟博物馆", "二里头夏都遗址博物馆", "良渚博物院", "南越王博物院",
    "南昌汉代海昏侯国遗址博物馆", "景德镇御窑博物馆", "景德镇中国陶瓷博物馆",
    "深圳博物馆", "成都博物馆", "洛阳博物馆", "首都博物馆",
    // Overseas world-class / city flagship museums
    "卢浮宫", "奥赛博物馆", "橘园美术馆", "吉美国立亚洲艺术博物馆", "凡尔赛宫", "巴黎大皇宫",
    "大英博物馆", "英国国家美术馆", "维多利亚和阿尔伯特博物馆",
    "大都会艺术博物馆", "弗里克收藏馆", "修道院博物馆",
    "国立亚洲艺术博物馆", "华盛顿国家美术馆",
    "东京国立博物馆", "京都国立博物馆", "奈良国立博物馆", "根津美术馆", "泉屋博古馆",
    "藤田美术馆", "大阪市立东洋陶瓷美术馆", "日本国立西洋美术馆", "大和文华馆", "德川美术馆",
    "柏林国家博物馆", "佩加蒙博物馆", "柏林新博物馆", "博德博物馆", "旧国家画廊",
    "瑞士国家博物馆", "里特贝尔格博物馆", "亚洲文明博物馆", "新加坡国家博物馆", "新南威尔士州美术馆",
];

// Tier 3: Major municipal, archaeological, university, and top art museums
const TIER_3_MUSEUMS = [
    "清华大学艺术博物馆", "北京大学赛克勒考古与艺术博物馆", "中国考古博物馆", "中国美术馆",
    "国家典籍博物馆", "恭王府博物馆", "北京古代建筑博物馆", "北京画院美术馆", "中国国家画院美术馆",
    "浦东美术馆", "中华艺术宫", "上海当代艺术博物馆", "上海市历史博物馆",
    "广州艺术博物院", "广东美术馆", "南汉二陵博物馆", "广州博物馆",
    "中国丝绸博物馆", "浙江美术馆", "浙江大学艺术与考古博物馆", "杭州博物馆",
    "南宋德寿宫遗址博物馆", "杭州南宋官窑博物馆",
    "吴文化博物馆", "苏州考古博物馆", "六朝博物馆", "南京市博物馆",
    "南山博物馆", "何香凝美术馆", "关山月美术馆", "深圳美术馆",
    "金沙遗址博物馆", "四川大学博物馆", "成都永陵博物馆", "成都武侯祠博物馆", "成都杜甫草堂博物馆",
    "武汉博物馆", "湖北考古博物馆", "盘龙城遗址博物院", "长沙博物馆", "长沙简牍博物馆",
    "西安博物院", "西安碑林博物馆", "汉景帝阳陵博物院", "大唐西市博物馆",
    "山西青铜博物馆", "山西考古博物馆", "天龙山石窟博物馆", "晋祠博物馆", "太原市博物馆",
    "郑州博物馆", "隋唐大运河文化博物馆", "汉魏洛阳故城遗址博物馆", "开封市博物馆",
    "济南市博物馆", "青岛市博物馆", "沈阳博物馆", "安徽省美术馆", "天津美术馆",
    "甘肃简牍博物馆", "敦煌博物馆", "广西民族博物馆", "桂林博物馆", "伪满皇宫博物院",
    "云南民族博物馆", "昆明市博物馆", "宁波博物院", "厦门市博物馆", "鼓浪屿故宫文物馆",
    "定州博物馆", "石家庄市博物馆", "赣州市博物馆", "中国吉州窑博物馆",
    // Overseas major art & cultural museums
    "巴黎小皇宫", "巴黎装饰艺术博物馆", "布朗利河岸博物馆", "巴黎海军府", "卢森堡博物馆", "蓬皮杜",
    "科陶德美术馆", "华莱士收藏馆", "泰特现代美术馆", "泰特不列颠美术馆", "英国国家肖像馆", "皇家艺术研究院",
    "摩根图书馆与博物馆", "布鲁克林博物馆", "现代艺术博物馆", "纽约古根海姆博物馆", "惠特尼博物馆",
    "美国国家历史博物馆", "史密森尼美国艺术博物馆", "华盛顿国家肖像馆",
    "东京都美术馆", "东京都现代美术馆", "江户东京博物馆", "浮世绘·太田纪念美术馆", "山种美术馆",
    "国立新美术馆", "三菱一号馆美术馆", "静嘉堂", "出光美术馆", "五岛美术馆", "三得利美术馆",
    "京都市京瓷美术馆", "京都文化博物馆", "京都国立近代美术馆", "细见美术馆",
    "大阪市立美术馆", "大阪中之岛美术馆", "中之岛香雪美术馆", "大阪国立国际美术馆",
    "名古屋市博物馆", "名古屋城", "爱知县美术馆", "昭和美术馆",
    "洪堡论坛", "巴贝里尼博物馆", "苏黎世美术馆", "苏黎世设计博物馆", "日内瓦美术历史博物馆",
    "新加坡国家美术馆", "澳洲博物馆", "UBC人类学博物馆", "温哥华美术馆",
];

const COMMERCIAL_VENUE_RE = /酒店|大宴会厅|广场|画廊|艺术空间|艺术中心|复星|心邸|荣宅|大家庭|Gallery|Maison/i;
const PUBLIC_MAJOR_RE = /博物院|国立|国家|省博物|省美术|遗址博物|考古博物|石窟|简牍|故宫/;

const ANCIENT_STRONG_RE = /古代|史前|旧石器|新石器|仰韶|良渚|龙山|红山|三星堆|二里头|夏商|商周|殷墟|西周|东周|春秋|战国|秦汉|秦代|汉代|西汉|东汉|三国|两晋|魏晋|南北朝|六朝|隋唐|唐代|五代|两宋|北宋|南宋|宋代|宋元|辽金|西夏|元代|明清|明代|清代|康熙|雍正|乾隆|永乐|万历|吴越国|闽越|新罗|古埃及|古希腊|古罗马|美索不达米亚|波斯|拜占庭|君士坦丁堡|中世纪|文艺复兴|巴洛克|洛可可|江户|平安时代|镰仓|室町|桃山|飞鸟|奈良时代|浮世绘|歌川|葛饰|八大山人|陆游|富春山居|源氏物语|大德寺|白隐|禅画|贝叶挂毯|帕拉第奥|达芬奇|伦勃朗|维米尔|拉斐尔|凡·艾克|提香|卡拉瓦乔|鲁本斯|戈雅|庚斯博罗|莫奈|梵高|雷诺阿|德加|塞尚|高更|透纳|德拉克罗瓦|布拉克蒙德|公元前|十七世纪|十八世纪|十九世纪|1[0-9]世纪|1[1-8]\d\d年|青铜|古玉|甲骨|简牍|石窟|敦煌|壁画|藻井|御窑|名窑|南宋官窑|雷峰塔|唐物|茶陶|丝绸之路|丝路|考古|出土|墓葬|遗址|王陵|诸侯|古籍|善本|金石|古建筑|古画/g;
const ANCIENT_MEDIUM_RE = /玉器|瓷器|陶瓷|造像|佛像|碑刻|拓片|漆器|铜镜|钱币|玺印|书画|山水画|花鸟画|文物|国宝|宫廷|丝织|织锦|缂丝|伊斯兰艺术|木刻版画|金银器|朝鲜艺术|雕塑色彩/g;
const CONTEMPORARY_STRONG_RE = /当代|新媒体|数字艺术|装置艺术|影像艺术|观念艺术|行为艺术|潮流艺术|人工智能|虚拟现实|沉浸式|实验艺术|双年展|三年展|21世纪|二十一世纪|波普艺术|街头艺术|涂鸦|先锋艺术|草间弥生|霍克尼|奈良美智|村上隆|班克西|肖尼巴尔|Iris van Herpen|艾迪·马丁内斯|新锐艺术|今日艺术|声音艺术|互动装置/g;
const MODERN_STRONG_RE = /现代|近现代|近代|民国|20世纪|二十世纪|新中国|建党|红军|红星|长征|抗战|革命|延安|解放|建国|改革开放|孙中山|鲁迅|收音机|工业三十年|人文百年|张伯驹|超现实主义|立体主义|野兽派|包豪斯|表现主义|抽象表现|民艺运动|波普|安迪·沃霍尔|沃霍尔|张大千|齐白石|徐悲鸿|林风眠|黄宾虹|傅抱石|潘天寿|吴冠中|蒋兆和|李斛|李可染|溥心畬|刘海粟|关山月|范用|贾科梅蒂|毕加索|马蒂斯|达利|夏加尔|康定斯基|蒙德里安|克利|马尔凯|莫兰迪|马格里特|弗里达|多田美波|吉田璋也|埃德加·斯诺|19[1-9]\d[-–—~至]19|19[0-8]\d[-–—~至]20/g;

export function classifyMuseumTier(museum, highlights = []) {
    const name = String(museum || "");
    const text = Array.isArray(highlights) ? highlights.join(" ") : String(highlights || "");
    if (/收费较高的商业展览/.test(text)) return 1;
    if (TIER_4_MUSEUMS.some((keyword) => name.includes(keyword))) return 4;
    if (TIER_3_MUSEUMS.some((keyword) => name.includes(keyword))) return 3;
    if (COMMERCIAL_VENUE_RE.test(name) && !/国家|国立|省|市/.test(name)) return 1;
    if (PUBLIC_MAJOR_RE.test(name)) return 3;
    return 2;
}

export function classifyExhibitionEra(title, museum, highlights = []) {
    const t = String(title || "");
    const m = String(museum || "");
    const hl = Array.isArray(highlights) ? highlights.join(" ") : String(highlights || "");
    const count = (re, str) => (str.match(re) || []).length;

    let ancient =
        count(ANCIENT_STRONG_RE, t) * 4 +
        count(ANCIENT_STRONG_RE, hl) * 1.5 +
        count(ANCIENT_MEDIUM_RE, t) * 1.5 +
        count(ANCIENT_MEDIUM_RE, hl) * 0.6;
    let contemporary =
        count(CONTEMPORARY_STRONG_RE, t) * 4.5 +
        count(CONTEMPORARY_STRONG_RE, hl) * 1.8;
    let modern =
        count(MODERN_STRONG_RE, t) * 4.5 +
        count(MODERN_STRONG_RE, hl) * 1.6;

    // Explicit modern/contemporary title overrides generic medium words (e.g. "现代陶瓷展", "孙中山文物展")
    if (
        /现代|近现代|近代|民国|新中国|长征|红军|孙中山|建党|抗战|革命|人文百年/.test(t) &&
        !/古代|商周|秦汉|唐宋|明清|文艺复兴|江户/.test(t)
    ) {
        modern += 6;
    }
    if (/当代/.test(t) && !/古代|帕拉第奥|从经典/.test(t)) {
        contemporary += 6;
    }

    // Gentle venue hints when content cues are sparse or tied
    if (/当代/.test(m)) contemporary += 2.5;
    if (/现代美术|现代艺术|近代美术|近现代|鲁迅|一大纪念|革命|关山月|刘海粟|民生现代/.test(m)) {
        modern += 2.2;
    }
    if (/考古|遗址|故宫|古建|简牍|青铜|石窟|敦煌|碑林|御窑|泉屋博古|根津|藤田|东洋陶瓷|德川|官窑/.test(m)) {
        ancient += 2.5;
    }

    const best = Math.max(ancient, contemporary, modern);
    if (best < 1.2) return "other";
    if (ancient >= contemporary && ancient >= modern) return "ancient";
    if (contemporary >= modern) return "contemporary";
    return "modern";
}

export function getShanghaiTodayIso(now = new Date()) {
    const formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    });
    return formatter.format(now);
}

export function parseHoursSummary(openHours) {
    const text = String(openHours || "");
    const matches = [...text.matchAll(/(\d{1,2}:\d{2})\s*[-–~至]\s*(\d{1,2}:\d{2})/g)];
    if (!matches.length) return "";
    const [, start, end] = matches[0];
    return `${start}–${end}`;
}

export function parseClosedWeekdays(openHours) {
    const raw = String(openHours || "");
    if (!raw) return { weekdays: [], note: "" };
    // Ignore occasional closures like "5月第一个周一闭馆" or "每月最后一个周二闭馆"
    const sanitized = raw.replace(/第[一二三四五1-5]个周[一二三四五六日天]|最后一个周[一二三四五六日天]/g, "");
    const days = new Set();

    // Match patterns like "周一闭馆", "周一周二闭馆", "周一、周二闭馆", "周一至周二闭馆", "周日及节假日闭馆"
    const clauseRe = /(周[一二三四五六日天](?:(?:\s*[、,，/及和与]\s*|\s*至\s*|\s*)周?[一二三四五六日天])*)\s*(?:及(?:法定|公共)?节?假日)?\s*闭馆/g;
    for (const match of sanitized.matchAll(clauseRe)) {
        const clause = match[1];
        const rangeMatch = /^周([一二三四五六日天])\s*至\s*周?([一二三四五六日天])$/.exec(clause);
        if (rangeMatch) {
            const start = WEEKDAY_CHAR_TO_NUM[rangeMatch[1]];
            const end = WEEKDAY_CHAR_TO_NUM[rangeMatch[2]];
            if (start !== undefined && end !== undefined) {
                let cursor = start;
                for (let step = 0; step < 7; step += 1) {
                    days.add(cursor);
                    if (cursor === end) break;
                    cursor = (cursor + 1) % 7;
                }
            }
            continue;
        }
        for (const ch of clause.matchAll(/[一二三四五六日天]/g)) {
            const num = WEEKDAY_CHAR_TO_NUM[ch[0]];
            if (num !== undefined) days.add(num);
        }
    }

    const sorted = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    if (!sorted.length) return { weekdays: [], note: "" };
    const note = `${sorted.map((d) => WEEKDAY_NUM_TO_LABEL[d]).join("、")}闭馆`;
    return { weekdays: sorted, note };
}

export function parseFeeInfo(rawFee) {
    const fee = String(rawFee || "").trim();
    if (!fee || /尚未公布|待公布|待定/.test(fee)) {
        return { feeType: "unknown", feeLabel: "票务待公布" };
    }
    if (/^free/i.test(fee) || /^免费/.test(fee)) {
        if (/入馆门票|购票|购买/.test(fee)) {
            return { feeType: "museum_ticket", feeLabel: "需入馆票" };
        }
        if (/预约/.test(fee)) {
            return { feeType: "free", feeLabel: "免费·需预约" };
        }
        return { feeType: "free", feeLabel: "免费" };
    }
    const priceMatch = /(?:全票|成人票|门票|通票|早鸟票)?[：:\s]*(\d+(?:\.\d+)?(?:\s*[-–~]\s*\d+(?:\.\d+)?)?\s*(?:元|欧元|美元|日元|英镑|瑞士法郎|瑞郎|新元|澳元|加元|港币|港元|韩元))/.exec(fee);
    if (priceMatch) {
        return { feeType: "paid", feeLabel: priceMatch[1].replace(/\s+/g, "") };
    }
    if (/免费|免票/.test(fee)) {
        return { feeType: "free", feeLabel: "免费" };
    }
    return { feeType: "paid", feeLabel: fee.length <= 12 ? fee : "购票参观" };
}

export function transformExhibitionRow(row) {
    const slug = String(row.city_slug || "").trim().toLowerCase();
    const overseasMeta = OVERSEAS_SLUG_META[slug];
    const region = overseasMeta ? "overseas" : "domestic";
    const area = overseasMeta ? overseasMeta.area : "";
    const rawCity = String(row.city || "").replace(/市$/, "").trim();
    const city = overseasMeta
        ? overseasMeta.city
        : (rawCity && rawCity !== "未知城市" ? rawCity : (DOMESTIC_SLUG_FALLBACK[slug] || "其他"));

    const title = String(row.title || "").trim();
    const museum = String(row.museum || "").replace(STATUS_PREFIX_RE, "").trim() || "未知场馆";
    let hall = String(row.hall || "").trim();
    if (hall === museum) {
        hall = "";
    } else if (hall.startsWith(museum)) {
        hall = hall.slice(museum.length).trim();
        if ((hall.startsWith("（") && hall.endsWith("）")) || (hall.startsWith("(") && hall.endsWith(")"))) {
            hall = hall.slice(1, -1).trim();
        }
    }

    const openHours = String(row.open_hours || "").trim();
    const startDate = String(row.start_date || "").trim();
    const endDate = String(row.end_date || "").trim();
    const isPermanent = Boolean(
        (startDate && startDate === endDate) || PERMANENT_RE.test(`${title} ${openHours}`),
    );

    const highlights = (Array.isArray(row.highlights) ? row.highlights : [])
        .map((item) => String(item || "").replace(COPYRIGHT_RE, "").trim().replace(/[。；;·]+$/, ""))
        .filter((item) => item && !/idaily media|未经授权禁止使用/i.test(item))
        .slice(0, 6);

    const gallery = (Array.isArray(row.gallery) ? row.gallery : [])
        .map((item) => {
            if (typeof item === "string") return { url: item.trim(), caption: "" };
            if (!item || typeof item !== "object") return null;
            const url = String(item.url || "").trim();
            const caption = String(item.caption || "")
                .replace(COPYRIGHT_RE, "")
                .trim()
                .replace(/[：:。；;]+$/, "");
            return { url, caption };
        })
        .filter((item) => item && /^https?:\/\//i.test(item.url))
        .slice(0, 12);

    const { feeType, feeLabel } = parseFeeInfo(row.fee);
    const { weekdays: closedWeekdays, note: closedNote } = parseClosedWeekdays(openHours);
    const hoursSummary = parseHoursSummary(openHours);
    const museumTier = classifyMuseumTier(museum, highlights);
    const era = classifyExhibitionEra(title, museum, highlights);

    return {
        id: String(row.id || ""),
        title,
        museum,
        museum_tier: museumTier,
        era,
        city,
        city_slug: slug,
        region,
        area,
        start_date: startDate,
        end_date: isPermanent ? startDate : endDate,
        is_permanent: isPermanent,
        hall,
        address: String(row.address || "").trim(),
        fee: String(row.fee || "").trim(),
        fee_type: feeType,
        fee_label: feeLabel,
        open_hours: openHours,
        hours_summary: hoursSummary,
        closed_weekdays: closedWeekdays,
        closed_note: closedNote,
        highlights,
        gallery,
        cover_url: String(row.cover_url || "").trim(),
        poster_url: String(row.poster_url || "").trim(),
        source_url: String(row.source_url || "").trim(),
        updated_at: String(row.updated_at || "").trim(),
    };
}

export function buildMuseumPayloads(rawRows, todayIso = getShanghaiTodayIso()) {
    const deduped = new Map();
    for (const row of rawRows) {
        if (!row || typeof row !== "object") continue;
        const item = transformExhibitionRow(row);
        if (!item.id || !item.title) continue;
        const key = item.source_url ? `url:${item.source_url.replace(/\/+$/, "").toLowerCase()}` : `id:${item.id}`;
        const prev = deduped.get(key);
        if (!prev || (item.updated_at || "") >= (prev.updated_at || "")) {
            deduped.set(key, item);
        }
    }

    const allEvents = [...deduped.values()];
    const activeEvents = [];
    const archiveEvents = [];

    for (const item of allEvents) {
        if (item.is_permanent || !item.end_date || item.end_date >= todayIso) {
            activeEvents.push(item);
        } else {
            archiveEvents.push(item);
        }
    }

    // Active: temporary exhibitions ending soonest first, then permanent exhibitions by city & title
    activeEvents.sort((a, b) => {
        if (a.is_permanent !== b.is_permanent) return a.is_permanent ? 1 : -1;
        if (!a.is_permanent) {
            const endCmp = (a.end_date || "9999-12-31").localeCompare(b.end_date || "9999-12-31");
            if (endCmp !== 0) return endCmp;
        }
        return a.city.localeCompare(b.city, "zh-CN") || a.title.localeCompare(b.title, "zh-CN");
    });

    // Archive: most recently ended first
    archiveEvents.sort((a, b) => (b.end_date || "").localeCompare(a.end_date || ""));

    let lastRefresh = "";
    for (const item of allEvents) {
        if ((item.updated_at || "") > lastRefresh) lastRefresh = item.updated_at;
    }

    const generatedAt = todayIso;
    return {
        active: {
            version: 2,
            generated_at: generatedAt,
            last_refresh: lastRefresh || generatedAt,
            total_active: activeEvents.length,
            total_archive: archiveEvents.length,
            events: activeEvents,
        },
        archive: {
            version: 2,
            generated_at: generatedAt,
            last_refresh: lastRefresh || generatedAt,
            total: archiveEvents.length,
            events: archiveEvents,
        },
    };
}

function main() {
    const sourceFile = path.join(projectRoot, "backend", "data", "exhibitions_latest.json");
    const targetDir = path.join(projectRoot, "public", "museum-events");
    const activeFile = path.join(targetDir, "exhibitions_active.json");
    const archiveFile = path.join(targetDir, "exhibitions_archive.json");
    const legacyFile = path.join(targetDir, "exhibitions_latest.json");

    if (!fs.existsSync(sourceFile)) {
        console.warn(`[museum-events] source json not found: ${sourceFile}`);
        process.exit(0);
    }

    const rawRows = JSON.parse(fs.readFileSync(sourceFile, "utf8"));
    const { active, archive } = buildMuseumPayloads(Array.isArray(rawRows) ? rawRows : []);

    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(activeFile, JSON.stringify(active));
    fs.writeFileSync(archiveFile, JSON.stringify(archive));
    if (fs.existsSync(legacyFile)) {
        fs.unlinkSync(legacyFile);
    }

    const activeKb = (fs.statSync(activeFile).size / 1024).toFixed(1);
    const archiveKb = (fs.statSync(archiveFile).size / 1024).toFixed(1);
    console.log(
        `[museum-events] synced active (${active.total_active} events, ${activeKb} KB) & archive (${archive.total} events, ${archiveKb} KB)`,
    );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
    main();
}
