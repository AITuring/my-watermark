import type { ImageRotation } from "@/types";

export function normalizeImageRotation(angle: number): ImageRotation {
    const snapped = Math.round(angle / 90) * 90;
    const normalized = ((snapped % 360) + 360) % 360;
    if (normalized === 90 || normalized === 180 || normalized === 270) {
        return normalized;
    }
    return 0;
}

export function getRotatedDimensions(
    width: number,
    height: number,
    rotation: ImageRotation = 0
): { width: number; height: number } {
    if (rotation === 90 || rotation === 270) {
        return { width: height, height: width };
    }
    return { width, height };
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = "Anonymous";
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("预览图加载失败"));
        image.src = src;
    });
}

export async function rotatePreviewUrl(
    sourceUrl: string,
    rotation: ImageRotation
): Promise<string> {
    if (rotation === 0) {
        return sourceUrl;
    }

    const image = await loadHtmlImage(sourceUrl);
    const rawWidth = image.naturalWidth || image.width;
    const rawHeight = image.naturalHeight || image.height;
    const { width, height } = getRotatedDimensions(rawWidth, rawHeight, rotation);

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        throw new Error("无法创建旋转预览画布");
    }

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(image, -rawWidth / 2, -rawHeight / 2, rawWidth, rawHeight);

    try {
        const blob = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob(
                (value) => (value ? resolve(value) : reject(new Error("旋转预览生成失败"))),
                "image/jpeg",
                0.92
            );
        });
        return URL.createObjectURL(blob);
    } finally {
        canvas.width = 0;
        canvas.height = 0;
    }
}
