import type { Dispatch, SetStateAction } from "react";
import { api } from "../api";
import type { ConfirmDialogState } from "../components/ConfirmDialog";
import type { ToastKind } from "../components/ToastViewport";
import type { PlatformItem, PlatformType } from "../types";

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
  const handleAddPlatform = async (name: string, platformType: PlatformType): Promise<boolean> => {
    let created: PlatformItem;
    try {
      created = await api.addPlatform(name, platformType);
    } catch (error) {
      notify("error", "添加平台失败", error instanceof Error ? error.message : String(error));
      return false;
    }
    try {
      await fetchData();
      notify("success", "平台已添加", `“${created.name}”已加入可选平台列表。`);
    } catch (error) {
      notify("warning", "平台已添加，列表刷新失败", error instanceof Error ? error.message : String(error));
    }
    return true;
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
        } catch (error) {
          notify("error", "删除平台失败", error instanceof Error ? error.message : String(error));
          setConfirmBusy(false);
          return;
        }
        try {
          if (selectedPlatform.toLowerCase() === platform.name.toLowerCase()) setSelectedPlatform("");
          setConfirmDialog(null);
          await fetchData();
          notify("success", "平台已删除", `已从可选平台列表中移除“${platform.name}”。`);
        } catch (error) {
          notify("warning", "平台已删除，列表刷新失败", error instanceof Error ? error.message : String(error));
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  return { handleAddPlatform, handleDeletePlatform };
}
