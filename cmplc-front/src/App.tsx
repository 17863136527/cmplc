import { useEffect, useState } from "react";
import { CertificateDetailModal } from "./components/CertificateDetailModal";
import { AnnualReviewModal } from "./components/AnnualReviewModal";
import { CertificateFormModal } from "./components/CertificateFormModal";
import { CertificateTypeModal } from "./components/CertificateTypeModal";
import { CertificatesView } from "./components/CertificatesView";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { FilePreviewModal } from "./components/FilePreviewModal";
import { DashboardView } from "./components/DashboardView";
import { RegulationFormModal } from "./components/RegulationFormModal";
import { RegulationDetailModal } from "./components/RegulationDetailModal";
import { RegulationsView } from "./components/RegulationsView";
import { SettingsView } from "./components/SettingsView";
import { OperationLogSection } from "./components/OperationLogSection";
import { AppSidebar } from "./components/AppSidebar";
import { AppHeader, PageToolbar } from "./components/AppHeader";
import { ToastViewport } from "./components/ToastViewport";
import {
  CERTIFICATE_CATEGORIES,
  REGULATION_CATEGORIES,
  ROPS_KIND_OPTIONS,
  type AppTab,
} from "./constants";
import { Icons } from "./icons";
import { useAppData } from "./hooks/useAppData";
import { useColumnWidths } from "./hooks/useColumnWidths";
import { useTheme } from "./hooks/useTheme";
import { useWorkspaceViewModel } from "./hooks/useWorkspaceViewModel";
import { useTableInteractions } from "./hooks/useTableInteractions";
import { useAttachmentInput } from "./hooks/useAttachmentInput";
import { useRecordWorkflows } from "./hooks/useRecordWorkflows";
import { useDataTransfers } from "./hooks/useDataTransfers";
import { useActionFeedback } from "./hooks/useActionFeedback";
import { useAnnualReviewWorkflows } from "./hooks/useAnnualReviewWorkflows";
import { usePlatformManagement } from "./hooks/usePlatformManagement";
import { DEFAULT_PAGE_SIZE } from "./utils/pagination";
import { normalizeRecordAttachments } from "./utils/attachments";
import "./App.css";

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("dashboard");
  const {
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
  } = useAppData();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedRegion, setSelectedRegion] = useState("");
  const [selectedType, setSelectedType] = useState("");
  const [selectedEmarkCategory, setSelectedEmarkCategory] = useState("");
  const [selectedComponentType, setSelectedComponentType] = useState("");
  const [selectedComponentDetail, setSelectedComponentDetail] = useState("");
  const [selectedRopsKind, setSelectedRopsKind] = useState("");
  const [selectedPlatform, setSelectedPlatform] = useState("");
  const [selectedBusinessType, setSelectedBusinessType] = useState("");
  const [selectedCertCategory, setSelectedCertCategory] = useState("");
  const [selectedCreatedBy, setSelectedCreatedBy] = useState("");
  const [annualReviewFocus, setAnnualReviewFocus] = useState(false);
  const [placeholderOnly, setPlaceholderOnly] = useState(false);
  const [selectedCertificateIds, setSelectedCertificateIds] = useState<number[]>([]);
  const [selectedRegulationIds, setSelectedRegulationIds] = useState<number[]>([]);
  const [selectionMode, setSelectionMode] = useState<"export" | "delete" | null>(null);
  const isSelectionMode = selectionMode !== null;
  const [certificatePage, setCertificatePage] = useState(1);
  const [regulationPage, setRegulationPage] = useState(1);
  const [previewFile, setPreviewFile] = useState<{ filePath: string; fileName: string | null } | null>(null);
  const { setColumnWidths, getColumnWidth } = useColumnWidths();
  const {
    toasts,
    confirmDialog,
    setConfirmDialog,
    confirmBusy,
    setConfirmBusy,
    notify,
    dismissToast,
  } = useActionFeedback();

  const {
    showAddCert,
    setShowAddCert,
    showAddReg,
    setShowAddReg,
    showAddType,
    setShowAddType,
    editingCert,
    editingReg,
    savingCertificate,
    savingRegulation,
    editingType,
    viewingReg,
    setViewingReg,
    viewingCert,
    setViewingCert,
    certForm,
    setCertForm,
    regForm,
    setRegForm,
    typeForm,
    setTypeForm,
    numberConflicts,
    refreshCertificateNumberConflicts,
    handleTypeChange,
    handleSaveCertificate,
    handleEditCertificate,
    handleDeleteCertificate,
    handleSaveRegulation,
    handleEditRegulation,
    handleDeleteRegulation,
    handleBatchDeleteCertificates,
    handleBatchDeleteRegulations,
    handleSaveType,
    handleEditType,
    handleDeleteType,
    openNewCertModal,
    openNewRegModal,
    openNewTypeModal,
  } = useRecordWorkflows({
    certificates,
    regulations,
    certificateTypes,
    certificateLinks,
    tirePairings,
    setLoading,
    fetchData: () => fetchData(true),
    notify,
    setConfirmDialog,
    setConfirmBusy,
    onEacCategorySaved: (label) => setEacCategoryTags((current) => [...new Set([...current, label])].sort()),
  });

  const categoriesList = CERTIFICATE_CATEGORIES;
  const regCategoriesList = REGULATION_CATEGORIES;
  const platformsList = platforms.map((item) => item.name);
  const certCategoryOptions = Array.from(new Set(certificates.map((item) => item.category).filter(Boolean))).sort();
  const ropsKindOptions = ROPS_KIND_OPTIONS;

  const { handleAddPlatform, handleDeletePlatform } = usePlatformManagement({
    selectedPlatform,
    setSelectedPlatform,
    fetchData: () => fetchData(true),
    notify,
    setConfirmDialog,
    setConfirmBusy,
  });

  const { themeMode, handleThemeChange } = useTheme();


  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || confirmDialog || loading) return;
      if (previewFile) setPreviewFile(null);
      else if (viewingCert) setViewingCert(null);
      else if (viewingReg) setViewingReg(null);
      else if (showAddCert) setShowAddCert(false);
      else if (showAddReg) setShowAddReg(false);
      else if (showAddType) setShowAddType(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmDialog, loading, previewFile, showAddCert, showAddReg, showAddType, viewingCert, viewingReg]);

  const {
    processedCertificates,
    filteredCertificates,
    filteredRegulations,
    paginatedCertificates,
    paginatedRegulations,
    safeCertificatePage,
    safeRegulationPage,
    certificatePageCount,
    regulationPageCount,
    columnMinimums,
    selectedTotal,
    filteredCertificateIds,
    visibleCertificateIds,
    visibleRegulationIds,
    allVisibleCertificatesSelected,
    allVisibleRegulationsSelected,
    subordinateCertificateOptions,
    wholeCertificateOptions,
    pairableTireOptions,
    getStatus,
    getPairedTireCertificate,
    getLinkedComponentCertificates,
    getParentWholeCertificates,
    dashboardAlerts,
    annualReviewAlerts,
    stats,
  } = useWorkspaceViewModel({
    certificates,
    regulations,
    certificateTypes,
    certificateLinks,
    tirePairings,
    annualReviewRecords,
    editingCertificate: editingCert,
    searchQuery,
    selectedCategory,
    selectedRegion,
    selectedType,
    selectedEmarkCategory,
    selectedComponentType,
    selectedComponentDetail,
    selectedRopsKind,
    selectedPlatform,
    selectedBusinessType,
    selectedCertCategory,
    selectedCreatedBy,
    annualReviewFocus,
    placeholderOnly,
    selectedCertificateIds,
    selectedRegulationIds,
    certificatePage,
    regulationPage,
    setCertificatePage,
    setRegulationPage,
  });

  const annualReviewWorkflow = useAnnualReviewWorkflows({
    fetchData,
    notify,
    setConfirmDialog,
    setConfirmBusy,
  });

  const openFilePreview = (filePath: string, fileName?: string | null) => {
    let resolvedName = fileName ?? null;
    if (!resolvedName) {
      for (const record of [...certificates, ...regulations, ...annualReviewRecords]) {
        const matched = normalizeRecordAttachments(record).find((item) => item.file_path === filePath);
        if (matched) {
          resolvedName = matched.file_name;
          break;
        }
      }
    }
    setPreviewFile({ filePath, fileName: resolvedName });
  };

  const {
    handleOpenFile,
    handleAddFilesForCert,
    handleRetryFileForCert,
    handleRemoveFileForCert,
    handleAddFilesForReg,
    handleRetryFileForReg,
    handleRemoveFileForReg,
    handleAddFilesForReview,
    handleRetryFileForReview,
    handleRemoveFileForReview,
  } = useAttachmentInput({
    setCertificateForm: setCertForm,
    setRegulationForm: setRegForm,
    setAnnualReviewDraft: annualReviewWorkflow.setDraft,
    onOpenFile: openFilePreview,
    notify,
  });

  const {
    draggedCertIndex,
    dragOverCertIndex,
    draggedRegIndex,
    dragOverRegIndex,
    resetCertDragState,
    resetRegDragState,
    handleCertificateRowClick,
    handleRegulationRowClick,
    renderResizableHeader,
    handleCertPointerDown,
    handleCertPointerMove,
    handleCertPointerUp,
    handleRegPointerDown,
    handleRegPointerMove,
    handleRegPointerUp,
  } = useTableInteractions({
    processedCertificates,
    paginatedCertificates,
    regulations,
    paginatedRegulations,
    fetchData,
    notify,
    setViewingCertificate: setViewingCert,
    setViewingRegulation: setViewingReg,
    getColumnWidth,
    setColumnWidths,
  });

  const {
    toggleCertificateSelection, toggleRegulationSelection,
    toggleVisibleCertificates, toggleVisibleRegulations,
    clearPackageSelection, enterPackageExportMode, enterBatchDeleteMode, exitPackageExportMode,
    handleExportSelectionPackage, handleSaveAttachment, handleExportCertificateBundle,
    exportingBundle,
    handleExportCertificateRelations, handleExportCertificateLedger,
    handleImportPackage,
  } = useDataTransfers({
    selectedCertificateIds,
    setSelectedCertificateIds,
    selectedRegulationIds,
    setSelectedRegulationIds,
    visibleCertificateIds,
    visibleRegulationIds,
    allVisibleCertificatesSelected,
    allVisibleRegulationsSelected,
    filteredCertificateIds,
    setSelectionMode,
    setLoading,
    fetchData,
    refreshCertificateNumberConflicts,
    notify,
  });

  const resetCertificateFilters = () => {
    setSearchQuery(""); setSelectedType(""); setSelectedEmarkCategory("");
    setSelectedComponentType(""); setSelectedComponentDetail(""); setSelectedRopsKind("");
    setSelectedPlatform(""); setSelectedBusinessType(""); setSelectedCertCategory(""); setSelectedCreatedBy("");
    setAnnualReviewFocus(false); setPlaceholderOnly(false); setCertificatePage(1);
  };

  const changeTab = (tab: AppTab) => {
    setActiveTab(tab);
    setSearchQuery("");
    if (tab === "certificates") setCertificatePage(1);
    if (tab === "regulations") setRegulationPage(1);
  };

  return (
    <div className="app-container">
      <AppHeader />
      <div className="app-workspace">
      <AppSidebar activeTab={activeTab} onChangeTab={changeTab} />

      <main className="main-content">
        <PageToolbar
          activeTab={activeTab}
          isSelectionMode={isSelectionMode}
          onEnterBatchDeleteMode={enterBatchDeleteMode}
          canExportCertificateLedger={filteredCertificates.length > 0}
          errorMessage={errorMsg}
          onEnterPackageExportMode={enterPackageExportMode}
          onExportCertificateLedger={handleExportCertificateLedger}
          onNewCertificate={openNewCertModal}
          onNewRegulation={openNewRegModal}
          onNewCertificateType={openNewTypeModal}
          onRetry={() => { void fetchData(); }}
        />

        <div className={`content-body ${activeTab === "regulations" || activeTab === "certificates" || activeTab === "operation-logs" ? "content-body--list" : ""}`}>
          {loading && (
            <div className="loading-overlay" role="status" aria-live="polite">
              <div className="loading-indicator"><Icons.Loader /> 数据处理中，请稍候...</div>
            </div>
          )}

          {activeTab === "dashboard" && (
            <DashboardView
              stats={stats}
              dashboardAlerts={dashboardAlerts}
              annualReviewAlerts={annualReviewAlerts}
              regulations={regulations}
              onShowRegulations={() => changeTab("regulations")}
              onShowCertificates={() => changeTab("certificates")}
              onOpenRegulation={setViewingReg}
              onOpenCertificate={setViewingCert}
              onShowAnnualReviews={() => { resetCertificateFilters(); changeTab("certificates"); setAnnualReviewFocus(true); }}
              onShowPlaceholders={() => { resetCertificateFilters(); changeTab("certificates"); setPlaceholderOnly(true); }}
            />
          )}

          {activeTab === "regulations" && (
            <RegulationsView
              searchQuery={searchQuery}
              selectedRegion={selectedRegion}
              selectedCategory={selectedCategory}
              categories={regCategoriesList}
              isSelectionMode={isSelectionMode}
              selectionMode={selectionMode ?? "export"}
              selectedTotal={selectedTotal}
              selectedCertificateIds={selectedCertificateIds}
              selectedRegulationIds={selectedRegulationIds}
              allVisibleRegulationsSelected={allVisibleRegulationsSelected}
              filteredRegulations={paginatedRegulations}
              page={safeRegulationPage}
              pageCount={regulationPageCount}
              pageSize={DEFAULT_PAGE_SIZE}
              totalRegulations={filteredRegulations.length}
              draggedRegIndex={draggedRegIndex}
              dragOverRegIndex={dragOverRegIndex}
              onSearchQueryChange={(value) => { setSearchQuery(value); setRegulationPage(1); }}
              onSelectedRegionChange={(value) => { setSelectedRegion(value); setRegulationPage(1); }}
              onSelectedCategoryChange={(value) => { setSelectedCategory(value); setRegulationPage(1); }}
              onClearFilters={() => {
                setSearchQuery("");
                setSelectedRegion("");
                setSelectedCategory("");
                setRegulationPage(1);
              }}
              onToggleVisibleRegulations={toggleVisibleRegulations}
              onExportSelectionPackage={handleExportSelectionPackage}
              onClearPackageSelection={clearPackageSelection}
              onExitPackageExportMode={exitPackageExportMode}
              onToggleRegulationSelection={toggleRegulationSelection}
              onOpenFile={handleOpenFile}
              onEditRegulation={handleEditRegulation}
              onDeleteRegulation={handleDeleteRegulation}
              onDeleteSelectedRegulations={(ids) => handleBatchDeleteRegulations(ids, async () => { clearPackageSelection(); })}
              onRegPointerDown={handleRegPointerDown}
              onRegPointerMove={handleRegPointerMove}
              onRegPointerUp={handleRegPointerUp}
              onRegPointerCancel={resetRegDragState}
              onRegulationRowClick={handleRegulationRowClick}
              onPageChange={setRegulationPage}
              getColumnWidth={(tableKey, columnKey) => getColumnWidth(tableKey, columnKey)}
              columnMinimums={columnMinimums.regulations}
              renderResizableHeader={renderResizableHeader}
            />
          )}

          {activeTab === "certificates" && (
            <CertificatesView
              searchQuery={searchQuery}
              selectedType={selectedType}
              selectedEmarkCategory={selectedEmarkCategory}
              selectedComponentType={selectedComponentType}
              selectedComponentDetail={selectedComponentDetail}
              selectedRopsKind={selectedRopsKind}
              selectedPlatform={selectedPlatform}
              selectedBusinessType={selectedBusinessType}
              selectedCertCategory={selectedCertCategory}
              selectedCreatedBy={selectedCreatedBy}
              annualReviewFocus={annualReviewFocus}
              placeholderOnly={placeholderOnly}
              placeholderCount={stats.placeholderCount}
              certificateTypes={certificateTypes}
              platforms={platformsList}
              categoryOptions={certCategoryOptions}
              isSelectionMode={isSelectionMode}
              selectionMode={selectionMode ?? "export"}
              selectedTotal={selectedTotal}
              selectedCertificateIds={selectedCertificateIds}
              selectedRegulationIds={selectedRegulationIds}
              allVisibleCertificatesSelected={allVisibleCertificatesSelected}
              filteredCertificates={paginatedCertificates}
              page={safeCertificatePage}
              pageCount={certificatePageCount}
              pageSize={DEFAULT_PAGE_SIZE}
              totalCertificates={filteredCertificates.length}
              draggedCertIndex={draggedCertIndex}
              dragOverCertIndex={dragOverCertIndex}
              onSearchQueryChange={(value) => { setSearchQuery(value); setCertificatePage(1); }}
              onSelectedTypeChange={(value) => {
                setSelectedType(value);
                setSelectedEmarkCategory("");
                setSelectedComponentType("");
                setSelectedComponentDetail("");
                setSelectedRopsKind("");
                setCertificatePage(1);
              }}
              onSelectedEmarkCategoryChange={(value) => {
                setSelectedEmarkCategory(value);
                setSelectedComponentType("");
                setSelectedComponentDetail("");
                setSelectedRopsKind("");
                setCertificatePage(1);
              }}
              onSelectedComponentTypeChange={(value) => {
                setSelectedComponentType(value);
                setSelectedComponentDetail("");
                setCertificatePage(1);
              }}
              onSelectedComponentDetailChange={(value) => { setSelectedComponentDetail(value); setCertificatePage(1); }}
              onSelectedRopsKindChange={(value) => { setSelectedRopsKind(value); setCertificatePage(1); }}
              onSelectedPlatformChange={(value) => { setSelectedPlatform(value); setCertificatePage(1); }}
              onSelectedBusinessTypeChange={(value) => { setSelectedBusinessType(value); setCertificatePage(1); }}
              onSelectedCertCategoryChange={(value) => { setSelectedCertCategory(value); setCertificatePage(1); }}
              onSelectedCreatedByChange={(value) => { setSelectedCreatedBy(value); setCertificatePage(1); }}
              onPlaceholderOnlyChange={(value) => { setPlaceholderOnly(value); setCertificatePage(1); }}
              onClearFilters={resetCertificateFilters}
              onToggleVisibleCertificates={toggleVisibleCertificates}
              onExportSelectionPackage={handleExportSelectionPackage}
              onClearPackageSelection={clearPackageSelection}
              onExitPackageExportMode={exitPackageExportMode}
              onToggleCertificateSelection={toggleCertificateSelection}
              onOpenFile={handleOpenFile}
              onEditCertificate={handleEditCertificate}
              onDeleteCertificate={handleDeleteCertificate}
              onDeleteSelectedCertificates={(ids) => handleBatchDeleteCertificates(ids, async () => { clearPackageSelection(); })}
              onCertPointerDown={handleCertPointerDown}
              onCertPointerMove={handleCertPointerMove}
              onCertPointerUp={handleCertPointerUp}
              onCertPointerCancel={resetCertDragState}
              onCertificateRowClick={handleCertificateRowClick}
              onPageChange={setCertificatePage}
              getPairedTireCertificate={getPairedTireCertificate}
              getColumnWidth={(tableKey, columnKey) => getColumnWidth(tableKey, columnKey)}
              columnMinimums={columnMinimums.certificates}
              renderResizableHeader={renderResizableHeader}
            />
          )}

          {activeTab === "settings" && (
            <SettingsView
              certificateTypes={certificateTypes}
              platforms={platforms}
              numberConflicts={numberConflicts}
              themeMode={themeMode}
              onThemeChange={handleThemeChange}
              onNewType={openNewTypeModal}
              onEditType={handleEditType}
              onDeleteType={handleDeleteType}
              onAddPlatform={handleAddPlatform}
              onDeletePlatform={handleDeletePlatform}
              onImportPackage={handleImportPackage}
              onEditConflictCertificate={(id) => {
                const certificate = certificates.find((item) => item.id === id);
                if (certificate) handleEditCertificate(certificate);
              }}
              onDeleteConflictCertificate={handleDeleteCertificate}
            />
          )}

          {activeTab === "operation-logs" && <OperationLogSection />}
        </div>
      </main>
      </div>

      {showAddCert && (
        <CertificateFormModal
          saving={savingCertificate}
          editingCertificate={editingCert}
          form={certForm}
          certificateTypes={certificateTypes}
          eacCategoryTags={eacCategoryTags}
          categories={categoriesList}
          platforms={platformsList}
          platformItems={platforms}
          ropsKinds={ropsKindOptions}
          subordinateOptions={subordinateCertificateOptions}
          wholeOptions={wholeCertificateOptions}
          allCertificates={certificates}
          pairableTireOptions={pairableTireOptions}
          onSubmit={handleSaveCertificate}
          onClose={() => setShowAddCert(false)}
          onFormChange={setCertForm}
          onTypeChange={handleTypeChange}
          onAddFiles={handleAddFilesForCert}
          onRetryFile={handleRetryFileForCert}
          onRemoveFile={handleRemoveFileForCert}
          onPreviewFile={(filePath, fileName) => handleOpenFile(filePath, fileName)}
        />
      )}

      {showAddReg && (
        <RegulationFormModal
          saving={savingRegulation}
          isEditing={Boolean(editingReg)}
          form={regForm}
          categories={regCategoriesList}
          onSubmit={handleSaveRegulation}
          onClose={() => setShowAddReg(false)}
          onFormChange={setRegForm}
          onAddFiles={handleAddFilesForReg}
          onRetryFile={handleRetryFileForReg}
          onRemoveFile={handleRemoveFileForReg}
          onPreviewFile={(filePath, fileName) => handleOpenFile(filePath, fileName)}
        />
      )}

      {showAddType && (
        <CertificateTypeModal
          isEditing={Boolean(editingType)}
          form={typeForm}
          onSubmit={handleSaveType}
          onClose={() => setShowAddType(false)}
          onFormChange={setTypeForm}
        />
      )}

      {viewingReg && (
        <RegulationDetailModal
          regulation={viewingReg}
          onSaveAttachment={(attachment) => handleSaveAttachment("regulation", viewingReg.id!, attachment)}
          onClose={() => setViewingReg(null)}
          onEdit={(regulation) => { setViewingReg(null); handleEditRegulation(regulation); }}
          onOpenFile={handleOpenFile}
        />
      )}

      {viewingCert && processedCertificates.find((item) => item.id === viewingCert.id) && (
        <CertificateDetailModal
          certificate={viewingCert}
          onSaveAttachment={(attachment) => handleSaveAttachment("certificate", viewingCert.id!, attachment)}
          onSaveAnnualReviewAttachment={(reviewId, attachment) => handleSaveAttachment("annual_review", reviewId, attachment)}
          onExportBundle={handleExportCertificateBundle}
          exportingBundle={exportingBundle}
          annualReviewStatus={processedCertificates.find((item) => item.id === viewingCert.id)!.annualReviewStatus}
          annualReviewRecords={annualReviewRecords.filter((record) => record.certificate_id === viewingCert.id).sort((left, right) => right.scheduled_due_date.localeCompare(left.scheduled_due_date))}
          getStatus={getStatus}
          getLinkedComponentCertificates={getLinkedComponentCertificates}
          getParentWholeCertificates={getParentWholeCertificates}
          getPairedTireCertificate={getPairedTireCertificate}
          onClose={() => setViewingCert(null)}
          onEdit={(certificate) => { setViewingCert(null); handleEditCertificate(certificate); }}
          onExportRelations={handleExportCertificateRelations}
          onOpenFile={handleOpenFile}
          onSelectCertificate={setViewingCert}
          onAddAnnualReview={annualReviewWorkflow.openNew}
          onEditAnnualReview={annualReviewWorkflow.openEdit}
          onDeleteAnnualReview={annualReviewWorkflow.requestDelete}
        />
      )}
      {annualReviewWorkflow.certificate && (
        <AnnualReviewModal
          saving={annualReviewWorkflow.saving}
          certificate={annualReviewWorkflow.certificate}
          isEditing={Boolean(annualReviewWorkflow.editingRecord)}
          draft={annualReviewWorkflow.draft}
          onDraftChange={annualReviewWorkflow.setDraft}
          onAddFiles={handleAddFilesForReview}
          onRetryFile={handleRetryFileForReview}
          onRemoveFile={handleRemoveFileForReview}
          onPreviewFile={(filePath, fileName) => handleOpenFile(filePath, fileName)}
          onSubmit={annualReviewWorkflow.save}
          onClose={annualReviewWorkflow.close}
        />
      )}
      {previewFile && (
        <FilePreviewModal
          filePath={previewFile.filePath}
          fileName={previewFile.fileName}
          onClose={() => setPreviewFile(null)}
        />
      )}
      <ToastViewport messages={toasts} onDismiss={dismissToast} />
      <ConfirmDialog
        state={confirmDialog}
        busy={confirmBusy}
        onClose={() => !confirmBusy && setConfirmDialog(null)}
      />
    </div>
  );
}
