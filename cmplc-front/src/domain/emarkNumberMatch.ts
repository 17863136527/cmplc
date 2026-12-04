import { EMARK_COMPONENT_TYPES } from "../constants";
import type { Certificate } from "../types";
import { isWholeCertificate } from "./certificates";
import { getSearchDigits, searchTextMatches } from "../utils/search";

const SIMILARITY_SEPARATORS = /[-_./\\·—–*]/g;

export type EmarkNumberKind = "eu_e" | "unece_E" | "generic";

export interface ParsedEmarkNumber {
  raw: string;
  normalized: string;
  similarityKey: string;
  kind: EmarkNumberKind;
  country: string | null;
  regulation: string | null;
  amendment: string | null;
  approvalCore: string | null;
  approvalCoreNoZero: string | null;
  extension: string | null;
}

export type FuzzyMatchKind =
  | "exact"
  | "format"
  | "version"
  | "regulation_core"
  | "number_partial"
  | "text";

export interface CertificateFuzzyMatch {
  certificate: Certificate;
  score: number;
  matchKind: FuzzyMatchKind;
  reasonLabel: string;
}

export interface ExtractedNumberEntry {
  number: string;
  inferredComponentType: string;
}

export const normalizeCertificateNumber = (value: string): string =>
  (value || "").normalize("NFKC").toLowerCase().replace(/\s+/g, "");

export const certificateSimilarityKey = (value: string): string =>
  normalizeCertificateNumber(value).replace(SIMILARITY_SEPARATORS, "");

const stripLeadingZeros = (value: string): string => value.replace(/^0+(?=\d)/, "");

const TRAILING_EXT_RE = /(?:[\s,;/(*-]+(?:ext|rev|corr|ver|version|扩展|修订|版)\.?\s*(\d{1,3})\)?)$/i;

/**
 * 解析大E (UNECE) / 小e (EU) 证书编号的语义结构，用于忽略分隔符、前导零与扩展版本号差异的模糊匹配。
 */
export function parseEmarkNumber(raw: string): ParsedEmarkNumber {
  const trimmed = (raw || "").normalize("NFKC").trim();
  const normalized = normalizeCertificateNumber(trimmed);
  const simKey = certificateSimilarityKey(trimmed);

  const base: ParsedEmarkNumber = {
    raw: trimmed,
    normalized,
    similarityKey: simKey,
    kind: "generic",
    country: null,
    regulation: null,
    amendment: null,
    approvalCore: null,
    approvalCoreNoZero: null,
    extension: null,
  };
  if (!trimmed) return base;

  // 1. 提取尾部显式扩展/版本标注（如 Ext.01 / Rev.2 / 扩展01）
  let working = trimmed.replace(/[（]/g, "(").replace(/[）]/g, ")");
  let explicitExt: string | null = null;
  const extMatch = TRAILING_EXT_RE.exec(working);
  if (extMatch) {
    explicitExt = extMatch[1];
    working = working.slice(0, extMatch.index).trim();
  }
  // 去掉外围国家码括号，如 (E4) 43R-011234 -> E4 43R-011234
  working = working.replace(/^\(\s*([Ee]\s*\d{1,2})\s*\)/, "$1").replace(/^\[\s*([Ee]\s*\d{1,2})\s*\]/, "$1");

  // 2. 尝试解析 大E (UNECE) 格式（优先识别含 R 法规号，避免 43R01/06 中的 01/06 被误判为 EU 指令号）
  //    E4*43R01/06*1234*02 | E11*10R-05*9876*01 | E4 106R-000512 | E4 43R-011234 | 43R-011234 | E4*R43*01*1234*00
  const eceMatch = /^(?:([Ee])\s*(\d{1,2})\s*[*-\s/]*)?(?:(\d{1,3})\s*[Rr]|[Rr]\s*(\d{1,3}))(.*)$/.exec(working);
  if (eceMatch) {
    const country = eceMatch[2] ? stripLeadingZeros(eceMatch[2]) : null;
    const regDigits = stripLeadingZeros(eceMatch[3] || eceMatch[4]);
    const regulation = `${regDigits}r`;
    const rest = (eceMatch[5] || "").trim();

    let series: string | null = null;
    let approvalCore: string | null = null;
    let tailExt: string | null = null;

    if (rest.includes("*")) {
      const segs = rest.split("*").map((s) => s.replace(/^[-/\s]+|[-/\s]+$/g, "")).filter(Boolean);
      const isAmendmentSeries = (token: string) => /^\d{2}(?:[/-]\d{1,2})?$/.test(token);
      if (segs.length >= 3) {
        if (isAmendmentSeries(segs[0])) {
          series = segs[0].toLowerCase();
          approvalCore = segs[1].replace(/[^0-9a-z]/gi, "").toLowerCase() || null;
          if (/^\d{1,3}$/.test(segs[2])) {
            tailExt = segs[2];
          }
        } else {
          approvalCore = segs[0].replace(/[^0-9a-z]/gi, "").toLowerCase() || null;
          if (/^\d{1,3}$/.test(segs[1])) {
            tailExt = segs[1];
          }
        }
      } else if (segs.length === 2) {
        // 仅当第一段是标准2位/XX/YY修正系列且第二段像核心批准号（>=3位或含字母）时视为 series*core，
        // 否则（如 E4*43R*1234*02 的 segs=["1234","02"]）视为 approvalCore*extension
        if (isAmendmentSeries(segs[0]) && (segs[1].length >= 3 || /[a-z]/i.test(segs[1]))) {
          series = segs[0].toLowerCase();
          approvalCore = segs[1].replace(/[^0-9a-z]/gi, "").toLowerCase() || null;
        } else {
          approvalCore = segs[0].replace(/[^0-9a-z]/gi, "").toLowerCase() || null;
          if (/^\d{1,3}$/.test(segs[1])) {
            tailExt = segs[1];
          }
        }
      } else if (segs.length === 1) {
        approvalCore = segs[0].replace(/[^0-9a-z]/gi, "").toLowerCase() || null;
      }
    } else {
      const cleaned = rest.replace(/^[-/\s]+/, "");
      const twoPart = /^(\d{2}(?:[/-]\d{1,2})?)[\s-]+(\d{2,7}[a-z]?)(?:[\s-]+(\d{1,3}))?$/i.exec(cleaned);
      const compactMark = /^(\d{2})(\d{4,6}[a-z]?)$/i.exec(cleaned);
      const plainCore = /^(\d{2,7}[a-z]?)$/i.exec(cleaned);
      if (twoPart) {
        series = twoPart[1].toLowerCase();
        approvalCore = twoPart[2].toLowerCase();
        tailExt = twoPart[3] ?? null;
      } else if (compactMark) {
        series = compactMark[1];
        approvalCore = compactMark[2].toLowerCase();
      } else if (plainCore) {
        approvalCore = plainCore[1].toLowerCase();
      }
    }

    if (approvalCore || country) {
      return {
        ...base,
        kind: "unece_E",
        country,
        regulation,
        amendment: series,
        approvalCore,
        approvalCoreNoZero: approvalCore ? stripLeadingZeros(approvalCore) : null,
        extension: explicitExt ?? tailExt,
      };
    }
  }

  // 3. 尝试解析 小e (EU) 格式：e24*167/2013*00001*00 或 e1*2015/208*2018/829*00123*02
  const euMatch = /^([Ee])\s*(\d{1,2})\s*[*-\s]+(.+)$/.exec(working);
  if (euMatch && /(?:\d{1,4}\/\d{4}|\d{4}\/\d{1,4})/.test(euMatch[3])) {
    const country = stripLeadingZeros(euMatch[2]);
    const parts = euMatch[3]
      .split(/[*]+/)
      .flatMap((seg) => (seg.includes("/") ? [seg] : seg.split(/[\s-]+/)))
      .map((s) => s.trim())
      .filter(Boolean);

    const regIndex = parts.findIndex((p) => /(?:\d{1,4}\/\d{4}|\d{4}\/\d{1,4})/.test(p));
    if (regIndex >= 0) {
      const regulation = parts[regIndex].toLowerCase().replace(/\s+/g, "");
      let cursor = regIndex + 1;
      let amendment: string | null = null;
      if (cursor < parts.length && /(?:\d{1,4}\/\d{4}|\d{4}\/\d{1,4})/.test(parts[cursor])) {
        amendment = parts[cursor].toLowerCase().replace(/\s+/g, "");
        cursor += 1;
      }
      const coreToken = cursor < parts.length ? parts[cursor].replace(/[^0-9a-z]/gi, "").toLowerCase() : null;
      const tailExt = cursor + 1 < parts.length && /^\d{1,3}$/.test(parts[cursor + 1]) ? parts[cursor + 1] : null;
      const approvalCore = coreToken && /\d/.test(coreToken) ? coreToken : null;
      return {
        ...base,
        kind: "eu_e",
        country,
        regulation,
        amendment,
        approvalCore,
        approvalCoreNoZero: approvalCore ? stripLeadingZeros(approvalCore) : null,
        extension: explicitExt ?? tailExt,
      };
    }
  }

  return base;
}

function versionDiffDetail(query: ParsedEmarkNumber, candidate: ParsedEmarkNumber): string {
  if (
    query.extension
    && candidate.extension
    && stripLeadingZeros(query.extension) !== stripLeadingZeros(candidate.extension)
  ) {
    return `同证不同版本 (*${query.extension} ↔ *${candidate.extension})`;
  }
  if (query.amendment && candidate.amendment && query.amendment !== candidate.amendment) {
    return `同证不同修订 (${query.amendment} ↔ ${candidate.amendment})`;
  }
  return "同证不同版本";
}

export function scoreCertificateMatch(
  queryParsed: ParsedEmarkNumber,
  candidate: Certificate,
  candidateParsed?: ParsedEmarkNumber,
): CertificateFuzzyMatch | null {
  const target = candidateParsed ?? parseEmarkNumber(candidate.number);
  const queryRaw = queryParsed.raw;
  if (!queryRaw) return null;

  // 1. 精确匹配
  if (queryParsed.normalized && target.normalized === queryParsed.normalized) {
    return { certificate: candidate, score: 100, matchKind: "exact", reasonLabel: "精确匹配" };
  }

  // 2. 分隔符/格式差异
  if (queryParsed.similarityKey && queryParsed.similarityKey.length >= 4 && target.similarityKey === queryParsed.similarityKey) {
    return { certificate: candidate, score: 95, matchKind: "format", reasonLabel: "分隔符差异" };
  }

  // 3. 大E/小e 同证不同版本号/扩展号/修订段（同国家 + 同法规 + 同核心批准号）
  if (
    queryParsed.regulation
    && queryParsed.approvalCoreNoZero
    && target.regulation === queryParsed.regulation
    && target.approvalCoreNoZero === queryParsed.approvalCoreNoZero
  ) {
    if (queryParsed.country && target.country && queryParsed.country === target.country) {
      return {
        certificate: candidate,
        score: 92,
        matchKind: "version",
        reasonLabel: versionDiffDetail(queryParsed, target),
      };
    }
    // 4. 同法规核心批准号（例如输入铭牌短号省略了国家码，或国家码缺失）
    if (!queryParsed.country || !target.country) {
      return {
        certificate: candidate,
        score: 88,
        matchKind: "regulation_core",
        reasonLabel: "同法规核心号",
      };
    }
    return {
      certificate: candidate,
      score: 85,
      matchKind: "regulation_core",
      reasonLabel: "同法规核心号（国家码不同）",
    };
  }

  // 5. 编号包含 / 核心批准号命中 / 数字序列匹配
  if (queryParsed.normalized.length >= 2 && target.normalized.includes(queryParsed.normalized)) {
    return { certificate: candidate, score: 78, matchKind: "number_partial", reasonLabel: "编号包含" };
  }
  if (
    queryParsed.similarityKey.length >= 3
    && target.similarityKey.includes(queryParsed.similarityKey)
  ) {
    return { certificate: candidate, score: 76, matchKind: "number_partial", reasonLabel: "编号模糊匹配" };
  }
  const queryDigits = getSearchDigits(queryRaw);
  if (queryDigits.length >= 3 && getSearchDigits(candidate.number).includes(queryDigits)) {
    return { certificate: candidate, score: 74, matchKind: "number_partial", reasonLabel: "编号数字匹配" };
  }
  // 同法规前缀过滤（如输入 43R 或 76/2014 或 e24*54）
  if (queryParsed.regulation && target.regulation === queryParsed.regulation && !queryParsed.approvalCoreNoZero) {
    return { certificate: candidate, score: 72, matchKind: "number_partial", reasonLabel: `同法规 ${queryParsed.regulation.toUpperCase()}` };
  }

  // 6. 名称 / 零部件类型 / 细分 / 厂家 / 平台匹配
  const textHit =
    searchTextMatches(candidate.name, queryRaw)
    || searchTextMatches(candidate.component_type, queryRaw)
    || searchTextMatches(candidate.component_detail, queryRaw)
    || searchTextMatches(candidate.manufacturer, queryRaw)
    || searchTextMatches(candidate.platform, queryRaw)
    || searchTextMatches(candidate.tire_code, queryRaw);
  if (textHit) {
    return { certificate: candidate, score: 62, matchKind: "text", reasonLabel: "名称/信息匹配" };
  }

  return null;
}

export function matchSubordinateCertificates(
  query: string,
  allCertificates: Certificate[],
  editingCertificateId?: number | null,
  limit = 8,
): CertificateFuzzyMatch[] {
  const trimmed = (query || "").trim();
  if (!trimmed) return [];
  const queryParsed = parseEmarkNumber(trimmed);
  const matches: CertificateFuzzyMatch[] = [];

  for (const cert of allCertificates) {
    if (typeof cert.id !== "number") continue;
    if (cert.id === editingCertificateId || isWholeCertificate(cert)) continue;
    const hit = scoreCertificateMatch(queryParsed, cert);
    if (hit) matches.push(hit);
  }

  matches.sort((a, b) => b.score - a.score || a.certificate.number.localeCompare(b.certificate.number));
  return matches.slice(0, limit);
}

/**
 * 批量识别场景下的高置信度版本/近似候选（仅召回 score >= 85 的结构化近似/版本差异证书）。
 */
export function findHighConfidenceSimilarSubordinates(
  rawNumber: string,
  subordinates: Array<{ certificate: Certificate; parsed: ParsedEmarkNumber }>,
): CertificateFuzzyMatch[] {
  const queryParsed = parseEmarkNumber(rawNumber);
  if (!queryParsed.normalized) return [];
  const hits: CertificateFuzzyMatch[] = [];
  for (const item of subordinates) {
    if (item.parsed.normalized === queryParsed.normalized) continue;
    const match = scoreCertificateMatch(queryParsed, item.certificate, item.parsed);
    if (match && match.score >= 85) {
      hits.push(match);
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, 3);
}

const COMPONENT_TYPE_KEYWORDS: ReadonlyArray<readonly [string, RegExp]> = [
  ["轮胎", /轮胎|tyre|tire|106r|54\/2014/i],
  ["灯具", /灯具|前照灯|后照灯|位置灯|转向灯|制动灯|刹车灯|日行灯|牌照灯|反射器|lamp|light|headlamp|112r|148r|149r|150r|76\/2014|86r/i],
  ["玻璃", /玻璃|挡风|风挡|glazing|glass|windscreen|43r|43\/2014/i],
  ["座椅", /座椅|seat|25\/2014/i],
  ["后视镜", /后视镜|mirror|46r|46\/2014/i],
  ["发动机", /发动机|engine|96r|97\/2014|1628/i],
  ["喇叭", /喇叭|horn|audible|28r/i],
  ["安全带", /安全带|seat\s*belt|safety\s*belt|16r/i],
  ["翻车保护结构(ROPS)", /rops|翻车保护|防翻架/i],
  ["落物保护结构(FOPS)", /fops|落物保护/i],
  ["机械联结装置", /联结装置|牵引|拖挂|coupling|hitch|55r/i],
];

export function inferComponentTypeFromText(lineText: string): string {
  for (const [type, pattern] of COMPONENT_TYPE_KEYWORDS) {
    if (pattern.test(lineText) && (EMARK_COMPONENT_TYPES as readonly string[]).includes(type)) {
      return type;
    }
  }
  return "";
}

// 从整机证书零部件列表中提取大E / 小e 编号（支持空格、括号、Ext/Rev 后缀）
const EXT_SUFFIX_PATTERN = String.raw`(?:\s*\(?(?:Ext|Rev|Corr)\.?\s*\d{1,3}\)?)?`;
const STRUCTURED_EMARK_PATTERNS: RegExp[] = [
  // 小e 标准式（允许 * 两侧可选空白）：e24*167/2013*00001*00 | e24*76/2014*3301 * 02
  new RegExp(String.raw`(?:\(?[Ee]\s*\d{1,2}\)?\s*\*\s*\d{2,4}\/\d{2,4}(?:\s*\*\s*[0-9A-Za-z/]+){1,4}${EXT_SUFFIX_PATTERN})`, "g"),
  // 大E 星号证书式（允许 * 两侧可选空白）：E4*43R01/06*1234*02 | E11*10R-05*9876*01 | E4*R43*01*1234*00
  new RegExp(String.raw`(?:\(?[Ee]\s*\d{1,2}\)?\s*\*\s*(?:\d{1,3}R|R\d{1,3})[0-9A-Za-z/-]*(?:\s*\*\s*[0-9A-Za-z/-]+){1,3}${EXT_SUFFIX_PATTERN})`, "gi"),
  // 大E 空格/横杠铭牌式：(E4) 43R-011234 | E4 106R-000512 Ext.01 | E1 10R-06 12345 | E13-112R-010234
  new RegExp(String.raw`(?:\(?[Ee]\s*\d{1,2}\)?[\s-]+(?:\d{1,3}R|R\d{1,3})[\s-]*\d{2}(?:[/-]\d{1,2})?[\s-]?\d{3,6}[A-Za-z]?${EXT_SUFFIX_PATTERN})`, "gi"),
  // 无国家码的 ECE 铭牌短号：43R-011234 | 106R-000512
  new RegExp(String.raw`(?<![0-9A-Za-z*])(?:\d{1,3}R-\d{5,8}[A-Za-z]?${EXT_SUFFIX_PATTERN})(?![0-9A-Za-z*])`, "gi"),
];

const NOISE_HEADER_RE = /^(?:序号|编号|证书编号|证书号|证书名称|名称|零部件|部件|部件名称|厂家|生产厂家|备注|类型|分类|有效期|no\.?|item|part|cert(?:ificate)?(?:\s*no\.?)?|remark)$/i;
const PURE_DATE_RE = /^\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?$/;
const PURE_INDEX_RE = /^\d{1,3}[.)、]?$/;

function cleanExtractedToken(token: string): string {
  let cleaned = token
    .normalize("NFKC")
    .trim()
    .replace(/^\d{1,3}[.)、]\s+/, "")
    .replace(/^[\s"'`“”‘’[{【《:：]+/, "")
    .replace(/[\s"'`“”‘’\]}】》,，;；。:：]+$/, "")
    .replace(/\s*\*\s*/g, "*")
    .replace(/\s+/g, " ");
  // 仅当括号不成对时才剥除首尾圆括号，保留 (E4) 或 (Ext.02)
  if (cleaned.startsWith("(") && !cleaned.includes(")")) {
    cleaned = cleaned.slice(1).trim();
  }
  if (cleaned.endsWith(")") && !cleaned.includes("(")) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  return cleaned;
}

function isLikelyPlainCertificateCode(token: string): boolean {
  const cleaned = cleanExtractedToken(token);
  if (cleaned.length < 3) return false;
  if (NOISE_HEADER_RE.test(cleaned)) return false;
  if (PURE_DATE_RE.test(cleaned)) return false;
  if (PURE_INDEX_RE.test(cleaned)) return false;
  if (/[\u4e00-\u9fff]/.test(cleaned)) return false;
  return /[A-Za-z0-9]/.test(cleaned) && /\d/.test(cleaned);
}

function extractStructuredFromSegment(segment: string): string[] {
  const matchedSpans: Array<{ start: number; end: number; text: string }> = [];
  for (const pattern of STRUCTURED_EMARK_PATTERNS) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(segment)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const trailing = segment.slice(end);
      // 若匹配后紧跟星号段说明发生截断，忽略该不完整匹配
      if (/^\s*\*\s*[0-9A-Za-z]/.test(trailing)) continue;
      const overlaps = matchedSpans.some((span) => !(end <= span.start || start >= span.end));
      if (!overlaps) {
        matchedSpans.push({ start, end, text: cleanExtractedToken(match[0]) });
      }
    }
  }
  matchedSpans.sort((a, b) => a.start - b.start);
  return matchedSpans.map((span) => span.text).filter(Boolean);
}

/**
 * 从单条输入、逗号/换行列表、或直接复制的整机证书零部件表格中抽取证书编号与推断的零部件类型。
 */
export function extractCertificateEntriesFromText(raw: string): ExtractedNumberEntry[] {
  const normalizedRaw = (raw || "").normalize("NFKC");
  const lines = normalizedRaw.split(/\r?\n/);
  const results: ExtractedNumberEntry[] = [];

  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine) continue;

    const inferredType = inferComponentTypeFromText(trimmedLine);
    const rawCells = trimmedLine.split(/[\t,，;；]+/);
    if (rawCells.length > 1) {
      for (const rawCell of rawCells) {
        const cellText = rawCell.trim();
        if (!cellText) continue;
        const structured = extractStructuredFromSegment(cellText);
        if (structured.length > 0) {
          for (const num of structured) {
            results.push({
              number: num,
              inferredComponentType: inferredType || inferComponentTypeFromText(num),
            });
          }
          continue;
        }
        const cleaned = cleanExtractedToken(cellText);
        if (isLikelyPlainCertificateCode(cleaned)) {
          results.push({
            number: cleaned,
            inferredComponentType: inferredType || inferComponentTypeFromText(cleaned),
          });
        }
      }
      continue;
    }

    const structured = extractStructuredFromSegment(trimmedLine);
    if (structured.length > 0) {
      for (const num of structured) {
        results.push({
          number: num,
          inferredComponentType: inferredType || inferComponentTypeFromText(num),
        });
      }
      continue;
    }

    const cleaned = cleanExtractedToken(trimmedLine);
    if (!/[\u4e00-\u9fff]/.test(trimmedLine) && cleaned) {
      results.push({
        number: cleaned,
        inferredComponentType: inferredType || inferComponentTypeFromText(cleaned),
      });
    } else if (isLikelyPlainCertificateCode(cleaned)) {
      results.push({
        number: cleaned,
        inferredComponentType: inferredType || inferComponentTypeFromText(cleaned),
      });
    }
  }

  return results;
}

export function isMultiEntryOrTableInput(raw: string): boolean {
  const trimmed = (raw || "").trim();
  if (!trimmed) return false;
  if (/[\r\n\t,，;；]/.test(trimmed)) return true;
  return extractCertificateEntriesFromText(trimmed).length >= 2;
}
