import React from "react";

export const HighlightText: React.FC<{
    text: string;
    highlight: string;
    contextLength?: number;
}> = ({ text, highlight, contextLength }) => {
    if (!text) return null;
    if (!highlight || !highlight.trim()) {
        if (contextLength && text.length > contextLength * 2) {
            return <span>{text.slice(0, contextLength * 2)}...</span>;
        }
        return <>{text}</>;
    }

    try {
        const escapedHighlight = highlight.replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&"
        );
        const searchRegex = new RegExp(escapedHighlight, "i");
        let displayText = text;

        if (contextLength) {
            const match = searchRegex.exec(text);
            if (match) {
                const start = Math.max(0, match.index - contextLength);
                const end = Math.min(
                    text.length,
                    match.index + match[0].length + contextLength
                );
                displayText =
                    (start > 0 ? "..." : "") +
                    text.slice(start, end) +
                    (end < text.length ? "..." : "");
            } else if (text.length > contextLength * 2) {
                displayText = text.slice(0, contextLength * 2) + "...";
            }
        }

        const splitRegex = new RegExp(`(${escapedHighlight})`, "gi");
        const normalizedHighlight = highlight.toLowerCase();
        const parts = displayText.split(splitRegex);
        return (
            <span>
                {parts.map((part, index) =>
                    part.toLowerCase() === normalizedHighlight ? (
                        <mark
                            key={index}
                            className="rounded-[2px] px-0.5 bg-amber-200/80 text-stone-900 dark:bg-amber-500/35 dark:text-amber-100"
                        >
                            {part}
                        </mark>
                    ) : (
                        <span key={index}>{part}</span>
                    )
                )}
            </span>
        );
    } catch {
        return <>{text}</>;
    }
};
