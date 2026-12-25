/**
 * 雪瞰 SKIVISTA · 雪场注册表（Single Source of Truth）
 *
 * 想把自己的雪场加入 3D 体验？只需 3 步：
 * 1. 运行 `npm run new:resort -- <resort-id>` 生成 `data/<resort-id>/` 数据骨架并填入地形与雪道数据；
 * 2. 在下方 `RESORT_REGISTRY` 中新增一条雪场配置（`hasFull3D: true`）；
 * 3. 运行 `npm run check:resort -- <resort-id>` 校验通过后，`npm run dev` 即可在首页雪岛点击进入。
 *
 * 完整步骤见 `docs/DIY_ADD_RESORT.md`。
 */

export const DEFAULT_RESORT_ID = 'wanda-changbaishan';

/**
 * 已接入 3D 实景/地形体验的雪场配置表。
 * 键名需与 `data/resorts.json` 及 `public/islands/destinations.json` 中的 `id` 一致。
 */
export const RESORT_REGISTRY = {
  'wanda-changbaishan': {
    id: 'wanda-changbaishan',
    name: '长白山万达',
    fullName: '长白山万达滑雪场',
    shortName: '长白山',
    roman: 'Changbaishan',
    region: '吉林 · 抚松',
    regionSlash: '吉林 / 长白山万达',
    tagline: '从白虎的坡肩，到小绅士的林间缓坡。',
    dataDir: 'wanda-changbaishan',
    hasFull3D: true,
    defaultTrail: 'e1',
    entryHint: '可进入白虎和小绅士预习',
    /**
     * 场景内可第一人称预习与坡度对比的主雪道（至少 1 条；2 条时自动启用同段比坡）。
     * 若 DIY 雪场留空 `sceneTrails: []`，引擎会自动从 `index.json` + `profiles.json` 中选取前两条有效雪道。
     */
    sceneTrails: [
      {
        key: 'f2',
        trailId: 'wanda-changbaishan--xiaoshenshi',
        lineId: 'osm-way-669443687',
        liftId: 'wanda-changbaishan--lift-shenshi',
        color: 0x2e9e6b,
        css: 'f2',
      },
      {
        key: 'e1',
        trailId: 'wanda-changbaishan--baihu',
        lineId: 'osm-way-669443670',
        liftId: 'wanda-changbaishan--lift-baihu',
        color: 0xd5493f,
        css: 'e1',
      },
    ],
    /** 场景内索道线（可选；若为空则不渲染索道） */
    lifts: [
      { liftId: 'wanda-changbaishan--lift-shenshi', lineId: 'osm-way-669443676', short: '绅士索', seats: 4 },
      { liftId: 'wanda-changbaishan--lift-baihu', lineId: 'osm-way-669443701', short: '白虎索', seats: 6 },
    ],
    /** 可选的高阶实景资产（DIY 雪场不填也能用地形与雪道正常渲染） */
    assets: {
      buildings: 'real/wanda-buildings.json',
      ground: 'real/wanda-ground.json',
      hotelLabel: '长白山柏悦酒店',
    },
  },
};

/**
 * 首页雪岛图鉴的精选展示文案：[中文简称, 英文/拼音, 地区, 可选导语]
 * DIY 新增热门雪场时可直接在这里补充显示名称与导语。
 */
export const FEATURED_ISLANDS = {
  'wanda-changbaishan': ['长白山', 'Changbaishan', '吉林 · 抚松', '从白虎的坡肩，到小绅士的林间缓坡。'],
  'wanlong': ['万龙', 'Wanlong', '河北 · 崇礼'],
  'kekutuohai': ['可可托海', 'Koktokay', '新疆 · 富蕴'],
  'beidahu': ['北大湖', 'Beidahu', '吉林 · 永吉'],
  'yabuli-sun-mountain': ['亚布力', 'Yabuli', '黑龙江 · 尚志'],
  'jikepulin': ['吉克普林', 'Jikepulin', '新疆 · 禾木'],
  'thaiwoo': ['太舞', 'Thaiwoo', '河北 · 崇礼'],
  'jiangjunshan': ['将军山', 'Jiangjunshan', '新疆 · 阿勒泰'],
  'vanke-songhuahu': ['松花湖', 'Songhua Lake', '吉林 · 吉林市'],
  'xiling-snowmountain': ['西岭雪山', 'Xiling Snow Mountain', '四川 · 大邑'],
};

/** 首页雪岛封面图（对应 `public/islands/<name>.webp`） */
export const ISLAND_COVERS = {
  'wanda-changbaishan': 'changbai-forest',
  'wanlong': 'wanlong-plate',
  'kekutuohai': 'koktokay-plate',
  'vanke-songhuahu': 'songhua-plate',
};

/** 首页底部精选栏默认展示的雪场 ID 顺序 */
export const RAIL_RESORT_IDS = [
  'wanda-changbaishan',
  'wanlong',
  'kekutuohai',
  'beidahu',
  'yabuli-sun-mountain',
  'vanke-songhuahu',
  'thaiwoo',
];

export function hasFull3DResort(id) {
  return Boolean(RESORT_REGISTRY[id]?.hasFull3D);
}

export function getFull3DResortIds() {
  return Object.keys(RESORT_REGISTRY).filter(id => RESORT_REGISTRY[id]?.hasFull3D);
}

export function getResortConfig(id) {
  return RESORT_REGISTRY[id] || RESORT_REGISTRY[DEFAULT_RESORT_ID];
}

export function getActiveResortId(search = typeof location !== 'undefined' ? location.search : '') {
  const requested = new URLSearchParams(search).get('resort');
  if (requested && RESORT_REGISTRY[requested]) return requested;
  return DEFAULT_RESORT_ID;
}

/**
 * 生成雪场 3D 页面的统一链接（支持深链到指定雪场、雪道、里程或比坡页）。
 */
export function getResortEntryUrl(resortId = DEFAULT_RESORT_ID, opts = {}) {
  const cfg = getResortConfig(resortId);
  const params = new URLSearchParams();
  if (cfg.id !== DEFAULT_RESORT_ID) params.set('resort', cfg.id);
  params.set('style', opts.style || 'real');
  if (opts.duo) {
    params.set('duo', '1');
    if (opts.back) params.set('back', opts.back);
  } else if (opts.preview) {
    params.set('trail', opts.trail || cfg.defaultTrail || 'e1');
    params.set('preview', '1');
    if (opts.eye != null) params.set('eye', String(opts.eye));
    if (opts.play != null) params.set('play', String(opts.play));
    if (opts.s != null) params.set('s', String(Math.round(opts.s)));
  } else {
    params.set('trail', opts.trail || cfg.defaultTrail || 'e1');
    if (opts.relief !== false) params.set('relief', '1');
    if (opts.at != null && Number.isFinite(Number(opts.at))) params.set('at', String(Math.round(Number(opts.at))));
  }
  if (opts.take) params.set('take', '1');
  if (opts.debug) params.set('debug', '1');
  return 'resort.html?' + params.toString();
}
