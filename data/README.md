# 雪场资料库

全国雪场、雪道和索道的整理数据。字段定义见 [`schema.json`](schema.json)。

| 文件 | 内容 |
| --- | --- |
| `resorts.json` | 全国雪场（含已标注运营状态的历史条目） |
| `trails_lifts.json` | 雪道 657 条、索道 136 条，用 `resort_id` 关联雪场 |
| `media.json` | 雪道图、航拍等参考资料链接 |
| `osm_crosscheck.json` | 与 OpenStreetMap 的交叉核对结果 |
| `audit_report.json` / `coverage_report.json` / `final_validation.json` / `coordinate_gaps.json` | 校验与覆盖率报告 |
| `raw/` | 合并前的分批原始数据和抓取日志 |

规则：所有记录用 id 关联；查不到的字段填 `null`，不编造。

## 许可

- 来自 OpenStreetMap 的几何和名称（包括 `raw/osm_*`）：© OpenStreetMap contributors，按 [ODbL](https://opendatacommons.org/licenses/odbl/) 提供。再分发或改编时需要保留署名，并以同样的许可共享。
- 其余整理内容随仓库一起开放；引用的外部网页、图片链接版权归原作者。

## 相关脚本（`scripts/`）

- `fetch_osm_geometry.mjs` / `fetch_osm_extra.mjs` / `fetch_beidahu_wide.mjs`：从 OSM Overpass 抓取雪道几何
- `fill_coordinates*.mjs`：分几轮补齐雪场坐标
- `merge_data.mjs` / `write_supplements_batch.mjs`：合并 `raw/` 到主表
- `audit_data.mjs` / `compare_osm.mjs`：校验与 OSM 对照
- `prepare_island_atlas.py`：生成首页雪岛用的 `public/islands/` 数据
- `capture-*.cjs`：网站截图和录屏（需要本机安装 Chrome，录屏还需要 ffmpeg）

长白山万达近景的地形网格、雪道线和剖面在 `wanda-changbaishan/`，由 `src/validate/resort.js` 直接引用。
