# 大静态资源 CDN（Cloudflare R2）

以下三个目录可由对象存储 / CDN 托管，代码通过 [`src/utils/asset-url.ts`](../src/utils/asset-url.ts) 统一解析地址：

| 目录 | 体积 | 加载位置 |
| --- | --- | --- |
| `public/song-paintings/thumbnails/` | ~294 MB（1,826 张 WebP） | `song-paintings/thumbnails.ts`、`collage/index.tsx` |
| `public/models/people-sort/` | ~49 MB | `people-sort/onnx.worker.ts`（SHA-256 校验）、`people-sort/recognition.ts` |
| `public/river/` | ~28 MB（已压缩） | `river/{photographicLight,forest,scannedRocks,scene,openScene}.ts` |
| `public/weibo-relics/` | 按离线进度增长（`thumbs/` + `full/` WebP，已加入 `.gitignore`） | `relics/model.ts`（`/relics` 寻古藏珍图录） |

## 运行时开关

- 未设置 `VITE_ASSET_CDN_BASE`：使用站点本地 `/song-paintings/...`、`/models/...`、`/river/...`（默认行为，开发环境不变）。
- 设置 `VITE_ASSET_CDN_BASE=https://assets.example.com`：上述路径改为 `https://assets.example.com/<相对路径>`。
- GitHub Actions 从仓库变量 `vars.VITE_ASSET_CDN_BASE` 读取（Settings → Secrets and variables → Actions → Variables）；Vercel 在项目环境变量中设置同名变量。

对象 key 与 `public/` 下的相对路径完全一致，例如 `river/tree/tree.gltf`；glTF 内部引用的 `.bin` 与纹理按相对路径自动解析。

## 上传

```bash
yarn assets:upload --dry-run                 # 只列出计划上传的文件
R2_ACCOUNT_ID=... R2_BUCKET=... \
R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
yarn assets:upload --skip-existing           # 并发上传，已存在且 ETag 相同的跳过
yarn assets:upload --only=river              # 只上传某个目录
yarn assets:upload --only=weibo-relics --skip-existing   # 上传「寻古藏珍」文物图集 WebP
```

- 宋画缩略图与微博文物图集（`weibo-relics/{thumbs,full}/`）文件名均含内容哈希或唯一 pic_id：`Cache-Control: public, max-age=31536000, immutable`。
- 其他资源：`public, max-age=2592000, stale-while-revalidate=31536000`。替换 `river` / 模型文件时建议改文件名，或在 Cloudflare 中清除缓存。
- `sface.onnx` / `yunet.onnx` 必须逐字节一致，否则 Worker 的 SHA-256 校验会拒绝加载。

## 存储桶 CORS（必须）

Three.js 加载器、`fetch()`（Worker 与 face-api）以及拼贴页 Canvas 读取像素都需要 CORS。将 [`scripts/r2-cors.json`](../scripts/r2-cors.json) 应用到存储桶（按实际域名增删 `AllowedOrigins`）：

```bash
wrangler r2 bucket cors set <bucket> --file scripts/r2-cors.json
```

## 切换后清理

确认线上 CDN 正常（缩略图、拼贴模板、人像分类、河流场景各打开一次）后，才能把这三个目录从 `public/` 移出，并在 `vercel.json` 中删除对应缓存规则。在此之前保留本地副本作为回退。
