export type AppTab = "dashboard" | "regulations" | "certificates" | "settings" | "operation-logs";

export type TableKey = "regulations" | "certificates";

export const COLUMN_WIDTH_STORAGE_KEY = "agri-compliance.columnWidths.v2";

export const DEFAULT_COLUMN_WIDTHS: Record<TableKey, Record<string, number>> = {
  regulations: {
    select: 44,
    title: 260,
    region: 112,
    category: 120,
    importedAt: 150,
    importedBy: 110,
    attachment: 190,
    actions: 96,
  },
  certificates: {
    businessType: 112,
    select: 44,
    name: 240,
    number: 180,
    type: 140,
    category: 112,
    platform: 120,
    expiry: 124,
    annualReview: 168,
    status: 124,
    importedAt: 150,
    importedBy: 110,
    attachment: 160,
    actions: 96,
  },
};

export const CERTIFICATE_CATEGORIES = ["整车认证", "机具认证", "零部件认证", "发动机认证", "排放认证"];
export const BUSINESS_TYPES = ["收获机", "拖拉机"] as const;
export const EAC_CERTIFICATE_TYPE_NAME = "俄罗斯CU认证";

export const REGULATION_CATEGORIES = ["整车", "机具", "零部件", "安全结构", "排放/噪声", "其他法规"];

export const REGULATION_REGIONS = [
  { value: "欧盟", label: "欧盟 (e-mark/CE)" },
  { value: "俄罗斯", label: "俄罗斯 (CU/EAC)" },
  { value: "巴西", label: "巴西 (MAR-1)" },
  { value: "中国", label: "中国 (stage IV)" },
  { value: "经合组织", label: "经合组织 (OECD)" },
  { value: "ISO", label: "ISO（国际标准）" },
  { value: "其他", label: "其他地区／体系" },
];

export const PLATFORMS = [
  "P1000",
  "P2000",
  "P3000",
  "P4000",
  "P4000L",
  "F3000",
  "F4000",
  "M2000",
  "M3000",
  "M4000/M5000",
  "M6000",
  "M7000",
  "M8000",
  "E8000",
];

export const ROPS_KIND_OPTIONS = [
  "CODE 4",
  "CODE 6",
  "CODE 7",
];

export const EMARK_CERTIFICATE_TYPE_NAME = "欧盟emark认证";
export const ROPS_OECD_CERTIFICATE_TYPE_NAME = "ROPS OECD认证";
export const COC_CERTIFICATE_TYPE_NAME = "整机COC文件";
export const EMARK_CERTIFICATE_CATEGORIES = ["整机证书", "零部件证书"] as const;

export const EMARK_COMPONENT_TYPES = [
  "发动机",
  "座椅",
  "喇叭",
  "后视镜",
  "玻璃",
  "翻车保护结构(ROPS)",
  "落物保护结构(FOPS)",
  "机械联结装置",
  "安全带",
  "轮胎",
  "灯具",
] as const;

export const EMARK_COMPONENT_DETAIL_OPTIONS: Readonly<Record<string, readonly string[]>> = {
  "机械联结装置": ["牵引", "拖挂"],
  "翻车保护结构(ROPS)": ROPS_KIND_OPTIONS,
  "玻璃": ["前挡风玻璃", "其他玻璃"],
  "灯具": [
    "前照灯",
    "后照灯",
    "前位置灯",
    "后位置灯",
    "前制动灯",
    "后制动灯",
    "前转向灯",
    "后转向灯",
    "日行灯",
    "牌照灯",
    "回复反射器",
    "后位置灯+后刹车灯",
    "后刹车灯+后位置灯+后转向灯",
    "前位置灯+前转向灯",
  ],
};

export const DRAG_ACTIVATION_DELAY_MS = 300;
export const DRAG_MOVE_TOLERANCE_PX = 6;

export const OPERATION_ACTION_LABELS: Record<string, string> = {
  upload: "上传",
  download: "下载",
  delete: "删除",
  preview: "在线预览",
};

export const OPERATION_TARGET_LABELS: Record<string, string> = {
  certificate: "证书",
  regulation: "法规",
  package: "分享包",
  attachment: "附件",
};
