import {
  COC_CERTIFICATE_TYPE_NAME,
  EMARK_CERTIFICATE_TYPE_NAME,
  ROPS_OECD_CERTIFICATE_TYPE_NAME,
  EAC_CERTIFICATE_TYPE_NAME,
} from "../constants";
import type { Certificate, CertificateRole, CertificateType, TirePairing } from "../types";
import { normalizeRopsKind, ROPS_COMPONENT_TYPE_NAME } from "../utils/rops";

export const createTirePairingMap = (pairings: TirePairing[]) => {
  const pairedIds = new Map<number, number>();
  for (const pairing of pairings) {
    pairedIds.set(pairing.tire_certificate_id, pairing.paired_tire_certificate_id);
    pairedIds.set(pairing.paired_tire_certificate_id, pairing.tire_certificate_id);
  }
  return pairedIds;
};

export type CertificateTypeFilterState = {
  selectedType: string;
  selectedEmarkCategory: string;
  selectedComponentType: string;
  selectedComponentDetail: string;
  selectedRopsKind: string;
};

export const isWholeCertificateCategory = (category: string) =>
  category === "整机证书" || category === "整车证书" || category === "整车认证";

// 类型识别以稳定的 kind 标记为准；kind 为空时回退到历史名称判断，兼容旧数据/旧接口
export const isEmarkCertificateType = (type?: CertificateType) =>
  Boolean(type) && (type!.kind === "emark" || (!type!.kind && type!.name === EMARK_CERTIFICATE_TYPE_NAME));

export const isRopsCertificateType = (type?: CertificateType) =>
  Boolean(type) && (type!.kind === "rops" || (!type!.kind && type!.name === ROPS_OECD_CERTIFICATE_TYPE_NAME));

export const isEacCertificateType = (type?: Pick<CertificateType, "kind" | "name">) =>
  Boolean(type) && (type!.kind === "eac" || (!type!.kind && type!.name === EAC_CERTIFICATE_TYPE_NAME));

export const isCocCertificateType = (type?: Pick<CertificateType, "kind" | "name">) =>
  Boolean(type) && (type!.kind === "coc" || (!type!.kind && type!.name === COC_CERTIFICATE_TYPE_NAME));

export const isWholeCertificate = (
  certificate: { category: string; certificate_role?: CertificateRole | "" | null; type_kind?: string; type_name?: string },
  type?: Pick<CertificateType, "kind" | "name">,
) => {
  const resolvedType = type ?? { kind: certificate.type_kind || "", name: certificate.type_name || "" };
  if (isCocCertificateType(resolvedType)) return true;
  const isEac = isEacCertificateType(resolvedType);
  if (isEac && certificate.certificate_role) return certificate.certificate_role === "whole";
  return isWholeCertificateCategory(certificate.category);
};

export const isEmarkTireCertificateRecord = (cert: Certificate) =>
  (cert.type_kind === "emark" || (!cert.type_kind && cert.type_name === EMARK_CERTIFICATE_TYPE_NAME))
    && cert.category === "零部件证书" && cert.component_type === "轮胎";

export const matchesCertificateTypeFilters = (
  certificate: Certificate,
  certificateTypes: CertificateType[],
  filters: CertificateTypeFilterState,
) => {
  if (filters.selectedType && certificate.type_id !== Number(filters.selectedType)) return false;
  if (!filters.selectedType) return true;

  const selectedCertificateType = certificateTypes.find((item) => item.id === certificate.type_id);
  if (isEmarkCertificateType(selectedCertificateType)) {
    if (filters.selectedEmarkCategory && certificate.category !== filters.selectedEmarkCategory) return false;
    if (filters.selectedEmarkCategory !== "零部件证书") return true;
    if (filters.selectedComponentType && certificate.component_type !== filters.selectedComponentType) return false;
    if (filters.selectedComponentDetail && filters.selectedComponentType) {
      if (filters.selectedComponentType === ROPS_COMPONENT_TYPE_NAME) {
        if (normalizeRopsKind(certificate.component_detail) !== normalizeRopsKind(filters.selectedComponentDetail)) return false;
      } else if (certificate.component_detail !== filters.selectedComponentDetail) {
        return false;
      }
    }
    return true;
  }

  if (isRopsCertificateType(selectedCertificateType)) {
    return !filters.selectedRopsKind || normalizeRopsKind(certificate.rops_kind) === normalizeRopsKind(filters.selectedRopsKind);
  }

  return true;
};

export const resolveCertificateCategoryForType = (currentCategory: string, isEmark: boolean) => {
  const isEmarkCategory = currentCategory === "整机证书" || currentCategory === "零部件证书";
  if (isEmark) return isEmarkCategory ? currentCategory : "零部件证书";
  return isEmarkCategory ? "整车认证" : currentCategory;
};
