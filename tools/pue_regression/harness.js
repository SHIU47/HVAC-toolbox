// 把瀏覽器端 script 載入同一個 vm context，模擬 window 全域
// 用法： const ctx = require('./harness.js');  → ctx.AppStore / ctx.ChillerEngine / ...
const fs = require('fs'), vm = require('vm'), path = require('path');
const JS = path.resolve(__dirname, '../../public/Data center Cal/js');
const ctx = { console, Math, JSON, Date, setTimeout, clearTimeout, parseFloat, parseInt, Number, String, Array, Object, isFinite, isNaN, Promise, process, __nodeRequire: require };
ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
// ⚠ 順序需與 index.html 一致；Phase C 新增檔案時同步更新此清單
const FILES = ['assumptions.js','i18n.js','i18n_zh.js','i18n_en.js','engines_core.js','engines_cdu.js','engines_crah.js','engines_chiller.js',
  'engines_cooling_tower.js','engines_free_cooling.js','engines_hx.js','engines_pump.js',
  'cooling/registry.js',
  'cooling/stages/stage_dry_cooler.js',
  'cooling/stages/stage_evap_tower.js',
  'cooling/stages/stage_closed_tower.js',
  'cooling/stages/stage_adiabatic.js',
  'cooling/stages/stage_chiller.js',
  'cooling/stages/stage_district_chw.js',
  'cooling/stage_chain.js',
  'cooling/arch_helpers.js',
  'cooling/archs/liquid_dry_cooler_trim.js',
  'cooling/archs/liquid_dry_cooler_pure.js',
  'cooling/archs/liquid_adiabatic_tower.js',
  'cooling/archs/liquid_adiabatic_trim.js',
  'cooling/archs/liquid_closed_tower.js',
  'cooling/archs/liquid_open_tower_phe.js',
  'cooling/archs/liquid_water_chiller.js',
  'cooling/archs/air_air_cooled_chiller.js',
  'cooling/archs/air_water_cooled_chiller.js',
  'cooling/archs/air_district_chw.js',
  'cooling/archs/air_rdhx.js',
  'sizing/sizing_engine.js',
  'equipment_schedule.js',
  'simulation/annual_runner.js',
  'weather_builtin.js',
  'weather_data.js',
  'weather_source.js',
  'ashrae_design_conditions.js',
  'epw_parser.js',
  'device_catalog_builtin.js','catalog_manager.js','store.js'];
for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), ctx, { filename: f });
module.exports = ctx;
