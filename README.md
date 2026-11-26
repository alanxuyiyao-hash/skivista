# 雪瞰 SKIVISTA · 中国雪场 3D 图鉴

一个纯前端的 3D 滑雪场浏览网页，基于 [three.js](https://threejs.org/) 和 [Vite](https://vitejs.dev/)。

- **全国雪岛图鉴**（`index.html`）：把全国 457 家雪场做成悬浮的“雪岛”，可以拖动旋转、按地区浏览、搜索目的地索引。
- **长白山万达 3D 雪场**（`validate.html`）：用真实地形（Copernicus DEM）、卫星影像（Sentinel‑2）和 OpenStreetMap 雪道线做的整座山。可以选雪道、看坡度剖面、坐缆车、第一人称滑下去，也可以把两条雪道放在同一里程上比坡。

> 在线体验：部署到 GitHub Pages 以后，地址是 `https://<你的用户名>.github.io/<仓库名>/`

## 本地运行

需要 Node.js 18 或更新的版本。

```bash
npm install
npm run dev        # 打开 http://localhost:5173
```

其他命令：

| 命令 | 用途 |
| --- | --- |
| `npm run build` | 打包静态网站到 `dist/`，可以直接放到任何静态托管上 |
| `npm run preview` | 本地预览打包结果 |
| `npm run dev:phone` | 局域网 HTTPS，用手机测试“倾斜转弯”（需要先按 `.cert/README.md` 生成本地证书） |

打包结果用的是相对路径，所以放在任意子目录下都能打开（比如 GitHub Pages 的 `/<仓库名>/`）。

## 部署到 GitHub Pages

仓库里已经有 `.github/workflows/deploy.yml`。推送到 `main` 分支后，打开仓库的 **Settings → Pages**，把 **Source** 选成 **GitHub Actions**，之后每次推送都会自动重新打包并发布。

## 目录结构

```
index.html            全国雪岛图鉴首页
validate.html         长白山万达 3D 雪场页
src/
  islands/            首页：雪岛模型、群岛布局、目的地索引
  validate/           雪场页：地形、雪道、缆车、滑雪者、雪景、坡度对比等
  fx/                 共用的光标、音效、字体与动效
public/
  islands/            雪岛封面、全国高程、目的地数据 destinations.json
  real/               长白山地形、影像、纹理、建筑数据，以及 CREDITS.md
  fonts/              网页字体（SIL OFL）
data/                 全国雪场 / 雪道 / 索道资料库（JSON），见 data/README.md
scripts/              数据抓取、校验、合并脚本，以及截图录屏脚本
docs/                 产品方案与开发说明
```

## 数据与素材来源

所有地形、影像、雪道线和纹理的来源和许可都写在 [`public/real/CREDITS.md`](public/real/CREDITS.md)，主要包括：

- 雪道、索道、建筑：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors，ODbL
- 地形：Copernicus DEM GLO‑30、Mapzen Terrain Tiles
- 影像：Contains modified Copernicus Sentinel data (2024)；ESA WorldCover 2021（CC BY 4.0）
- 纹理与天空：Poly Haven（CC0）
- 字体：Barlow Condensed、得意黑 Smiley Sans（SIL OFL），见 `public/fonts/`

雪场资料尽量标注了出处，查不到的字段留空，没有编造。缆绳高度、道宽、魔毯位置等细节是示意，可能和实际情况不同，请不要把它当成导航或安全依据。

## 许可

源代码使用 [MIT License](LICENSE)。数据和素材沿用各自的原始许可（见上文）。
