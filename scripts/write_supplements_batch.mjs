import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'data', 'raw');
const OSM = (id) => `https://www.openstreetmap.org/way/${id}`;
const NOTE = '【2026-11核对】';
const write = (f, j) => { fs.writeFileSync(path.join(RAW, f), JSON.stringify(j, null, 2)); console.log(f, 'trails:', j.trails?.length || 0, 'lifts:', j.lifts?.length || 0); };

// ---------- baiyun 白云国际（乌鲁木齐）：云道系列8条 + 云道区2条吊厢 ----------
const baiyunTrails = [
  ['zhonghua-yun', '11 中华云道', '11', 'advanced', 975, 1354178761],
  ['xinjiang-yun', '10 新疆云道', '10', 'advanced', 490, 1354178762],
  ['ming-yun', '8 明云道', '8', 'advanced', 653, 1354178763],
  ['qing-yun', '9 青云道', '9', 'advanced', 547, 1354178764],
  ['yuan-yun', '7 元云道', '7', 'intermediate', 442, 1354178765],
  ['song-yun', '6 宋云道', '6', 'intermediate', 437, 1354178766],
  ['tang-yun', '5 唐云道', '5', 'intermediate', 418, 1354178767],
  ['jin-yun', '4 晋云道', '4', null, 378, 1354178768],
].map(([slug, name, number, diff, len, way]) => ({
  id: `baiyun--${slug}`, resort_id: 'baiyun', name, number,
  difficulty_official: diff || 'unknown', length_m: len, vertical_m: null, avg_slope_pct: null,
  width_m: null, lift_ids: [],
  difficulty_note: `${NOTE}长度/等级按OSM实测几何与标签（${OSM(way)}）。云道系列为白云国际滑雪场新建区域，以朝代命名（4晋/5唐/6宋/7元/8明/9清/10新疆/11中华）。${diff ? '' : 'OSM无难度标签，等级待核实。'}`,
  data_quality: 'partial',
  sources: [OSM(way), 'https://www.openstreetmap.org/#map=15/43.4415/87.4933'],
}));
const baiyunLifts = [
  ['lift-yun-1', '云道区索道1（吊厢，OSM无名）', 'gondola', 828, 1354178759],
  ['lift-yun-2', '云道区索道2（吊厢，OSM无名）', 'gondola', 856, 1354178760],
].map(([slug, name, type, len, way]) => ({
  id: `baiyun--${slug}`, resort_id: 'baiyun', name, type, length_m: len,
  capacity_per_hour: null, served_trails: [],
  note: `${NOTE}长度按OSM几何实测（${OSM(way)}），服务云道系列；运力/官方名称待核实。`,
  data_quality: 'partial', sources: [OSM(way)],
}));
write('trails_supplement_baiyun.json', { trails: baiyunTrails, lifts: baiyunLifts });

// ---------- jikepulin 吉克普林：OSM众包 W/E 分区编号20条 ----------
const jkp = [
  ['w21', 'W21', 'advanced', 942, 1127891943], ['e15', 'E15', 'beginner', 888, 1127891872],
  ['w40', 'W40', 'intermediate', 726, 1127891883], ['w8', 'W8', 'advanced', 664, 1127891941],
  ['w30', 'W30', 'beginner', 639, 1127891850], ['w13', 'W13', 'advanced', 629, 1127891936],
  ['w31', 'W31', 'beginner', 624, 1127891851], ['w11', 'W11', 'advanced', 601, 1127891939],
  ['e14', 'E14', 'advanced', 428, 1127891917], ['w17', 'W17', 'advanced', 421, 1127891933],
  ['w3', 'W3', 'advanced', 325, 1127891904], ['w15', 'W15', 'advanced', 279, 1127891934],
  ['w7', 'W7', 'advanced', 269, 1127891946], ['w29', 'W29', 'beginner', 253, 1127891847],
  ['w28', 'W28', 'beginner', 253, 1127891848], ['e5-1', 'E5', 'beginner', 184, 1127891895],
  ['e5-2', 'E5', 'beginner', 171, 1127891900], ['w23', 'W23', 'beginner', 159, 1127891855],
  ['w26', 'W26', 'beginner', 158, 1127891853], ['w24', 'W24', 'beginner', 156, 1127891854],
].map(([slug, name, diff, len, way]) => ({
  id: `jikepulin--osm-${slug}`, resort_id: 'jikepulin', name, number: name,
  difficulty_official: diff, length_m: len, vertical_m: null, avg_slope_pct: null,
  width_m: null, lift_ids: [],
  difficulty_note: `${NOTE}OSM众包分区编号（W=西区/E=东区），官方103条雪道名录无对应公开名称；长度/等级按OSM几何与标签（${OSM(way)}）。${slug.startsWith('e5') ? 'OSM中两条相邻way均标E5，按两段记录。' : ''}`,
  data_quality: 'partial', sources: [OSM(way)],
}));
write('trails_supplement_jikepulin.json', { trails: jkp, lifts: [] });

// ---------- kekutuohai 可可托海：狼王系列野雪区11条 ----------
const kkt = [
  ['dalang-shanji', '大狼山脊-严禁左转', 'expert', 4279, 1571237003, 'freeride', 'OSM标freeride；名称含"严禁左转"安全警示，高危野雪线路。'],
  ['xiaolangwang-shangu', '小狼王山谷', 'expert', 4182, 1313919321, 'intermediate', 'OSM标intermediate，但属狼王野雪区域，按专家级野雪记录。'],
  ['zhongji-lang', '终极狼（高危、预估）', 'expert', 3333, 1570311474, 'freeride', 'OSM标freeride，名称自带"高危、预估"警示。'],
  ['xiaolangwang-shanji', '小狼王山脊', 'expert', 2800, 1313919322, 'intermediate', 'OSM标intermediate，但属狼王野雪区域，按专家级野雪记录。'],
  ['chaoji-lang', '超级狼-高危、预估', 'expert', 2774, 1570311475, 'freeride', 'OSM标freeride，名称自带"高危、预估"警示。'],
  ['jiuji-lang', '究极狼（高危、预估）', 'expert', 2358, 1570311473, 'freeride', 'OSM标freeride，名称自带"高危、预估"警示。'],
  ['zhong-lang', '中狼-预估、高危', 'expert', 1581, 1570311476, 'freeride', 'OSM标freeride，名称自带"预估、高危"警示。'],
  ['xiaolangwang-lanche', '小狼王缆车道', 'expert', 1205, 1313919332, 'expert', '沿小狼王缆车下方的野雪道。'],
  ['tianran-u', '天然U槽', 'expert', 914, 1313919327, 'intermediate', 'OSM标intermediate；天然U型槽野雪地形，按专家级记录。'],
  ['xiaolangwang-changgui', '小狼王山脊下山谷常规线', 'advanced', 650, 1555343236, 'advanced', '小狼王山脊下撤山谷的常规线路。'],
  ['jinsi-yu', '金丝玉道', 'intermediate', 410, 1313919330, 'intermediate', ''],
].map(([slug, name, diff, len, way, osmDiff, extra]) => ({
  id: `kekutuohai--${slug}`, resort_id: 'kekutuohai', name, number: null,
  difficulty_official: diff, length_m: len, vertical_m: null, avg_slope_pct: null,
  width_m: null, lift_ids: [],
  difficulty_note: `${NOTE}长度按OSM几何实测（${OSM(way)}），OSM难度标签=${osmDiff}。${extra}可可托海以野雪/大山滑行著称，狼王系列为高海拔野雪线路，长度含预估成分，滑行需评估雪况并结伴。`,
  data_quality: 'partial', sources: [OSM(way)],
}));
write('trails_supplement_kekutuohai.json', { trails: kkt, lifts: [] });

// ---------- 小型雪场批量补充 ----------
const misc = [];
const add = (rid, slug, name, number, diff, len, way, extra = '', type = 'downhill') => misc.push({
  id: `${rid}--${slug}`, resort_id: rid, name, number,
  difficulty_official: diff, length_m: len, vertical_m: null, avg_slope_pct: null,
  width_m: null, lift_ids: [],
  difficulty_note: `${NOTE}长度/等级按OSM几何与标签（${OSM(way)}）。${extra}`,
  data_quality: 'partial', sources: [OSM(way)],
});
// nanshan 南山
add('nanshan', 'p3-tiaotai', 'P3-跳台', 'P3', 'advanced', 333, 1353554264, 'OSM标snow_park/advanced，公园跳台线路。');
add('nanshan', 'b1', 'B1', 'B1', 'beginner', 96, 1353554279, 'OSM标easy，初级练习道。');
add('nanshan', 'b2', 'B2', 'B2', 'beginner', 250, 1353554270, 'OSM标easy，初级练习道。');
add('nanshan', 'dongxiang-huokou', '东向豁口-东区', null, 'beginner', 115, 1353554258, '东区连接豁口。');
add('nanshan', 'xixiang-huokou', '西向豁口-西区', null, 'beginner', 229, 412874481, '西区连接豁口。');
// huaibei 怀北
add('huaibei-lianhuashan', 'zhongji-11', '中级11号', '11号道', 'intermediate', 337, 761204315, 'OSM名"11"，按怀北中级道编号序列记录。');
add('huaibei-lianhuashan', 'lianjie-1', '连接道1', null, 'intermediate', 163, 1464967066, '');
add('huaibei-lianhuashan', 'lianjie-2', '连接道2', null, 'intermediate', 116, 1464967067, '');
// yuyang 渔阳
add('yuyang', 'gaoji-3', '3号高级道', '3号道', 'advanced', 750, 1030845026, '');
add('yuyang', 'ertong-leyuan', '儿童滑雪乐园', null, 'beginner', 287, 1030845031, 'OSM标playground，儿童娱雪/教学区。');
// jundushan 军都山
add('jundushan', '5-hao', '5号道', '5号道', 'beginner', 159, 549563459, 'OSM标novice。');
// tianshan 天山天池
add('tianshan-tianchi', 'giant-slalom', '大回转赛道（Giant Slalom）', null, 'intermediate', 1294, 567089212, 'OSM英文名Giant Slalom，大回转比赛赛道。');
// duolemeidi 多乐美地
add('duolemeidi', 'h-yexue', 'H 野雪区', 'H', 'expert', 686, 1353602402, 'OSM标intermediate，但名称为野雪区，按专家级野雪记录。');
// genting 云顶
add('genting-secret-garden', 'lalian-mogu', '拉链蘑菇', null, 'intermediate', 286, 1349252978, '蘑菇（moguls）练习道。');
add('genting-secret-garden', 'zhuizhu', '追逐道（Cross）', null, 'intermediate', 829, 1349252977, 'OSM英文名Cross，障碍追逐赛道；位于云顶/万龙交界岭，官方云顶表列"障碍追逐6A/2032米"为赛事训练道（与芍药花共走廊），此OSM段为独立短道。');
write('trails_supplement_misc.json', { trails: misc, lifts: [] });

// ---------- yabuli 阳光：官方参数回填 + 4条OSM英文名道 ----------
const yabuliUpdate = [
  ['a1', { vertical_m: 518, avg_slope_pct: 30, max_slope_pct: 31, width_m: 25, difficulty_note: `${NOTE}官方参数（阳光度假村微信公众号2023-01，搜狐转载）：长3842米/宽25米/落差518/平均17°最大31°，原6号道。2026-27官方开放名录列A1为中级道。` }],
  ['a2', { length_m: 3517, vertical_m: 360, avg_slope_pct: 37, max_slope_pct: 42, width_m: 40, difficulty_note: `${NOTE}官方参数（阳光度假村微信公众号2024-01，搜狐转载）：长3517米/宽40米/落差360/平均37°最大42°，原6号半道。` }],
  ['a3', { length_m: 860, vertical_m: 320, max_slope_pct: 41, difficulty_note: `${NOTE}官方参数（阳光度假村微信公众号2024-01，搜狐转载）：长860米/落差320/最大41°。` }],
  ['a4', { length_m: 2736, vertical_m: 478, avg_slope_pct: 37, max_slope_pct: 43, width_m: 30, difficulty_note: `${NOTE}官方参数（阳光度假村微信公众号2024-01，搜狐转载）：长2736米/宽30米/落差478/平均37°最大43°，原8号道。` }],
  ['a5', { vertical_m: 481, avg_slope_pct: 33, max_slope_pct: 43, width_m: 35, difficulty_note: `${NOTE}官方参数（阳光度假村微信公众号2023-01，搜狐转载）：长2700米/宽35米/落差481/平均33°最大43°，原9号道。` }],
  ['b1', { length_m: null, difficulty_note: `${NOTE}2026-27官方开放名录列B1红珊瑚为中级道；2023-01官方参数表曾列高级（最大坡度40°/落差280/长1973米），以最新官方分级为准。` }],
  ['b2', { length_m: 1973, vertical_m: 280, max_slope_pct: 40, difficulty_note: `${NOTE}2023-01官方参数：长1973米/落差280/最大40°（当时列高级）；2026-27官方开放名录列B2黄琥珀为中级道。` }],
  ['b3', { length_m: 2072, vertical_m: 315, avg_slope_pct: 29, max_slope_pct: 42, width_m: 27, difficulty_note: `${NOTE}2023-01官方参数：长2072米/宽27米/落差315/平均29°最大42°（当时列高级）；2026-27官方开放名录列B3绿翡翠为中级道（旗门道）。` }],
  ['b4', { length_m: 2202, vertical_m: 340, avg_slope_pct: 32, max_slope_pct: 46, width_m: 38, difficulty_note: `${NOTE}2023-01官方参数：长2202米/宽38米/落差340/平均32°最大46°（当时列中/高级）；2026-27官方开放名录列B4蓝宝石为中级道。` }],
  ['b5', { length_m: 2156, vertical_m: 362, avg_slope_pct: 25, max_slope_pct: 39, width_m: 30, difficulty_note: `${NOTE}2023-01官方参数：长2156米/宽30米/落差362/平均25°最大39°（当时列中级）；2026-27官方开放名录列B5紫水晶为中级道。` }],
].map(([slug, patch]) => ({ id: `yabuli-sun-mountain--${slug}`, resort_id: 'yabuli-sun-mountain', ...patch, sources: ['https://m.sohu.com/a/748944009_121124414', 'https://m.sohu.com/a/624285868_121124414', 'https://m.sohu.com/a/990300156_121124414'] }));
const yabuliNew = [
  ['snow-ribbon', 'Snow Ribbon（OSM英文名）', 'intermediate', 2066, 747202209],
  ['mekka-road', 'Mekka Road（OSM英文名）', 'intermediate', 1491, 640840691],
  ['mountain-over', 'Mountain over（OSM英文名）', 'advanced', 880, 640840692],
  ['sun-mountain', 'Sun Mountain（OSM英文名）', 'intermediate', 633, 640840693],
].map(([slug, name, diff, len, way]) => ({
  id: `yabuli-sun-mountain--osm-${slug}`, resort_id: 'yabuli-sun-mountain', name, number: null,
  difficulty_official: diff, length_m: len, vertical_m: null, avg_slope_pct: null, width_m: null, lift_ids: [],
  difficulty_note: `${NOTE}OSM众包英文名（${OSM(way)}），长度按OSM几何实测；官方中文名录（A1-A10/B1-B5）无已核实的对应道名，暂按OSM独立记录，中文名待核实。位于阳光度假村山顶区域。`,
  data_quality: 'partial', sources: [OSM(way)],
}));
write('trails_supplement_yabuli.json', { trails: [...yabuliUpdate, ...yabuliNew], lifts: [] });

// ---------- wanlong 翔龙道：官方参数 + OSM同音错字注记 ----------
write('trails_supplement_wanlong.json', {
  trails: [{
    id: 'wanlong--xianglong', resort_id: 'wanlong', name: '翔龙道',
    length_m: 900, avg_slope_pct: 19, max_slope_pct: 26,
    difficulty_note: `${NOTE}官方2026-27雪道表（崇礼滑雪接待中心id=170）：翔龙道900米/平均19°/最大26°，高级道。OSM way/639930438 名"9 祥龙道"为同音错字（祥→翔），实测743米为部分路段。`,
    sources: ['https://www.chonglihuaxue.cn/info.asp?id=170', OSM(639930438)],
  }],
  lifts: [],
});

// ---------- baiyun 雪场规模更新 ----------
write('resorts_supplement_baiyun.json', {
  resorts: [{
    id: 'baiyun', scale: { trails_count: 8, lifts_count: 2 },
    note: `${NOTE}OSM核实：云道系列8条（4晋/5唐/6宋/7元/8明/9清/10新疆/11中华）+云道区2条吊厢索道。原记录trails_count=13/lifts_count=2中雪道数过时；欢乐谷/玄奘大道/艾文大道/非常道/买买提道及1-6号索道经几何核实属丝绸之路国际度假区（silk-road）。`,
    sources: ['https://www.openstreetmap.org/#map=15/43.4415/87.4933'],
  }],
});

// ---------- silk-road 索道：OSM实测类型/长度回填 ----------
write('trails_supplement_silkroad.json', {
  trails: [],
  lifts: [
    { id: 'silk-road--lift-1', resort_id: 'silk-road', type: 'chair_lift', note: `${NOTE}OSM way/1020111405 实测长792米，吊椅。`, sources: [OSM(1020111405)] },
    { id: 'silk-road--lift-2', resort_id: 'silk-road', type: 'chair_lift', note: `${NOTE}OSM way/1020111404 实测长1324米，吊椅。`, sources: [OSM(1020111404)] },
    { id: 'silk-road--lift-3', resort_id: 'silk-road', note: `${NOTE}OSM way/1020111403 实测长1717米（官方标称1780米）。`, sources: [OSM(1020111403)] },
    { id: 'silk-road--lift-4', resort_id: 'silk-road', note: `${NOTE}OSM way/1020146555 实测长791米，吊椅。`, sources: [OSM(1020146555)] },
    { id: 'silk-road--lift-5', resort_id: 'silk-road', note: `${NOTE}OSM way/1020111406 实测长1211米（6人高速吊椅）。`, sources: [OSM(1020111406)] },
    { id: 'silk-road--lift-6', resort_id: 'silk-road', note: `${NOTE}OSM way/1020111402 实测长2603米（官方标称2750米）。`, sources: [OSM(1020111402)] },
    { id: 'silk-road--lift-motan', resort_id: 'silk-road', note: `${NOTE}OSM way/1020111407（493米）/1020111408（298米）两条魔毯，西区初级区。`, sources: [OSM(1020111407), OSM(1020111408)] },
  ],
});
console.log('done');