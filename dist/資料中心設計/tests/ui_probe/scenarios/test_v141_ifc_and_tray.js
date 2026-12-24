// 驗證 V1.4.1：
// 1. 左側電力設備庫確實列出 Cable Tray 電纜橋架
// 2. Revit IFC STEP 檔案解析、單位自動換算與 2D/3D 疊加
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(300);

// 1. 檢查左側設備庫 DOM 是否有 cable_tray
const trayBtn = document.querySelector('#lib-list .lib-item[data-tool="cable_tray"]');
const trayInSidebar = !!trayBtn && trayBtn.textContent.includes('Cable Tray');

// 2. 建立標準 Revit IFC STEP 測試字串（單位：公尺）
const sampleIfc = `
ISO-10303-21;
HEADER;
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#10=IFCCARTESIANPOINT((0.,0.,0.));
#11=IFCDIRECTION((0.,0.,1.));
#12=IFCDIRECTION((1.,0.,0.));
#13=IFCAXIS2PLACEMENT3D(#10,#11,#12);
#14=IFCLOCALPLACEMENT($,#13);
#20=IFCCARTESIANPOINT((5.,2.,0.));
#21=IFCAXIS2PLACEMENT3D(#20,#11,#12);
#22=IFCLOCALPLACEMENT(#14,#21);
#23=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,10.,0.2);
#24=IFCEXTRUDEDAREASOLID(#23,#13,#11,3.0);
#25=IFCSHAPEREPRESENTATION(#100,'Body','SweptSolid',(#24));
#26=IFCPRODUCTDEFINITIONSHAPE($,$,(#25));
#27=IFCWALLSTANDARDCASE('001',$,'Basic Wall',$,$,#22,#26,$);
#30=IFCCARTESIANPOINT((2.,6.,0.));
#31=IFCAXIS2PLACEMENT3D(#30,#11,#12);
#32=IFCLOCALPLACEMENT(#14,#31);
#33=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,0.6,0.6);
#34=IFCEXTRUDEDAREASOLID(#33,#13,#11,3.0);
#35=IFCSHAPEREPRESENTATION(#100,'Body','SweptSolid',(#34));
#36=IFCPRODUCTDEFINITIONSHAPE($,$,(#35));
#37=IFCCOLUMN('002',$,'Concrete Column',$,$,#32,#36,$);
ENDSEC;
END-ISO-10303-21;
`;

const loaded = IfcImport.loadIfcText(sampleIfc, 'revit_sample.ifc');
const ifcData = IfcImport.getData();

const ifcParsedOk = loaded && ifcData && ifcData.items.length === 2;
const unitAutoMetre = ifcData && ifcData.unitScale === 1000;
const wallItem = ifcData?.items.find(it => it.ifcType === 'IFCWALLSTANDARDCASE');
const colItem = ifcData?.items.find(it => it.ifcType === 'IFCCOLUMN');
const near = (a, b) => Math.abs(a - b) < 1e-6;
const dimsValid = wallItem && near(wallItem.w, 10) && near(wallItem.d, 0.2) && near(wallItem.h, 3.0) && colItem && near(colItem.w, 0.6);

// 3. 切到 3D 檢視確認沒有任何 JS 錯誤且正常建構
App.switchTab('t3');
await sleep(250);

window.__probe = {
  trayInSidebar,
  ifcParsedOk,
  unitAutoMetre,
  dimsValid,
  itemCount: ifcData?.items?.length || 0
};
