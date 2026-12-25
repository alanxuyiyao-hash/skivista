# 雪瞰 SKIVISTA · 中国雪场 3D 图鉴

一个纯前端、手机直接可打开的 3D 滑雪场选道与图鉴项目，基于 [three.js](https://threejs.org/) 和 [Vite](https://vitejs.dev/)。既可以部署给雪友在手机上行前看坡，也保持清晰的数据结构，方便开源社区直接 Fork、DIY 接入自己想看的雪场。

- **全国雪岛图鉴**（`index.html`）：完整保留全国 **457 家雪场**（307 家含高程地形、25 家含雪道档案），支持 3D 雪岛拖动旋转、七大区群岛浏览、搜索与档案查看。
- **3D 实景雪场页**（`resort.html`，兼容旧链接 `validate.html`）：以 **长白山万达** 为样板，基于真实地形（Copernicus DEM）、卫星影像（Sentinel‑2）和 OpenStreetMap 雪道线构建整座山，支持选道看坡、坡度热力、低空飞行、第一人称滑行（支持手机倾斜转弯）、坐吊椅、新手魔毯练习场、同段比坡，以及一键分享当前坡段链接给雪友。

> 在线体验：<https://alanxuyiyao-hash.github.io/skivista/>（面向国内手机用户正式部署建议看 [国内部署与加速指南](docs/DEPLOY_CN.md)）

---

## 快速开始

需要 Node.js 18 或更新版本。

```bash
npm install
npm run dev        # 本地预览 http://localhost:5173（同一 Wi-Fi 下手机可直接访问局域网 IP）
```

常用命令：

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动本地开发服务（监听局域网，手机可直接访问测试） |
| `npm run dev:phone` | 局域网 HTTPS，用 iPhone 测试「倾斜手机转弯」（见 `.cert/README.md`） |
| `npm run build` | 打包纯静态网站到 `dist/`，可直接上传任意国内 CDN / OSS 或静态托管 |
| `npm run preview` | 本地预览打包结果 |
| `npm run new:resort -- <id>` | 一键生成 DIY 雪场数据骨架（若 ID 在全国 457 家名录中会自动带入坐标与雪道） |
| `npm run check:resort` | 校验所有已注册 3D 雪场的数据包格式与线位绑定 |

---

## DIY：加入你自己的雪场

项目已将雪场配置集中到 [`src/config/resorts.js`](src/config/resorts.js)，不需要改动 3D 引擎即可接入新雪场：

1. 运行 `npm run new:resort -- beidahu`（或任意雪场 ID）生成 `data/<id>/` 下的 4 个标准数据文件；
2. 在 [`src/config/resorts.js`](src/config/resorts.js) 的 `RESORT_REGISTRY` 中注册该雪场（`hasFull3D: true`），首页对应雪岛会自动解锁「进入全山 ↗」；
3. 运行 `npm run check:resort -- beidahu` 确认数据无误；
4. 访问 `resort.html?resort=beidahu&style=real&relief=1` 预览（加 `&debug=1` 可展开开发者审计 JSON 与地形线框）。

详细步骤（含 DEM 高程与 OSM 雪道线获取方法）请见 **[DIY 接入新雪场指南](docs/DIY_ADD_RESORT.md)**。

---

## 面向国内用户的手机部署

打包产物采用相对路径（`base: './'`），且针对手机端做了 WebP 贴图压缩、移动端 WebGL 安全档、双指缩放、安全区适配与 PWA「添加到主屏幕」支持。

- **国内正式发布（推荐）**：上传 `dist/` 到阿里云 OSS + CDN 或腾讯云 COS / EdgeOne，开启 HTTPS 与 Gzip/Brotli 压缩，微信与手机浏览器秒开。
- **GitHub Pages**：仓库已带 `.github/workflows/deploy.yml`，推送到 `main` 自动构建发布。

完整配置步骤请见 **[国内手机端部署与加速指南](docs/DEPLOY_CN.md)**。

---

## 目录结构

```
index.html            全国 457 家雪场雪岛图鉴首页
resort.html           多雪场 3D 实景页（支持 ?resort=<id> 与 ?debug=1）
validate.html         兼容旧链接的自动跳转页
src/
  config/resorts.js   雪场注册表与首页精选配置（DIY 接入唯一配置入口）
  islands/            首页：雪岛模型、全国群岛布局、目的地索引
  validate/           3D 雪场引擎：动态加载、地形、雪道、缆车、滑雪者、雪景、坡度对比
  fx/                 共用的光标、音效、字体与动效
public/
  manifest.webmanifest & icon.svg   移动端 PWA 配置
  islands/            雪岛封面、全国高程、457 家目的地数据 destinations.json
  real/               实景地形、压缩 WebP 纹理、建筑数据及 CREDITS.md
  fonts/              网页字体（SIL OFL）
data/
  wanda-changbaishan/ 长白山万达 3D 数据包样板（index / terrain.grid / profiles / lines）
  resorts.json        全国 457 家雪场主表（见 data/README.md）
  trails_lifts.json   全国雪道与索道主表
scripts/
  init-resort.mjs     DIY 新雪场脚手架脚本（npm run new:resort）
  validate-resort.mjs 雪场数据包校验脚本（npm run check:resort）
  ...                 OSM 抓线、坐标补齐、数据审计与录屏脚本
docs/
  DIY_ADD_RESORT.md   开源 DIY 接入新雪场教程
  DEPLOY_CN.md        国内手机端部署与 CDN 加速指南
```

---

## 数据与素材来源

所有地形、影像、雪道线和纹理的来源与许可都记录在 [`public/real/CREDITS.md`](public/real/CREDITS.md)，主要包括：

- 雪道、索道、建筑：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors，ODbL
- 地形：Copernicus DEM GLO‑30、Mapzen Terrain Tiles
- 影像：Contains modified Copernicus Sentinel data (2024)；ESA WorldCover 2021（CC BY 4.0）
- 纹理与天空：Poly Haven（CC0）
- 字体：Barlow Condensed、得意黑 Smiley Sans（SIL OFL），见 `public/fonts/`

雪场资料尽量标注出处，查不到的字段留空，不编造。缆绳高度、道宽、魔毯位置等细节为 3D 示意，坡度为约 30 m 高程估算，**请勿将其作为现场导航或安全依据**。

## 许可

源代码使用 [MIT License](LICENSE)。数据和素材沿用各自的原始许可（见上文）。
