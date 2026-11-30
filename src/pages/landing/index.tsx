import { Link } from "react-router-dom";
import "./landing.css";
import DarkToggle from "@/components/DarkToggle";
import {
    Album,
    Archive,
    BookOpen,
    CalendarClock,
    ChartNoAxesColumn,
    Combine,
    Crop,
    FilePenLine,
    Frame,
    Grid2X2,
    Images,
    Landmark,
    LibraryBig,
    Palette,
    PanelsTopLeft,
    Rows3,
    ScanSearch,
    ScanText,
    SlidersHorizontal,
    SquareSplitVertical,
    Stamp,
    Users,
    Waves,
    type LucideIcon,
} from "lucide-react";
import { appCatalog } from "@/app/catalog";
import { preloadRoute } from "@/app/route-loading";
import h001 from "@/assets/era/thumbnails/唐-三彩骆驼载乐俑.webp";
import h002 from "@/assets/era/thumbnails/战国-曾侯乙编钟.webp";
import h003 from "@/assets/era/thumbnails/唐-青釉凤首龙柄壶.webp";
import h004 from "@/assets/era/thumbnails/新石器时代-红山玉龙.webp";
import h005 from "@/assets/era/thumbnails/北宋-汝窑天青釉弦纹樽.webp";
import h006 from "@/assets/era/thumbnails/西周-何尊.webp";
import h007 from "@/assets/era/thumbnails/东汉-铜奔马.webp";
import h008 from "@/assets/era/thumbnails/春秋-越王勾践剑.webp";
import h009 from "@/assets/era/thumbnails/战国-曾侯乙尊盘.webp";
import h010 from "@/assets/era/thumbnails/西汉-长信宫灯.webp";
import h011 from "@/assets/era/thumbnails/五代-耀州窑倒流壶.webp";
import h012 from "@/assets/era/thumbnails/唐-镶金兽首玛瑙杯.webp";
import h013 from "@/assets/era/thumbnails/西汉-刘胜金缕玉衣.webp";
import h014 from "@/assets/era/thumbnails/战国-水晶杯.webp";
import h015 from "@/assets/era/thumbnails/唐-舞马衔杯银壶.webp";
import h016 from "@/assets/era/thumbnails/商-三星堆青铜神树.webp";
import h017 from "@/assets/era/thumbnails/商-后母戊鼎与四羊方尊.webp";
import h018 from "@/assets/era/thumbnails/唐-舞马银壶与兽首玛瑙杯.webp";
import original001 from "@/assets/history/thumbnails/split_001.webp";
import original002 from "@/assets/history/thumbnails/split_002.webp";
import original003 from "@/assets/history/thumbnails/split_003.webp";
import original004 from "@/assets/history/thumbnails/split_004.webp";
import original005 from "@/assets/history/thumbnails/split_005.webp";
import original006 from "@/assets/history/thumbnails/split_006.webp";
import original007 from "@/assets/history/thumbnails/split_007.webp";
import original008 from "@/assets/history/thumbnails/split_008.webp";
import original009 from "@/assets/history/thumbnails/split_009.webp";
import original010 from "@/assets/history/thumbnails/split_010.webp";
import original011 from "@/assets/history/thumbnails/split_011.webp";
import original012 from "@/assets/history/thumbnails/split_012.webp";
import original013 from "@/assets/history/thumbnails/split_013.webp";
import original014 from "@/assets/history/thumbnails/split_014.webp";
import original015 from "@/assets/history/thumbnails/split_015.webp";
import original016 from "@/assets/history/thumbnails/split_016.webp";
import original017 from "@/assets/history/thumbnails/split_017.webp";
import original018 from "@/assets/history/thumbnails/split_018.webp";
import criticalH001 from "@/assets/era/thumbnails/唐-三彩骆驼载乐俑.webp?inline-critical";
import criticalH002 from "@/assets/history/thumbnails/split_001.webp?inline-critical";
import criticalH003 from "@/assets/era/thumbnails/战国-曾侯乙编钟.webp?inline-critical";
import criticalH004 from "@/assets/history/thumbnails/split_002.webp?inline-critical";
import criticalH005 from "@/assets/era/thumbnails/唐-青釉凤首龙柄壶.webp?inline-critical";

const CRITICAL_ARTIFACT_ICONS = [criticalH001, criticalH002, criticalH003, criticalH004, criticalH005];

// Alternate new artifact icons with the original illustrations in a stable order.
const ARTIFACT_ICONS = [
    h001, original001,
    h002, original002,
    h003, original003,
    h004, original004,
    h005, original005,
    h006, original006,
    h007, original007,
    h008, original008,
    h009, original009,
    h010, original010,
    h011, original011,
    h012, original012,
    h013, original013,
    h014, original014,
    h015, original015,
    h016, original016,
    h017, original017,
    h018, original018,
];

interface ToolItem {
    id: string;
    title: string;
    description: string;
    iconComponent: LucideIcon;
    href: string;
    colorTheme: {
        bg: string;
        text: string;
        border: string;
        hoverGradient: string;
    };
}

const ToolCard = ({
    item,
    index,
}: {
    item: ToolItem;
    index: number;
}) => {
    const IconComponent = item.iconComponent;

    return (
        <Link
            to={item.href}
            reloadDocument={item.href === "/split"}
            onPointerEnter={() => preloadRoute(item.href)}
            onFocus={() => preloadRoute(item.href)}
            onPointerDown={() => preloadRoute(item.href)}
            className={`landing-tool-card group relative overflow-hidden rounded-lg border border-stone-200/60 dark:border-stone-700/60 bg-[#f5f4f0] dark:bg-[#282826] shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] dark:shadow-none ${item.colorTheme.border} transition-all duration-300 cursor-pointer p-4 flex flex-col items-start justify-between gap-3 h-64 md:h-72`}
        >
            {/* 背景装饰：微弱的色块 - 进一步减淡以突出水墨 */}
            <div
                className={`absolute -right-4 -bottom-4 w-24 h-24 rounded-full ${item.colorTheme.bg} opacity-5 blur-2xl group-hover:opacity-20 transition-opacity duration-500`}
            />

            {/* 背景装饰：立体文物图标 - 右下角轻微点缀 */}
            <div className="landing-card-art absolute right-0 bottom-0 w-36 h-36 opacity-[0.55] group-hover:opacity-[0.85] transition-opacity duration-500 pointer-events-none">
                <img
                    src={CRITICAL_ARTIFACT_ICONS[index] ?? ARTIFACT_ICONS[index % ARTIFACT_ICONS.length]}
                    alt=""
                    loading={index < 5 ? "eager" : "lazy"}
                    decoding="async"
                    width={128}
                    height={128}
                    className="w-full h-full object-contain object-right-bottom"
                />
            </div>

            {/* 装饰性背景渐变 - Desktop hover 时显现 */}
            <div
                className={`hidden md:block absolute inset-0 bg-gradient-to-r ${item.colorTheme.hoverGradient} opacity-0 group-hover:opacity-10 transition-all duration-500`}
            />

            <div className="flex w-full items-start gap-3 relative z-10">
                {/* 图标容器 */}
                <div
                    className={`shrink-0 p-2.5 rounded-lg bg-white/80 dark:bg-stone-700/80 border border-stone-100 dark:border-stone-600 shadow-sm ${item.colorTheme.text} transition-transform duration-300 group-hover:scale-105 backdrop-blur-sm`}
                >
                    <IconComponent size={20} strokeWidth={1.9} aria-hidden="true" />
                </div>

                {/* 文字内容 */}
                <div className="flex min-w-0 flex-col z-10">
                    <h3 className="text-sm md:text-base font-bold text-stone-700 dark:text-stone-200 group-hover:text-black dark:group-hover:text-white tracking-normal leading-snug break-words font-mono">
                        {item.title.replace("\n", "")}
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400 group-hover:text-stone-600 dark:group-hover:text-stone-300 leading-relaxed line-clamp-3 mt-1 font-mono">
                        {item.description}
                    </p>
                </div>
            </div>

            {/* 箭头图标 (仅桌面端显示) - 更简约 */}
            <div className="hidden md:block opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-300 text-stone-400 relative z-10">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <path d="M5 12h14" />
                    <path d="m12 5 7 7-7 7" />
                </svg>
            </div>

            {/* 移动端箭头 */}
            <div className="md:hidden text-stone-300 relative z-10">
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <path d="m9 18 6-6-6-6" />
                </svg>
            </div>
        </Link>
    );
};

const LANDING_ICON_MAP: Record<(typeof appCatalog)[number]["id"], LucideIcon> = {
    ocr: ScanText,
    "reading-notes": BookOpen,
    usage: ChartNoAxesColumn,
    watermark: Stamp,
    "people-sort": Users,
    mosaic: Grid2X2,
    "batch-workbench": SlidersHorizontal,
    frame: Frame,
    river: Waves,
    "ancient-waves": Waves,
    puzzle: PanelsTopLeft,
    compress: Archive,
    photo: Images,
    "photo-exif": ScanSearch,
    "color-match": Palette,
    split: SquareSplitVertical,
    crop: Crop,
    stitch: Combine,
    "artifact-ai": BookOpen,
    "song-paintings": BookOpen,
    "song-paintings-me": BookOpen,
    wenwu: Landmark,
    collage: Rows3,
    rename: FilePenLine,
    gallery: Album,
    calendar: CalendarClock,
    museum: LibraryBig,
    "museum-events": CalendarClock,
};

export default function Landing() {
    const colorThemes = [
        {
            bg: "bg-cyan-50 dark:bg-cyan-900/20",
            text: "text-cyan-700 dark:text-cyan-300",
            border: "hover:border-cyan-200 dark:hover:border-cyan-700",
            hoverGradient: "from-cyan-100 to-transparent dark:from-cyan-900/40",
        },
        {
            bg: "bg-violet-50 dark:bg-violet-900/20",
            text: "text-violet-700 dark:text-violet-300",
            border: "hover:border-violet-200 dark:hover:border-violet-700",
            hoverGradient: "from-violet-100 to-transparent dark:from-violet-900/40",
        },
        {
            bg: "bg-indigo-50 dark:bg-indigo-900/20",
            text: "text-indigo-700 dark:text-indigo-300",
            border: "hover:border-indigo-200 dark:hover:border-indigo-700",
            hoverGradient: "from-indigo-100 to-transparent dark:from-indigo-900/40",
        },
        {
            bg: "bg-rose-50 dark:bg-rose-900/20",
            text: "text-rose-700 dark:text-rose-300",
            border: "hover:border-rose-200 dark:hover:border-rose-700",
            hoverGradient: "from-rose-100 to-transparent dark:from-rose-900/40",
        },
        {
            bg: "bg-amber-50 dark:bg-amber-900/20",
            text: "text-amber-700 dark:text-amber-300",
            border: "hover:border-amber-200 dark:hover:border-amber-700",
            hoverGradient: "from-amber-100 to-transparent dark:from-amber-900/40",
        },
        {
            bg: "bg-lime-50 dark:bg-lime-900/20",
            text: "text-lime-700 dark:text-lime-300",
            border: "hover:border-lime-200 dark:hover:border-lime-700",
            hoverGradient: "from-lime-100 to-transparent dark:from-lime-900/40",
        },
    ];

    const items: ToolItem[] = appCatalog.map((app, index) => ({
        id: app.id,
        title: app.label,
        description: app.description,
        iconComponent: LANDING_ICON_MAP[app.id],
        href: app.url,
        colorTheme: colorThemes[index % colorThemes.length],
    }));

    return (
        <div className="min-h-screen w-full bg-[#FDFBF7] dark:bg-[#1a1a1a] text-stone-800 dark:text-stone-200 font-mono selection:bg-stone-200 dark:selection:bg-stone-700 selection:text-stone-800 dark:selection:text-stone-100 overflow-x-hidden relative">
            {/* 背景装饰：静态水墨波浪意象 - 极简处理 */}
            <div className="fixed bottom-0 left-0 w-full h-[40vh] z-0 pointer-events-none opacity-[0.03] text-stone-900 dark:text-stone-100 dark:opacity-[0.05]">
                <svg
                    className="w-full h-full"
                    viewBox="0 0 1440 320"
                    preserveAspectRatio="none"
                >
                    <path
                        fill="currentColor"
                        fillOpacity="1"
                        d="M0,224L48,213.3C96,203,192,181,288,181.3C384,181,480,203,576,224C672,245,768,267,864,261.3C960,256,1056,224,1152,197.3C1248,171,1344,149,1392,138.7L1440,128L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
                    ></path>
                </svg>
            </div>
            <div className="fixed bottom-0 left-0 w-full h-[45vh] z-0 pointer-events-none opacity-[0.02] text-stone-800 dark:text-stone-100 dark:opacity-[0.03]">
                <svg
                    className="w-full h-full"
                    viewBox="0 0 1440 320"
                    preserveAspectRatio="none"
                >
                    <path
                        fill="currentColor"
                        fillOpacity="1"
                        d="M0,96L48,112C96,128,192,160,288,186.7C384,213,480,235,576,213.3C672,192,768,128,864,128C960,128,1056,192,1152,208C1248,224,1344,192,1392,176L1440,160L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
                    ></path>
                </svg>
            </div>

            {/* 顶部 Header */}
            <header className="fixed top-0 left-0 w-full px-6 pt-4 pb-2 z-50 flex justify-between items-center bg-[#FDFBF7]/80 dark:bg-[#1a1a1a]/80 backdrop-blur-sm border-b border-stone-200/50 dark:border-stone-700/50">
                <div className="flex items-center gap-3 cursor-pointer">
                    <div className="landing-logo relative w-10 h-10 rounded-full bg-red-500 flex items-center justify-center text-[#FDFBF7] font-bold text-lg shadow-sm">
                        <span className="landing-logo-face font-mono text-4xl" aria-hidden="true">
                            ☺
                        </span>
                        <div className="absolute -top-6 left-1/2 -translate-x-1/2 pointer-events-none" aria-hidden="true">
                            <span className="landing-logo-bubble absolute -ml-4 select-none">😊</span>
                            <span className="landing-logo-bubble absolute select-none">😊</span>
                            <span className="landing-logo-bubble absolute ml-4 select-none">😊</span>
                        </div>
                    </div>
                    <div className="flex flex-col">
                        <span className="font-bold text-stone-800 dark:text-stone-100 leading-tight font-mono tracking-wide text-xl">
                            笑谈间气吐霓虹
                        </span>
                        {/* <span className="text-[10px] text-stone-500 font-medium uppercase tracking-widest opacity-80 font-mono">
                            工具合集
                        </span> */}
                    </div>
                </div>
                <div>
                    <DarkToggle />
                </div>
            </header>

            {/* Main Content */}
            <main className="container mx-auto px-4 pt-28 pb-16 max-w-[1600px] relative z-10">
                {/* Hero Section */}
                <div className="mb-10 text-center max-w-2xl mx-auto">
                    <h1
                        className="landing-enter text-3xl md:text-4xl font-bold text-stone-800 dark:text-stone-100 tracking-wide mb-4 font-mono"
                    >
                        创意与效率的
                        <span className="landing-hero-accent text-stone-500 dark:text-stone-400 relative inline-block mx-2">
                            工具箱
                            <span
                                className="landing-hero-smile absolute -top-6 right-2 select-none"
                                aria-hidden="true"
                            >
                                😊
                            </span>
                            <svg
                                className="absolute -bottom-1 left-0 w-full h-2 text-stone-300 -z-10"
                                viewBox="0 0 100 10"
                                preserveAspectRatio="none"
                            >
                                <path
                                    d="M0 5 Q 50 10 100 5"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    fill="none"
                                />
                            </svg>
                        </span>
                    </h1>
                    <p
                        className="landing-enter landing-enter-description text-sm md:text-base text-stone-500 dark:text-stone-400 leading-relaxed font-mono tracking-wide"
                    >
                        共 {items.length} 个应用，按卡片简介快速选择最合适的工具。
                    </p>
                </div>

                {/* Tools Grid - Adjusted for more compact layout */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 lg:gap-5">
                    {items.map((item, index) => (
                        <div
                            key={item.id}
                            className="landing-enter"
                            style={{ animationDelay: `${Math.min(index, 5) * 0.05}s` }}
                        >
                            <ToolCard
                                item={item}
                                index={index}
                            />
                        </div>
                    ))}
                </div>
            </main>

            {/* Footer */}
            <footer className="py-12 text-center text-stone-400 dark:text-stone-600 text-xs font-mono tracking-widest relative z-10">
                <div className="w-12 h-px bg-stone-300 dark:bg-stone-700 mx-auto mb-4"></div>
                <p>
                    &copy; {new Date().getFullYear()} 笑谈间气吐霓虹{" "}
                    {/* <span className="mx-2 opacity-50">|</span>{" "}
                    这里的山水，皆为心画 */}
                </p>
            </footer>
        </div>
    );
}
