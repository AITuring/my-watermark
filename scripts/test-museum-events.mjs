import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import {
    buildMuseumPayloads,
    classifyExhibitionEra,
    classifyMuseumTier,
    parseClosedWeekdays,
    parseFeeInfo,
    parseHoursSummary,
} from "./sync-museum-events-json.mjs";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const modelSource = await readFile(new URL("../src/pages/museum-events/model.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(modelSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const {
    buildArtifactFeed,
    buildCitySummaries,
    buildChecklistPlainText,
    buildExhibitionIcs,
    buildExternalMapLinks,
    computePassportStats,
    createChecklistBackup,
    filterExhibitions,
    getAvailableDatesInWindow,
    getEventDynasties,
    getExhibitionTiming,
    getLastCallEvents,
    groupExhibitionsByMuseum,
    isNightOpenEvent,
    parseChecklistBackup,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

const rawArchive = JSON.parse(
    await readFile(new URL("../backend/data/exhibitions_latest.json", import.meta.url), "utf8"),
);

test("sync pipeline parses closed weekdays, hours, and fee tiers accurately", () => {
    assert.deepEqual(parseClosedWeekdays("10:00 - 16:30 提前30分钟停止入馆周一周二闭馆（法定节假日除外）"), {
        weekdays: [1, 2],
        note: "周一、周二闭馆",
    });
    assert.deepEqual(
        parseClosedWeekdays("10:00 - 17:00 周五周六延长至21:00 周三闭馆 感恩节、12月25日、1月1日及5月第一个周一闭馆"),
        { weekdays: [3], note: "周三闭馆" },
    );
    assert.deepEqual(parseClosedWeekdays("10:00 - 20:00 周日提前至18:00闭馆 周一闭馆"), {
        weekdays: [1],
        note: "周一闭馆",
    });
    assert.equal(parseHoursSummary("4-10月 8:30 - 17:00 11-3月 8:30 - 16:30"), "8:30–17:00");
    assert.deepEqual(parseFeeInfo("Free（需预约）"), { feeType: "free", feeLabel: "免费·需预约" });
    assert.deepEqual(parseFeeInfo("Free（需入馆门票）"), { feeType: "museum_ticket", feeLabel: "需入馆票" });
    assert.deepEqual(parseFeeInfo("全票：60元 优惠票：30元"), { feeType: "paid", feeLabel: "60元" });
    assert.deepEqual(parseFeeInfo("尚未公布"), { feeType: "unknown", feeLabel: "票务待公布" });
});

test("archive dataset is deduplicated, clean, and splits cleanly into domestic/overseas active & archive", () => {
    const urls = rawArchive.map((item) => item.source_url).filter(Boolean);
    assert.equal(new Set(urls).size, urls.length, "source_url should be unique");
    assert.equal(rawArchive.filter((item) => item.city === "未知城市").length, 0);
    assert.equal(rawArchive.filter((item) => item.end_date < item.start_date).length, 0);
    assert.equal(
        rawArchive.filter((item) => (item.highlights || []).some((h) => /iDaily Media|未经授权禁止使用/i.test(h))).length,
        0,
    );

    const { active, archive } = buildMuseumPayloads(rawArchive, "2026-12-02");
    assert.equal(active.total_active + archive.total, rawArchive.length);
    const withGalleryCount = active.events.filter((e) => Array.isArray(e.gallery) && e.gallery.length > 0).length;
    assert.ok(withGalleryCount >= 800, `expected >= 800 active exhibitions with exhibit gallery photos, got ${withGalleryCount}`);
    const overseasCities = new Set(active.events.filter((e) => e.region === "overseas").map((e) => e.city));
    const domesticCities = new Set(active.events.filter((e) => e.region === "domestic").map((e) => e.city));
    assert.ok(overseasCities.has("东京") && overseasCities.has("巴黎") && overseasCities.has("伦敦"));
    assert.ok(domesticCities.has("北京") && domesticCities.has("上海"));
});

test("timing, filtering, weekend check, and museum grouping prioritize urgent temporary exhibitions", () => {
    const today = "2026-12-02"; // Wednesday
    const fixtures = [
        {
            id: "perm-1",
            title: "古代陶瓷常设陈列",
            museum: "故宫博物院",
            city: "北京",
            city_slug: "beijing",
            region: "domestic",
            area: "",
            start_date: "2022-04-04",
            end_date: "2022-04-04",
            is_permanent: true,
            hall: "武英殿",
            address: "北京市东城区景山前街4号",
            fee: "Free（需入馆门票）",
            fee_type: "museum_ticket",
            fee_label: "需入馆票",
            open_hours: "常设展 8:30-16:30 周一闭馆",
            hours_summary: "8:30–16:30",
            closed_weekdays: [1],
            closed_note: "周一闭馆",
            highlights: ["集中呈现历代陶瓷精品"],
            cover_url: "",
            poster_url: "",
            source_url: "https://example.com/perm-1",
            updated_at: "2026-12-01",
        },
        {
            id: "temp-urgent",
            title: "敦煌艺术特展",
            museum: "故宫博物院",
            city: "北京",
            city_slug: "beijing",
            region: "domestic",
            area: "",
            start_date: "2026-09-01",
            end_date: "2026-12-05",
            is_permanent: false,
            hall: "午门展厅",
            address: "北京市东城区景山前街4号",
            fee: "Free",
            fee_type: "free",
            fee_label: "免费",
            open_hours: "8:30-16:30 周三闭馆",
            hours_summary: "8:30–16:30",
            closed_weekdays: [3],
            closed_note: "周三闭馆",
            highlights: ["精选莫高窟临摹壁画"],
            cover_url: "",
            poster_url: "",
            source_url: "https://example.com/temp-urgent",
            updated_at: "2026-12-01",
        },
        {
            id: "temp-closed-weekend",
            title: "校内特展",
            museum: "某大学博物馆",
            city: "北京",
            city_slug: "beijing",
            region: "domestic",
            area: "",
            start_date: "2026-11-01",
            end_date: "2027-01-10",
            is_permanent: false,
            hall: "",
            address: "北京市海淀区",
            fee: "Free",
            fee_type: "free",
            fee_label: "免费",
            open_hours: "9:00-17:00 周六、周日闭馆",
            hours_summary: "9:00–17:00",
            closed_weekdays: [6, 0],
            closed_note: "周六、周日闭馆",
            highlights: ["工作日开放"],
            cover_url: "",
            poster_url: "",
            source_url: "https://example.com/temp-closed-weekend",
            updated_at: "2026-12-01",
        },
        {
            id: "overseas-upcoming",
            title: "浮世绘名作展",
            museum: "东京国立博物馆",
            city: "东京",
            city_slug: "tokyo",
            region: "overseas",
            area: "日本",
            start_date: "2026-12-10",
            end_date: "2027-02-20",
            is_permanent: false,
            hall: "平成馆",
            address: "东京都台东区上野公园13-9",
            fee: "全票：1800日元",
            fee_type: "paid",
            fee_label: "1800日元",
            open_hours: "9:30-17:00 周一闭馆",
            hours_summary: "9:30–17:00",
            closed_weekdays: [1],
            closed_note: "周一闭馆",
            highlights: ["葛饰北斋与歌川广重"],
            cover_url: "",
            poster_url: "",
            source_url: "https://example.com/overseas-upcoming",
            updated_at: "2026-12-01",
        },
    ];

    const urgentTiming = getExhibitionTiming(fixtures[1], today);
    assert.equal(urgentTiming.phase, "closing_soon");
    assert.equal(urgentTiming.badgeLabel, "仅剩 3 天");
    assert.equal(urgentTiming.closedToday, true);

    const baseFilter = {
        region: "domestic",
        city: "北京",
        tab: "weekend",
        kind: "all",
        era: "all",
        museum: "",
        fee: "all",
        query: "",
        customStart: "",
        customEnd: "",
        sort: "priority",
    };

    const weekendResults = filterExhibitions(fixtures, baseFilter, today);
    // Excludes temp-closed-weekend, and places temp-urgent before permanent
    assert.deepEqual(weekendResults.map((e) => e.id), ["temp-urgent", "perm-1"]);

    const groups = groupExhibitionsByMuseum(weekendResults, today);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].museum, "故宫博物院");
    assert.equal(groups[0].events.length, 2);

    const lastCall = getLastCallEvents(fixtures, "all", "", today, 5);
    assert.deepEqual(lastCall.map((e) => e.id), ["temp-urgent"]);

    const overseasCities = buildCitySummaries(fixtures, today, "overseas");
    assert.equal(overseasCities.length, 1);
    assert.equal(overseasCities[0].city, "东京");
    assert.equal(overseasCities[0].area, "日本");

    assert.equal(buildExternalMapLinks(fixtures[1])[0].id, "amap");
    assert.equal(buildExternalMapLinks(fixtures[3])[0].id, "google");

    const plainText = buildChecklistPlainText([fixtures[1], fixtures[3]], today);
    assert.ok(plainText.includes("【北京】"));
    assert.ok(plainText.includes("【东京 · 日本】"));
    assert.ok(plainText.includes("仅剩 3 天"));

    const backup = createChecklistBackup({ wishlist: ["temp-urgent", "overseas-upcoming"], visited: ["perm-1"] });
    const parsed = parseChecklistBackup(JSON.stringify(backup));
    assert.deepEqual(parsed, { wishlist: ["temp-urgent", "overseas-upcoming"], visited: ["perm-1"] });
    assert.throws(() => parseChecklistBackup("{}"), /受支持/);
});

test("museum priority tiers and era ordering enforce flagship > local and ancient > contemporary > modern", () => {
    assert.equal(classifyMuseumTier("故宫博物院", []), 4);
    assert.equal(classifyMuseumTier("上海博物馆东馆", []), 4);
    assert.equal(classifyMuseumTier("卢浮宫", []), 4);
    assert.equal(classifyMuseumTier("大都会艺术博物馆", []), 4);
    assert.equal(classifyMuseumTier("清华大学艺术博物馆", []), 3);
    assert.equal(classifyMuseumTier("中国传媒大学传媒博物馆", []), 2);
    assert.equal(classifyMuseumTier("上海民生现代美术馆", ["提示：这是一个收费较高的商业展览"]), 1);

    assert.equal(classifyExhibitionEra("大河之东：运城与中华文明肇兴", "中国国家博物馆", ["仰韶与商周青铜"]), "ancient");
    assert.equal(classifyExhibitionEra("陶融万象：中国现代民间陶瓷艺术展", "清华大学艺术博物馆", ["20世纪陶瓷"]), "modern");
    assert.equal(classifyExhibitionEra("孙中山与上海：纪念孙中山诞辰一百六十周年文物史料展", "上海市历史博物馆", []), "modern");
    assert.equal(classifyExhibitionEra("未完成的未来：中国当代水墨年鉴十周年", "广东美术馆", []), "contemporary");

    const today = "2026-12-02";
    const makeEvent = (id, museum, tier, era, startDate = "2026-10-01", endDate = "2027-02-01", isPermanent = false) => ({
        id,
        title: id,
        museum,
        museum_tier: tier,
        era,
        city: "北京",
        city_slug: "beijing",
        region: "domestic",
        area: "",
        start_date: startDate,
        end_date: isPermanent ? startDate : endDate,
        is_permanent: isPermanent,
        hall: "",
        address: "",
        fee: "Free",
        fee_type: "free",
        fee_label: "免费",
        open_hours: "9:00-17:00",
        hours_summary: "9:00–17:00",
        closed_weekdays: [1],
        closed_note: "周一闭馆",
        highlights: [],
        cover_url: "",
        poster_url: "",
        source_url: `https://example.com/${id}`,
        updated_at: "2026-12-01",
    });

    const ranked = filterExhibitions(
        [
            makeEvent("small-modern", "某小型博物馆", 2, "modern", "2026-10-01", "2026-12-05"),
            makeEvent("flagship-modern", "中国国家博物馆", 4, "modern", "2026-10-01", "2027-02-01"),
            makeEvent("flagship-contemp", "中国国家博物馆", 4, "contemporary", "2026-10-01", "2027-02-01"),
            makeEvent("flagship-ancient", "故宫博物院", 4, "ancient", "2026-10-01", "2027-03-01"),
            makeEvent("flagship-ancient-short", "故宫博物院", 4, "ancient", "2026-11-10", "2026-12-20"),
            makeEvent("flagship-ancient-3yr", "故宫博物院", 4, "ancient", "2025-10-16", "2028-10-15"),
            makeEvent("flagship-permanent", "故宫博物院", 4, "ancient", "2022-04-04", "2022-04-04", true),
            makeEvent("major-ancient", "北京大学赛克勒考古与艺术博物馆", 3, "ancient", "2026-10-01", "2027-01-15"),
        ],
        {
            region: "domestic",
            city: "北京",
            tab: "ongoing",
            kind: "special",
            era: "all",
            museum: "",
            fee: "all",
            query: "",
            customStart: "",
            customEnd: "",
            sort: "priority",
        },
        today,
    );

    // Excludes permanent in special mode; short flagship run beats regular run; 3-year run drops behind real short special runs
    assert.deepEqual(
        ranked.map((e) => e.id),
        [
            "flagship-ancient-short",
            "flagship-ancient",
            "flagship-contemp",
            "major-ancient",
            "flagship-modern",
            "flagship-ancient-3yr",
            "small-modern",
        ],
    );

    // Special vs Permanent filter checks
    const withPermanent = [
        ...ranked,
        makeEvent("flagship-permanent", "故宫博物院", 4, "ancient", "2022-04-04", "2022-04-04", true),
    ];
    const permOnly = filterExhibitions(
        withPermanent,
        {
            region: "domestic",
            city: "北京",
            tab: "ongoing",
            kind: "permanent",
            era: "all",
            museum: "",
            fee: "all",
            query: "",
            customStart: "",
            customEnd: "",
            sort: "priority",
        },
        today,
    );
    assert.deepEqual(permOnly.map((e) => e.id), ["flagship-permanent"]);

    const allCombined = filterExhibitions(
        withPermanent,
        {
            region: "domestic",
            city: "北京",
            tab: "ongoing",
            kind: "all",
            era: "all",
            museum: "",
            fee: "all",
            query: "",
            customStart: "",
            customEnd: "",
            sort: "priority",
        },
        today,
    );
    assert.equal(allCombined.at(-1).id, "flagship-permanent");

    // Era filter isolates contemporary accurately
    const contempOnly = filterExhibitions(
        ranked,
        {
            region: "domestic",
            city: "北京",
            tab: "ongoing",
            kind: "special",
            era: "contemporary",
            museum: "",
            fee: "all",
            query: "",
            customStart: "",
            customEnd: "",
            sort: "priority",
        },
        today,
    );
    assert.deepEqual(contempOnly.map((e) => e.id), ["flagship-contemp"]);

    // Museum groups put Tier 4 before Tier 3 before Tier 2
    const groups = groupExhibitionsByMuseum(ranked, today);
    assert.deepEqual(
        groups.map((g) => g.museum),
        ["故宫博物院", "中国国家博物馆", "北京大学赛克勒考古与艺术博物馆", "某小型博物馆"],
    );
});

test("artifact wall interleaving, dynasty lenses, trip window availability, ICS export, and passport stats", () => {
    const today = "2026-12-02"; // Wednesday
    const events = [
        {
            id: "e-song",
            title: "《富春山居图·剩山图》展",
            museum: "浙江省博物馆",
            museum_tier: 4,
            era: "ancient",
            city: "杭州",
            city_slug: "hangzhou",
            region: "domestic",
            area: "",
            start_date: "2026-11-10",
            end_date: "2026-12-06",
            is_permanent: false,
            hall: "之江馆区",
            address: "杭州市西湖区",
            fee: "Free",
            fee_type: "free",
            fee_label: "免费",
            open_hours: "9:00-21:00 周一闭馆",
            hours_summary: "9:00–21:00",
            closed_weekdays: [1],
            closed_note: "周一闭馆",
            highlights: ["元代黄公望代表作"],
            gallery: [
                { url: "https://example.com/poster.jpg", caption: "展览海报" },
                { url: "https://example.com/fuchun.jpg", caption: "《富春山居图·剩山图》，黄公望，1350年" },
            ],
            cover_url: "",
            poster_url: "",
            source_url: "https://example.com/e-song",
            updated_at: "2026-12-01",
        },
        {
            id: "e-shang",
            title: "妇好墓发掘50周年特展",
            museum: "殷墟博物馆",
            museum_tier: 3,
            era: "ancient",
            city: "安阳",
            city_slug: "anyang",
            region: "domestic",
            area: "",
            start_date: "2026-11-18",
            end_date: "2027-02-18",
            is_permanent: false,
            hall: "",
            address: "安阳市殷都区",
            fee: "80元",
            fee_type: "paid",
            fee_label: "80元",
            open_hours: "8:30-17:30",
            hours_summary: "8:30–17:30",
            closed_weekdays: [],
            closed_note: "",
            highlights: ["商代青铜礼器"],
            gallery: [
                { url: "https://example.com/owl.jpg", caption: "妇好鸮尊，商代" },
                { url: "https://example.com/ding.jpg", caption: "司母辛鼎，商代" },
            ],
            cover_url: "",
            poster_url: "",
            source_url: "https://example.com/e-shang",
            updated_at: "2026-12-01",
        },
    ];

    assert.equal(isNightOpenEvent(events[0]), true);
    assert.equal(isNightOpenEvent(events[1]), false);
    assert.ok(getEventDynasties(events[0]).includes("song_yuan"));
    assert.ok(getEventDynasties(events[1]).includes("shang_zhou"));

    // Artifact feed skips generic 展览海报 and interleaves crown jewels round-robin
    const feed = buildArtifactFeed(events, today);
    assert.equal(feed.length, 3);
    assert.equal(feed[0].url, "https://example.com/fuchun.jpg");
    assert.equal(feed[0].title, "《富春山居图·剩山图》");
    assert.equal(feed[1].url, "https://example.com/owl.jpg");
    assert.equal(feed[2].url, "https://example.com/ding.jpg");

    // Trip window availability detects Monday closure accurately (2026-12-07 is Monday)
    const closedMon = getAvailableDatesInWindow(events[0], "2026-12-07", "2026-12-07");
    assert.equal(closedMon.totalDays, 0);
    const openSatSun = getAvailableDatesInWindow(events[0], "2026-12-05", "2026-12-06");
    assert.equal(openSatSun.openDays, 2);
    assert.equal(openSatSun.closedOnAll, false);

    // ICS export generates valid RFC 5545 calendar with VALARM
    const ics = buildExhibitionIcs(events, today);
    assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
    assert.ok(ics.includes("BEGIN:VEVENT\r\n"));
    assert.ok(ics.includes("BEGIN:VALARM\r\n"));
    assert.ok(ics.includes("《富春山居图·剩山图》展"));
    assert.ok(ics.endsWith("END:VCALENDAR\r\n"));

    // Passport stats computes stamps, top dynasty, and urgent wishlist count
    const stats = computePassportStats([events[1]], [events[0]], today);
    assert.equal(stats.cityCount, 1);
    assert.equal(stats.museumCount, 1);
    assert.equal(stats.topDynastyLabel, "商周");
    assert.equal(stats.urgentWishlistCount, 1);
    assert.equal(stats.stamps[0].museum, "殷墟博物馆");
});
