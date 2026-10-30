import type {
  AnnualReviewRecord,
  AnnualReviewStatusKind,
  Certificate,
  CertificateType,
} from "../types";

export type AnnualReviewStatus = {
  kind: AnnualReviewStatusKind;
  label: string;
  color: "success" | "warning" | "danger" | "neutral";
  daysLeft: number | null;
  nextDueDate: string | null;
  anchorDate: string | null;
  intervalMonths: number | null;
  reminderDays: number | null;
  source: "type" | "custom" | "disabled";
};

const formatDate = (date: Date) => {
  const year = date.getFullYear().toString().padStart(4, "0");
  const month = (date.getMonth() + 1).toString().padStart(2, "0");
  const day = date.getDate().toString().padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return formatDate(date) === value ? date : null;
};

export const addMonthsClamped = (value: string, months: number) => {
  const date = parseDate(value);
  if (!date || !Number.isInteger(months)) return null;
  const targetMonth = date.getMonth() + months;
  const targetYear = date.getFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  return formatDate(new Date(targetYear, normalizedMonth, Math.min(date.getDate(), lastDay)));
};

const disabledStatus = (): AnnualReviewStatus => ({
  kind: "disabled",
  label: "未启用年审",
  color: "neutral",
  daysLeft: null,
  nextDueDate: null,
  anchorDate: null,
  intervalMonths: null,
  reminderDays: null,
  source: "disabled",
});

export function getAnnualReviewStatus(
  certificate: Certificate,
  certificateType: CertificateType | undefined,
  records: AnnualReviewRecord[],
  now = new Date(),
): AnnualReviewStatus {
  if (certificate.annual_review_policy === "disabled") return disabledStatus();

  const isCustom = certificate.annual_review_policy === "custom";
  if (!isCustom && !certificateType?.annual_review_enabled) return disabledStatus();

  const intervalMonths = isCustom
    ? certificate.annual_review_interval_months
    : certificateType?.annual_review_interval_months ?? null;
  const reminderDays = isCustom
    ? certificate.annual_review_reminder_days
    : certificateType?.annual_review_reminder_days ?? null;
  const anchorDate = certificate.annual_review_anchor_date || certificate.issue_date;
  const source = isCustom ? "custom" as const : "type" as const;

  if (!anchorDate || !parseDate(anchorDate) || intervalMonths === null || reminderDays === null) {
    return {
      kind: "missing_date",
      label: "待补下证日期",
      color: "warning",
      daysLeft: null,
      nextDueDate: null,
      anchorDate: anchorDate || null,
      intervalMonths,
      reminderDays,
      source,
    };
  }

  const latestRecord = records
    .filter((record) => record.certificate_id === certificate.id)
    .filter((record) => parseDate(record.scheduled_due_date))
    .sort((left, right) => right.scheduled_due_date.localeCompare(left.scheduled_due_date))[0];
  const nextDueDate = addMonthsClamped(
    latestRecord?.scheduled_due_date || anchorDate,
    intervalMonths,
  );
  if (!nextDueDate) return disabledStatus();

  const due = parseDate(nextDueDate) as Date;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((due.getTime() - today.getTime()) / 86400000);
  if (daysLeft < 0) {
    return {
      kind: "overdue",
      label: `年审逾期 ${Math.abs(daysLeft)} 天`,
      color: "danger",
      daysLeft,
      nextDueDate,
      anchorDate,
      intervalMonths,
      reminderDays,
      source,
    };
  }
  if (daysLeft <= reminderDays) {
    return {
      kind: "due_soon",
      label: `年审剩余 ${daysLeft} 天`,
      color: "warning",
      daysLeft,
      nextDueDate,
      anchorDate,
      intervalMonths,
      reminderDays,
      source,
    };
  }
  return {
    kind: "normal",
    label: `年审正常，剩余 ${daysLeft} 天`,
    color: "success",
    daysLeft,
    nextDueDate,
    anchorDate,
    intervalMonths,
    reminderDays,
    source,
  };
}
