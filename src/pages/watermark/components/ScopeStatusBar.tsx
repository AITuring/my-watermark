import { useState } from "react";
import { Check, Layers } from "lucide-react";

export interface WatermarkSyncOptions {
    rotate: boolean;
    mode: boolean;
    style: boolean;
    position: boolean;
    transparent: boolean;
}

const DEFAULT_SYNC_OPTIONS: WatermarkSyncOptions = {
    rotate: true,
    mode: true,
    style: true,
    position: true,
    transparent: true,
};

interface ScopeStatusBarProps {
    totalCount: number;
    selectedCount: number;
    currentFilename?: string;
    onSelectAll: () => void;
    onSelectOnlyCurrent: () => void;
    onSyncCurrentToSelected?: (options: WatermarkSyncOptions) => void | Promise<void>;
    compact?: boolean;
}

export default function ScopeStatusBar({
    totalCount,
    selectedCount,
    currentFilename,
    onSelectAll,
    onSelectOnlyCurrent,
    onSyncCurrentToSelected,
    compact = false,
}: ScopeStatusBarProps) {
    const [syncOptions, setSyncOptions] = useState<WatermarkSyncOptions>(DEFAULT_SYNC_OPTIONS);
    const [syncing, setSyncing] = useState(false);

    if (totalCount <= 1) return null;

    const isAll = selectedCount >= totalCount;
    const isPartial = selectedCount > 1 && !isAll;
    const isSingle = selectedCount <= 1;
    const state = isAll ? "all" : isPartial ? "partial" : "single";

    const statusText = isAll
        ? `全部 ${totalCount} 张 · 修改全局同步`
        : isPartial
            ? `已选 ${selectedCount} / ${totalCount} 张 · 修改同步生效`
            : compact
                ? `仅当前 1 张 · 点列表勾选多张`
                : `仅当前 1 张 · 勾选左侧缩略图可批量调整多张`;

    const toggleOption = (key: keyof WatermarkSyncOptions) =>
        setSyncOptions((prev) => ({ ...prev, [key]: !prev[key] }));

    const anySelectedOption = Object.values(syncOptions).some(Boolean);

    const handleApplySync = async () => {
        if (!onSyncCurrentToSelected || !anySelectedOption || syncing) return;
        setSyncing(true);
        try {
            await onSyncCurrentToSelected(syncOptions);
        } finally {
            setSyncing(false);
        }
    };

    return (
        <div className={`wm-scope-bar ${compact ? "is-compact" : ""}`} data-scope-state={state} role="region" aria-label="当前编辑作用范围">
            <div className="wm-scope-bar-main">
                <div className="wm-scope-bar-status">
                    <span className="wm-scope-dot" aria-hidden="true" />
                    <Layers size={13} className="wm-scope-icon" aria-hidden="true" />
                    <span className="wm-scope-text">{statusText}</span>
                </div>

                {!isSingle && onSyncCurrentToSelected && (
                    <div className="wm-scope-sync-inline" role="group" aria-label="同步当前图设置到已选图片">
                        <span className="wm-scope-sync-label" title={currentFilename ? `从「${currentFilename}」同步到已选 ${selectedCount} 张` : undefined}>
                            同步当前：
                        </span>
                        <div className="wm-scope-sync-checks">
                            {([
                                ["rotate", "旋转"],
                                ["mode", "类型"],
                                ["style", "排版外观"],
                                ["position", "位置"],
                                ["transparent", "透明水印"],
                            ] as const).map(([key, label]) => (
                                <label key={key} className="wm-scope-sync-check">
                                    <input
                                        type="checkbox"
                                        checked={syncOptions[key]}
                                        onChange={() => toggleOption(key)}
                                    />
                                    <span>{label}</span>
                                </label>
                            ))}
                        </div>
                        <button
                            type="button"
                            className="wm-scope-btn wm-scope-btn-primary"
                            disabled={!anySelectedOption || syncing}
                            onClick={() => void handleApplySync()}
                        >
                            <Check size={12} />
                            <span>{syncing ? "同步中…" : "应用"}</span>
                        </button>
                    </div>
                )}

                <div className="wm-scope-bar-actions">
                    {!isAll && (
                        <button type="button" className="wm-scope-btn" onClick={onSelectAll}>
                            全选 {totalCount} 张
                        </button>
                    )}
                    {!isSingle && (
                        <button type="button" className="wm-scope-btn wm-scope-btn-muted" onClick={onSelectOnlyCurrent}>
                            仅当前
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
