import type { Dispatch, SetStateAction } from "react";
import { api } from "../api";
import type { ConfirmDialogState } from "../components/ConfirmDialog";
import type { ToastKind } from "../components/ToastViewport";
import type { PlatformItem } from "../types";

type Notify = (kind: ToastKind, title: string, detail?: string, duration?: number) => void;

type PlatformManagementOptions = {
  selectedPlatform: string;
  setSelectedPlatform: Dispatch<SetStateAction<string>>;
  fetchData: () => Promise<void>;
  notify: Notify;
  setConfirmDialog: Dispatch<SetStateAction<ConfirmDialogState | null>>;
  setConfirmBusy: Dispatch<SetStateAction<boolean>>;
};

export function usePlatformManagement({
  selectedPlatform,
  setSelectedPlatform,
  fetchData,
  notify,
  setConfirmDialog,
  setConfirmBusy,
}: PlatformManagementOptions) {
  const handleAddPlatform = async (name: string): Promise<boolean> => {
    try {
      const created = await api.addPlatform(name);
      await fetchData();
      notify("success", "平台已添加", `“${created.name}”已加入可选平台列表。`);
      return true;
    } catch (error) {
      notify("error", "添加平台失败", error instanceof Error ? error.message : String(error));
      return false;
    }
  };

  const handleDeletePlatform = (platform: PlatformItem) => {
    if (platform.certificate_count > 0) {
      notify("warning", "禁止删除平台", `平台“${platform.name}”下仍有 ${platform.certificate_count} 张关联证书，请先调整证书平台后再删除。`);
      return;
    }
    setConfirmDialog({
      title: "删除产品平台",
      description: `确定要删除平台“${platform.name}”吗？删除后该平台将不再出现在筛选与录入可选项中。`,
      confirmLabel: "确认删除",
      tone: "danger",
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await api.deletePlatform(platform.id);
          if (selectedPlatform === platform.name) setSelectedPlatform("");
          await fetchData();
          setConfirmDialog(null);
          notify("success", "平台已删除", `已从可选平台列表中移除“${platform.name}”。`);
        } catch (error) {
          notify("error", "删除平台失败", error instanceof Error ? error.message : String(error));
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  return { handleAddPlatform, handleDeletePlatform };
}
