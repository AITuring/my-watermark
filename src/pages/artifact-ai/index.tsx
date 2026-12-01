import React, {
    Suspense,
    lazy,
    useState,
    useRef,
    useEffect,
    useCallback,
} from "react";
import "highlight.js/styles/github.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import {
    HoverCard,
    HoverCardContent,
    HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
    Loader2,
    BookOpen,
    ExternalLink,
    BrainCircuit,
    ChevronDown,
    Sparkles,
    Settings,
    RotateCcw,
    Copy,
    Share2,
    Download,
    Check,
    X,
    Columns,
    Maximize2,
    ArrowUp,
} from "lucide-react";
import { loadHtml2Canvas } from "@/utils/lazy-deps";

type TavilyResult = {
    title?: string;
    url?: string;
    content?: string;
};

type ServerProxyStatus = {
    checked: boolean;
    available: boolean;
    qwen: boolean;
    doubao: boolean;
    doubaoModelConfigured: boolean;
    tavily: boolean;
};

const ARTIFACT_AI_API_ENDPOINT = "/api/artifact-ai";

const LazyMarkdownRenderer = lazy(() => import("./MarkdownRenderer"));

function parseSafeHttpUrl(rawHref?: string): URL | null {
    if (!rawHref) return null;
    try {
        const parsed = new URL(rawHref);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return parsed;
        }
    } catch {
        // Invalid or relative URL from model output
    }
    return null;
}

function getNodeText(node: React.ReactNode): string {
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(getNodeText).join("");
    if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
        return getNodeText(node.props.children);
    }
    return "";
}

const MarkdownLink = ({ href, children }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => {
    const safeUrl = parseSafeHttpUrl(href);
    const text = getNodeText(children);

    if (!safeUrl) {
        return <span className="text-[#8b4513] break-all">{children}</span>;
    }

    const safeHref = safeUrl.toString();
    const isShort = text.length < 15 || /^\[?\d+\]?$/.test(text) || text.includes("链接") || text.includes("来源") || text.includes("PDF");

    const PreviewContent = () => (
        <div className="flex flex-col gap-2 p-3 bg-white">
            <div className="flex items-center gap-2 border-b border-stone-100 pb-2">
                <div className="w-6 h-6 rounded-full bg-stone-50 flex items-center justify-center border border-stone-200 shrink-0">
                    <ExternalLink className="w-3 h-3 text-stone-500" />
                </div>
                <span className="text-xs font-medium text-stone-700 truncate">{safeUrl.hostname}</span>
            </div>
            <p className="text-xs text-stone-500 break-all line-clamp-3">{safeHref}</p>
            <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#8b4513] hover:text-[#5d4037] hover:underline"
            >
                在新标签页打开来源
                <ExternalLink className="w-3 h-3" />
            </a>
        </div>
    );

    if (!isShort) {
        return (
            <HoverCard openDelay={200}>
                <HoverCardTrigger asChild>
                    <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#8b4513] hover:text-[#5d4037] hover:underline underline-offset-4 break-all transition-colors"
                    >
                        {children}
                        <ExternalLink className="w-3 h-3 opacity-50 inline ml-0.5" />
                    </a>
                </HoverCardTrigger>
                <HoverCardContent className="w-[340px] p-0 overflow-hidden bg-white border-stone-200 shadow-xl" side="top" align="start">
                    <PreviewContent />
                </HoverCardContent>
            </HoverCard>
        );
    }

    return (
        <HoverCard openDelay={200}>
            <HoverCardTrigger asChild>
                <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center mx-1 align-baseline no-underline"
                >
                    <Badge
                        variant="secondary"
                        className="h-5 px-2 py-0 text-[10px] bg-stone-100 text-stone-600 hover:bg-[#8b4513] hover:text-white transition-colors cursor-pointer gap-1 whitespace-nowrap border border-stone-200"
                    >
                        {children}
                        <ExternalLink className="w-2 h-2" />
                    </Badge>
                </a>
            </HoverCardTrigger>
            <HoverCardContent className="w-[340px] p-0 overflow-hidden bg-white border-stone-200 shadow-xl" side="top" align="start">
                <PreviewContent />
            </HoverCardContent>
        </HoverCard>
    );
};

const ArtifactAI: React.FC = () => {
    // Optional per-session user override keys (never embedded in client bundle)
    const [apiKey, setApiKey] = useState("");
    const [result, setResult] = useState<string>("");
    const [thought, setThought] = useState<string>("");
    const [isThoughtOpen, setIsThoughtOpen] = useState(true);

    // Doubao States
    const [doubaoApiKey, setDoubaoApiKey] = useState("");
    const [doubaoModel, setDoubaoModel] = useState("");
    const [doubaoResult, setDoubaoResult] = useState<string>("");
    const [doubaoThought, setDoubaoThought] = useState<string>("");
    const [isDoubaoThoughtOpen, setIsDoubaoThoughtOpen] = useState(true);

    // Tavily Search State
    const [tavilyApiKey, setTavilyApiKey] = useState("");

    // Server proxy capability status (booleans only, never exposes secrets)
    const [serverStatus, setServerStatus] = useState<ServerProxyStatus>({
        checked: false,
        available: false,
        qwen: false,
        doubao: false,
        doubaoModelConfigured: false,
        tavily: false,
    });

    // Global States
    const [loading, setLoading] = useState(false);
    const [compareMode, setCompareMode] = useState(false);
    const [singleModel, setSingleModel] = useState<'qwen' | 'doubao'>('qwen');
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);

    // Form states
    const [rawInput, setRawInput] = useState("");
    const [hasSearched, setHasSearched] = useState(false);
    const [copySuccess, setCopySuccess] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [showPreview, setShowPreview] = useState(false);
    const [autoScrollEnabled, setAutoScrollEnabled] = useState(true);
    const [exportContent, setExportContent] = useState("");
    const [exportRenderToken, setExportRenderToken] = useState(0);

    // Auto-scroll ref
    const scrollRef = useRef<HTMLDivElement>(null);
    const exportRef = useRef<HTMLDivElement>(null);
    const exportRenderResolverRef = useRef<(() => void) | null>(null);
    const exportRenderRequestRef = useRef(0);
    const abortControllerRef = useRef<AbortController | null>(null);

    useEffect(() => {
        if ((loading || result || doubaoResult) && autoScrollEnabled) {
            scrollRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
        }
    }, [thought, result, doubaoThought, doubaoResult, loading, autoScrollEnabled]);

    useEffect(() => {
        const controller = new AbortController();
        void fetch(ARTIFACT_AI_API_ENDPOINT, {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: controller.signal,
        })
            .then(async (response) => {
                const contentType = response.headers.get("content-type") || "";
                if (!response.ok || !contentType.includes("application/json")) {
                    return null;
                }
                return (await response.json()) as Partial<ServerProxyStatus>;
            })
            .then((data) => {
                if (controller.signal.aborted) return;
                if (data) {
                    setServerStatus({
                        checked: true,
                        available: true,
                        qwen: Boolean(data.qwen),
                        doubao: Boolean(data.doubao),
                        doubaoModelConfigured: Boolean(data.doubaoModelConfigured),
                        tavily: Boolean(data.tavily),
                    });
                } else {
                    setServerStatus((prev) => ({ ...prev, checked: true, available: false }));
                }
            })
            .catch(() => {
                if (!controller.signal.aborted) {
                    setServerStatus((prev) => ({ ...prev, checked: true, available: false }));
                }
            });

        return () => {
            controller.abort();
            exportRenderResolverRef.current = null;
            abortControllerRef.current?.abort();
            abortControllerRef.current = null;
        };
    }, []);

    const handleExportRenderComplete = useCallback((token: number) => {
        if (token !== exportRenderRequestRef.current) {
            return;
        }

        const resolve = exportRenderResolverRef.current;
        if (!resolve) {
            return;
        }

        exportRenderResolverRef.current = null;
        resolve();
    }, []);

    const waitForExportContentReady = useCallback((content: string) => {
        return new Promise<void>((resolve, reject) => {
            const nextToken = exportRenderRequestRef.current + 1;
            exportRenderRequestRef.current = nextToken;

            const timeoutId = window.setTimeout(() => {
                if (exportRenderRequestRef.current !== nextToken) {
                    return;
                }
                exportRenderResolverRef.current = null;
                reject(new Error("导出内容渲染超时"));
            }, 5000);

            exportRenderResolverRef.current = () => {
                window.clearTimeout(timeoutId);
                resolve();
            };

            setExportContent(content);
            setExportRenderToken(nextToken);
        });
    }, []);

    const performStream = async (
        provider: "qwen" | "doubao",
        query: string,
        searchResults: TavilyResult[],
        searchAttempted: boolean,
        signal: AbortSignal,
        onThought: (t: string) => void,
        onResult: (r: string) => void,
        onThoughtOpen: (o: boolean) => void,
        onError?: (error: Error) => void
    ) => {
        const label = provider === "qwen" ? "Qwen" : "Doubao";
        try {
            const payload: Record<string, unknown> = {
                action: "chat",
                provider,
                query,
                searchResults,
                searchAttempted,
            };
            if (provider === "qwen" && apiKey.trim()) {
                payload.apiKey = apiKey.trim();
            }
            if (provider === "doubao") {
                if (doubaoApiKey.trim()) payload.apiKey = doubaoApiKey.trim();
                if (doubaoModel.trim()) payload.model = doubaoModel.trim();
            }

            const response = await fetch(ARTIFACT_AI_API_ENDPOINT, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal,
                body: JSON.stringify(payload),
            });

            if (!response.ok) {
                let message = `服务返回异常 (${response.status})`;
                const contentType = response.headers.get("content-type") || "";
                if (contentType.includes("application/json")) {
                    const errBody = (await response.json().catch(() => null)) as { error?: string } | null;
                    if (errBody?.error) message = errBody.error;
                }
                throw new Error(message);
            }

            const contentType = response.headers.get("content-type") || "";
            if (!response.body || !contentType.includes("text/event-stream")) {
                throw new Error("当前环境未启用服务端 AI 代理（/api/artifact-ai）");
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let sseBuffer = "";
            let fullContent = "";
            let fullReasoning = "";
            let hasCollapsedThought = false;

            const processDataLine = (rawLine: string) => {
                const trimmed = rawLine.trim();
                if (!trimmed.startsWith("data:")) return;
                const dataText = trimmed.slice(5).trim();
                if (!dataText || dataText === "[DONE]") return;

                let chunk: { choices?: Array<{ delta?: { content?: string | null; reasoning_content?: string | null } }> };
                try {
                    chunk = JSON.parse(dataText) as typeof chunk;
                } catch {
                    return;
                }

                const delta = chunk.choices?.[0]?.delta;
                const content = delta?.content || "";
                const reasoning = delta?.reasoning_content || "";

                if (reasoning) {
                    fullReasoning += reasoning;
                }
                if (content) {
                    fullContent += content;
                }

                let thoughtFromTags = "";
                const thinkStart = fullContent.indexOf("<think>");
                const thinkEnd = fullContent.indexOf("</think>");

                let cleanResult = fullContent;

                if (thinkStart !== -1) {
                    if (thinkEnd !== -1) {
                        thoughtFromTags = fullContent.substring(thinkStart + 7, thinkEnd);
                        cleanResult = fullContent.substring(0, thinkStart) + fullContent.substring(thinkEnd + 8);
                    } else {
                        thoughtFromTags = fullContent.substring(thinkStart + 7);
                        cleanResult = fullContent.substring(0, thinkStart);
                    }
                }

                const combinedThought = [fullReasoning, thoughtFromTags].filter(Boolean).join("\n\n");
                if (combinedThought) {
                    onThought(combinedThought);
                }

                onResult(cleanResult);

                if (cleanResult.trim().length > 0 && !hasCollapsedThought) {
                    onThoughtOpen(false);
                    hasCollapsedThought = true;
                }
            };

            try {
                let done = false;
                while (!done && !signal.aborted) {
                    const chunk = await reader.read();
                    done = chunk.done;
                    if (done || signal.aborted) break;
                    sseBuffer += decoder.decode(chunk.value, { stream: true });
                    const lines = sseBuffer.split(/\r?\n/);
                    sseBuffer = lines.pop() ?? "";
                    for (const line of lines) {
                        processDataLine(line);
                    }
                }
                if (!signal.aborted && sseBuffer.trim()) {
                    processDataLine(sseBuffer);
                }
            } finally {
                reader.releaseLock();
            }
        } catch (error: unknown) {
            if (signal.aborted || (error instanceof Error && error.name === "AbortError")) {
                return;
            }
            const err = error instanceof Error ? error : new Error(String(error));
            console.error("API Error:", err);
            if (onError) onError(err);
            toast.error(`调用失败 (${label}): ${err.message}`);
            onResult(`\n\n**API Error**: ${err.message}`);
        }
    };

    const searchWeb = async (query: string, signal: AbortSignal): Promise<TavilyResult[]> => {
        try {
            const payload: Record<string, unknown> = {
                action: "search",
                query,
            };
            if (tavilyApiKey.trim()) {
                payload.apiKey = tavilyApiKey.trim();
            }
            const response = await fetch(ARTIFACT_AI_API_ENDPOINT, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                signal,
                body: JSON.stringify(payload),
            });
            const contentType = response.headers.get("content-type") || "";
            if (!response.ok || !contentType.includes("application/json")) {
                return [];
            }
            const data = (await response.json()) as { results?: TavilyResult[] };
            return Array.isArray(data.results) ? data.results : [];
        } catch (error) {
            if (signal.aborted) return [];
            console.error("Search failed:", error);
            return [];
        }
    };

    const handleSearch = async (target?: "qwen" | "doubao") => {
        if (loading) return;
        const trimmedInput = rawInput.trim();
        if (!trimmedInput) {
            toast.error("请输入文物描述信息");
            return;
        }

        const specificTarget = typeof target === "string" ? target : undefined;

        let runQwen = true;
        let runDoubao = compareMode;

        if (specificTarget === 'qwen') {
            runQwen = true;
            runDoubao = false;
        } else if (specificTarget === 'doubao') {
            runQwen = false;
            runDoubao = true;
        } else {
             // Default behavior (search button or enter key)
             if (compareMode) {
                 runQwen = true;
                 runDoubao = true;
             } else {
                 runQwen = singleModel === 'qwen';
                 runDoubao = singleModel === 'doubao';
             }
        }

        const hasQwenCredential = serverStatus.qwen || Boolean(apiKey.trim());
        const hasDoubaoCredential =
            serverStatus.doubao ||
            (Boolean(doubaoApiKey.trim()) && (serverStatus.doubaoModelConfigured || Boolean(doubaoModel.trim())));

        if (serverStatus.checked && !serverStatus.available) {
            toast.error("当前站点未启用 /api/artifact-ai 服务端代理，请通过 Vercel 或本地 dev 服务访问");
            return;
        }
        if (runQwen && !hasQwenCredential) {
            toast.error("服务端未配置 Qwen API Key，请先在右上角设置或服务端环境变量配置");
            return;
        }
        if (runDoubao && !hasDoubaoCredential) {
            toast.error("服务端未配置 Doubao API Key 或 Model ID，请先在右上角设置或服务端环境变量配置");
            return;
        }

        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;

        setLoading(true);
        setHasSearched(true);

        // Reset States
        if (runQwen) {
            setResult("");
            setThought("");
            setIsThoughtOpen(true);
        }
        if (runDoubao) {
            setDoubaoResult("");
            setDoubaoThought("");
            setIsDoubaoThoughtOpen(true);
        }

        // 1. Web Search Step (RAG via server proxy)
        const shouldSearch = serverStatus.tavily || Boolean(tavilyApiKey.trim());
        let searchResults: TavilyResult[] = [];
        if (shouldSearch) {
            searchResults = await searchWeb(trimmedInput, controller.signal);
            if (controller.signal.aborted) {
                setLoading(false);
                return;
            }
        }

        try {
            const promises: Promise<void>[] = [];

            if (runQwen) {
                promises.push(
                    performStream(
                        "qwen",
                        trimmedInput,
                        searchResults,
                        shouldSearch,
                        controller.signal,
                        setThought,
                        setResult,
                        setIsThoughtOpen,
                        (error) => {
                            if (compareMode && (error.message?.includes("Input data may contain inappropriate content") || error.message?.includes("inappropriate"))) {
                                setCompareMode(false);
                                setSingleModel('doubao');
                                toast.warning("Qwen 内容受限，自动切换至 Doubao");
                            }
                        }
                    )
                );
            }

            if (runDoubao) {
                promises.push(
                    performStream(
                        "doubao",
                        trimmedInput,
                        searchResults,
                        shouldSearch,
                        controller.signal,
                        setDoubaoThought,
                        setDoubaoResult,
                        setIsDoubaoThoughtOpen,
                        (error) => {
                            if (compareMode && (error.message?.includes("Input data may contain inappropriate content") || error.message?.includes("inappropriate"))) {
                                setCompareMode(false);
                                setSingleModel('qwen');
                                toast.warning("Doubao 内容受限，自动切换至 Qwen");
                            }
                        }
                    )
                );
            }

            await Promise.all(promises);
        } finally {
            if (abortControllerRef.current === controller) {
                abortControllerRef.current = null;
            }
            setLoading(false);
        }
    };


    const handleCopy = (text: string) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        setCopySuccess(true);
        toast.success("内容已复制");
        setTimeout(() => setCopySuccess(false), 2000);
    };

    const handleShare = async (content: string) => {
        if (!exportRef.current) return;
        setIsExporting(true);
        try {
            await waitForExportContentReady(content);
            await new Promise<void>((resolve) => {
                requestAnimationFrame(() => {
                    requestAnimationFrame(() => resolve());
                });
            });

            const html2canvas = await loadHtml2Canvas();
            const target = exportRef.current;
            const basePixels = Math.max(1, target.scrollWidth * target.scrollHeight);
            const safeScale = Math.min(3, Math.max(1, Math.floor(Math.sqrt(12_000_000 / basePixels) * 10) / 10));
            const canvas = await html2canvas(target, {
                useCORS: true,
                scale: safeScale,
                backgroundColor: "#Fdfbf5",
                logging: false,
                onclone: (clonedDoc) => {
                    const element = clonedDoc.querySelector('.export-container') as HTMLElement | null;
                    if (element) {
                        element.style.display = 'block';
                    }
                }
            });

            const url = canvas.toDataURL("image/png");
            canvas.width = 0;
            canvas.height = 0;
            setPreviewUrl(url);
            setShowPreview(true);
            toast.success("花笺生成成功");
        } catch (error) {
            console.error("Export failed:", error);
            toast.error("生成图片失败，请重试");
        } finally {
            setExportContent("");
            setIsExporting(false);
        }
    };

    const handleDownloadImage = () => {
        if (!previewUrl) return;
        const link = document.createElement("a");
        link.download = `ArtifactAI_${new Date().getTime()}.png`;
        link.href = previewUrl;
        link.click();
        setShowPreview(false);
        toast.success("图片已开始下载");
    };

    // Custom Markdown Components for better typography
    const components: Record<string, unknown> = {
        a: MarkdownLink,
        h1: (props: React.HTMLAttributes<HTMLHeadingElement>) => (
            <h1 className="text-2xl font-serif font-bold text-stone-900 mt-8 mb-4 border-b border-stone-200 pb-2 lining-nums" {...props} />
        ),
        h2: ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
            <h2 className="text-xl font-serif font-bold text-stone-800 mt-8 mb-4 flex items-center gap-2 lining-nums" {...props}>
                <span className="w-1 h-5 bg-stone-600 rounded-full inline-block" />
                {children}
            </h2>
        ),
        h3: (props: React.HTMLAttributes<HTMLHeadingElement>) => (
            <h3 className="text-lg font-serif font-semibold text-stone-700 mt-6 mb-3 lining-nums" {...props} />
        ),
        p: (props: React.HTMLAttributes<HTMLParagraphElement>) => (
            <p className="text-stone-600 leading-relaxed mb-4 text-justify break-words lining-nums" {...props} />
        ),
        ul: (props: React.HTMLAttributes<HTMLUListElement>) => (
            <ul className="list-disc list-outside ml-5 space-y-1 text-stone-600 mb-4 break-words lining-nums" {...props} />
        ),
        ol: (props: React.HTMLAttributes<HTMLOListElement>) => (
            <ol className="list-decimal list-outside ml-5 space-y-1 text-stone-600 mb-4 break-words lining-nums" {...props} />
        ),
        blockquote: (props: React.BlockquoteHTMLAttributes<HTMLQuoteElement>) => (
            <blockquote className="border-l-4 border-stone-300 pl-4 py-1 my-4 text-stone-500 italic bg-stone-50 rounded-r lining-nums" {...props} />
        ),
        strong: (props: React.HTMLAttributes<HTMLElement>) => (
            <strong className="font-semibold text-stone-900" {...props} />
        ),
    };

    // Components for Export (No Links, Simplified)
    const exportComponents: Record<string, unknown> = {
        ...components,
        a: ({ children }: { children?: React.ReactNode }) => (
            <span className="text-[#8b4513] font-medium break-all lining-nums">{children}</span>
        ),
        h1: (props: React.HTMLAttributes<HTMLHeadingElement>) => (
            <h1 className="text-3xl font-serif font-bold text-[#5d4037] mt-8 mb-6 border-b-2 border-[#8b4513]/20 pb-4 lining-nums" {...props} />
        ),
        h2: ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
            <h2 className="text-2xl font-serif font-bold text-[#5d4037] mt-10 mb-5 flex items-center gap-3 lining-nums" {...props}>
                <span className="w-1.5 h-6 bg-[#8b4513] rounded-sm inline-block opacity-80" />
                {children}
            </h2>
        ),
        p: (props: React.HTMLAttributes<HTMLParagraphElement>) => (
            <p className="text-[#5d4037] leading-[2] mb-6 text-justify text-lg lining-nums" {...props} />
        ),
        li: (props: React.LiHTMLAttributes<HTMLLIElement>) => (
            <li className="text-[#5d4037] leading-[1.8] text-lg mb-2 lining-nums" {...props} />
        ),
    };

    // Helper to extract content and titles
    const extractContentAndTitles = (markdown: string) => {
        const titleSectionIndex = markdown.indexOf("### 7. 推荐标题");
        if (titleSectionIndex === -1) {
            return { content: markdown, titles: [] };
        }

        const content = markdown.substring(0, titleSectionIndex).trim();
        const titlesRaw = markdown.substring(titleSectionIndex);

        // Extract titles using regex to find list items
        const titles = titlesRaw
            .split('\n')
            .filter(line => line.trim().startsWith('-') || line.trim().startsWith('*'))
            .map(line => line.replace(/^[-*]\s*/, '').replace(/^\[|\]$/g, '').trim())
            .filter(line => line.length > 0);

        return { content, titles };
    };

    return (
        <div className="fixed inset-0 flex flex-col bg-[#FAFAF9] text-stone-800 z-40 font-sans">
            {/* 顶部标题栏 - Minimal & Elegant */}
            <div className="flex-none p-4 bg-[#FAFAF9]/95 backdrop-blur z-10 sticky top-0 flex items-center justify-between border-b border-stone-100">
                <div className="w-10" />
                <h1 className="text-lg font-serif font-medium text-center text-stone-700 tracking-wide">
                    格物 <span className="text-stone-400 text-xs ml-1 font-sans font-normal">Artifact AI</span>
                </h1>
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setIsSettingsOpen(true)}
                    className="w-10 h-10 hover:bg-stone-100 transition-colors text-stone-500"
                >
                    <Settings className="w-5 h-5" />
                </Button>
            </div>

            {/* 设置侧边栏 */}
            {isSettingsOpen && (
                <>
                    <div
                        className="fixed inset-0 bg-stone-900/20 backdrop-blur-sm z-40 animate-in fade-in duration-300"
                        onClick={() => setIsSettingsOpen(false)}
                    />
                    <div className="fixed inset-y-0 right-0 w-80 bg-[#FAFAF9] border-l border-stone-200 shadow-2xl z-50 animate-in slide-in-from-right duration-300 flex flex-col">
                        <div className="p-4 border-b border-stone-100 flex items-center justify-between">
                            <h2 className="font-serif font-bold text-lg flex items-center gap-2 text-stone-700">
                                <Settings className="w-4 h-4" />
                                设置
                            </h2>
                            <Button variant="ghost" size="icon" onClick={() => setIsSettingsOpen(false)} className="hover:bg-stone-100 text-stone-500">
                                <X className="w-4 h-4" />
                            </Button>
                        </div>
                        <div className="p-6 space-y-6 flex-1 overflow-y-auto">
                            <div className="rounded-lg border border-stone-200 bg-white p-3 text-xs text-stone-600 space-y-1">
                                <p className="font-medium text-stone-700">服务端代理状态</p>
                                <p>
                                    {!serverStatus.checked
                                        ? "正在检测 /api/artifact-ai 服务端代理..."
                                        : serverStatus.available
                                            ? "已启用服务端代理，密钥保存在服务端环境变量，不会打包进浏览器代码。"
                                            : "当前为纯静态环境（未启用 /api/artifact-ai），请通过 Vercel 或本地 dev 服务使用。"}
                                </p>
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <Label htmlFor="sidebar-apikey" className="text-stone-600">Qwen API Key（可选覆盖）</Label>
                                    {serverStatus.qwen && (
                                        <Badge variant="secondary" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                                            服务端已配置
                                        </Badge>
                                    )}
                                </div>
                                <Input
                                    id="sidebar-apikey"
                                    type="password"
                                    placeholder={serverStatus.qwen ? "留空则使用服务端配置" : "sk-..."}
                                    value={apiKey}
                                    onChange={(e) => setApiKey(e.target.value)}
                                    className="bg-white border-stone-200 focus-visible:ring-stone-400 focus-visible:border-stone-400"
                                />
                                <p className="text-xs text-stone-400">
                                    服务端环境变量：DASHSCOPE_API_KEY（仅在未配置服务端密钥时需填写）
                                </p>
                            </div>

                            <div className="space-y-2 pt-4 border-t border-stone-100">
                                <div className="flex items-center justify-between gap-2">
                                    <Label htmlFor="sidebar-tavily-apikey" className="text-stone-600">Tavily Search API Key（可选）</Label>
                                    {serverStatus.tavily && (
                                        <Badge variant="secondary" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                                            服务端已配置
                                        </Badge>
                                    )}
                                </div>
                                <Input
                                    id="sidebar-tavily-apikey"
                                    type="password"
                                    placeholder={serverStatus.tavily ? "留空则使用服务端配置" : "tvly-..."}
                                    value={tavilyApiKey}
                                    onChange={(e) => setTavilyApiKey(e.target.value)}
                                    className="bg-white border-stone-200 focus-visible:ring-stone-400 focus-visible:border-stone-400"
                                />
                                <p className="text-xs text-stone-400">
                                    服务端环境变量：TAVILY_API_KEY（配置后自动开启联网搜索增强）
                                </p>
                            </div>

                            <div className="space-y-2 pt-4 border-t border-stone-100">
                                <div className="flex items-center justify-between gap-2">
                                    <Label htmlFor="sidebar-doubao-apikey" className="text-stone-600">Doubao API Key（对比用）</Label>
                                    {serverStatus.doubao && (
                                        <Badge variant="secondary" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200">
                                            服务端已配置
                                        </Badge>
                                    )}
                                </div>
                                <Input
                                    id="sidebar-doubao-apikey"
                                    type="password"
                                    placeholder={serverStatus.doubao ? "留空则使用服务端配置" : "sk-..."}
                                    value={doubaoApiKey}
                                    onChange={(e) => setDoubaoApiKey(e.target.value)}
                                    className="bg-white border-stone-200 focus-visible:ring-stone-400 focus-visible:border-stone-400"
                                />
                                <Label htmlFor="sidebar-doubao-model" className="text-stone-600 text-xs mt-2 block">Doubao Model ID</Label>
                                <Input
                                    id="sidebar-doubao-model"
                                    type="text"
                                    placeholder={serverStatus.doubaoModelConfigured ? "留空则使用服务端配置" : "ep-..."}
                                    value={doubaoModel}
                                    onChange={(e) => setDoubaoModel(e.target.value)}
                                    className="bg-white border-stone-200 focus-visible:ring-stone-400 focus-visible:border-stone-400 text-xs"
                                />
                                <p className="text-xs text-stone-400">
                                    服务端环境变量：DOUBAO_API_KEY / DOUBAO_MODEL
                                </p>
                            </div>

                            <div className="pt-4 border-t border-dashed border-stone-200">
                                <p className="text-xs text-center text-stone-400">
                                    Qwen-Plus & Doubao · Server Proxy
                                </p>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* 主要内容区域 - 聊天流 */}
            <div
                className="flex-1 overflow-y-auto p-4 pb-32 custom-scrollbar bg-[#FAFAF9]"
                onScroll={(e) => {
                    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
                    // If user scrolls up (not at bottom), disable auto-scroll
                    // If user scrolls to bottom, re-enable auto-scroll
                    const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
                    setAutoScrollEnabled(isAtBottom);
                }}
            >
                <div className={`mx-auto space-y-8 ${compareMode ? 'max-w-[1600px] w-full px-4' : 'max-w-3xl'}`}>
                    {/* 初始状态 - 仅在未搜索时显示 */}
                    {!hasSearched && (
                        <div className="text-center py-32 space-y-8">
                             <div className="relative group w-24 h-24 mx-auto mb-8 animate-in zoom-in-50 fade-in duration-1000 ease-out">
                                <div className="absolute inset-0 bg-stone-100 rounded-full blur-xl opacity-0 group-hover:opacity-50 transition-opacity duration-1000 animate-pulse"></div>
                                <div className="relative w-full h-full bg-white rounded-full flex items-center justify-center border border-stone-100 shadow-[0_4px_20px_rgba(0,0,0,0.03)] animate-float">
                                    <BookOpen className="w-10 h-10 text-stone-700 opacity-80 animate-breathe" />
                                </div>
                            </div>

                            <div className="space-y-4">
                                <h2 className="text-3xl font-serif font-bold text-stone-800 tracking-wider animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-200 fill-mode-backwards">
                                    格物致知 · 探寻历史
                                </h2>
                                <div className="flex items-center justify-center gap-2 text-stone-400 text-sm animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-300 fill-mode-backwards">
                                    <span className="w-8 h-[1px] bg-stone-300"></span>
                                    <span className="font-serif tracking-widest uppercase text-xs">Investigate Things to Extend Knowledge</span>
                                    <span className="w-8 h-[1px] bg-stone-300"></span>
                                </div>
                                <p className="text-stone-500 text-sm max-w-md mx-auto leading-relaxed pt-2 font-light animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-500 fill-mode-backwards">
                                    输入文物信息，获取专业的学术综述与考证
                                </p>
                            </div>
                        </div>
                    )}

                    <div className={compareMode ? "grid grid-cols-2 gap-6 items-start" : ""}>
                        {/* Column 1: Qwen */}
                        {(compareMode || singleModel === 'qwen') && (
                        <div className="flex flex-col gap-6 min-w-0">
                             {compareMode && hasSearched && (
                                <div className="flex items-center gap-2 pb-2 border-b border-stone-200">
                                    <Badge variant="outline" className="bg-[#D4AF37]/10 text-[#D4AF37] border-[#D4AF37]/20">
                                        Qwen-Plus
                                    </Badge>
                                </div>
                            )}

                            {/* Qwen Thought Process */}
                            {(thought || loading) && (
                                <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                                     <div className="bg-white rounded-lg overflow-hidden border border-stone-200 shadow-sm transition-all duration-300 group">
                                        <div
                                            className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-stone-50 transition-colors select-none"
                                            onClick={() => setIsThoughtOpen(!isThoughtOpen)}
                                        >
                                            <div className="flex items-center gap-2">
                                                {!result && loading ? (
                                                    <>
                                                        <Loader2 className="w-3.5 h-3.5 text-stone-400 animate-spin" />
                                                        <span className="text-xs text-stone-400 font-medium tracking-wider uppercase">Searching & Reasoning...</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <BrainCircuit className="w-3.5 h-3.5 text-stone-400" />
                                                        <span className="text-xs text-stone-500 font-medium tracking-wide">考证思路 · Qwen</span>
                                                    </>
                                                )}
                                            </div>
                                            <ChevronDown className={`w-3.5 h-3.5 text-stone-300 group-hover:text-stone-500 transition-transform duration-300 ${isThoughtOpen ? 'rotate-180' : ''}`} />
                                        </div>

                                        <div
                                            className={`grid transition-[grid-template-rows] duration-500 ease-in-out ${
                                                isThoughtOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                                            }`}
                                        >
                                            <div className="overflow-hidden">
                                                <div className="px-5 pb-5 pt-1">
                                                    <div className="text-sm text-stone-600 leading-relaxed whitespace-pre-wrap pl-4 border-l-2 border-stone-200 font-serif bg-stone-50/50 p-4 rounded-r-md shadow-inner">
                                                        {thought}
                                                        {!result && loading && (
                                                            <span className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-stone-400 animate-pulse rounded-sm"></span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Qwen Result */}
                            {result && (() => {
                                const { content, titles } = extractContentAndTitles(result);
                                return (
                                    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-4">
                                        <article className="bg-white p-10 md:p-12 rounded-xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] border border-stone-100">
                                            <Suspense fallback={<div className="text-sm text-stone-400">渲染内容中...</div>}>
                                                <LazyMarkdownRenderer
                                                    content={content}
                                                    components={components}
                                                />
                                            </Suspense>

                                            <div className="mt-16 pt-8 border-t border-stone-100 flex items-center justify-center gap-3 text-stone-300">
                                                <div className="w-1.5 h-1.5 rounded-full bg-stone-200" />
                                                <span className="text-[10px] tracking-[0.2em] font-serif uppercase text-stone-400">Gewu · Artifact Intelligence</span>
                                                <div className="w-1.5 h-1.5 rounded-full bg-stone-200" />
                                            </div>
                                        </article>

                                        {/* Titles Card */}
                                        {titles.length > 0 && (
                                            <div className="bg-white p-6 rounded-xl shadow-sm border border-stone-100">
                                                <h3 className="text-xs font-bold text-stone-400 uppercase tracking-widest mb-4 flex items-center gap-2 font-serif">
                                                    <Sparkles className="w-3.5 h-3.5" />
                                                    推荐标题
                                                </h3>
                                                <div className="grid grid-cols-1 gap-3">
                                                    {titles.map((title, idx) => (
                                                        <div key={idx} className="flex items-center justify-between p-3.5 bg-stone-50/50 rounded-lg border border-stone-100 group hover:border-stone-300 hover:bg-white transition-all duration-300">
                                                            <span className="font-serif text-stone-700 font-medium tracking-wide">{title}</span>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                onClick={() => handleCopy(title)}
                                                                className="h-8 w-8 text-stone-300 hover:text-stone-600 hover:bg-stone-100 rounded-md"
                                                                title="复制标题"
                                                            >
                                                                <Copy className="w-3.5 h-3.5" />
                                                            </Button>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* 操作按钮组 */}
                                        {!loading && (
                                            <div className="flex items-center justify-end gap-2 mt-4">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => handleCopy(content)}
                                                    className="text-stone-600 hover:text-stone-900 border-stone-200"
                                                >
                                                    {copySuccess ? <Check className="w-4 h-4 mr-1" /> : <Copy className="w-4 h-4 mr-1" />}
                                                    复制正文
                                                </Button>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => handleSearch('qwen')}
                                                    className="text-stone-600 hover:text-stone-900 border-stone-200"
                                                >
                                                    <RotateCcw className="w-4 h-4 mr-1" />
                                                    重试
                                                </Button>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => handleShare(content)}
                                                    disabled={isExporting}
                                                    className="text-stone-600 hover:text-stone-900 border-stone-200"
                                                >
                                                    {isExporting ? (
                                                        <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                                                    ) : (
                                                        <Share2 className="w-4 h-4 mr-1" />
                                                    )}
                                                    分享
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}
                        </div>
                        )}

                        {/* Column 2: Doubao */}
                        {(compareMode || singleModel === 'doubao') && (
                            <div className="flex flex-col gap-6 min-w-0">
                                {(compareMode || singleModel === 'doubao') && hasSearched && (
                                <div className="flex items-center gap-2 pb-2 border-b border-[#9d2933]/20">
                                    <Badge variant="outline" className="bg-[#9d2933]/5 text-[#9d2933] border-[#9d2933]/20 font-serif tracking-wide">
                                        Doubao (豆包)
                                    </Badge>
                                </div>
                                )}

                                {/* Doubao Thought Process */}
                                {(doubaoThought || loading) && (
                                    <div className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                                         <div className="bg-white rounded-lg overflow-hidden border border-[#9d2933]/20 shadow-sm transition-all duration-300 group">
                                            <div
                                                className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-[#9d2933]/5 transition-colors select-none"
                                                onClick={() => setIsDoubaoThoughtOpen(!isDoubaoThoughtOpen)}
                                            >
                                                <div className="flex items-center gap-2">
                                                    {!doubaoResult && loading ? (
                                                        <>
                                                            <Loader2 className="w-3.5 h-3.5 text-[#9d2933]/60 animate-spin" />
                                                            <span className="text-xs text-[#9d2933]/60 font-medium tracking-wider uppercase">Reasoning...</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <BrainCircuit className="w-3.5 h-3.5 text-[#9d2933]/40" />
                                                            <span className="text-xs text-[#9d2933]/80 font-medium tracking-wide">考证思路 · Doubao</span>
                                                        </>
                                                    )}
                                                </div>
                                                <ChevronDown className={`w-3.5 h-3.5 text-[#9d2933]/30 group-hover:text-[#9d2933]/60 transition-transform duration-300 ${isDoubaoThoughtOpen ? 'rotate-180' : ''}`} />
                                            </div>

                                            <div
                                                className={`grid transition-[grid-template-rows] duration-500 ease-in-out ${
                                                    isDoubaoThoughtOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                                                }`}
                                            >
                                                <div className="overflow-hidden">
                                                    <div className="px-5 pb-5 pt-1">
                                                        <div className="text-sm text-stone-600 leading-relaxed whitespace-pre-wrap pl-4 border-l-2 border-[#9d2933]/20 font-serif bg-[#9d2933]/5 p-4 rounded-r-md shadow-inner">
                                                            {doubaoThought}
                                                            {!doubaoResult && loading && (
                                                                <span className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-[#9d2933]/40 animate-pulse rounded-sm"></span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Doubao Result */}
                                {doubaoResult && (() => {
                                    const { content, titles } = extractContentAndTitles(doubaoResult);
                                    return (
                                        <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-4">
                                        <article className="bg-white p-10 md:p-12 rounded-xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] border border-stone-100">
                                            <Suspense fallback={<div className="text-sm text-stone-400">渲染内容中...</div>}>
                                                <LazyMarkdownRenderer
                                                    content={content}
                                                    components={components}
                                                />
                                            </Suspense>

                                            <div className="mt-16 pt-8 border-t border-stone-100 flex items-center justify-center gap-3 text-stone-300">
                                                <div className="w-1.5 h-1.5 rounded-full bg-stone-200" />
                                                <span className="text-[10px] tracking-[0.2em] font-serif uppercase text-stone-400">Gewu · Artifact Intelligence</span>
                                                <div className="w-1.5 h-1.5 rounded-full bg-stone-200" />
                                            </div>
                                        </article>

                                        {/* Titles Card */}
                                        {titles.length > 0 && (
                                            <div className="bg-white p-6 rounded-xl shadow-sm border border-stone-100">
                                                <h3 className="text-xs font-bold text-stone-400 uppercase tracking-widest mb-4 flex items-center gap-2 font-serif">
                                                    <Sparkles className="w-3.5 h-3.5" />
                                                    推荐标题
                                                </h3>
                                                <div className="grid grid-cols-1 gap-3">
                                                    {titles.map((title, idx) => (
                                                        <div key={idx} className="flex items-center justify-between p-3.5 bg-stone-50/50 rounded-lg border border-stone-100 group hover:border-stone-300 hover:bg-white transition-all duration-300">
                                                            <span className="font-serif text-stone-700 font-medium tracking-wide">{title}</span>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                onClick={() => handleCopy(title)}
                                                                className="h-8 w-8 text-stone-300 hover:text-stone-600 hover:bg-stone-100 rounded-md"
                                                                title="复制标题"
                                                            >
                                                                <Copy className="w-3.5 h-3.5" />
                                                            </Button>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                            {/* 操作按钮组 (Doubao) */}
                                            {!loading && (
                                                <div className="flex items-center justify-end gap-2 mt-4">
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => handleCopy(content)}
                                                        className="text-stone-600 hover:text-stone-900 border-stone-200"
                                                    >
                                                        {copySuccess ? <Check className="w-4 h-4 mr-1" /> : <Copy className="w-4 h-4 mr-1" />}
                                                        复制正文
                                                    </Button>
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => handleSearch('doubao')}
                                                        className="text-stone-600 hover:text-stone-900 border-stone-200"
                                                    >
                                                        <RotateCcw className="w-4 h-4 mr-1" />
                                                        重试
                                                    </Button>
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => handleShare(content)}
                                                        disabled={isExporting}
                                                        className="text-stone-600 hover:text-stone-900 border-stone-200"
                                                    >
                                                        {isExporting ? (
                                                            <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                                                        ) : (
                                                            <Share2 className="w-4 h-4 mr-1" />
                                                        )}
                                                        分享
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}
                            </div>
                        )}
                    </div>

                    {/* 滚动锚点 */}
                    <div ref={scrollRef} className="h-4" />
                </div>
            </div>

            {/* 隐藏的导出容器 - 花笺样式 */}
            <div className="absolute top-0 left-[-9999px]">
                <div
                    ref={exportRef}
                    className="export-container w-[1200px] bg-[#Fdfbf5] p-20 text-stone-800 font-serif relative overflow-hidden"
                    style={{
                        backgroundImage: 'radial-gradient(#e6e2d8 1px, transparent 1px)',
                        backgroundSize: '20px 20px'
                    }}
                >
                    {/* 装饰边框 */}
                    <div className="absolute inset-6 border-4 border-double border-[#8b4513]/30 pointer-events-none" />
                    <div className="absolute inset-8 border border-[#8b4513]/10 pointer-events-none" />

                    {/* 头部装饰 */}
                    <div className="flex flex-col items-center justify-center mb-12 border-b-2 border-[#8b4513]/20 pb-8 mx-10">
                        <div className="w-16 h-16 border-2 border-[#8b4513] rounded-full flex items-center justify-center mb-5">
                            <span className="font-serif font-bold text-[#8b4513] text-2xl">格</span>
                        </div>
                        <h1 className="text-5xl font-bold text-[#5d4037] tracking-[0.3em] mb-2">格物</h1>
                        <p className="text-[#8b4513]/60 text-lg uppercase tracking-[0.4em]">Gewu · Artifact Intelligence</p>
                    </div>

                    {/* 正文内容 - 仅在触发导出时渲染，避免流式输出期间双倍渲染 Markdown */}
                    <div className="prose prose-stone max-w-none">
                        {exportContent ? (
                            <Suspense fallback={<div className="text-sm text-stone-400">渲染内容中...</div>}>
                                <LazyMarkdownRenderer
                                    content={exportContent}
                                    components={exportComponents}
                                    highlight={false}
                                    renderToken={exportRenderToken}
                                    onRenderComplete={handleExportRenderComplete}
                                />
                            </Suspense>
                        ) : null}
                    </div>

                    {/* 底部落款 */}
                    <div className="mt-20 pt-10 border-t border-[#8b4513]/20 flex justify-between items-center mx-10">
                        <div className="flex flex-col gap-2">
                             <span className="text-[#8b4513]/40 text-sm tracking-wider font-medium">GENERATED BY GEWU AI</span>
                             <span className="text-[#8b4513]/40 text-sm font-mono">{new Date().toLocaleDateString()}</span>
                        </div>
                        {/* 隶书印章 (Lishu Seal) - Solid Red Block */}
                        <div className="w-24 h-24 bg-[#b91c1c] rounded-md shadow-sm flex items-center justify-center opacity-90">
                             <div className="border border-white/20 w-[88px] h-[88px] rounded-[4px] p-2 grid grid-cols-2 grid-rows-2 gap-1">
                                {/* Traditional Layout: Right Col (格物), Left Col (致知) -> Visually: Row 1 (致 格), Row 2 (知 物) */}
                                <div className="flex items-center justify-center text-white text-3xl font-bold leading-none" style={{ fontFamily: '"LiSu", "STLiti", "KaiTi", serif' }}>致</div>
                                <div className="flex items-center justify-center text-white text-3xl font-bold leading-none" style={{ fontFamily: '"LiSu", "STLiti", "KaiTi", serif' }}>格</div>
                                <div className="flex items-center justify-center text-white text-3xl font-bold leading-none" style={{ fontFamily: '"LiSu", "STLiti", "KaiTi", serif' }}>知</div>
                                <div className="flex items-center justify-center text-white text-3xl font-bold leading-none" style={{ fontFamily: '"LiSu", "STLiti", "KaiTi", serif' }}>物</div>
                             </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* 底部输入框区域 */}
            <div className="flex-none bg-[#FAFAF9] pb-8 pt-4 border-t border-stone-100">
                <div className={`mx-auto px-6 space-y-3 transition-all duration-300 ${compareMode ? 'max-w-[1600px]' : 'max-w-3xl'}`}>
                    <div className="flex items-center justify-end gap-3">
                         {!compareMode && (
                             <div className="flex items-center bg-stone-100/50 rounded-md p-0.5 border border-stone-200">
                                 <Button
                                     variant="ghost"
                                     size="sm"
                                     onClick={() => setSingleModel('qwen')}
                                     className={`h-7 text-xs px-3 rounded-sm transition-all font-serif ${singleModel === 'qwen' ? 'bg-white shadow-sm text-stone-800 font-bold border border-stone-100' : 'text-stone-400 hover:text-stone-600'}`}
                                 >
                                     通义 Qwen
                                 </Button>
                                 <Button
                                     variant="ghost"
                                     size="sm"
                                     onClick={() => setSingleModel('doubao')}
                                     className={`h-7 text-xs px-3 rounded-sm transition-all font-serif ${singleModel === 'doubao' ? 'bg-white shadow-sm text-[#9d2933] font-bold border border-[#9d2933]/10' : 'text-stone-400 hover:text-stone-600'}`}
                                 >
                                     豆包 Doubao
                                 </Button>
                             </div>
                         )}

                         <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setCompareMode(!compareMode)}
                            className={`text-xs gap-1.5 h-7 rounded-sm font-serif tracking-wide ${compareMode ? 'bg-stone-200 text-stone-800 font-medium' : 'text-stone-400 hover:text-stone-600 hover:bg-stone-100'}`}
                            title="开启对比模式"
                        >
                            {compareMode ? <Columns className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                            {compareMode ? "对比视图" : "单视图"}
                        </Button>
                    </div>

                    <div className="relative bg-white rounded-xl border border-stone-200 focus-within:ring-1 focus-within:ring-stone-400 focus-within:border-stone-400 transition-all shadow-[0_2px_8px_rgba(0,0,0,0.02)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.04)] hover:border-stone-300">
                        <Textarea
                            id="rawInput"
                            placeholder="描述文物特征、铭文或历史背景..."
                            className="min-h-[60px] max-h-[200px] border-0 bg-transparent resize-none focus-visible:ring-0 p-5 pr-16 shadow-none custom-scrollbar text-base text-stone-700 placeholder:text-stone-300 font-serif leading-relaxed"
                            value={rawInput}
                            onChange={(e) => setRawInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey && !loading) {
                                    e.preventDefault();
                                    void handleSearch();
                                }
                            }}
                        />
                        <Button
                            onClick={() => void handleSearch()}
                            disabled={loading || !rawInput.trim()}
                            size="icon"
                            className="absolute right-3 bottom-3 h-10 w-10 rounded-lg bg-stone-800 hover:bg-stone-700 text-[#FAFAF9] shadow-sm transition-all disabled:opacity-30 disabled:bg-stone-200 flex items-center justify-center group"
                        >
                            {loading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <ArrowUp className="h-5 w-5 group-hover:-translate-y-0.5 transition-transform" />
                            )}
                        </Button>
                    </div>
                </div>
            </div>

             {/* Preview Dialog */}
             <Dialog open={showPreview} onOpenChange={setShowPreview}>
                <DialogContent className="max-w-4xl w-[90vw] h-[90vh] flex flex-col p-0 gap-0 bg-[#FAFAF9] border-stone-200">
                    <DialogHeader className="p-4 border-b border-stone-100 bg-white flex-none">
                        <DialogTitle className="font-serif text-stone-800 flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                            花笺预览
                        </DialogTitle>
                    </DialogHeader>

                    <div className="flex-1 overflow-auto p-8 bg-stone-100 flex items-center justify-center custom-scrollbar">
                        {previewUrl && (
                            <div className="shadow-2xl border-4 border-white">
                                <img
                                    src={previewUrl}
                                    alt="Generated Artifact Card"
                                    className="max-w-full h-auto object-contain"
                                    style={{ maxHeight: 'calc(90vh - 150px)' }}
                                />
                            </div>
                        )}
                    </div>

                    <DialogFooter className="p-4 border-t border-stone-100 bg-white flex-none flex-row justify-end gap-2">
                        <Button variant="outline" onClick={() => setShowPreview(false)} className="border-stone-200 text-stone-600">
                            关闭
                        </Button>
                        <Button onClick={handleDownloadImage} className="bg-[#8b4513] hover:bg-[#5d4037] text-white gap-2">
                            <Download className="w-4 h-4" />
                            下载保存
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default ArtifactAI;
