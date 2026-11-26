import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const resorts = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'resorts.json'), 'utf8')).resorts;
const { trails, lifts } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'trails_lifts.json'), 'utf8'));
const resortById = new Map(resorts.map((r) => [r.id, r]));
const liftById = new Map(lifts.map((l) => [l.id, l]));
const trailById = new Map(trails.map((t) => [t.id, t]));
const trailsByResort = new Map();
for (const t of trails) {
  if (!trailsByResort.has(t.resort_id)) trailsByResort.set(t.resort_id, []);
  trailsByResort.get(t.resort_id).push(t);
}

const issues = [];
const add = (severity, type, id, msg, extra = {}) => issues.push({ severity, type, id, msg, ...extra });

for (const t of trails) {
  const r = resortById.get(t.resort_id);
  if (!r) { add('ERROR', 'orphan_resort', t.id, `雪场 ${t.resort_id} 不存在`); continue; }

  for (const lid of t.lift_ids || []) {
    if (!liftById.has(lid)) add('ERROR', 'bad_lift_ref', t.id, `引用的缆车 ${lid} 不存在`);
    else if (liftById.get(lid).resort_id !== t.resort_id) add('ERROR', 'cross_resort_lift', t.id, `缆车 ${lid} 属于其他雪场`);
  }
  for (const c of t.connections || []) {
    if (c.includes('--') && !trailById.has(c)) add('ERROR', 'bad_connection', t.id, `连接的雪道 ${c} 不存在`);
  }
  if (t.length_m != null && (t.length_m <= 0 || t.length_m > 15000)) add('ERROR', 'implausible_length', t.id, `长度 ${t.length_m}m 不合理`);
  if (t.start_elev_m != null && t.end_elev_m != null) {
    if (t.start_elev_m < t.end_elev_m) add('ERROR', 'reversed_elev', t.id, `起点海拔 ${t.start_elev_m} 低于终点 ${t.end_elev_m}`);
    const drop = t.start_elev_m - t.end_elev_m;
    if (t.vertical_m != null && Math.abs(t.vertical_m - drop) > 50) add('WARN', 'vertical_mismatch', t.id, `落差字段 ${t.vertical_m}m 与海拔差 ${drop}m 不一致`);
    if (t.vertical_m == null && drop > 0) add('INFO', 'autofix_vertical', t.id, `可由海拔差补落差 ${drop}m`, { fix: { vertical_m: drop } });
  }
  const drop = t.vertical_m ?? (t.start_elev_m != null && t.end_elev_m != null ? t.start_elev_m - t.end_elev_m : null);
  if (drop != null && t.length_m > 0) {
    const grade = (drop / t.length_m) * 100;
    if (grade < 3) add('WARN', 'too_flat', t.id, `平均坡度仅 ${grade.toFixed(1)}%（落差${drop}/长度${t.length_m}），疑似数据错误`, { grade: +grade.toFixed(1) });
    if (grade > 65) add('WARN', 'too_steep', t.id, `平均坡度 ${grade.toFixed(1)}% 超过65%，疑似长度或落差错误`, { grade: +grade.toFixed(1) });
    const d = t.difficulty_official;
    if (d === 'beginner' && grade > 22 && t.length_m > 300) add('WARN', 'difficulty_grade', t.id, `初级道平均坡度 ${grade.toFixed(1)}% 偏陡`, { grade: +grade.toFixed(1) });
    if ((d === 'advanced' || d === 'expert') && grade < 8 && t.length_m > 500) add('WARN', 'difficulty_grade', t.id, `高级/专家道平均坡度仅 ${grade.toFixed(1)}% 偏缓`, { grade: +grade.toFixed(1) });
    if (t.avg_slope_pct != null && Math.abs(t.avg_slope_pct - grade) > 15) add('WARN', 'slope_field_mismatch', t.id, `官方平均坡度 ${t.avg_slope_pct}% 与推算 ${grade.toFixed(1)}% 差异大`);
  }
  if (r.scale?.summit_elev_m != null && t.start_elev_m != null && t.start_elev_m > r.scale.summit_elev_m + 50) add('WARN', 'elev_above_summit', t.id, `起点海拔 ${t.start_elev_m} 高于雪场顶峰 ${r.scale.summit_elev_m}`);
}

// duplicate names within resort
for (const [rid, list] of trailsByResort) {
  const seen = new Map();
  for (const t of list) {
    const k = t.name.replace(/\s/g, '');
    if (seen.has(k)) add('WARN', 'dup_name', t.id, `与 ${seen.get(k)} 同名「${t.name}」`);
    else seen.set(k, t.id);
  }
  const r = resortById.get(rid);
  if (r?.scale?.trails_count != null) {
    const diff = Math.abs(list.length - r.scale.trails_count);
    if (diff > Math.max(3, r.scale.trails_count * 0.3)) add('WARN', 'count_mismatch', rid, `雪道表 ${list.length} 条 vs 雪场官方 ${r.scale.trails_count} 条`);
  }
  const maxDrop = Math.max(0, ...list.map((t) => t.vertical_m ?? 0));
  if (r?.scale?.vertical_m != null && maxDrop > 0 && Math.abs(maxDrop - r.scale.vertical_m) > 150) add('WARN', 'resort_vertical_mismatch', rid, `雪道最大落差 ${maxDrop}m vs 雪场标称 ${r.scale.vertical_m}m`);
}

for (const l of lifts) {
  if (!resortById.has(l.resort_id)) add('ERROR', 'orphan_resort', l.id, `雪场 ${l.resort_id} 不存在`);
  const list = trailsByResort.get(l.resort_id) || [];
  for (const ref of l.served_trails || []) {
    if (ref.includes('--')) { if (!trailById.has(ref)) add('WARN', 'bad_served_ref', l.id, `服务的雪道 ${ref} 不存在`); }
    else if (!list.some((t) => t.name.includes(ref) || ref.includes(t.name))) add('WARN', 'unmatched_served_name', l.id, `服务的雪道名「${ref}」在雪道表中无对应`);
  }
}

const summary = { ERROR: 0, WARN: 0, INFO: 0 };
for (const i of issues) summary[i.severity]++;
const report = { generated: new Date().toISOString().slice(0, 10), totals: { resorts: resorts.length, trails: trails.length, lifts: lifts.length }, summary, issues };
fs.writeFileSync(path.join(ROOT, 'data', 'audit_report.json'), JSON.stringify(report, null, 2));
console.log('summary:', JSON.stringify(summary));
console.log('ERRORS:');
for (const i of issues.filter((x) => x.severity === 'ERROR')) console.log(' ', i.type, i.id, i.msg);
console.log('WARNINGS:');
for (const i of issues.filter((x) => x.severity === 'WARN')) console.log(' ', i.type, i.id, i.msg);
console.log('autofix available:', issues.filter((x) => x.type === 'autofix_vertical').length);