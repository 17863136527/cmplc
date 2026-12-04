const ROPS_CODE_WITH_DESC_RE = /^\s*CODE\s*(\d+)\s*(?:[（(][^）)]*[）)])?\s*$/i;

export const ROPS_COMPONENT_TYPE_NAME = "翻车保护结构(ROPS)";

export const normalizeRopsKind = (value: string | null | undefined): string => {
  const cleaned = (value || "").trim();
  if (!cleaned) return "";
  const matched = ROPS_CODE_WITH_DESC_RE.exec(cleaned);
  return matched ? `CODE ${matched[1]}` : cleaned;
};
