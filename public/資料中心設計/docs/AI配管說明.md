# AI 配管交換檔說明（v2）

本文件給外部 AI 使用，說明如何讀取 `aidc-auto-route-input`（v2）並產出可通過程式檢查與審核的配管結果 JSON。

## 1. 匯入資料結構（`aidc-auto-route-input` v2）

| 欄位 | 說明 |
|:--|:--|
| `schema` / `version` | 固定 `"aidc-auto-route-input"` / `2` |
| `floor` | 目標樓層索引 |
| `criteria` | 準則（`presetName`、`maxFrictionPaM`、`velocityTiers`、`tcsUnitFlowLpmPerKw`、`elevations`、`clearances`、`fluidProps.pg25`） |
| `rules` | 自然語言配管規則清單（必守條件） |
| `nozzles` | 設備管口世界座標（`equipId`, `equipLabel`, `equipType`, `role`, `dnMm`, `worldPos`, `dirX`, `dirY`） |
| `obstacles` | 不可穿越的結構與非管線設備外框 |
| `zones` | HAC 熱通道圍護區外框（管線不可穿過，需走走廊或通道外側） |
| `racks` | 機櫃外框與背面接點座標（`rearPos: { x, y }`、`kw`、`cooling`） |
| `cduGroups` | 依資料廳分群的 CDU 群組與鄰近機櫃（每廳獨立一組 TCS 供/回水主管） |
| `loops` | 迴路表定義（`TCS`、`HTFW`、`MTFW` 等） |

## 2. 必守配管規則

1. **三軸正交、不懸空、不重疊**：所有管段須為 X/Y/Z 正交線段，端點須接上設備管口、立管或幹管（`deadEnds = 0`）；同系統同高程管段不可共線重疊。
2. **依廳分組**：每個 `cduGroups`（資料廳）各自建立一套 TCS 供/回水主管，不同資料廳主管不可合併或互相重疊；同廳內所有 CDU 須全部接上該廳主管（`unconnectedCdus = []`）。
3. **機櫃接管**：從機櫃**背面**（`rearPos`）接向該列 HAC 共用支幹管（Sub-header），不可接到機櫃中心或穿越 HAC。
4. **避讓障礙**：不可與 `obstacles`、`zones`（HAC）或其他管線發生碰撞（高程錯開需滿足淨距）。
5. **不補工程數值**：若 `criteria` 缺流速/比摩阻/PG25 物性，僅可依管口與拓樸幾何產出管線，不可自行編造管徑或壓降計算值；可決定的配置值（高程、淨距、幹管走向、分支點）須寫入 `decisions[]`。

## 3. 回傳格式

```json
{
  "schema": "aidc-auto-route-output",
  "version": 2,
  "pipes": [
    {
      "id": "ai-tcs-s-1",
      "type": "pipe",
      "pipeType": "tcs_s",
      "label": "TCS-S-Main-Hall1",
      "diamMm": 200,
      "elevation": 3200,
      "floor": 0,
      "autoRoute": true,
      "points": [
        { "x": 1000, "y": 2000, "z": 3200 },
        { "x": 8000, "y": 2000, "z": 3200 }
      ]
    }
  ],
  "decisions": [
    {
      "key": "elevations.tcs_s",
      "value": 3200,
      "unit": "mm",
      "reason": "與回水管 (3550 mm) 及其他系統錯開 350 mm，避開機櫃頂部"
    }
  ],
  "report": {
    "connectedRacks": 16,
    "deadEnds": 0,
    "collisions": { "pipeHac": 0, "pipePipe": 0, "pipeEquip": 0 }
  }
}
```

## 4. 匯入審核流程

1. 使用者在「資料中心設計」點擊 **匯入 AI 配管**。
2. 程式先執行 `AutoRoute.importRoutingResult()` 進行自動檢查（死路、HAC/設備/管管碰撞、系統角色）。
3. 若任一檢查未通過，直接拒絕匯入並列出原因。
4. 檢查全數通過後，彈出審核視窗列出 `decisions[]` 的每一項「採用值」與「判斷理由」，由使用者點擊 **接受並寫入** 後才寫入專案。
