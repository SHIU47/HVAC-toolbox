// IFC 解析測試（V1.5 P2-1）：用手寫的小 IFC 片段檢查 IfcImport.parseIfc()
// 執行：node tests/ifc-import-test.js（npm test 會一併執行）
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const ctx = { console, Math };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/ifc_import.js'), 'utf8') + '\nthis.IfcImport = IfcImport;', ctx, { filename: 'ifc_import.js' });

let fail = 0;
function eq(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`  ${ok ? '✓' : '✗'} ${label}: ${JSON.stringify(actual)}${ok ? '' : `（預期 ${JSON.stringify(expected)}）`}`);
  if (!ok) fail++;
}
function near(label, actual, expected, tol = 0.5) {
  const ok = Math.abs(actual - expected) <= tol;
  console.log(`  ${ok ? '✓' : '✗'} ${label}: ${+actual.toFixed(2)}（預期 ${expected}）`);
  if (!ok) fail++;
}

// 「機櫃」= \X2\6A5F6AC3\X0\；× = \X\D7
const IFC = `ISO-10303-21;
HEADER;
FILE_SCHEMA(('IFC2X3'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCPROJECT('0aaaaaaaaaaaaaaaaaaaaa',$,'P',$,$,$,$,$,#2);
#10=IFCCARTESIANPOINT((0.,0.,0.));
#11=IFCDIRECTION((0.,0.,1.));
#12=IFCDIRECTION((1.,0.,0.));
#13=IFCDIRECTION((0.,1.,0.));
#14=IFCAXIS2PLACEMENT3D(#10,#11,#12);
#15=IFCLOCALPLACEMENT($,#14);
#16=IFCCARTESIANPOINT((0.,0.));
#17=IFCAXIS2PLACEMENT2D(#16,$);
#20=IFCBUILDINGSTOREY('0bbbbbbbbbbbbbbbbbbbbb',$,'GL',$,$,#15,$,$,.ELEMENT.,0.);
#21=IFCBUILDINGSTOREY('0ccccccccccccccccccccc',$,'\\X2\\67B6\\X0\\\\X2\\9AD8\\X0\\',$,$,#15,$,$,.ELEMENT.,3000.);
/* 機櫃：兩個實體（本體 600x1200x2000＋頂蓋 600x1200x200 放在 z=2000），放在 (10000,5000)，旋轉 90° */
#30=IFCCARTESIANPOINT((10000.,5000.,0.));
#31=IFCAXIS2PLACEMENT3D(#30,#11,#13);
#32=IFCLOCALPLACEMENT(#15,#31);
#33=IFCRECTANGLEPROFILEDEF(.AREA.,$,#17,600.,1200.);
#34=IFCEXTRUDEDAREASOLID(#33,#14,#11,2000.);
#35=IFCCARTESIANPOINT((0.,0.,2000.));
#36=IFCAXIS2PLACEMENT3D(#35,#11,#12);
#37=IFCEXTRUDEDAREASOLID(#33,#36,#11,200.);
#38=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#34,#37));
#39=IFCPRODUCTDEFINITIONSHAPE($,$,(#38));
#40=IFCFLOWTERMINAL('0ddddddddddddddddddddd',$,'\\X2\\6A5F6AC3\\X0\\ 600\\X\\D71200:Std:12345',$,$,#32,#39,$);
/* 族群實例（MappedItem）×2：水泵，外框 500x400x1500 */
#50=IFCRECTANGLEPROFILEDEF(.AREA.,$,#17,500.,400.);
#51=IFCEXTRUDEDAREASOLID(#50,#14,#11,1500.);
#52=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#51));
#53=IFCREPRESENTATIONMAP(#14,#52);
#54=IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#10,1.,$);
#55=IFCMAPPEDITEM(#53,#54);
#56=IFCSHAPEREPRESENTATION($,'Body','MappedRepresentation',(#55));
#57=IFCPRODUCTDEFINITIONSHAPE($,$,(#56));
#58=IFCCARTESIANPOINT((20000.,0.,0.));
#59=IFCAXIS2PLACEMENT3D(#58,#11,#12);
#60=IFCLOCALPLACEMENT(#15,#59);
#61=IFCFLOWMOVINGDEVICE('0eeeeeeeeeeeeeeeeeeeee',$,'Pump-CRE95:Standard:1',$,$,#60,#57,$);
#62=IFCCARTESIANPOINT((22000.,0.,0.));
#63=IFCAXIS2PLACEMENT3D(#62,#11,#12);
#64=IFCLOCALPLACEMENT(#15,#63);
#65=IFCFLOWMOVINGDEVICE('0fffffffffffffffffffff',$,'Pump-CRE95:Standard:2',$,$,#64,#57,$);
/* 管件：只統計 */
#70=IFCFLOWFITTING('0ggggggggggggggggggggg',$,'Elbow:150 mm:9',$,$,#60,#57,$);
/* 本程式自己匯出的線架（FlowSegment＋Pset DeviceType）：要算幾何 */
#80=IFCFLOWSEGMENT('0hhhhhhhhhhhhhhhhhhhhh',$,'TRAY-01_1',$,$,#60,#57,$);
#81=IFCPROPERTYSINGLEVALUE('DeviceType',$,IFCTEXT('cable_tray'),$);
#82=IFCPROPERTYSET('0iiiiiiiiiiiiiiiiiiiii',$,'Pset_AIDC_Engineering',$,(#81));
#83=IFCRELDEFINESBYPROPERTIES('0jjjjjjjjjjjjjjjjjjjjj',$,$,$,(#80),#82);
/* IFC4 三角網格 */
#90=IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(800.,0.,0.),(800.,300.,0.),(0.,300.,900.)));
#91=IFCTRIANGULATEDFACESET(#90,$,$,((1,2,3),(1,3,4)),$);
#92=IFCSHAPEREPRESENTATION($,'Body','Tessellation',(#91));
#93=IFCPRODUCTDEFINITIONSHAPE($,$,(#92));
#94=IFCBUILDINGELEMENTPROXY('0kkkkkkkkkkkkkkkkkkkkk',$,'Mesh:Box:7',$,$,#15,#93,$,$);
/* 關聯 */
#100=IFCSYSTEM('0lllllllllllllllllllll',$,'CDU-\\X2\\4F9B6C34\\X0\\ 1',$,$);
#101=IFCRELASSIGNSTOGROUP('0mmmmmmmmmmmmmmmmmmmmm',$,$,$,(#61,#65),$,#100);
#102=IFCRELCONTAINEDINSPATIALSTRUCTURE('0nnnnnnnnnnnnnnnnnnnnn',$,$,$,(#40,#61,#65,#70,#80,#94),#20);
#103=IFCDISTRIBUTIONPORT('0ooooooooooooooooooooo',$,'Port',$,$,#60,$,.SOURCE.);
ENDSEC;
END-ISO-10303-21;`;

const p = ctx.IfcImport.parseIfc(IFC);
const byName = n => p.items.find(it => it.name.startsWith(n));

console.log('案例 1：構件層級與統計');
eq('有幾何的構件數（機櫃 1＋水泵 2＋線架 1＋網格 1）', p.items.length, 5);
eq('只統計的管件', p.counted.map(r => r.ifcType), ['IFCFLOWFITTING']);
eq('接口只計數', p.stats.ports, 1);

console.log('案例 2：中文名稱解碼與 Revit 族群／類型');
const rack = byName('機櫃');
eq('名稱解碼（含 \\X\\D7 → ×）', rack && rack.name, '機櫃 600×1200:Std:12345');
eq('族群', rack && rack.family, '機櫃 600×1200');
eq('類型', rack && rack.typeName, 'Std');
eq('樓層名稱解碼', p.storeys.map(s => s.name), ['GL', '架高']);
eq('所屬樓層', rack && rack.storey, 'GL');

console.log('案例 3：多實體合成一個外框、旋轉 90°');
near('寬 W', rack.w, 600); near('深 D', rack.d, 1200); near('高 H（2000＋200）', rack.h, 2200);
near('中心 X', rack.x, 10000); near('中心 Y', rack.y, 5000); near('底高 Z', rack.z, 0);
near('旋轉角（度）', rack.rotRad * 180 / Math.PI, 90, 0.01);

console.log('案例 4：族群實例（MappedItem）、所屬系統');
const pumps = p.items.filter(it => it.ifcType === 'IFCFLOWMOVINGDEVICE');
eq('水泵數量', pumps.length, 2);
near('水泵高', pumps[0].h, 1500);
eq('水泵系統名稱', pumps[0].systems, ['CDU-供水 1']);

console.log('案例 5：自己匯出的線架保留幾何、IFC4 網格');
const tray = byName('TRAY-01');
eq('線架 DeviceType', tray && tray.deviceType, 'cable_tray');
const mesh = byName('Mesh');
near('網格寬', mesh.w, 800); near('網格深', mesh.d, 300); near('網格高', mesh.h, 900);

if (fail) { console.error(`\n${fail} 項 IFC 解析測試失敗`); process.exit(1); }
console.log('\nALL IFC IMPORT TESTS PASSED');
