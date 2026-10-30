export const normalizeSearchText = (value: string | null | undefined) =>
  (value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\-_/\\.,，。:：;；()[\]（）【】{}<>《》"'“”‘’+]+/g, "");

export const getSearchDigits = (value: string | null | undefined) => (value || "").replace(/\D/g, "");

export const searchTextMatches = (value: string | null | undefined, query: string) => {
  const source = value || "";
  if (!source || !query) return false;
  const rawSource = source.normalize("NFKC").toLowerCase();
  const rawQuery = query.normalize("NFKC").toLowerCase();
  if (rawSource.includes(rawQuery)) return true;

  const normalizedSource = normalizeSearchText(source);
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery && normalizedSource.includes(normalizedQuery)) return true;

  const queryDigits = getSearchDigits(query);
  return queryDigits.length >= 3 && getSearchDigits(source).includes(queryDigits);
};
