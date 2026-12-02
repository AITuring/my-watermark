import {
    formatEventDateRange,
    formatFullDate,
    getExhibitionTiming,
    groupChecklistByCityAndMuseum,
} from "./model";
import type { ExhibitionItem } from "./types";

interface ShareCardOptions {
    events: ExhibitionItem[];
    todayIso: string;
    mode: "wishlist" | "visited";
    isDark: boolean;
}

function wrapText(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxLines = 2,
): string[] {
    const chars = Array.from(text);
    const lines: string[] = [];
    let current = "";
    for (const ch of chars) {
        const next = current + ch;
        if (ctx.measureText(next).width > maxWidth && current) {
            lines.push(current);
            current = ch;
            if (lines.length === maxLines - 1) break;
        } else {
            current = next;
        }
    }
    if (current) {
        if (lines.length === maxLines - 1 && chars.length > (lines.join("").length + current.length)) {
            let trimmed = current;
            while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
                trimmed = trimmed.slice(0, -1);
            }
            lines.push(`${trimmed}…`);
        } else {
            lines.push(current);
        }
    }
    return lines;
}

export async function renderChecklistShareBlob({
    events,
    todayIso,
    mode,
    isDark,
}: ShareCardOptions): Promise<Blob | null> {
    if (!events.length) return null;
    await document.fonts?.ready;

    const groups = groupChecklistByCityAndMuseum(events, todayIso);
    const width = 920;
    const padX = 64;
    const contentW = width - padX * 2;
    const scale = 2;

    const serif = '"Songti SC", "Noto Serif CJK SC", "STSong", Georgia, serif';
    const sans = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

    const palette = isDark
        ? {
              bg: "#1b1a17",
              surface: "#24221e",
              ink: "#efe9de",
              muted: "#a69d8e",
              line: "#38342d",
              accent: "#8cc0be",
              urgent: "#e47b6c",
              urgentBg: "#3b2320",
          }
        : {
              bg: "#f6f4ef",
              surface: "#fcfbf8",
              ink: "#1e1d1a",
              muted: "#656056",
              line: "#ddd6c8",
              accent: "#234a4d",
              urgent: "#b5382a",
              urgentBg: "#f8e7e4",
          };

    // First pass: measure height cleanly
    const measureCanvas = document.createElement("canvas");
    const mCtx = measureCanvas.getContext("2d");
    if (!mCtx) return null;

    let y = 210; // Header area
    const museumCount = groups.reduce((acc, g) => acc + g.museums.length, 0);

    type DrawBlock =
        | { kind: "city"; y: number; label: string; count: number }
        | { kind: "museum"; y: number; museum: string; meta: string }
        | { kind: "event"; y: number; titleLines: string[]; sub: string; badge: string; urgent: boolean; height: number };

    const blocks: DrawBlock[] = [];
    for (const cityGroup of groups) {
        const cityEventCount = cityGroup.museums.reduce((s, m) => s + m.events.length, 0);
        const cityLabel = cityGroup.area ? `${cityGroup.city} · ${cityGroup.area}` : cityGroup.city;
        blocks.push({ kind: "city", y, label: cityLabel, count: cityEventCount });
        y += 46;

        for (const museum of cityGroup.museums) {
            const meta = [museum.closed_note, museum.address].filter(Boolean).join(" · ");
            blocks.push({ kind: "museum", y, museum: museum.museum, meta });
            y += meta ? 46 : 30;

            for (const event of museum.events) {
                const timing = getExhibitionTiming(event, todayIso);
                mCtx.font = `600 20px ${serif}`;
                const titleLines = wrapText(mCtx, event.title, contentW - 150, 2);
                const sub = [
                    formatEventDateRange(event),
                    event.hall,
                    event.fee_label,
                ]
                    .filter(Boolean)
                    .join(" · ");
                const badge = mode === "visited" ? "已看" : timing.badgeLabel;
                const height = titleLines.length * 28 + 34;
                blocks.push({
                    kind: "event",
                    y,
                    titleLines,
                    sub,
                    badge,
                    urgent: mode === "wishlist" && timing.isClosingSoon,
                    height,
                });
                y += height + 10;
            }
            y += 14;
        }
        y += 18;
    }

    const totalHeight = Math.max(460, y + 76);

    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = totalHeight * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.scale(scale, scale);

    // Background
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, totalHeight);

    // Subtle gallery frame
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(24, 24, width - 48, totalHeight - 48);

    // Top rule + Eyebrow
    ctx.fillStyle = palette.accent;
    ctx.font = `500 12px ${sans}`;
    ctx.fillText("EXHIBITION RADAR · 临展雷达", padX, 74);

    // Date on right
    ctx.fillStyle = palette.muted;
    ctx.font = `400 13px ${sans}`;
    const dateText = formatFullDate(todayIso);
    const dateW = ctx.measureText(dateText).width;
    ctx.fillText(dateText, width - padX - dateW, 74);

    // Main title
    ctx.fillStyle = palette.ink;
    ctx.font = `600 38px ${serif}`;
    const heading = mode === "wishlist" ? "我的看展清单" : "我的看展足迹";
    ctx.fillText(heading, padX, 128);

    // Seal badge beside heading
    const headingW = ctx.measureText(heading).width;
    ctx.strokeStyle = mode === "wishlist" ? palette.urgent : palette.accent;
    ctx.lineWidth = 1.25;
    ctx.strokeRect(padX + headingW + 18, 96, 26, 36);
    ctx.fillStyle = mode === "wishlist" ? palette.urgent : palette.accent;
    ctx.font = `500 11px ${serif}`;
    const sealText = mode === "wishlist" ? "待访" : "已览";
    ctx.fillText(sealText[0], padX + headingW + 25.5, 111);
    ctx.fillText(sealText[1], padX + headingW + 25.5, 126);

    // Subtitle stats
    ctx.fillStyle = palette.muted;
    ctx.font = `400 15px ${sans}`;
    ctx.fillText(`${events.length} 场展览 · ${museumCount} 座场馆 · ${groups.length} 座城市`, padX, 162);

    // Heavy editorial double-rule divider
    ctx.fillStyle = palette.ink;
    ctx.fillRect(padX, 182, contentW, 2);
    ctx.fillStyle = palette.line;
    ctx.fillRect(padX, 187, contentW, 1);

    // Draw blocks
    for (const block of blocks) {
        if (block.kind === "city") {
            ctx.fillStyle = palette.accent;
            ctx.font = `600 16px ${sans}`;
            ctx.fillText(block.label, padX, block.y + 18);

            const countStr = `${block.count} 场`;
            ctx.fillStyle = palette.muted;
            ctx.font = `400 13px ${sans}`;
            const cw = ctx.measureText(countStr).width;
            ctx.fillText(countStr, width - padX - cw, block.y + 18);

            ctx.fillStyle = palette.line;
            ctx.fillRect(padX, block.y + 28, contentW, 1);
        } else if (block.kind === "museum") {
            ctx.fillStyle = palette.ink;
            ctx.font = `600 15px ${sans}`;
            ctx.fillText(block.museum, padX, block.y + 14);
            if (block.meta) {
                ctx.fillStyle = palette.muted;
                ctx.font = `400 12px ${sans}`;
                const metaLine = wrapText(ctx, block.meta, contentW, 1)[0] || "";
                ctx.fillText(metaLine, padX, block.y + 33);
            }
        } else {
            // Placard row
            ctx.fillStyle = palette.surface;
            ctx.fillRect(padX, block.y, contentW, block.height);
            ctx.strokeStyle = palette.line;
            ctx.lineWidth = 1;
            ctx.strokeRect(padX, block.y, contentW, block.height);

            // Title lines
            ctx.fillStyle = palette.ink;
            ctx.font = `600 19px ${serif}`;
            block.titleLines.forEach((line, idx) => {
                ctx.fillText(line, padX + 18, block.y + 28 + idx * 27);
            });

            // Subtitle line
            ctx.fillStyle = palette.muted;
            ctx.font = `400 13px ${sans}`;
            const subY = block.y + 24 + block.titleLines.length * 27;
            ctx.fillText(wrapText(ctx, block.sub, contentW - 160, 1)[0] || "", padX + 18, subY);

            // Right status pill
            ctx.font = `500 12px ${sans}`;
            const bw = ctx.measureText(block.badge).width + 20;
            const bx = padX + contentW - bw - 16;
            const by = block.y + 14;
            ctx.fillStyle = block.urgent ? palette.urgentBg : palette.bg;
            ctx.fillRect(bx, by, bw, 24);
            ctx.strokeStyle = block.urgent ? palette.urgent : palette.line;
            ctx.strokeRect(bx, by, bw, 24);
            ctx.fillStyle = block.urgent ? palette.urgent : palette.muted;
            ctx.fillText(block.badge, bx + 10, by + 16);
        }
    }

    // Footer
    ctx.fillStyle = palette.line;
    ctx.fillRect(padX, totalHeight - 60, contentW, 1);
    ctx.fillStyle = palette.muted;
    ctx.font = `400 12px ${sans}`;
    ctx.fillText("开闭馆与预约信息请以各展馆官方公告为准", padX, totalHeight - 36);
    const brandRight = "临展雷达 · Museum Events";
    const brw = ctx.measureText(brandRight).width;
    ctx.fillText(brandRight, width - padX - brw, totalHeight - 36);

    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png", 0.96));
}
