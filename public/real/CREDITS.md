# 雪瞰 · 地形、影像与场景来源

## 长白山万达

- 近景地形使用 Copernicus DEM GLO-30 DSM。采用原工程的 131 × 117 高程网格，垂直比例为 1。地形采样约 30 米，沿线读数适合比较成段坡势。[Copernicus DEM](https://registry.opendata.aws/copernicus-dem/)
- 雪道、索道和建筑轮廓来自 © OpenStreetMap contributors，按 ODbL 提供。建筑可以通过随附的 `wanda-buildings.json` 中的 way ID 追溯。楼层有记录时沿用，屋顶、外墙、吊椅与塔架外观为示意。[数据许可](https://www.openstreetmap.org/copyright) · [小绅士](https://www.openstreetmap.org/way/669443687) · [白虎](https://www.openstreetmap.org/way/669443670) · [绅士索](https://www.openstreetmap.org/way/669443676) · [白虎索](https://www.openstreetmap.org/way/669443701) · [长白山柏悦酒店](https://www.openstreetmap.org/way/669443702)
- 雪道编号、等级与索道类型参考运营方。魔毯设施、练习坡和人物为场景示意。缆绳高度、道宽、魔毯位置及雪道接驳待核。[万达雪场资料](https://www.wandaresorts.com/cn/snow/)
- Contains modified Copernicus Sentinel data (2024). 2024 年 1 月 30 日当地 Sentinel-2 L2A 真彩影像经过裁切、重投影和调色，用于全山及区域远景。数据项为 S2A_52TCM_20240130_0_L2A。[原始观测元数据](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2A_52TCM_20240130_0_L2A)
- 林地底色参考 ESA WorldCover 2021 v200，树冠覆盖掩膜经过裁切并参考雪道线位留空。Contains modified ESA WorldCover data 2021, produced by the ESA WorldCover project. 许可为 CC BY 4.0。[WorldCover 数据与署名](https://esa-worldcover.org/en/data-access) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- 全国图的起伏与分层设色，以及长白山周边 36 × 36 公里远山使用 Mapzen Terrain Tiles，访问于 2026-11-18。全国图为风格化导航，地势采用制图夸张。Mapzen terrain tiles contain data from several upstream sources，详见下列署名。[数据集](https://registry.opendata.aws/terrain-tiles/) · [底层数据署名和许可](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)

## 雪景外观

- 近景松树使用 Poly Haven 的扫描资产，树干和枝叶采用同源纹理。道外积雪使用同站雪面法线与粗糙度。许可均为 CC0。[Pine Sapling Small](https://polyhaven.com/a/pine_sapling_small) · [Snow 01](https://polyhaven.com/a/snow_01)
- 天空使用 Kloppenheim 06 (Pure Sky) 摄影全景，由 Greg Zaal 拍摄、Jarod Guest 编辑，许可为 CC0。它提供冬季布光的天空背景。[摄影天空](https://polyhaven.com/a/kloppenheim_06_puresky)
- 凇林树冠与压雪漫反射使用本项目生成的 ImageGen 素材。近景桦枝、雪板、人物、雪道标志、缆绳、站房细节及魔毯均为三维示意。
- 雪景构图参考吉林省政府公开图集的林相、谷地视线与设施尺度。[吉林省政府图集](https://www.jl.gov.cn/szyw/jlyw/tp/202411/t20241129_3325737.html)


## 全国雪岛与长白山设施

- 雪岛索引保留原资料库的 457 条记录，包括已标注运营状态的历史条目，其中 307 个岛采用 Mapzen Terrarium 的周边高程，55 × 55 网格按每个雪场独立归一化。雪岛轮廓、纹岩底座、植被疏密和视觉比例用于目的地浏览，近景雪道另用长白山本地数据。[Mapzen 地形与上游署名](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)
- 25 个雪岛叠加项目已经匹配的 OSM 高山滑雪道线。山脚 66 条面与线要素来自 © OpenStreetMap contributors，建筑与道路几何可通过文件中的要素 ID 核对。路宽、清雪痕迹、停车位置和路灯为场景示意。[OpenStreetMap 数据许可](https://www.openstreetmap.org/copyright)
- 四张雪岛封面、岩层、覆雪金属屋面、石砌墙裙、原木立面和练习区三个人物外观由 ImageGen 制作。岛屿封面属于视觉设计。雪场内的第一人称和索道视角由浏览器实时绘制。
- 练习区的骨架、棚罩和输送带参考 Sunkid 的运送毯产品；万达山脚建筑的窗格、山墙和雨棚参考当地建筑的公开外观。魔毯的实际位置、单体立面尺寸与索具细节待核。[Sunkid 实例](https://www.sunkidworld.com/en/products/moving-carpet/galleries/) · [长白山凯悦建筑实照](https://www.zehren.com/portfolio-view/changbaishan-hyatt-regency/) · [长白山柏悦](https://www.hyatt.com/park-hyatt/zh-CN/nbsph-park-hyatt-changbaishan/faqs)
