export type TextWidthMeasurer = (text: string) => number;

type ColumnMinimumOptions = {
  header: string;
  values: Array<string | null | undefined>;
  measureText: TextWidthMeasurer;
  cellPadding?: number;
  headerAllowance?: number;
  contentAdornment?: number;
  safety?: number;
  floor?: number;
};

export function calculateColumnMinimum({
  header,
  values,
  measureText,
  cellPadding = 28,
  headerAllowance = 8,
  contentAdornment = 0,
  safety = 4,
  floor = 48,
}: ColumnMinimumOptions) {
  const headerWidth = measureText(header) + headerAllowance;
  const contentWidth = values.reduce((widest, value) => {
    if (!value) return widest;
    return Math.max(widest, measureText(value) + contentAdornment);
  }, 0);

  return Math.max(floor, Math.ceil(Math.max(headerWidth, contentWidth) + cellPadding + safety));
}

export function createCanvasTextMeasurer(font: string): TextWidthMeasurer {
  if (typeof document === "undefined") return (text) => text.length * 8;

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return (text) => text.length * 8;
  context.font = font;

  return (text) => context.measureText(text).width;
}
