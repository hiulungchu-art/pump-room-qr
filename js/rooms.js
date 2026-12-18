/**
 * 香港理工大學消防系統巡查泵房記錄 — 45 個泵房標準結構及示範記錄
 * Fire Protection System Pump House Inspection Record (RNB Engineering HK Ltd)
 */

window.PUMP_ROOM_CONFIG = (() => {
  const CHECK_COLUMNS = [
    { key: 'eLight', shortLabel: 'E 氣燈(電池)', printTop: 'E 氣燈(電池)', printBottom: '數量/Check', hasQty: true },
    { key: 'nLight', shortLabel: 'N 燈', printTop: 'N 燈', printBottom: '數量/Check', hasQty: true },
    { key: 'ventilation', shortLabel: '通風系統', printTop: '通風', printBottom: '系統', hasQty: false },
    { key: 'extinguisher', shortLabel: '滅火筒', printTop: '滅火筒', printBottom: '', hasQty: false },
    { key: 'drainage', shortLabel: '去水良好', printTop: '去水', printBottom: '良好', hasQty: false },
    { key: 'door', shortLabel: '門', printTop: '門', printBottom: '', hasQty: false },
    { key: 'noDebris', shortLabel: '無棄置雜物', printTop: '無棄置', printBottom: '雜物', hasQty: false },
    { key: 'powerSeal', shortLabel: '房內消防裝置電源及封條', printTop: '房内消防裝置', printBottom: '電源及封條狀態', hasQty: false }
  ];

  const STATUS_OPTIONS = [
    { value: '✓', label: '✓ 良好', badgeClass: 'status-ok' },
    { value: '---', label: '--- 不適用', badgeClass: 'status-na' },
    { value: 'OK', label: 'OK 良好', badgeClass: 'status-ok' },
    { value: 'L', label: 'L 遺失要補回', badgeClass: 'status-issue' },
    { value: 'R', label: 'R 要維修', badgeClass: 'status-issue' },
    { value: 'X', label: 'X 要更換', badgeClass: 'status-issue' },
    { value: 'S', label: 'S 建議加', badgeClass: 'status-warn' },
    { value: '', label: '(留空)', badgeClass: 'status-empty' }
  ];

  const PAGES = [
    {
      pageNo: 1,
      areaLabel: '位置 (南區,South)',
      shortTitle: '第 1 頁：南區 (1–18)',
      zoneBadge: '南區 South',
      rooms: [
        {
          id: 1, phase: '1', phaseGroup: 'p1-1',
          roomNo: 'JJ01-F', system: '( SPR )', floor: 'G/F', roomType: 'Control Valve', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: true },
            { label: '2 ) SPR', hasDN: true },
            { label: '3 ) SPR', hasDN: true },
            { label: '4 ) SPR', hasDN: true }
          ],
          defaultChecks: ['✓', '✓', '---', '---', '✓', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 2, phase: '1', phaseGroup: 'p1-1',
          roomNo: 'JJ83-F', system: '( SPR )', floor: '8/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: false },
            { label: '2 ) SPR', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '---', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 3, phase: '1', phaseGroup: 'p1-1',
          roomNo: 'FJ011-F', system: 'F.S', floor: 'B/F 地牢', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'FS', hasDN: false }
          ],
          defaultChecks: ['---', '✓', '---', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 4, phase: '1', phaseGroup: 'p1-1',
          roomNo: 'CF002', system: '( SPR )', floor: 'G/F', roomType: 'Pre - Action', roomTypeUnderline: true,
          unitLines: ['', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'SPR', hasDN: true },
            { label: 'Air', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '---', '---', '---', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 5, phase: '1', phaseGroup: 'p1-1',
          roomNo: 'CF004-F', system: '( SPR )', floor: 'G/F', roomType: 'Pre - Action', roomTypeUnderline: true,
          unitLines: ['', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'SPR', hasDN: true },
            { label: 'Air', hasDN: false }
          ],
          defaultChecks: ['✓', '---', '---', '---', '✓', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 6, phase: 'Lib', phaseGroup: 'p1-lib',
          roomNo: 'LG24', system: 'L 座 PF', floor: 'F.S Control Room', roomType: '', fullBottomLine: true,
          unitLines: [], readingMode: 'check',
          gauges: [],
          defaultChecks: ['✓', '---', '✓', '---', '---', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 7, phase: '2AB', phaseGroup: 'p1-2ab',
          roomNo: 'GH037-F', system: '( SPR )', floor: 'G/F', roomType: 'Control Valve', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: true },
            { label: '2 ) SPR', hasDN: true },
            { label: '3 ) SPR', hasDN: true },
            { label: '4 ) SPR', hasDN: true }
          ],
          defaultChecks: ['✓', '✓', '---', '✓', '---', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 8, phase: '2AB', phaseGroup: 'p1-2ab',
          roomNo: 'GHB01-F', system: '( SPR ) ( F.S )', floor: 'B/F 地牢', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: true },
            { label: 'FS', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '---', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 9, phase: '2AB', phaseGroup: 'p1-2ab',
          roomNo: 'HJ712', system: '( SPR )', floor: '7/F', roomType: 'Pre - Action', roomTypeUnderline: true,
          unitLines: ['', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'SPR\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0psi', hasDN: true },
            { label: 'Air\u00a0\u00a0\u00a0\u00a0\u00a0\u00a0psi', hasDN: false }
          ],
          defaultChecks: ['✓', '---', '---', '---', '---', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 10, phase: '3A\nWing\nAG', phaseGroup: 'p1-3a',
          roomNo: 'AG066-F', system: '( SPR ) ( F.S )', floor: 'G/F', roomType: '(DR)', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1) FS', hasDN: false },
            { label: '2) SPR', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 11, phase: '3A\nWing\nAG', phaseGroup: 'p1-3a',
          roomNo: 'BB01-F', system: 'Control Valve', floor: 'G/F', roomType: 'DR (Psi)', roomTypeUnderline: false,
          unitLines: ['', '(bar)'], readingMode: 'gauges',
          gauges: [
            { label: '1) SPR', hasDN: true, widthPct: 24 },
            { label: '2) SPR', hasDN: false, widthPct: 12 },
            { label: '3) SPR', hasDN: false, widthPct: 12 },
            { label: '4) SPR', hasDN: false, widthPct: 12 },
            { label: '5) SPR', hasDN: false, widthPct: 12 },
            { label: '6) DR (psi)', hasDN: false, widthPct: 28 }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 12, phase: '3A\nWing\nAG', phaseGroup: 'p1-3a',
          roomNo: 'BB03-F', system: 'F.S', floor: 'G/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'FS', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 13, phase: '3A\nWing\nAG', phaseGroup: 'p1-3a',
          roomNo: 'B 座 GF', system: 'BC001-F', floor: 'F.S Control Room', roomType: '', fullBottomLine: true,
          unitLines: [], readingMode: 'check',
          gauges: [],
          defaultChecks: ['✓', '✓', '✓', '✓', '---', '✓', '✓', '---'],
          defaultRemark: 'A1 key'
        },
        {
          id: 14, phase: '6', phaseGroup: 'p1-6',
          roomNo: 'MM2P03', system: '( SPR )', floor: 'P/F', roomType: 'Control Valve', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: true },
            { label: '2 ) SPR', hasDN: true },
            { label: '3 ) SPR', hasDN: true }
          ],
          defaultChecks: ['✓', '✓', '---', '✓', '---', '✓', '✓', '---'],
          defaultRemark: 'A1 key'
        },
        {
          id: 15, phase: '6', phaseGroup: 'p1-6',
          roomNo: 'MM020-F', system: '( SPR )', floor: 'G/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'High Zone', hasDN: false },
            { label: 'Low Zone', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 16, phase: '6', phaseGroup: 'p1-6',
          roomNo: 'MM015-F', system: '( F.S )', floor: 'G/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'FS', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 17, phase: '6', phaseGroup: 'p1-6',
          roomNo: 'MM018-F', system: '( F.S )', floor: 'G/F', roomType: 'Booster Pump', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'FS', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 18, phase: '6', phaseGroup: 'p1-6',
          roomNo: 'MM025-F', system: '( SPR ) ( F.S )', floor: 'G/F', roomType: 'Street Hydrant', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: false },
            { label: '2 ) SFH', hasDN: false },
            { label: '3 ) FS', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        }
      ]
    },
    {
      pageNo: 2,
      areaLabel: '位置(北區,North)',
      shortTitle: '第 2 頁：北區 (19–32)',
      zoneBadge: '北區 North (上)',
      rooms: [
        {
          id: 19, phase: 'JCA', phaseGroup: 'p2-jca',
          roomNo: 'K008-F', system: '( F.S ) ( DR )', floor: 'G/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1) FS', hasDN: false },
            { label: '2 ) DR', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 20, phase: 'JCA', phaseGroup: 'p2-jca',
          roomNo: 'K009-F', system: '( SPR ) AFA', floor: 'G/F', roomType: 'Control Valve', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: true },
            { label: '2 ) DR', hasDN: true }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '---', '✓', '✓', '---'],
          defaultRemark: 'A1 key'
        },
        {
          id: 21, phase: '5', phaseGroup: 'p2-5',
          roomNo: 'PQ006a-F', system: 'F.S AFA', floor: 'G/F', roomType: 'Control Valve', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: true },
            { label: '2 ) FS', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '---'],
          defaultRemark: 'A1 key'
        },
        {
          id: 22, phase: '3B', phaseGroup: 'p2-3b',
          roomNo: 'QQ93-F', system: 'F.S', floor: '9/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'FS', hasDN: false }
          ],
          defaultChecks: ['---', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 23, phase: '3B', phaseGroup: 'p2-3b',
          roomNo: 'TT93-F', system: 'SPR', floor: '9/F', roomType: 'Ph.5+3B , JCA', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: false },
            { label: '2 ) SPR\u00a0\u00a0\u00a0\u00a0(JCA)', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 24, phase: '4AIC', phaseGroup: 'p2-4aic-1',
          roomNo: 'TU808-F', system: 'SPR', floor: '8/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'SPR', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 25, phase: '4AIC', phaseGroup: 'p2-4aic-1',
          roomNo: 'TU008-F', system: 'F.S', floor: 'G/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'FS', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 26, phase: '4AIC', phaseGroup: 'p2-4aic-1',
          roomNo: 'TU001-F', system: 'SPR', floor: 'G/F', roomType: 'Control Valve', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: true, widthPct: 24 },
            { label: '2 ) SPR', hasDN: true, widthPct: 24 },
            { label: '3 ) SPR', hasDN: false, widthPct: 24 },
            { label: '4 ) SPR', hasDN: false, widthPct: 14 },
            { label: '5 ) SPR', hasDN: false, widthPct: 14 }
          ],
          defaultChecks: ['✓', '---', '---', '---', '---', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 27, phase: '3B\n文康', phaseGroup: 'p2-3bwk',
          roomNo: 'SS94', system: 'F.S', floor: '9/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'FS', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 28, phase: '3B\n文康', phaseGroup: 'p2-3bwk',
          roomNo: 'ST002-F', system: 'SPR', floor: '', roomType: 'Control Valve', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: true },
            { label: '2 ) SPR', hasDN: false },
            { label: '3 ) SPR', hasDN: false },
            { label: '4 ) SPR', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '---', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 29, phase: '3B &\n4AIC', phaseGroup: 'p2-3b4aic',
          roomNo: 'QT010-F', system: '', floor: 'G/F F.S Control Room', roomType: '', fullBottomLine: true,
          unitLines: [], readingMode: 'check',
          gauges: [],
          defaultChecks: ['✓', '---', '✓', '✓', '---', '✓', '✓', '---'],
          defaultRemark: 'A1 key'
        },
        {
          id: 30, phase: '4AIC', phaseGroup: 'p2-4aic-2',
          roomNo: 'W205d', system: '( SPR )', floor: 'P/F', roomType: 'Pre - Action', roomTypeUnderline: true,
          unitLines: ['', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'SPR', hasDN: true },
            { label: 'Air', hasDN: false }
          ],
          defaultChecks: ['✓', '---', '---', '---', '---', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 31, phase: '4AIC', phaseGroup: 'p2-4aic-2',
          roomNo: 'W504-F', system: '( SPR )', floor: '5/F', roomType: 'Pre - Action', roomTypeUnderline: true,
          unitLines: ['', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'SPR', hasDN: true },
            { label: 'Air', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '---', '---', '---', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 32, phase: '4AIC', phaseGroup: 'p2-4aic-2',
          roomNo: 'W501p', system: '( SPR )', floor: '5/F', roomType: 'Pre - Action', roomTypeUnderline: true,
          unitLines: ['', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'SPR', hasDN: true },
            { label: 'Air', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '---', '---', '---', '✓', '✓', '---'],
          defaultRemark: ''
        }
      ]
    },
    {
      pageNo: 3,
      areaLabel: '位置(北區,North)',
      shortTitle: '第 3 頁：北區 (33–45)',
      zoneBadge: '北區 North (下)',
      rooms: [
        {
          id: 33, phase: '2', phaseGroup: 'p3-2',
          roomNo: 'VA402-M', system: '( F.S )', floor: '4/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'FS', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 34, phase: '2', phaseGroup: 'p3-2',
          roomNo: 'VS109-F', system: 'SPR', floor: '1/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 35, phase: '6 N', phaseGroup: 'p3-6n',
          roomNo: 'NN007-F', system: 'SPR', floor: 'G/F', roomType: 'Control Valve', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 ) SPR', hasDN: true }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '---', '✓', '✓', '---'],
          defaultRemark: 'A1 key'
        },
        {
          id: 36, phase: 'PCD', phaseGroup: 'p3-pcd',
          roomNo: 'QR905-F', system: 'F.S', floor: '9/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 )', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 37, phase: 'PCD', phaseGroup: 'p3-pcd',
          roomNo: 'RR21-F', system: 'PCD', floor: 'P/F F.S Control Room', roomType: '', fullBottomLine: true,
          unitLines: [], readingMode: 'check',
          gauges: [],
          defaultChecks: ['✓', '---', '✓', '✓', '---', '✓', '✓', '---'],
          defaultRemark: 'A1 key'
        },
        {
          id: 38, phase: 'PCD', phaseGroup: 'p3-pcd',
          roomNo: 'RR02-F', system: 'SPR', floor: 'G/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'High Zone', hasDN: true },
            { label: 'Low Zone', hasDN: true }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 39, phase: '7', phaseGroup: 'p3-7',
          roomNo: 'YY1601-F', system: 'SPR , F.S', floor: '16/F', roomType: 'Pump Rm', roomTypeUnderline: true,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1) High Zone', hasDN: false },
            { label: '2) Low Zone', hasDN: false },
            { label: '3 ) F.S', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 40, phase: '7', phaseGroup: 'p3-7',
          roomNo: 'Y092-F', system: 'SFH', floor: 'B/F', roomType: 'Street Hydrant', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1 )', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 41, phase: '7', phaseGroup: 'p3-7',
          roomNo: 'YY010 b-F', system: 'SPR , F.S', floor: 'G/F', roomType: 'Transfer Pump', roomTypeUnderline: false,
          unitLines: [], readingMode: 'check',
          gauges: [],
          defaultChecks: ['✓', '✓', '✓', '✓', '---', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 42, phase: '7', phaseGroup: 'p3-7',
          roomNo: 'YY208-F', system: 'F.S , SPR', floor: 'P/F', roomType: 'Booster Pump', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: '1) F.S', hasDN: false },
            { label: '2) SPR', hasDN: false }
          ],
          defaultChecks: ['✓', '✓', '✓', '✓', '✓', '✓', '✓', '✓'],
          defaultRemark: ''
        },
        {
          id: 43, phase: '7', phaseGroup: 'p3-7',
          roomNo: 'YY212-F', system: 'Y Core', floor: 'P/F F.S Control Room', roomType: '', fullBottomLine: true,
          unitLines: [], readingMode: 'check',
          gauges: [],
          defaultChecks: ['✓', '✓', '✓', '✓', '---', '✓', '✓', '---'],
          defaultRemark: 'A1 key'
        },
        {
          id: 44, phase: '7', phaseGroup: 'p3-7',
          roomNo: 'YY215-F', system: '( SPR )', floor: 'P/F', roomType: 'Pre - Action', roomTypeUnderline: true,
          unitLines: [], readingMode: 'gauges',
          gauges: [
            { label: 'SPR', hasDN: true },
            { label: 'Air', hasDN: false }
          ],
          defaultChecks: ['✓', '---', '---', '---', '---', '✓', '✓', '---'],
          defaultRemark: ''
        },
        {
          id: 45, phase: 'ITC\n2', phaseGroup: 'p3-itc2',
          roomNo: 'MN001h-f', system: 'SPR', floor: 'G/F', roomType: 'Control Valve', roomTypeUnderline: false,
          unitLines: ['(Lb)', '(psi)'], readingMode: 'gauges',
          gauges: [
            { label: 'SPR', hasDN: true }
          ],
          defaultChecks: ['---', '✓', '---', '---', '✓', '✓', '✓', '---'],
          defaultRemark: ''
        }
      ]
    }
  ];

  // 取得全部 45 個泵房的扁平陣列
  const ALL_ROOMS = PAGES.flatMap(p => p.rooms.map(r => ({ ...r, pageNo: p.pageNo })));

  // 建立空白或預設值表單資料
  function createEmptyRecord(options = {}) {
    const now = new Date();
    const year = String(options.year || now.getFullYear());
    const month = String(options.month || (now.getMonth() + 1));
    const day = String(options.day || now.getDate());
    const fillDefaults = options.fillDefaults !== false;

    const entries = {};
    ALL_ROOMS.forEach(room => {
      entries[room.id] = {
        time: '',
        readings: room.gauges.map(() => ''),
        readingCheck: room.readingMode === 'check' ? (fillDefaults ? '✓' : '') : '',
        readingNote: '',
        checks: fillDefaults ? [...room.defaultChecks] : Array(CHECK_COLUMNS.length).fill(''),
        qty: { eLight: '', nLight: '' },
        remark: fillDefaults ? room.defaultRemark : ''
      };
    });

    return {
      id: 'rec-' + Date.now(),
      recordTitle: `${year}年${month}月 消防系統巡查泵房記錄`,
      companyName: 'RNB Engineering Hong Kong Limited 創基工程',
      year,
      reportTitleZh: `香港理工大學 ${year} 年消防系統巡查泵房記錄`,
      reportTitleEn: 'Fire Protection System Pump House Inspection Record',
      pageDates: {
        1: { month, day },
        2: { month, day },
        3: { month, day }
      },
      reportedByOrg: 'RNB Engineering Hong Kong Limited 創基工程',
      reportedByName: 'O HO KWAN',
      reportedBySign: '',
      receivedByOrg: '香港理工大學職員',
      receivedByName: 'Chu Hiu Lung/OR KA HO',
      receivedBySign: '',
      entries,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  // 示範記錄：完整重現原 PDF (2026年10月28–30日) 的內容
  function createSampleRecord() {
    const rec = createEmptyRecord({ year: '2026', month: '10', day: '28', fillDefaults: true });
    rec.id = 'sample-2026-10';
    rec.recordTitle = '2026年10月 巡查記錄 (原PDF範本)';
    rec.pageDates = {
      1: { month: '10', day: '28' },
      2: { month: '10', day: '29' },
      3: { month: '10', day: '30' }
    };
    rec.createdAt = '2026-10-30T17:15:00.000Z';
    rec.updatedAt = '2026-10-30T17:15:00.000Z';

    const sampleData = {
      // Page 1
      1: { time: '11:25', readings: ['152', '155', '148', '155'] },
      2: { time: '11:30', readings: ['110', '112'] },
      3: { time: '09:45', readings: ['123'] },
      4: { time: '10:05', readings: ['150', '34'] },
      5: { time: '10:35', readings: ['215', '22'] },
      6: { time: '10:55', readingCheck: '✓' },
      7: { time: '11:25', readings: ['150', '152', '152', '150'] },
      8: { time: '11:45', readings: ['138', '149'] },
      9: { time: '12:15', readings: ['108', '30'] },
      10: { time: '13:45', readings: ['127', '94'] },
      11: { time: '14:15', readings: ['8.5', '7.7', '7.6', '8.3', '8.0', '43'] },
      12: { time: '14:35', readings: ['141'] },
      13: { time: '15:05', readingCheck: '✓', remark: 'A1 key' },
      14: { time: '15:25', readings: ['110', '115', '174'], remark: 'A1 key' },
      15: { time: '15:55', readings: ['172', '118'] },
      16: { time: '16:15', readings: ['195'] },
      17: { time: '16:45', readings: ['198'] },
      18: { time: '17:05', readings: ['73', '85', '92'] },

      // Page 2
      19: { time: '08:35', readings: ['95', '64'] },
      20: { time: '08:50', readings: ['140', '65'], remark: 'A1 key' },
      21: { time: '09:05', readings: ['105', '125'], remark: 'A1 key' },
      22: { time: '09:25', readings: ['98'] },
      23: { time: '09:40', readings: ['42', '94'] },
      24: { time: '09:55', readings: ['114'] },
      25: { time: '10:15', readings: ['102'] },
      26: { time: '10:30', readings: ['167', '168', '168', '167', '168'] },
      27: { time: '10:45', readings: ['91'] },
      28: { time: '11:05', readings: ['105', '102', '102', '100'] },
      29: { time: '11:20', readingCheck: '✓', remark: 'A1 key' },
      30: { time: '11:35', readings: ['158', '17'], qty: { eLight: '/1', nLight: '' } },
      31: { time: '11:55', readings: ['118', '30'], qty: { eLight: '', nLight: '1 /' } },
      32: { time: '12:10', readings: ['135', '34'] },

      // Page 3
      33: { time: '13:35', readings: ['87'] },
      34: { time: '13:55', readings: ['142'] },
      35: { time: '14:10', readings: ['72'], remark: 'A1 key' },
      36: { time: '14:25', readings: ['106'] },
      37: { time: '14:45', readingCheck: '✓', remark: 'A1 key' },
      38: { time: '15:00', readings: ['158', '126'] },
      39: { time: '15:15', readings: ['132', '92', '85'] },
      40: { time: '15:35', readings: ['105'] },
      41: { time: '15:50', readingCheck: '✓' },
      42: { time: '16:05', readings: ['0', '0'], readingNote: 'Priming valve close' },
      43: { time: '16:25', readingCheck: '✓', remark: 'A1 key' },
      44: { time: '16:40', readings: ['180', '27'] },
      45: { time: '16:55', readings: ['152'] }
    };

    Object.entries(sampleData).forEach(([id, patch]) => {
      const target = rec.entries[id];
      if (!target) return;
      if (patch.time !== undefined) target.time = patch.time;
      if (patch.readings !== undefined) target.readings = patch.readings;
      if (patch.readingCheck !== undefined) target.readingCheck = patch.readingCheck;
      if (patch.readingNote !== undefined) target.readingNote = patch.readingNote;
      if (patch.qty !== undefined) target.qty = { ...target.qty, ...patch.qty };
      if (patch.remark !== undefined) target.remark = patch.remark;
    });

    return rec;
  }

  return {
    CHECK_COLUMNS,
    STATUS_OPTIONS,
    PAGES,
    ALL_ROOMS,
    createEmptyRecord,
    createSampleRecord
  };
})();
