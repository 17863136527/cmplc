import { useDeferredValue, useEffect, useMemo, type Dispatch, type SetStateAction } from "react";
import type { AnnualReviewRecord, Certificate, CertificateLink, CertificateType, Regulation, TirePairing } from "../types";
import type { TableKey } from "../constants";
import { createTirePairingMap, isEmarkTireCertificateRecord, isWholeCertificate, matchesCertificateTypeFilters } from "../domain/certificates";
import { calculateColumnMinimum, createCanvasTextMeasurer } from "../utils/columnWidths";
import { searchTextMatches } from "../utils/search";
import { clampPage, DEFAULT_PAGE_SIZE, getPageCount, paginateItems } from "../utils/pagination";
import { getAnnualReviewStatus as calculateAnnualReviewStatus } from "../domain/annualReview";
import { useBusinessDate } from "./useBusinessDate";

type WorkspaceViewModelOptions = {
  certificates: Certificate[];
  regulations: Regulation[];
  certificateTypes: CertificateType[];
  certificateLinks: CertificateLink[];
  tirePairings: TirePairing[];
  annualReviewRecords: AnnualReviewRecord[];
  editingCertificate: Certificate | null;
  searchQuery: string;
  selectedCategory: string;
  selectedRegion: string;
  selectedType: string;
  selectedEmarkCategory: string;
  selectedComponentType: string;
  selectedComponentDetail: string;
  selectedRopsKind: string;
  selectedPlatform: string;
  selectedBusinessType?: string;
  selectedCertCategory?: string;
  selectedCreatedBy?: string;
  annualReviewFocus: boolean;
  placeholderOnly?: boolean;
  selectedCertificateIds: number[];
  selectedRegulationIds: number[];
  certificatePage: number;
  regulationPage: number;
  setCertificatePage: Dispatch<SetStateAction<number>>;
  setRegulationPage: Dispatch<SetStateAction<number>>;
};

function getCertificateStatus(certificate: Certificate, certificateTypes: CertificateType[], today: string) {
  if (certificate.is_placeholder) {
    return { status: "placeholder", label: "待补充", color: "placeholder", daysLeft: null };
  }
  if (!certificate.expiry_date) {
    return { status: "active", label: "长期有效", color: "success", daysLeft: null };
  }
  const type = certificateTypes.find((item) => item.id === certificate.type_id);
  const reminderDays = type?.reminder_days ?? 90;
  const expiry = new Date(`${certificate.expiry_date}T00:00:00`);
  const now = new Date(`${today}T00:00:00`);
  const diffDays = Math.round((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { status: "expired", label: `已过期 ${Math.abs(diffDays)} 天`, color: "danger", daysLeft: diffDays };
  }
  if (diffDays <= reminderDays) {
    return { status: "expiring", label: `临期剩 ${diffDays} 天`, color: "warning", daysLeft: diffDays };
  }
  return { status: "active", label: `正常剩 ${diffDays} 天`, color: "success", daysLeft: diffDays };
}

export function useWorkspaceViewModel({
  certificates,
  regulations,
  certificateTypes,
  certificateLinks,
  tirePairings,
  annualReviewRecords,
  editingCertificate,
  searchQuery,
  selectedCategory,
  selectedRegion,
  selectedType,
  selectedEmarkCategory,
  selectedComponentType,
  selectedComponentDetail,
  selectedRopsKind,
  selectedPlatform,
  selectedBusinessType = "",
  selectedCertCategory = "",
  selectedCreatedBy = "",
  annualReviewFocus,
  placeholderOnly = false,
  selectedCertificateIds,
  selectedRegulationIds,
  certificatePage,
  regulationPage,
  setCertificatePage,
  setRegulationPage,
}: WorkspaceViewModelOptions) {
  const today = useBusinessDate();
  const processedCertificates = useMemo(() => certificates.map((certificate) => ({
    ...certificate,
    statusInfo: getCertificateStatus(certificate, certificateTypes, today),
    annualReviewStatus: calculateAnnualReviewStatus(
      certificate,
      certificateTypes.find((item) => item.id === certificate.type_id),
      annualReviewRecords,
      new Date(`${today}T00:00:00`),
    ),
  })), [annualReviewRecords, certificates, certificateTypes, today]);

  const measureColumnText = useMemo(() => {
    const fontFamily = typeof document === "undefined"
      ? "sans-serif"
      : getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "sans-serif";
    return createCanvasTextMeasurer(`600 13px ${fontFamily}`);
  }, []);
  const columnMinimums = useMemo<Record<TableKey, Record<string, number>>>(() => ({
    regulations: {
      select: 44,
      title: 48,
      region: calculateColumnMinimum({ header: "适用地区／体系", values: regulations.map((item) => item.region), contentAdornment: 22, measureText: measureColumnText }),
      category: calculateColumnMinimum({ header: "法规分类", values: regulations.map((item) => item.category), measureText: measureColumnText }),
      attachment: 48,
      actions: 96,
    },
    certificates: {
      businessType: calculateColumnMinimum({ header: "业务类型", values: processedCertificates.map((item) => item.business_type), measureText: measureColumnText }),
      select: 44,
      name: 48,
      number: 48,
      type: calculateColumnMinimum({ header: "类型", values: processedCertificates.map((item) => item.type_name), contentAdornment: 22, measureText: measureColumnText }),
      category: calculateColumnMinimum({ header: "整理分类", values: processedCertificates.map((item) => item.category), measureText: measureColumnText }),
      platform: 48,
      expiry: calculateColumnMinimum({ header: "有效期截止", values: processedCertificates.map((item) => item.expiry_date || "长期有效"), measureText: measureColumnText }),
      annualReview: calculateColumnMinimum({ header: "下次年审", values: processedCertificates.flatMap((item) => [item.annualReviewStatus.nextDueDate, item.annualReviewStatus.label]), contentAdornment: 22, measureText: measureColumnText }),
      status: calculateColumnMinimum({ header: "状态提醒", values: processedCertificates.map((item) => item.statusInfo.label), contentAdornment: 22, measureText: measureColumnText }),
      attachment: 48,
      actions: 96,
    },
  }), [measureColumnText, processedCertificates, regulations]);

  const deferredSearchQuery = useDeferredValue(searchQuery);
  const filteredCertificates = useMemo(() => processedCertificates.filter((certificate) => {
    const matchesSearch = !deferredSearchQuery.trim()
      || searchTextMatches(certificate.name, deferredSearchQuery)
      || searchTextMatches(certificate.number, deferredSearchQuery)
      || searchTextMatches(certificate.notes, deferredSearchQuery)
      || searchTextMatches(certificate.model_type, deferredSearchQuery)
      || searchTextMatches(certificate.model_variant, deferredSearchQuery)
      || searchTextMatches(certificate.rops_kind, deferredSearchQuery)
      || searchTextMatches(certificate.tire_code, deferredSearchQuery)
      || searchTextMatches(certificate.tire_ply_rating, deferredSearchQuery)
      || searchTextMatches(certificate.manufacturer, deferredSearchQuery)
      || searchTextMatches(certificate.component_type, deferredSearchQuery)
      || searchTextMatches(certificate.component_detail, deferredSearchQuery);
    return matchesSearch
      && matchesCertificateTypeFilters(certificate, certificateTypes, {
        selectedType,
        selectedEmarkCategory,
        selectedComponentType,
        selectedComponentDetail,
        selectedRopsKind,
      })
      && (!selectedPlatform || searchTextMatches(certificate.platform, selectedPlatform))
      && (!selectedBusinessType || certificate.business_type === selectedBusinessType)
      && (!selectedCertCategory || certificate.category === selectedCertCategory)
      && (!selectedCreatedBy || searchTextMatches(certificate.created_by_name, selectedCreatedBy) || searchTextMatches(certificate.created_by_username, selectedCreatedBy))
      && (!annualReviewFocus || ["overdue", "due_soon", "missing_date"].includes(certificate.annualReviewStatus.kind))
      && (!placeholderOnly || Boolean(certificate.is_placeholder));
  }), [annualReviewFocus, certificateTypes, deferredSearchQuery, placeholderOnly, processedCertificates, selectedBusinessType, selectedCertCategory, selectedComponentDetail, selectedComponentType, selectedCreatedBy, selectedEmarkCategory, selectedPlatform, selectedRopsKind, selectedType]);
  const filteredRegulations = useMemo(() => regulations.filter((regulation) => {
    const matchesSearch = regulation.title.toLowerCase().includes(deferredSearchQuery.toLowerCase())
      || (regulation.description || "").toLowerCase().includes(deferredSearchQuery.toLowerCase());
    return matchesSearch
      && (!selectedRegion || regulation.region === selectedRegion)
      && (!selectedCategory || regulation.category === selectedCategory);
  }), [deferredSearchQuery, regulations, selectedCategory, selectedRegion]);

  const safeCertificatePage = clampPage(certificatePage, filteredCertificates.length, DEFAULT_PAGE_SIZE);
  const safeRegulationPage = clampPage(regulationPage, filteredRegulations.length, DEFAULT_PAGE_SIZE);
  const paginatedCertificates = useMemo(
    () => paginateItems(filteredCertificates, safeCertificatePage, DEFAULT_PAGE_SIZE),
    [filteredCertificates, safeCertificatePage],
  );
  const paginatedRegulations = useMemo(
    () => paginateItems(filteredRegulations, safeRegulationPage, DEFAULT_PAGE_SIZE),
    [filteredRegulations, safeRegulationPage],
  );
  useEffect(() => setCertificatePage((page) => clampPage(page, filteredCertificates.length, DEFAULT_PAGE_SIZE)), [filteredCertificates.length, setCertificatePage]);
  useEffect(() => setRegulationPage((page) => clampPage(page, filteredRegulations.length, DEFAULT_PAGE_SIZE)), [filteredRegulations.length, setRegulationPage]);

  const certificateById = useMemo(() => new Map(
    certificates.filter((item) => typeof item.id === "number").map((item) => [item.id as number, item]),
  ), [certificates]);
  const pairedTireIdByCertificateId = useMemo(
    () => createTirePairingMap(tirePairings),
    [tirePairings],
  );
  const editingId = editingCertificate?.id;
  const pairableTireOptions = useMemo(() => certificates.filter((certificate) => {
    if (typeof certificate.id !== "number" || certificate.id === editingId) return false;
    if (!isEmarkTireCertificateRecord(certificate)) return false;
    const pairedId = pairedTireIdByCertificateId.get(certificate.id);
    return typeof pairedId !== "number" || pairedId === editingId;
  }), [certificates, editingId, pairedTireIdByCertificateId]);

  return {
    processedCertificates,
    filteredCertificates,
    filteredRegulations,
    paginatedCertificates,
    paginatedRegulations,
    safeCertificatePage,
    safeRegulationPage,
    certificatePageCount: getPageCount(filteredCertificates.length, DEFAULT_PAGE_SIZE),
    regulationPageCount: getPageCount(filteredRegulations.length, DEFAULT_PAGE_SIZE),
    columnMinimums,
    selectedTotal: selectedCertificateIds.length + selectedRegulationIds.length,
    filteredCertificateIds: filteredCertificates.map((item) => item.id).filter((id): id is number => typeof id === "number"),
    visibleCertificateIds: paginatedCertificates.map((item) => item.id).filter((id): id is number => typeof id === "number"),
    visibleRegulationIds: paginatedRegulations.map((item) => item.id).filter((id): id is number => typeof id === "number"),
    allVisibleCertificatesSelected: paginatedCertificates.length > 0 && paginatedCertificates.every((item) => typeof item.id === "number" && selectedCertificateIds.includes(item.id)),
    allVisibleRegulationsSelected: paginatedRegulations.length > 0 && paginatedRegulations.every((item) => typeof item.id === "number" && selectedRegulationIds.includes(item.id)),
    subordinateCertificateOptions: certificates.filter((item) => typeof item.id === "number" && !isWholeCertificate(item)),
    wholeCertificateOptions: certificates.filter((item) => typeof item.id === "number" && isWholeCertificate(item)),
    pairableTireOptions,
    certificateById,
    getStatus: (certificate: Certificate) => getCertificateStatus(certificate, certificateTypes, today),
    getPairedTireCertificate: (certificateId?: number) => {
      if (typeof certificateId !== "number") return null;
      const pairedId = pairedTireIdByCertificateId.get(certificateId);
      return typeof pairedId === "number" ? certificateById.get(pairedId) || null : null;
    },
    getLinkedComponentCertificates: (certificateId?: number) => typeof certificateId === "number"
      ? certificateLinks.filter((link) => link.whole_certificate_id === certificateId).map((link) => certificateById.get(link.component_certificate_id)).filter((item): item is Certificate => Boolean(item))
      : [],
    getParentWholeCertificates: (certificateId?: number) => typeof certificateId === "number"
      ? certificateLinks.filter((link) => link.component_certificate_id === certificateId).map((link) => certificateById.get(link.whole_certificate_id)).filter((item): item is Certificate => Boolean(item))
      : [],
    dashboardAlerts: processedCertificates
      .filter((item) => item.statusInfo.status === "expired" || item.statusInfo.status === "expiring")
      .sort((left, right) => (left.statusInfo.daysLeft ?? 99999) - (right.statusInfo.daysLeft ?? 99999))
      .slice(0, 20),
    annualReviewAlerts: processedCertificates
      .filter((item) => ["overdue", "due_soon", "missing_date"].includes(item.annualReviewStatus.kind))
      .sort((left, right) => {
        const priority = { overdue: 0, missing_date: 1, due_soon: 2 } as Record<string, number>;
        const kindDifference = (priority[left.annualReviewStatus.kind] ?? 9) - (priority[right.annualReviewStatus.kind] ?? 9);
        return kindDifference || (left.annualReviewStatus.daysLeft ?? 99999) - (right.annualReviewStatus.daysLeft ?? 99999);
      })
      .slice(0, 20),
    stats: {
      total: processedCertificates.length,
      expired: processedCertificates.filter((item) => item.statusInfo.status === "expired").length,
      expiring: processedCertificates.filter((item) => item.statusInfo.status === "expiring").length,
      active: processedCertificates.filter((item) => item.statusInfo.status === "active").length,
      placeholderCount: processedCertificates.filter((item) => Boolean(item.is_placeholder)).length,
      regsCount: regulations.length,
      annualReviewAttention: processedCertificates.filter((item) => ["overdue", "due_soon", "missing_date"].includes(item.annualReviewStatus.kind)).length,
    },
  };
}
