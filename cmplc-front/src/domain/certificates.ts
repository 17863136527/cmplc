import {
  EMARK_CERTIFICATE_TYPE_NAME,
  ROPS_OECD_CERTIFICATE_TYPE_NAME,
} from "../constants";
import type { Certificate, CertificateType } from "../types";

export type CertificateTypeFilterState = {
  selectedType: string;
  selectedEmarkCategory: string;
  selectedComponentType: string;
  selectedComponentDetail: string;
  selectedRopsKind: string;
};

export const isWholeCertificateCategory = (category: string) =>
  category === "整机证书" || category === "整车证书" || category === "整车认证";

export const isEmarkTireCertificateRecord = (cert: Certificate) =>
  cert.type_name === EMARK_CERTIFICATE_TYPE_NAME && cert.category === "零部件证书" && cert.component_type === "轮胎";

export const matchesCertificateTypeFilters = (
  certificate: Certificate,
  certificateTypes: CertificateType[],
  filters: CertificateTypeFilterState,
) => {
  if (filters.selectedType && certificate.type_id !== Number(filters.selectedType)) return false;
  if (!filters.selectedType) return true;

  const selectedCertificateType = certificateTypes.find((item) => item.id === certificate.type_id);
  if (selectedCertificateType?.name === EMARK_CERTIFICATE_TYPE_NAME) {
    if (filters.selectedEmarkCategory && certificate.category !== filters.selectedEmarkCategory) return false;
    if (filters.selectedEmarkCategory !== "零部件证书") return true;
    if (filters.selectedComponentType && certificate.component_type !== filters.selectedComponentType) return false;
    if (filters.selectedComponentDetail && filters.selectedComponentType && certificate.component_detail !== filters.selectedComponentDetail) return false;
    return true;
  }

  if (selectedCertificateType?.name === ROPS_OECD_CERTIFICATE_TYPE_NAME) {
    return !filters.selectedRopsKind || certificate.rops_kind === filters.selectedRopsKind;
  }

  return true;
};

export const resolveCertificateCategoryForType = (currentCategory: string, isEmark: boolean) => {
  const isEmarkCategory = currentCategory === "整机证书" || currentCategory === "零部件证书";
  if (isEmark) return isEmarkCategory ? currentCategory : "零部件证书";
  return isEmarkCategory ? "整车认证" : currentCategory;
};
