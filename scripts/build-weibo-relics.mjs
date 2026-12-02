#!/usr/bin/env node
/**
 * Parse raw Weibo export (.tmp/weibo-7734200964-raw.json) into a curated,
 * structured museum catalog (public/relics/catalog.json) and a media download
 * queue (.tmp/weibo-relics-media-queue.json).
 *
 * Flags:
 *   --input=.tmp/weibo-7734200964-raw.json
 *   --out=public/relics/catalog.json
 *   --queue=.tmp/weibo-relics-media-queue.json
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const MEDIA_THUMBS_DIR = path.join(PUBLIC_DIR, 'weibo-relics', 'thumbs');
const MEDIA_FULL_DIR = path.join(PUBLIC_DIR, 'weibo-relics', 'full');

function parseArgs(argv) {
    const out = {
        input: path.join(ROOT, '.tmp', 'weibo-7734200964-raw.json'),
        output: path.join(PUBLIC_DIR, 'relics', 'catalog.json'),
        queue: path.join(ROOT, '.tmp', 'weibo-relics-media-queue.json'),
    };
    for (const arg of argv) {
        if (arg.startsWith('--input=')) out.input = path.resolve(ROOT, arg.slice('--input='.length));
        else if (arg.startsWith('--out=')) out.output = path.resolve(ROOT, arg.slice('--out='.length));
        else if (arg.startsWith('--queue=')) out.queue = path.resolve(ROOT, arg.slice('--queue='.length));
    }
    return out;
}

const BOILERPLATE_TAG_RE =
    /#(?:约会博物馆\[超话\]|约会博物馆|我拍到的文物|和文物碰个面|历史云讲堂|博物馆发光计划|全国重点文物保护单位\[超话\]|全国重点文物保护单位|202[2-6](?:看展|刷展)|访古|国潮东方美|微博历史)#/g;

const BOILERPLATE_TAGS = new Set([
    '约会博物馆[超话]',
    '约会博物馆',
    '我拍到的文物',
    '和文物碰个面',
    '历史云讲堂',
    '博物馆发光计划',
    '全国重点文物保护单位[超话]',
    '全国重点文物保护单位',
    '国潮东方美',
    '历史',
    '访古',
    '文物',
    '博物馆',
    '微博历史',
]);

const MUSEUM_ALIASES = new Map([
    ['国家博物馆', '中国国家博物馆'],
    ['国博', '中国国家博物馆'],
    ['首都博物馆的文化表情', '首都博物馆'],
    ['洛阳博物馆1958', '洛阳博物馆'],
    ['博物南京', '南京市博物馆'],
    ['考古陕西', '陕西考古博物馆'],
    ['四川广汉三星堆博物馆', '三星堆博物馆'],
    ['三星堆考古', '三星堆博物馆'],
    ['海昏侯', '南昌汉代海昏侯国遗址博物馆'],
    ['海昏侯博物馆', '南昌汉代海昏侯国遗址博物馆'],
    ['嘉德艺术中心GuardianArtCenter', '嘉德艺术中心'],
    ['山东省淄博市博物馆', '淄博市博物馆'],
    ['山西考古博物馆', '山西考古博物馆'],
    ['南越王博物院', '南越王博物院'],
    ['中国丝绸博物馆', '中国丝绸博物馆'],
    ['清华艺博', '清华大学艺术博物馆'],
    ['上博', '上海博物馆'],
    ['辽博', '辽宁省博物馆'],
    ['苏博', '苏州博物馆'],
    ['南博', '南京博物院'],
    ['浙博', '浙江省博物馆'],
    ['陕历博', '陕西历史博物馆'],
    ['豫博', '河南博物院'],
    ['晋博', '山西博物院'],
    ['鄂博', '湖北省博物馆'],
    ['湘博', '湖南博物院'],
    ['故宫', '故宫博物院'],
]);

const NON_MUSEUM_MENTIONS = new Set([
    '微博历史',
    '微博抽奖平台',
    '文博头条',
    '约会博物馆',
    '通义千问Qwen',
    '摩点',
]);

// Curated major domestic & overseas museums that may appear in plain prose without @mention
const KNOWN_MUSEUMS_SEED = [
    '故宫博物院', '中国国家博物馆', '上海博物馆', '南京博物院', '陕西历史博物馆', '河南博物院',
    '辽宁省博物馆', '山西博物院', '湖北省博物馆', '湖南博物院', '浙江省博物馆', '河北博物院',
    '山东博物馆', '安徽博物院', '天津博物馆', '首都博物馆', '苏州博物馆', '良渚博物院',
    '陕西考古博物馆', '中国考古博物馆', '中国大运河博物馆', '清华大学艺术博物馆', '宝鸡青铜器博物院',
    '西安博物院', '西安碑林博物馆', '秦始皇帝陵博物院', '咸阳博物院', '昭陵博物馆', '汉景帝阳陵博物院',
    '盘龙城遗址博物院', '镇江博物馆', '扬州博物馆', '南京市博物馆', '六朝博物馆', '大报恩寺遗址博物馆',
    '吴文化博物馆', '吴越文化博物馆', '杭州博物馆', '杭州市临平博物馆', '中国丝绸博物馆', '宁波博物院',
    '洛阳博物馆', '郑州博物馆', '二里头夏都遗址博物馆', '安阳博物馆', '殷墟博物馆', '南阳汉画馆',
    '曹操高陵遗址博物馆', '徐州博物馆', '三星堆博物馆', '金沙遗址博物馆', '成都博物馆', '四川博物院',
    '重庆中国三峡博物馆', '甘肃省博物馆', '新疆维吾尔自治区博物馆', '新疆博物馆', '内蒙古博物院',
    '宁夏博物馆', '青海省博物馆', '吉林省博物院', '黑龙江省博物馆', '江西省博物馆', '福建省博物院',
    '广东省博物馆', '南越王博物院', '广州艺术博物院', '东莞博物馆', '深圳市南山博物馆', '南山博物馆',
    '云南省博物馆', '贵州省博物馆', '广西壮族自治区博物馆', '海南省博物馆', '西藏博物馆',
    '山西考古博物馆', '山西古建筑博物馆', '大同市博物馆', '晋国博物馆', '临汾博物馆', '运城博物馆',
    '淄博市博物馆', '青州博物馆', '孔子博物馆', '滕州博物馆', '济南市博物馆', '临沂市博物馆',
    '保利艺术博物馆', '嘉德艺术中心', '北京考古遗址博物馆', '大葆台遗址博物馆', '北京艺术博物馆',
    '南昌汉代海昏侯国遗址博物馆', '荆州博物馆', '随州市博物馆', '长沙博物馆', '长沙简牍博物馆',
    '扬州市文物考古研究所', '法门寺博物馆', '敦煌研究院', '云冈研究院', '龙门石窟研究院',
    '台北故宫博物院', '香港故宫文化博物馆', '香港艺术馆',
    '大英博物馆', '大都会艺术博物馆', '卢浮宫博物馆', '吉美博物馆', '维多利亚与阿尔伯特博物馆',
    '东京国立博物馆', '京都国立博物馆', '奈良国立博物馆', '大阪市立东洋陶瓷美术馆',
    '旧金山亚洲艺术博物馆', '波士顿美术馆', '克利夫兰艺术博物馆', '纳尔逊-阿特金斯艺术博物馆',
    '弗利尔美术馆', '宾夕法尼亚大学考古学与人类学博物馆', '芝加哥艺术博物馆', '圣彼得堡艾尔米塔什博物馆',
];

// Order matters: more specific periods / multi-char periods checked first!
const DYNASTY_RULES = [
    {
        bucket: '史前/新石器',
        exact: /(马家窑文化|仰韶文化|红山文化|良渚文化|龙山文化|大汶口文化|河姆渡文化|齐家文化|石家河文化|凌家滩文化|屈家岭文化|大溪文化|陶寺文化|裴李岗文化|半坡文化|贾湖遗址|新石器时代(?:早|中|晚)?期?)/,
        re: /新石器|仰韶|马家窑|河姆渡|大汶口|红山|良渚|龙山|齐家|石家河|大溪|屈家岭|凌家滩|陶寺|半坡|裴李岗|贾湖/,
    },
    {
        bucket: '隋唐五代',
        exact: /(五代吴越国|五代十国|五代南唐|五代后蜀|五代前蜀|五代|吴越国|南唐|后蜀|前蜀|隋代|初唐|盛唐|中唐|晚唐|唐代|唐)/,
        re: /五代吴越国|五代十国|五代|吴越国|吴越|南唐|后蜀|前蜀|隋代|隋唐|初唐|盛唐|中唐|晚唐|唐代|唐陵|(?:^|[·•・\s（(])唐(?=[·•・\s）)代末初])/m,
    },
    {
        bucket: '宋辽金西夏',
        exact: /(北宋|南宋|宋代|辽代|西夏|金代|宋辽|宋)/,
        re: /北宋|南宋|宋代|宋画|宋摹|宋辽|辽代|西夏|金代|(?:^|[·•・\s（(])宋(?=[·•・\s）)代])/m,
    },
    {
        bucket: '元',
        exact: /(元末明初|元代|元初|元末|元(?=[·•・\s]))/,
        re: /元末明初|元代|元初|元末|赵孟頫|(?:^|[·•・\s（(])元(?=[·•・\s）)代])(?!年)/m,
    },
    {
        bucket: '明',
        exact: /(明代|明初|明中期|明末|永乐|宣德|成化|嘉靖|万历|崇祯|明)/,
        re: /明代|明初|明末|永乐|宣德|成化|嘉靖|万历|崇祯|明显陵|(?:^|[·•・\s（(])明(?=[·•・\s）)代])/m,
    },
    {
        bucket: '清及近代',
        exact: /(清代|清初|清中期|清晚期|康熙|雍正|乾隆|嘉庆|道光|咸丰|同治|光绪|民国|清)/,
        re: /清代|清初|清中期|清晚期|康熙|雍正|乾隆|嘉庆|道光|咸丰|同治|光绪|民国|(?:^|[·•・\s（(])清(?=[·•・\s）)代人])/m,
    },
    {
        bucket: '夏商',
        exact: /(二里头文化|夏代|商代(?:早|中|晚)?期?|晚商|早商|殷墟|三星堆|商)/,
        re: /二里头|夏代|商代|殷墟|三星堆|商晚期|商中期|商早期|晚商|早商|(?:^|[·•・\s（(])商(?=[·•・\s）)代])/m,
    },
    {
        bucket: '西周',
        exact: /(西周(?:早|中|晚)?期?)/,
        re: /西周/,
    },
    {
        bucket: '春秋战国',
        exact: /(东周|春秋(?:早|中|晚)?期?|战国(?:早|中|晚)?期?)/,
        re: /东周|春秋|战国|楚墓|晋国|(?<!吴)越国|中山国/,
    },
    {
        bucket: '秦汉',
        exact: /(秦代|西汉(?:早|中|晚)?期?|新莽|东汉(?:早|中|晚)?期?|汉代|两汉|秦|汉)/,
        re: /秦代|秦始皇|西汉|新莽|东汉|汉代|两汉|汉墓|马王堆|海昏侯|南越王|(?:^|[·•・\s（(])(?:秦|汉)(?=[·•・\s）)代])/m,
    },
    {
        bucket: '魏晋南北朝',
        exact: /(三国|曹魏|孙吴|蜀汉|西晋|东晋|十六国|南北朝|北朝|南朝|北魏|东魏|西魏|北齐|北周|刘宋|南齐|南梁|陈朝|六朝)/,
        re: /三国|曹魏|孙吴|蜀汉|西晋|东晋|十六国|南北朝|北朝|南朝|北魏|东魏|西魏|北齐|北周|刘宋|南齐|南梁|陈朝|六朝/,
    },
];

// Category rules checked on title+header first, then body
const CATEGORY_RULES = [
    ['漆木竹骨', /漆器|漆木|木俑|剔红|螺钿|竹简|木简|象牙|骨笛|角器|木瑟|瑟柱|古琴|木胎/],
    ['金银器', /金银器|金器|银器|金牌|金饰|金冠|金杯|金碗|金壶|金兽|金杖|金面具|金带钩|银盒|银熏球|鎏金银|珠宝|金卧羊|金缕/],
    ['玉器', /玉器|玉琮|玉璧|玉圭|玉佩|玉龙|玉人|玉舞人|玉璜|玉蝉|玉带|玉戈|玉钺|玉饰|玉牒|玉猪龙|高古玉|良渚玉|红山玉|水晶|玛瑙|琥珀|玉质|琮谱/],
    ['陶瓷器', /陶瓷|瓷器|彩陶|灰陶|黑陶|白陶|陶俑|陶鼎|陶壶|陶罐|陶楼|陶船|三彩|青瓷|白瓷|青花|钧窑|汝窑|官窑|哥窑|定窑|耀州窑|龙泉窑|景德镇|磁州窑|釉|琉璃塔/],
    ['造像石刻', /石牌|佛像|造像|菩萨|罗汉|佛塔|经幢|石窟|摩崖|石刻|石兽|天禄|辟邪|石碑|木雕|石雕|彩塑|神道|陵寝|画像石|画像砖|唐陵|宋陵|明显陵|铁塔|古塔|法兴寺|号龛/],
    ['青铜器', /青铜|铜鼎|铜簋|铜尊|铜壶|铜爵|铜觥|铜镜|铜剑|铜戈|铜戟|铜钺|铜钟|编钟|铜鼓|铜车马|方壶|方彝|虎鎣|铜鬲|错金银|鎏金铜|青铜器|渔戟|亚丑钺|铜盘|铜匜|铜甗|鸟尊|方尊|出戟尊|伯矩鬲/],
    ['书画碑帖', /书画|绘画|书法|宋画|纸本|绢本|设色|水墨|墨笔|手卷|立轴|图卷|图轴|册页|壁画|行书|楷书|草书|帖|题跋|碑拓|墓志|《[^》]+(?:图|帖|赋|诗|卷|册|轴)》/],
    ['织绣服饰', /丝绸|织绣|缂丝|刺绣|织锦|服饰|衣冠|锦袍|织造/],
];

function decodeHtmlEntities(text) {
    return text
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#39;/g, "'");
}

function cleanRawText(raw) {
    return decodeHtmlEntities(String(raw || ''))
        .replace(/\u200b/g, '')
        .replace(/\u200e/g, '')
        .replace(/\u200f/g, '')
        .replace(/\u3000/g, ' ')
        .replace(/\r\n/g, '\n')
        .trim();
}

function stripNoiseKeepTopicalHashText(line) {
    return line
        .replace(BOILERPLATE_TAG_RE, ' ')
        .replace(/#([^#\n]+)\[地点\]#/g, '')
        .replace(/#([^#\n]+)#/g, '$1')
        .replace(/https?:\/\/t\.cn\/[A-Za-z0-9]+/g, '')
        .replace(/（\s*）/g, '')
        .replace(/\(\s*\)/g, '')
        .replace(/\[[^\]]{1,12}\]/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

function stripWeiboNoise(line) {
    return line
        .replace(/#[^#\n]+#/g, ' ')
        .replace(/https?:\/\/t\.cn\/[A-Za-z0-9]+/g, '')
        .replace(/（\s*）/g, '')
        .replace(/\(\s*\)/g, '')
        .replace(/\[[^\]]{1,12}\]/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

function classifyPost(fullText) {
    const lines = fullText.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const cleanedLines = lines.map((l) => stripNoiseKeepTopicalHashText(l)).filter(Boolean);
    const firstLine = cleanedLines[0] || '';
    const head = fullText.slice(0, 380);

    // 1. Summary plogs (annual/monthly recaps)
    const isSummary =
        /#一条plog告别|每月总结|年度总结|月精选|#我的202\d博物馆之旅#|看展的第[0-9一二三四五六七八九十]|告别(一|二|三|四|五|六|七|八|九|十|十一|十二)月|告别202\d|的每月总结|年度心选博物馆/.test(
            fullText
        );
    if (isSummary) return 'summary_plog';

    // 2. Explicit non-heritage daily / lottery / scenery / rants / commentary
    const hasExhibitionSeries = /#202[2-6](看展|刷展)#|\bNO\.?\s*\d+\b/i.test(head);
    const hasSingleArtifactHeader =
        /《[^》]+》\s*细节之/.test(firstLine) ||
        /(藏\s*($|\n|，|。|@)|出土|禁止出(国|境)|纵\s*约?\s*\d|横\s*约?\s*\d|高\s*约?\s*\d|通高\s*\d|口径\s*\d|长\s*\d|残长\s*\d|纸本|绢本|设色|墨笔|水墨|图轴|图卷)/.test(
            head
        ) ||
        /^(（传）|\(传\))?\s*(新石器|仰韶|马家窑|良渚|红山|龙山|商|西周|东周|春秋|战国|秦|西汉|新莽|东汉|汉|三国|西晋|东晋|北魏|东魏|西魏|北齐|北周|南北朝|隋|唐|五代|吴越|北宋|南宋|宋|辽|西夏|金|元|明|清)\s*[代]?\s*[·•・\-\s]/.test(
            firstLine
        );

    const isExplicitDaily =
        /微博抽奖平台|抽奖结果|抽.*图录|抽十个人|物理学是没有可以颁奖|水印抹的真干净|镇江更名|通义千问|星球大战|阿索卡|接天莲叶|北京的秋天|路上的春天|重庆两日|寻迹苏州园林|中秋快乐|五一小长假|错别字|轻便的镜头|候补.*车票|颐和园漫步|冰箱贴|让ai画了两张|门票再紧张|限制一个月进一次|现场无法扫码预约|故宫，依然游人如织|浅发几张，打工去了|新馆赶不上，旧馆也赶不上|走过了祖国的这些地方|和本人头像高度重合|布展的人布展完都不带看的吗|看着都不太真啊|为什么我总是饱含泪水|历史人物猜谜|伪史论/.test(
            fullText
        );
    const hasMuseumSignal =
        /约会博物馆|我拍到的文物|和文物碰个面|博物馆|博物院|遗址|故宫|文物|青铜|玉器|玉琮|玉璧|玉圭|玉佩|陶瓷|瓷器|书画|壁画|佛像|造像|石窟|古建|出土|珍宝|考古|国保|宋画|书法|绘画|金银器|漆器|石刻|石牌|木俑|陶俑|铜镜|带钩|香炉|方壶|鼎|簋|壶|樽|鉴|镜|帖|图卷|手卷|立轴|展厅|布展|特展|临展|大展|陈列|禁出|禁止出境|清明上河图|瑞鹤图|韩熙载|步辇图|唐陵|摩崖/.test(
            fullText
        );

    if (/伪史论/.test(fullText)) return 'daily';
    if (isExplicitDaily && !hasSingleArtifactHeader && !hasExhibitionSeries) return 'daily';
    if (!hasMuseumSignal) return 'daily';

    // 3. Field Heritage / Ancient sites / Guobao
    const isFieldHeritage =
        /#全国重点文物保护单位\[超话\]#|#访古#|国保第[一二三四五六七八]批|第[一二三四五六七八]批全国|全国重点文物保护单位|寻迹.*(唐陵|宋陵|明陵|石窟|古建|摩崖|古塔|寺|庙|陵)|再访.*陵|摩崖造像|石窟寺|法兴寺|明显陵|祐国寺塔|灵泉寺石窟|水宁寺|南龛|武梁祠/.test(
            fullText
        );

    // 4. Exhibition review vs multi-artifact roundup
    const isMultiItemRoundup =
        /(?:玉器|青铜|陶瓷|书画|文物|器物|佛像|金银|唐龙|细节|照片|精选|美玉|润玉)[^。\n]{0,8}一组|合集|炒[^。\n]{0,12}冷饭|分别来自|分别拍自|这些.*文物|几件.*器物|各馆|盘点|特展.*单元|整个展览|展览分为|这个展|成双成对|一批.*文物/.test(
            fullText.slice(0, 440)
        );
    const hasExhibitionTitleHash = /#[^#\n]*(?:特展|大展|基本陈列|精品展|成果展|艺术展|文物展|书画展|珍藏展|主题展|文明展|图卷|展)#/.test(
        fullText
    );
    const isExhibitionPost =
        hasExhibitionSeries ||
        (hasExhibitionTitleHash && !hasSingleArtifactHeader) ||
        (hasExhibitionTitleHash && isMultiItemRoundup) ||
        (/看展|刷展|展厅|改陈|打光|开展第一天|闭馆|国际博物馆日|顶门冲/.test(head) && !hasSingleArtifactHeader);

    if (hasExhibitionSeries) return 'exhibition';
    if (isFieldHeritage && !hasSingleArtifactHeader) return 'heritage';
    if (isFieldHeritage && /寻迹|国保第|摩崖造像|石窟|陵寝|铁塔|法兴寺|武梁祠|访古/.test(firstLine)) return 'heritage';
    if (hasSingleArtifactHeader && !isMultiItemRoundup) return 'artifact';
    if (isExhibitionPost || isMultiItemRoundup) return 'exhibition';
    if (/#和文物碰个面#|#我拍到的文物#|#禁止出境展览文物集#/.test(fullText)) return 'artifact';
    return 'daily';
}

function normalizeMuseumName(raw) {
    const bare = raw.replace(/^@/, '').trim();
    if (!bare || NON_MUSEUM_MENTIONS.has(bare)) return null;
    if (MUSEUM_ALIASES.has(bare)) return MUSEUM_ALIASES.get(bare);
    let name = bare
        .replace(
            /^.*?(?:很容易想起|想起|想到|现藏于|收藏于|藏于|来自|拍自|展出于|位于|本次行程也在|行程始于|也在|始于|去了|来到|前往|走进|进入|打卡|参观|在|于|和|与|及|的|是)/,
            ''
        )
        .replace(/(?:官微|官方微博|官方账号)$/, '')
        .trim();
    if (!name || NON_MUSEUM_MENTIONS.has(name)) return null;
    if (MUSEUM_ALIASES.has(name)) return MUSEUM_ALIASES.get(name);
    if (name.length < 3 || name.length > 16) return null;
    if (
        /^(?:博物馆|博物院|省博物馆|市博物馆|县博物馆|遗址博物馆|国家博物馆|历史博物馆|考古博物馆|艺术博物馆|约会博物馆|中国博物馆|全国博物馆|走进博物馆|逛博物馆|去博物馆|国际博物馆|博物馆日)$/.test(
            name
        ) ||
        /约会博物馆|我的.*博物馆|这么多博物馆|一座博物馆/.test(name)
    ) {
        return null;
    }
    if (/^(?:一个|一座|这家|这座|这个|那个|当地|附近|各大|诸多|不少|很多|其他|所有)/.test(name)) {
        return null;
    }
    return name;
}

function extractMuseums(post, fullText, section, museumVocabulary) {
    const found = new Set();
    let collectionMuseum = null;
    let exhibitedAt = null;

    // For exhibitions, the very first @mention in the first 180 chars is usually the host museum
    if (section === 'exhibition') {
        const firstMention = fullText.slice(0, 180).match(/@([\u4e00-\u9fa5A-Za-z0-9_-]{2,20})/);
        if (firstMention) {
            const m = normalizeMuseumName(firstMention[1]);
            if (m) {
                exhibitedAt = m;
                found.add(m);
            }
        }
    }

    const lines = fullText.split(/\n+/).map((l) => l.trim()).filter(Boolean);

    // 1. Explicit "... 藏" pattern on concise metadata lines
    for (const line of lines.slice(0, 10)) {
        if (line.length > 60) continue;
        const collectionMatch = line.match(
            /(?:现藏于|藏于)?\s*(?:@([\u4e00-\u9fa5A-Za-z0-9_-]{2,20})|([\u4e00-\u9fa5]{2,14}(?:博物院|博物馆|汉画馆|美术馆|考古研究所|艺术中心|画院|碑林)))\s*(?:@\S+\s*)?藏/
        );
        if (collectionMatch) {
            const m = normalizeMuseumName(collectionMatch[1] || collectionMatch[2] || '');
            if (m) {
                collectionMuseum = m;
                found.add(m);
                break;
            }
        }
    }

    // 2. Explicit "... 展出" pattern on concise metadata lines
    for (const line of lines.slice(0, 10)) {
        if (line.length > 80) continue;
        const exhibitMatch = line.match(
            /(?:@([\u4e00-\u9fa5A-Za-z0-9_-]{2,20})|([\u4e00-\u9fa5]{2,14}(?:博物院|博物馆|美术馆|艺术中心)))[^。\n]{0,48}展出/
        );
        if (exhibitMatch) {
            const m = normalizeMuseumName(exhibitMatch[1] || exhibitMatch[2] || '');
            if (m) {
                if (!exhibitedAt) exhibitedAt = m;
                found.add(m);
                break;
            }
        }
    }

    // 3. @mentions of museum-like accounts
    const mentions = fullText.match(/@([\u4e00-\u9fa5A-Za-z0-9_-]{2,20})/g) || [];
    for (const rawMention of mentions) {
        const stripped = rawMention.slice(1);
        if (
            MUSEUM_ALIASES.has(stripped) ||
            /(?:博物院|博物馆|汉画馆|美术馆|考古研究所|艺术中心|画院|遗址馆)/.test(stripped)
        ) {
            const m = normalizeMuseumName(stripped);
            if (m) found.add(m);
        }
    }

    // 4. tag_struct locations
    for (const t of post.tag_struct || []) {
        if (t.tag_name && /(?:博物院|博物馆|汉画馆|美术馆)/.test(t.tag_name)) {
            const m = normalizeMuseumName(t.tag_name.replace(/\s+/g, ''));
            if (m) found.add(m);
        }
    }

    // 5. Match clean verified museum vocabulary in prose (zero sentence-fragment leakage!)
    for (const name of museumVocabulary) {
        if (fullText.includes(name)) {
            found.add(name);
        }
    }

    const list = Array.from(found);
    if (!collectionMuseum && section === 'artifact' && list.length >= 1) {
        collectionMuseum = list[0];
    }
    if (!exhibitedAt && section === 'exhibition' && list.length >= 1) {
        exhibitedAt = list[0];
    }
    return { museums: list, collectionMuseum, exhibitedAt };
}

function buildMuseumVocabulary(posts) {
    const vocab = new Set(KNOWN_MUSEUMS_SEED);
    for (const post of posts) {
        const text = cleanRawText(post.long_text_raw || post.text_raw || '');
        const mentions = text.match(/@([\u4e00-\u9fa5A-Za-z0-9_-]{2,20})/g) || [];
        for (const rawMention of mentions) {
            const stripped = rawMention.slice(1);
            if (
                MUSEUM_ALIASES.has(stripped) ||
                /(?:博物院|博物馆|汉画馆|美术馆|考古研究所|艺术中心|画院|遗址馆)$/.test(stripped)
            ) {
                const m = normalizeMuseumName(stripped);
                if (m) vocab.add(m);
            }
        }
        for (const t of post.tag_struct || []) {
            if (t.tag_name && /(?:博物院|博物馆|汉画馆|美术馆)$/.test(t.tag_name.trim())) {
                const m = normalizeMuseumName(t.tag_name.replace(/\s+/g, ''));
                if (m) vocab.add(m);
            }
        }
    }
    // Sort longer names first so specific names match cleanly
    return Array.from(vocab).sort((a, b) => b.length - a.length);
}

function matchDynastyInScope(scope) {
    for (const rule of DYNASTY_RULES) {
        if (rule.re.test(scope)) {
            const exactMatch = scope.match(rule.exact);
            return {
                dynasty: rule.bucket,
                dynastyExact: exactMatch ? exactMatch[1] : rule.bucket,
            };
        }
    }
    return null;
}

function extractDynasty(title, headerLines, fullText) {
    // 1. Check title line FIRST (prevents body references to earlier dynasties from overriding!)
    const fromTitle = matchDynastyInScope(title);
    if (fromTitle) return fromTitle;

    // 2. Check top 3 metadata lines
    const fromHeader = matchDynastyInScope(headerLines);
    if (fromHeader) return fromHeader;

    // 3. Check opening 360 chars
    const fromLead = matchDynastyInScope(fullText.slice(0, 360));
    if (fromLead) return fromLead;

    // 4. Fallback to full text
    const fromBody = matchDynastyInScope(fullText);
    if (fromBody) return fromBody;

    return { dynasty: '未详/跨朝代', dynastyExact: '' };
}

function extractCategory(section, title, headerLines, fullText) {
    // 1. Check title first!
    for (const [label, re] of CATEGORY_RULES) {
        if (re.test(title)) return label;
    }
    // 2. Check header metadata lines
    for (const [label, re] of CATEGORY_RULES) {
        if (re.test(headerLines)) return label;
    }
    // 3. Check opening paragraph
    const scope = fullText.slice(0, 420);
    for (const [label, re] of CATEGORY_RULES) {
        if (re.test(scope)) return label;
    }
    if (section === 'heritage') return '古建石刻';
    if (section === 'exhibition') return '特展手记';
    return '综合器物';
}

function extractTags(fullText) {
    const matches = fullText.match(/#([^#\n]{1,42})#/g) || [];
    const tags = [];
    const seen = new Set();
    for (const raw of matches) {
        const tag = raw.slice(1, -1).trim();
        if (!tag || BOILERPLATE_TAGS.has(tag)) continue;
        if (/\[地点\]$/.test(tag)) continue;
        if (!seen.has(tag)) {
            seen.add(tag);
            tags.push(tag);
        }
    }
    return tags;
}

function extractExhibitionName(fullText, tags) {
    const quoted = fullText.match(
        /[“"「《]([^”"」》\n]{3,42}(?:展|陈列|文明|传承|艺术|珍藏|诗意|书画|瑰宝|图卷|玉器|漆木器|风尚|马世界)[^”"」》\n]{0,16})[”"」》]/
    );
    if (quoted) return quoted[1].trim();
    for (const t of tags) {
        if (
            /(?:展|陈列|图卷|守护|玉润中华|泱泱华夏|择中建都|晋国霸业|越地长歌|何以中国|宅兹中国|中兹神州|郁郁乎文哉|礼运东方|琮谱|环宇璀璨|衣冠南渡|云飞扬|太平年|肇兴中国|楚宫汉玉|神骏)/.test(
                t
            )
        ) {
            if (!/^202\d(?:看展|刷展)$/.test(t)) return t;
        }
    }
    return null;
}

function extractStructuredFields(section, fullText, tags) {
    const lines = fullText
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean);

    let seriesBadge = null;
    const noMatch = fullText.slice(0, 140).match(/#(202[2-6](?:看展|刷展))#\s*(NO\.?\s*\d+)?/i);
    if (noMatch) {
        seriesBadge = noMatch[2] ? `${noMatch[1]} · ${noMatch[2].replace(/\s+/g, ' ').toUpperCase()}` : noMatch[1];
    } else {
        const guobaoMatch = fullText
            .slice(0, 160)
            .match(/(国保第[一二三四五六七八]批|第[一二三四五六七八]批全国(?:重点)?文物(?:重点)?保护单位)/);
        if (guobaoMatch) {
            seriesBadge = guobaoMatch[1].replace(/全国.*单位/, '国保单位');
        }
    }

    let provenance = null;
    let dimensions = null;

    for (const line of lines.slice(0, 8)) {
        const clean = stripWeiboNoise(line);
        if (!clean) continue;
        if (!provenance && /出土/.test(clean) && clean.length <= 65) {
            provenance = clean.replace(/^[，。；、\s]+|[，。；、\s]+$/g, '');
        }
        if (
            !dimensions &&
            /(?:纵\s*约?\s*\d|横\s*约?\s*\d|通?高\s*约?\s*\d|口径\s*\d|长\s*\d|宽\s*\d|厚\s*\d|径\s*\d|纸本|绢本|木胎|设色|墨笔|水墨)/.test(
                clean
            ) &&
            clean.length <= 70 &&
            !/^图\d/.test(clean)
        ) {
            dimensions = clean;
        }
    }

    const exhibitionName = extractExhibitionName(fullText, tags);

    // Extract clean title
    let title = '';
    if (section === 'exhibition') {
        const firstMeaningful = lines
            .map((l) =>
                stripNoiseKeepTopicalHashText(l)
                    .replace(/\bNO\.?\s*\d+\b/gi, '')
                    .replace(/🕒.*$/, '')
                    .trim()
            )
            .find((l) => l.length >= 4 && !/^@\S+$/.test(l));

        if (exhibitionName && (!firstMeaningful || firstMeaningful.length > 42 || /^@/.test(firstMeaningful))) {
            title = exhibitionName;
        } else if (firstMeaningful) {
            title = firstMeaningful
                .replace(/^@[\u4e00-\u9fa5A-Za-z0-9_-]+\s*/, '')
                .replace(/\s*展出\s*$/, '')
                .trim();
        }
    }

    if (!title) {
        for (const line of lines.slice(0, 5)) {
            const candidate = stripNoiseKeepTopicalHashText(line);
            if (!candidate || candidate.length < 2) continue;
            if (/^@\S+$/.test(candidate)) continue;
            title = candidate;
            break;
        }
    }

    if (!title && tags.length > 0) {
        title = tags[0];
    }

    title = title
        .replace(/^@[\u4e00-\u9fa5A-Za-z0-9_-]+\s+/, '')
        .replace(/\s*@\S+\s*藏.*$/, '')
        .replace(/\s*藏\s*$/, '')
        .replace(/\s*\/\s*国保第[一二三四五六七八]批\s*$/, '')
        .replace(/^[“"「]([^”"」]+)[”"」]$/, '$1')
        .trim();

    // If a heritage title accidentally starts with a narrative sentence containing "位于...", keep the site name before "位于"
    if (section === 'heritage' && title.length > 18) {
        const locIdx = title.indexOf('位于');
        if (locIdx >= 3 && locIdx <= 24) {
            title = title.slice(0, locIdx).trim();
        }
    }

    if (title.length > 42) {
        const cut = title.search(/[。！？!?\n]|(?<=.{12})[，；：]/);
        if (cut >= 6 && cut <= 42) {
            title = title.slice(0, cut).trim();
        } else {
            title = `${title.slice(0, 38).trim()}…`;
        }
    }

    const headerLines = lines
        .slice(0, 4)
        .map((l) => stripNoiseKeepTopicalHashText(l))
        .join(' ');

    const paragraphs = lines
        .map((line) =>
            line
                .replace(BOILERPLATE_TAG_RE, '')
                .replace(/#([^#\n]+)\[地点\]#/g, '$1')
                .replace(/https?:\/\/t\.cn\/[A-Za-z0-9]+/g, '')
                .replace(/（\s*）/g, '')
                .replace(/\(\s*\)/g, '')
                .replace(/\s{2,}/g, ' ')
                .trim()
        )
        .filter((l) => l.length > 0 && !/^(?:NO\.?\s*\d+)$/i.test(l));

    const narrativeParas = paragraphs.filter((p, idx) => {
        if (idx === 0 && title && p.includes(title.replace(/…$/, ''))) return false;
        if (p.length < 22 && /(?:藏|展出|出土|纸本|绢本|厘米|cm|CM|国保)/.test(p)) return false;
        return true;
    });
    const excerptSource = (narrativeParas[0] || paragraphs.slice(1).join(' ') || paragraphs[0] || '')
        .replace(/#([^#\n]+)#/g, '「$1」')
        .replace(/\[[^\]]{1,8}\]/g, '')
        .trim();
    const excerpt = excerptSource.length > 130 ? `${excerptSource.slice(0, 128).trim()}…` : excerptSource;

    return {
        title: title || '无题文物记录',
        headerLines,
        seriesBadge,
        provenance,
        dimensions,
        exhibitionName,
        paragraphs,
        excerpt,
    };
}

function normalizeRegion(regionName) {
    if (!regionName) return '';
    return regionName.replace(/^发布于\s*/, '').trim();
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const raw = JSON.parse(await fs.readFile(args.input, 'utf8'));
    const posts = Array.isArray(raw.posts) ? raw.posts : [];

    const dimCachePath = path.join(ROOT, '.tmp', 'weibo-relics-dimensions.json');
    let dimCache = {};
    try {
        dimCache = JSON.parse(await fs.readFile(dimCachePath, 'utf8'));
    } catch {
        // Optional cache
    }

    const publicOrigWithImg = posts.filter(
        (p) => !p.is_retweet && Array.isArray(p.images) && p.images.length > 0 && (p.visible?.type ?? 0) === 0
    );
    publicOrigWithImg.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const museumVocabulary = buildMuseumVocabulary(publicOrigWithImg);

    const entries = [];
    const mediaQueue = [];
    const skippedCounts = { summary_plog: 0, daily: 0 };

    for (const post of publicOrigWithImg) {
        const fullText = cleanRawText(post.long_text_raw || post.text_raw || '');
        const section = classifyPost(fullText);
        if (section === 'summary_plog' || section === 'daily') {
            skippedCounts[section] += 1;
            continue;
        }

        const tags = extractTags(fullText);
        const structured = extractStructuredFields(section, fullText, tags);
        const { museums, collectionMuseum, exhibitedAt } = extractMuseums(post, fullText, section, museumVocabulary);
        const { dynasty, dynastyExact } = extractDynasty(structured.title, structured.headerLines, fullText);
        const category = extractCategory(section, structured.title, structured.headerLines, fullText);
        const isForbiddenAbroad = /禁止出境|禁止出国|195禁出/.test(fullText);
        const ts = new Date(post.created_at).getTime();
        const publishedAt = Number.isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : '';
        const year = Number.isFinite(ts) ? new Date(ts).getFullYear() : 0;

        const images = [];
        let readyImageCount = 0;
        for (const img of post.images) {
            if (!img?.pid) continue;
            const pid = String(img.pid);
            const thumbFile = path.join(MEDIA_THUMBS_DIR, `${pid}.webp`);
            const fullFile = path.join(MEDIA_FULL_DIR, `${pid}.webp`);
            const ready = existsSync(thumbFile) && existsSync(fullFile);
            if (ready) readyImageCount += 1;

            const cachedDim = dimCache[pid];
            const width = cachedDim?.width || img.width || 1200;
            const height = cachedDim?.height || img.height || 1600;

            const compactImg = { p: pid, w: width, h: height };
            if (ready) compactImg.r = 1;
            images.push(compactImg);

            // Prefer mw2000 (2000px wide) before /large/ (which can be 25MB+ 100MP originals)
            // since our gallery full image target is 1680px WebP — 10x faster with identical clarity.
            const urls = [img.mw2000_url, img.original_url, img.large_url, img.largest_url, img.bmiddle_url].filter(Boolean);
            if (urls.length > 0) {
                mediaQueue.push({
                    pid,
                    entryId: post.mblogid || post.idstr,
                    section,
                    publishedAt,
                    urls,
                });
            }
        }

        if (images.length === 0) continue;

        const entry = {
            id: post.mblogid || post.idstr,
            section,
            title: structured.title,
            dynasty,
            category,
            museums,
            excerpt: structured.excerpt,
            paragraphs: structured.paragraphs,
            tags: tags.slice(0, 8),
            publishedAt,
            year,
            weiboUrl: post.url || `https://weibo.com/${raw.uid || '7734200964'}/${post.mblogid}`,
            stats: {
                likes: post.attitudes_count || 0,
                comments: post.comments_count || 0,
                reposts: post.reposts_count || 0,
            },
            imageCount: images.length,
            readyImageCount,
            images,
        };
        if (structured.seriesBadge) entry.seriesBadge = structured.seriesBadge;
        if (dynastyExact && dynastyExact !== dynasty) entry.dynastyExact = dynastyExact;
        if (collectionMuseum) entry.collectionMuseum = collectionMuseum;
        if (exhibitedAt) entry.exhibitedAt = exhibitedAt;
        if (structured.exhibitionName) entry.exhibitionName = structured.exhibitionName;
        if (structured.provenance) entry.provenance = structured.provenance;
        if (structured.dimensions) entry.dimensions = structured.dimensions;
        if (isForbiddenAbroad) entry.isForbiddenAbroad = true;
        const region = normalizeRegion(post.region_name);
        if (region) entry.region = region;

        entries.push(entry);
    }

    const sectionCounts = { artifact: 0, exhibition: 0, heritage: 0 };
    const readySectionCounts = { artifact: 0, exhibition: 0, heritage: 0 };
    let totalImages = 0;
    let readyImages = 0;
    let readyEntries = 0;

    for (const e of entries) {
        sectionCounts[e.section] += 1;
        totalImages += e.imageCount;
        readyImages += e.readyImageCount;
        if (e.readyImageCount > 0) {
            readyEntries += 1;
            readySectionCounts[e.section] += 1;
        }
    }

    const catalog = {
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        curator: {
            uid: raw.profile?.uid || raw.uid || '7734200964',
            name: raw.profile?.screen_name || '笑谈间气吐霓虹·',
            bio: '文物摄影初学者 · 访古爱好者 · 松雪斋中小学生',
            verifiedReason: raw.profile?.verified_reason || '历史博主',
            location: raw.profile?.location || '北京',
            weiboHome: `https://weibo.com/u/${raw.profile?.uid || raw.uid || '7734200964'}`,
            avatar: existsSync(path.join(PUBLIC_DIR, 'relics', 'avatar.webp')) ? 'relics/avatar.webp' : '',
            totalWeiboPosts: raw.profile?.statuses_count || posts.length,
        },
        summary: {
            totalEntries: entries.length,
            readyEntries,
            totalImages,
            readyImages,
            sections: sectionCounts,
            readySections: readySectionCounts,
            dateRange: {
                from: entries[entries.length - 1]?.publishedAt || '',
                to: entries[0]?.publishedAt || '',
            },
        },
        entries,
    };

    const jsonStr = JSON.stringify(catalog);
    await fs.mkdir(path.dirname(args.output), { recursive: true });
    await fs.writeFile(args.output, jsonStr);

    await fs.mkdir(path.dirname(args.queue), { recursive: true });
    await fs.writeFile(
        args.queue,
        JSON.stringify(
            {
                generatedAt: catalog.generatedAt,
                avatarUrl: raw.profile?.avatar_hd || '',
                totalEntries: entries.length,
                totalImages: mediaQueue.length,
                items: mediaQueue,
            },
            null,
            2
        )
    );

    const sizeKb = Math.round((Buffer.byteLength(jsonStr) / 1024) * 10) / 10;
    console.log(
        `[relics:build] ${entries.length} entries (${sectionCounts.artifact} artifact, ${sectionCounts.exhibition} exhibition, ${sectionCounts.heritage} heritage), ${totalImages} images (${readyImages} ready across ${readyEntries} entries), skipped ${skippedCounts.summary_plog} plog + ${skippedCounts.daily} daily -> ${path.relative(ROOT, args.output)} (${sizeKb} KB)`
    );
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
