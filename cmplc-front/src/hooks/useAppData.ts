import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import type { AnnualReviewRecord, Certificate, CertificateLink, CertificateType, PlatformItem, Regulation, TirePairing } from "../types";

export function useAppData() {
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [regulations, setRegulations] = useState<Regulation[]>([]);
  const [certificateTypes, setCertificateTypes] = useState<CertificateType[]>([]);
  const [eacCategoryTags, setEacCategoryTags] = useState<string[]>([]);
  const [platforms, setPlatforms] = useState<PlatformItem[]>([]);
  const [certificateLinks, setCertificateLinks] = useState<CertificateLink[]>([]);
  const [tirePairings, setTirePairings] = useState<TirePairing[]>([]);
  const [annualReviewRecords, setAnnualReviewRecords] = useState<AnnualReviewRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchData = useCallback(async (propagateError = false) => {
    setLoading(true);
    try {
      const types = await api.getCertificateTypes();
      setCertificateTypes(types);
      setEacCategoryTags(await api.getEacCategoryTags());
      try {
        setPlatforms(await api.getPlatforms());
      } catch (platformError) {
        console.error("Failed to load platforms", platformError);
      }

      const certs = await api.getCertificates();
      setCertificates(certs);

      const links = await api.getCertificateLinks();
      setCertificateLinks(links);

      const pairings = await api.getTirePairings();
      setTirePairings(pairings);

      const reviewRecords = await api.getAnnualReviewRecords();
      setAnnualReviewRecords(reviewRecords);

      const regs = await api.getRegulations();
      setRegulations(regs);

      setErrorMsg(null);
    } catch (e) {
      console.error(e);
      setErrorMsg("数据加载失败：" + String(e));
      if (propagateError) throw e;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const clearRelationCaches = () => {
    setCertificateLinks([]);
    setTirePairings([]);
    setAnnualReviewRecords([]);
  };

  return {
    certificates,
    regulations,
    certificateTypes,
    eacCategoryTags,
    setEacCategoryTags,
    platforms,
    certificateLinks,
    tirePairings,
    annualReviewRecords,
    loading,
    errorMsg,
    setLoading,
    fetchData,
    clearRelationCaches,
  };
}
