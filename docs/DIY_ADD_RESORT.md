# DIY 指南：接入你自己的 3D 雪场

雪瞰（SKIVISTA）已经把**全国 457 家雪场资料库**与**多雪场 3D 引擎**解耦。你不需要修改 Three.js 渲染源码，只需要准备 4 个标准数据文件并在 [`src/config/resorts.js`](../src/config/resorts.js) 中注册，就能把北大湖、万龙、松花湖、可可托海或你常去的任何雪场变成可交互的 3D 雪道体验。

---

## 一、5 分钟跑通一个 DIY 雪场模板

### 1. 生成雪场数据骨架

如果目标雪场已经收录在 `data/resorts.json` 中（如 `beidahu`、`wanlong`、`vanke-songhuahu`、`kekutuohai`、`thaiwoo`、`jikepulin`、`jiangjunshan`），脚本会自动带入该雪场的名称、经纬度坐标和已整理的雪道名录：

```bash
npm run new:resort -- beidahu
```

如果是全新雪场，也可以填任意自定义 ID（仅限英文/数字/连字符）：

```bash
npm run new:resort -- my-local-hill
```

执行后会在 `data/<resort-id>/` 下生成 4 个标准文件：

| 文件 | 作用 |
| --- | --- |
| `index.json` | 雪场元信息、雪道名录、索道名录及线位 ID 绑定关系 |
| `terrain.grid.json` | 经纬度规则网格高程（单位：米，通常取自 Copernicus DEM GLO-30） |
| `profiles.json` | 每条雪道/索道的局部米制坐标 `world_xyz_m`、沿线里程 `distance_m` 与高程 `elevation_m` |
| `lines.geojson` | 标准 GeoJSON 线位（`properties.id` 与 `profiles.json` 一一对应） |

### 2. 在注册表中启用该雪场

把终端打印出的配置片段复制到 [`src/config/resorts.js`](../src/config/resorts.js) 的 `RESORT_REGISTRY` 中：

```js
export const RESORT_REGISTRY = {
  'wanda-changbaishan': { /* ... */ },

  'beidahu': {
    id: 'beidahu',
    name: '北大湖',
    fullName: '北大湖滑雪度假区',
    shortName: '北大湖',
    roman: 'Beidahu',
    region: '吉林 · 永吉',
    regionSlash: '吉林 / 北大湖',
    tagline: '雾凇林海与超长落差。',
    dataDir: 'beidahu',
    hasFull3D: true,        // 设为 true 后，首页雪岛会自动解锁「进入全山 ↗」
    defaultTrail: 'e1',
    sceneTrails: [          // 留空 [] 时会自动选取前 2 条带高程剖面的雪道
      { key: 'f2', trailId: '...', lineId: '...', liftId: null, color: 0x2e9e6b, css: 'f2' },
      { key: 'e1', trailId: '...', lineId: '...', liftId: null, color: 0xd5493f, css: 'e1' },
    ],
    lifts: [],              // 可选：填入索道线位即可渲染吊椅与上下站
    assets: {},             // 可选：建筑与地面 JSON（不填也能正常显示地形与雪道）
  },
};
```

> 如果想自定义首页雪岛封面图，把图片放到 `public/islands/<name>.webp`，并在 `src/config/resorts.js` 的 `ISLAND_COVERS` 中绑定即可。

### 3. 运行一键校验

```bash
npm run check:resort -- beidahu
```

校验脚本会自动检查：
- 4 个必需文件是否齐全且为合法 JSON；
- `terrain.grid.json` 的行列数、高程数值和投影元数据是否完整；
- `profiles.json` 与 `lines.geojson` 的点数和 ID 绑定是否一致；
- `src/config/resorts.js` 中的雪道与索道引用是否有效。

### 4. 本地预览与开发调试模式

```bash
npm run dev
```

打开浏览器访问：
- 全国雪岛首页：`http://localhost:5173/`（点击你的雪场雪岛即可直接进入）
- 直接打开 3D 雪场页：`http://localhost:5173/resort.html?resort=beidahu&style=real&relief=1`
- 开启开发者审计面板（显示原始 JSON、地形线框、缺数据清单）：在链接末尾加 `&debug=1`

---

## 二、替换成真实地形与雪道数据

模板生成的是示例坡面，换成真实雪山数据推荐采用开源数据链路：

1. **获取真实雪道与索道线（OpenStreetMap）**
   - 仓库内已有抓线脚本：`scripts/fetch_osm_geometry.mjs` / `scripts/fetch_beidahu_wide.mjs`。
   - 或直接从 [Overpass Turbo](https://overpass-turbo.eu/) 导出目标雪场的 `piste:type=downhill` 和 `aerialway=*` 为 GeoJSON，整理到 `lines.geojson`（确保每条线都有唯一的 `properties.id`）。
2. **获取真实数字高程模型（DEM）**
   - 推荐使用免费的 **Copernicus DEM GLO-30**（约 30 m 分辨率，可通过 OpenTopography / AWS Open Data 下载 GeoTIFF）。
   - 按雪场边界裁切后，将高程矩阵按由北向南行序写入 `terrain.grid.json` 的 `elevation_rows_m`。
3. **生成沿线高程剖面（`profiles.json`）**
   - 使用与 `terrain.grid.json` 相同的 `origin_lon` / `origin_lat` / `reference_elevation_m`：
     - `x = (lon - origin_lon) * R * (π/180) * cos(origin_lat * π/180)`（东向为正，米）
     - `z = (origin_lat - lat) * R * (π/180)`（南向为正，米）
     - `y = elevation_m - reference_elevation_m`（海拔相对高差，米）
   - 沿每条 `lines.geojson` 折线采样生成 `distance_m`、`elevation_m`、`world_xyz_m`，按 `id` 写入 `profiles.json`。
4. **再次校验并构建**
   ```bash
   npm run check:resort
   npm run build
   ```

---

## 三、参与开源贡献

如果你整理好了某个国内热门雪场的真实地形与雪道数据，欢迎提 Pull Request：
- 请标注雪道难度、名称和数据来源的出处（查不到的字段填 `null`，不编造）；
- OpenStreetMap 几何请遵循 ODbL 保留署名；
- 提交前请确认 `npm run check:resort` 与 `npm run build` 均无报错。
