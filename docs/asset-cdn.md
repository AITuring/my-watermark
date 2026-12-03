# 大静态资源与私有字库 CDN（Cloudflare R2 + Workers）

本项目将四大类大静态资产迁移至 Cloudflare R2，并通过绑定在 `aituring.xyz` 下的两个只读 Cloudflare Worker 提供边缘缓存与鉴权访问：

## 1. 公开大静态资源（`https://assets.aituring.xyz`）

- **R2 存储桶**：`my-watermark-assets`
- **Worker 配置**：[`workers/public-assets/`](../workers/public-assets/)（带 Cloudflare Edge Cache、精确 CORS 白名单、`ETag`/`304` 与 `Range` 支持）
- **托管目录**：
  - `song-paintings/thumbnails/`（1,826 张 WebP，~294 MB）
  - `models/people-sort/`（ONNX + TFJS 人脸模型，~49 MB；`sface.onnx` / `yunet.onnx` 与 Worker SHA-256 校验逐字节一致）
  - `river/`（已压缩 HDR/PBR 与 glTF 场景资源，~28 MB）
- **前端开关**：`VITE_ASSET_CDN_BASE=https://assets.aituring.xyz`（已在 `.env.production` 与 `.env.development` 中默认配置；本地开发如需覆盖可在 `.env.local` 中设置）。统一由 [`src/utils/asset-url.ts`](../src/utils/asset-url.ts) 解析。

## 2. 私有方正字库（`https://fonts-private.aituring.xyz`）

- **R2 存储桶**：`my-watermark-private-fonts`（禁止公开访问，不暴露 `r2.dev` 或公开域）
- **Worker 配置**：[`workers/private-fonts/`](../workers/private-fonts/)
  - 托管 70 款个人私有字体切片、CSS 与预览图（~358 MB）
  - 所有 `/catalog.json`、`/fonts/watermark/founder/*`、`/previews/*` 请求必须携带 `Authorization: Bearer <FONT_PASSPHRASE>`（常量时间 SHA-256 校验），未授权请求一律返回 `401` 并带 `X-Robots-Tag: noindex, nofollow`
  - 公开仓库与公网默认仅内置 25 款免费可商用开源字库（默认字体 `kesong` 香萃刻宋），在 `/watermark` 字体选择器中点击 **「私有字库」** 输入口令即可解锁全部 70 款字体（口令仅存于当前浏览器 `localStorage`，不上传、不出现在 URL 中，锁定后一并清除本机缓存）
- **前端开关**：`VITE_PRIVATE_FONT_API_BASE=https://fonts-private.aituring.xyz`

## 3. 日常运维命令

### 修改私有字库口令
```bash
wrangler secret put FONT_PASSPHRASE --cwd workers/private-fonts
```

### 重新部署 Worker
```bash
wrangler deploy --cwd workers/public-assets
wrangler deploy --cwd workers/private-fonts
```

### 后续增量同步资源（R2 S3 API）
如后续新增缩略图或模型，可使用 S3 凭证通过零依赖并发脚本增量上传：
```bash
yarn assets:upload --dry-run
R2_ACCOUNT_ID=... R2_BUCKET=my-watermark-assets \
R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
yarn assets:upload --skip-existing
```

## 4. 存储桶与 Worker CORS 白名单

CORS 规则已应用到 `my-watermark-assets`（[`scripts/r2-cors.json`](../scripts/r2-cors.json)）及两个 Worker：
- `https://mark.aituring.xyz`
- `https://aituring.github.io`
- `https://my-watermark.vercel.app`
- `http://localhost:8123` / `http://localhost:4173` / `http://127.0.0.1:8123` / `http://127.0.0.1:4173`
