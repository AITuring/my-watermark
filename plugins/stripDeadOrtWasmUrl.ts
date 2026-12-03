import type { Plugin } from "vite";

const ORT_WASM_NEW_URL =
    /new\s+URL\(\s*["']ort-wasm-simd-threaded\.wasm["']\s*,\s*import\.meta\.url\s*\)/g;

/**
 * onnxruntime-web's bundled entry contains fallback `new URL("ort-wasm-simd-threaded.wasm", import.meta.url)`
 * references. Vite's static asset URL scanner runs before dead-code elimination and
 * would otherwise emit an unused 12 MB WASM copy into dist/assets/, even though
 * src/pages/people-sort/onnx.worker.ts always downloads, SHA-256-verifies, caches,
 * and injects the WASM binary via `ort.env.wasm.wasmBinary`.
 */
export function stripDeadOrtWasmUrl(): Plugin {
    return {
        name: "strip-dead-ort-wasm-url",
        enforce: "pre",
        transform(code, id) {
            if (!id.replace(/\\/g, "/").includes("/onnxruntime-web/dist/ort.wasm.")) {
                return null;
            }
            if (!ORT_WASM_NEW_URL.test(code)) {
                return null;
            }
            ORT_WASM_NEW_URL.lastIndex = 0;
            return {
                code: code.replace(ORT_WASM_NEW_URL, '({href:"ort-wasm-simd-threaded.wasm"})'),
                map: null,
            };
        },
    };
}
