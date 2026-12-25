# 国内手机端部署与加速指南

雪瞰（SKIVISTA）是**纯静态前端项目**，执行 `npm run build` 后全部文件都在 `dist/` 目录下，**不需要任何后端服务器或数据库**。

由于项目面向国内雪友在微信 / 手机浏览器直接打开，**不建议仅依赖 GitHub Pages（`*.github.io`）作为唯一入口**——国内网络访问 GitHub Pages 经常超时或加载极慢。下面按成本与访问速度整理了几种适合国内手机用户的部署方式。

---

## 方案对比

| 方案 | 国内手机打开速度 | 微信内打开 | 费用 | 备案要求 | 推荐场景 |
| --- | --- | --- | --- | --- | --- |
| **腾讯云 COS + CDN / EdgeOne** | 极快（秒开） | 顺畅 | 极低（几元/月起） | 需自有域名+ICP备案 | **正式面向国内雪友发布（最推荐）** |
| **阿里云 OSS + CDN / ESA** | 极快（秒开） | 顺畅 | 极低（几元/月起） | 需自有域名+ICP备案 | **正式面向国内雪友发布（最推荐）** |
| **Cloudflare Pages** | 中等（绑自定义域名更稳） | 可用 | 免费 | 无需备案 | 开源演示、快速分享测试链接 |
| **GitHub Pages** | 国内较慢/易中断 | 易超时 | 免费 | 无需备案 | 仓库自带演示、海外用户 |

---

## 一、推荐方案：国内对象存储 + CDN（阿里云 OSS / 腾讯云 COS）

### 1. 打包静态产物

```bash
npm ci
npm run build
```

打包完成后，需要上传的是整个 `dist/` 目录（内部已使用相对路径 `base: './'`，可放根目录或任意子路径）。

### 2. 开启 HTTPS（手机「倾斜转弯」必需）

- iOS Safari 和微信内置浏览器只有在 **HTTPS** 页面下才允许调用陀螺仪（`DeviceOrientationEvent.requestPermission()`）。
- 在阿里云 CDN / 腾讯云 CDN 控制台申请免费 DV SSL 证书，开启 **强制 HTTPS 跳转**。

### 3. 开启压缩与缓存（大幅缩短手机首屏时间）

`dist/` 中包含 3D 网格（`pine.bin`、`relief.bin`）和 JSON 地形数据，压缩率非常高。务必在 CDN 上开启以下两项配置：

1. **智能压缩（Gzip + Brotli）**：
   - 勾选对 `.js`、`.css`、`.json`、`.geojson`、`.bin`、`.svg`、`.webmanifest` 开启 Gzip / Brotli 压缩（`pine.bin` 经 Brotli 压缩后体积可再减半以上）。
2. **缓存策略（Cache-Control）**：
   - `dist/assets/*`、`dist/real/*`、`dist/fonts/*`、`dist/islands/*`：静态资源可设长缓存（如 `max-age=2592000` / 30 天）。
   - `index.html`、`resort.html`、`validate.html`：设为短缓存或不缓存（`no-cache`），保证你更新代码后雪友立刻看到最新版。

---

## 二、零成本快速部署：Cloudflare Pages

如果你暂时还没有备案域名，可以先用 Cloudflare Pages 免费上线：

1. 将仓库 Fork 或 Push 到你的 GitHub；
2. 登录 Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**；
3. 构建配置填写：
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. 建议绑定一个自己的域名（`*.pages.dev` 在国内部分地区可能受限，绑定自定义域名通常稳定得多）。

---

## 三、手机真机测试与微信传播注意事项

1. **局域网手机真机测试**：
   - 本地开发时，运行 `npm run dev` 后手机连同一 Wi-Fi 打开 `http://<电脑局域网IP>:5173` 即可测试画面与触控。
   - 若要在局域网测试 iOS「倾斜手机转弯」，按 `.cert/README.md` 生成证书后运行 `npm run dev:phone`（HTTPS 端口 `5174`）。
2. **微信内转发卡片**：
   - `index.html` 与 `resort.html` 已内置标准 Open Graph 标题、简介和封面图，手机浏览器、Safari、PWA「添加到主屏幕」和大部分社交 App 会自动读取。
   - 如需在微信公众号/微信群里自定义带缩略图的微信分享卡片，需要搭配已认证的微信服务号 JSSDK 签名。
3. **低配手机与微信浏览器兼容**：
   - 项目已内置移动端 WebGL 性能档（关闭移动端 4× MSAA 离屏半浮点缓冲、阴影降至 1024×1024、WebGL 上下文丢失自动提示恢复，并已将核心贴图压缩为 WebP）。
   - 如需排查某台手机的渲染数据，在任意雪场链接后加上 `&debug=1` 即可展开开发者面板。
