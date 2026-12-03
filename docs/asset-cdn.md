# 静态资源 CDN 与高德代理（Cloudflare R2 + Workers）

本项目将四大类公开大静态资产迁移至 Cloudflare R2，并通过绑定在 `aituring.xyz` 下的只读 Cloudflare Workers 提供边缘缓存、跨域访问与安全代理：

## 1. 公开大静态资源（`https://assets.aituring.xyz`）

- **R2 存储桶**：`my-watermark-assets`
- **Worker 配置**：[`workers/public-assets/`](../workers/public-assets/)（带 Cloudflare Edge Cache、精确 CORS 白名单、`ETag`/`304` 与 `Range` 支持）
- **托管目录**：
  - `song-paintings/thumbnails/`（1,826 张 WebP，~294 MB）
  - `models/people-sort/`（ONNX + TFJS 人脸模型及 `ort-wasm-simd-threaded-1.24.3.wasm`，~61 MB；全部带客户端 SHA-256 校验与 Cache Storage 持久化缓存）
  - `river/`（已压缩 HDR/PBR 与 glTF 场景资源，~28 MB）
  - `wenwu/`（195 件禁止出国文物原图与缩略图，~35 MB）
- **前端开关**：`VITE_ASSET_CDN_BASE=https://assets.aituring.xyz`（已在 `.env.production` 与 `.env.development` 中默认配置；本地开发如需覆盖可在 `.env.local` 中设置）。统一由 [`src/utils/asset-url.ts`](../src/utils/asset-url.ts) 解析。

## 2. 高德地图安全代理（`https://amap.aituring.xyz/_AMapService`）

- **Worker 配置**：[`workers/amap-proxy/`](../workers/amap-proxy/)
- **安全机制**：遵循高德地图 JS API 官方 `serviceHost` 反向代理规范，前端不再包含任何明文 `securityJsCode`；代理按白名单 `key` 隐式注入存储在 Cloudflare Worker Secret（`AMAP_JSCODES`）中的对应安全密钥，并校验 `Origin` / `Referer` 白名单。
- **前端开关**：`VITE_AMAP_SERVICE_HOST=https://amap.aituring.xyz/_AMapService`（由 [`src/components/amap/load-amap.ts`](../src/components/amap/load-amap.ts) 统一读取）。

## 3. 日常运维命令

### 重新部署 Workers
```bash
wrangler deploy --cwd workers/public-assets
wrangler deploy --cwd workers/amap-proxy
```

### 更新高德安全密钥 Secret
```bash
# JSON 映射：{"<amap_key>":"<jscode>"}
wrangler secret put AMAP_JSCODES --cwd workers/amap-proxy
```

### 后续增量同步资源（R2 S3 API）
如后续新增缩略图、文物图集或模型，可使用 S3 凭证通过零依赖并发脚本增量上传：
```bash
yarn assets:upload --dry-run
R2_ACCOUNT_ID=... R2_BUCKET=my-watermark-assets \
R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
yarn assets:upload --skip-existing
```

## 4. 存储桶与 Worker CORS 白名单

CORS 规则已应用到 `my-watermark-assets`（[`scripts/r2-cors.json`](../scripts/r2-cors.json)）及公开 Workers：
- `https://mark.aituring.xyz`
- `https://aituring.github.io`
- `https://my-watermark.vercel.app`
- `http://localhost:8123` / `http://localhost:4173` / `http://127.0.0.1:8123` / `http://127.0.0.1:4173`
