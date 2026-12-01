import type { OcrResult, OcrRuntimeParamsInput, NormalizedPipelineConfig } from '@paddleocr/paddleocr-js/dist/index';
const BASE = '/ocr/assets/v2';
// This small adapter uses the official 0.4.2 worker transport. Pin that version:
// importing the SDK on the UI thread would also initialize an unused OpenCV copy.
export class PaddleClient {
    private worker = new Worker(`${BASE}/paddle-worker.js`, { type: 'module' });
    private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
    private nextId = 0;
    private disposed = false;
    private initialized: Promise<unknown>;
    constructor() {
        this.worker.onmessage = ({ data }) => {
            if (data?.kind !== 'worker-transport-response') return;
            const job = this.pending.get(data.requestId);
            if (!job) return;
            clearTimeout(job.timer);this.pending.delete(data.requestId);
            if (data.status === 'success') job.resolve(data.payload);
            else job.reject(new Error(data.error?.message || 'OCR 识别失败。'));
        };
        this.worker.onerror = event => this.fail(new Error(event.message || 'OCR Worker 加载失败，请重新准备离线包。'));
        this.worker.onmessageerror = () => this.fail(new Error('OCR Worker 返回结果解析失败，请重试。'));
        const pipelineConfig: NormalizedPipelineConfig = {
            pipelineName: 'OCR', raw: {}, warnings: [], unsupportedFeatures: [],
            modelSelection: { textDetectionModelName: 'PP-OCRv5_mobile_det', textRecognitionModelName: 'PP-OCRv5_mobile_rec' },
            assets: { det: { url: `${BASE}/models/PP-OCRv5_mobile_det.tar` }, rec: { url: `${BASE}/models/PP-OCRv5_mobile_rec.tar` } },
            runtimeDefaults: {}, pipelineBatchSize: 1, textDetectionBatchSize: 1, textRecognitionBatchSize: 4,
        };
        this.initialized = this.request('init', { options: { pipelineConfig, ortOptions: { backend: 'wasm', wasmPaths: `${BASE}/ort/`, numThreads: 1, simd: true, disableWasmProxy: true } } });
        // Mark the rejection handled even if a decode cancellation happens before predict.
        void this.initialized.catch(() => {});
    }
    private request(type: string, payload: unknown, transfer: Transferable[] = []): Promise<unknown> {
        if (this.disposed) return Promise.reject(new Error('OCR 任务已结束。'));
        const requestId = this.nextId++;
        return new Promise((resolve,reject) => {
            const timer = setTimeout(() => this.fail(new Error('OCR 处理超时，请缩小图片后重试。')), 180_000);
            this.pending.set(requestId,{resolve,reject,timer});
            try { this.worker.postMessage({kind:'worker-transport-request',type,payload,requestId},transfer); }
            catch (error) { clearTimeout(timer);this.pending.delete(requestId);reject(error instanceof Error ? error : new Error('OCR 请求发送失败。')); }
        });
    }
    async predict(image: HTMLCanvasElement, params: OcrRuntimeParamsInput = {}): Promise<OcrResult> {
        await this.initialized;
        const bitmap = await createImageBitmap(image);
        try {
            const results = await this.request('predict',{sources:[{kind:'imageBitmap',imageBitmap:bitmap}],params},[bitmap]) as OcrResult[];
            return results[0];
        } finally { bitmap.close(); }
    }
    private fail(error: Error) {
        for (const job of this.pending.values()) { clearTimeout(job.timer);job.reject(error); }
        this.pending.clear();this.disposed = true;this.worker.terminate();
    }
    dispose() { this.fail(new Error('OCR 任务已取消。')); }
}
