import React, { useState } from "react";
import Dashboard from "./Dashboard";
import {
  FileClipboardProvider,
  useFileClipboard,
  ClipboardItem,
  FileOperation,
} from "@/context/FileClipboardContext";
import { FolderPickerDialog } from "@/components/file-manager/FolderPickerDialog";
import { toast } from "sonner";

// Enhanced Dashboard content that uses clipboard context
const DashboardContent: React.FC = () => {
  const [showMoveDialog, setShowMoveDialog] = useState(false);
  const [itemsToMove, setItemsToMove] = useState<any[]>([]);
  const { copyItems, cutItems } = useFileClipboard();

  // Copy/paste handlers that can be passed to the original Dashboard
  const handleCopy = (item: any) => {
    copyItems([item], null); // currentFolderId will be handled by the Dashboard
  };

  const handleCut = (item: any) => {
    cutItems([item], null);
  };

  const handleMove = (item: any) => {
    setItemsToMove([item]);
    setShowMoveDialog(true);
  };

  const handlePaste = async () => {
    // This will be handled by the clipboard context
    // The paste functionality is automatically available
  };

  const handleMoveConfirm = async (targetFolderId: string | null) => {
    if (itemsToMove.length === 0) return;

    try {
      // Use batch operation API
      const fileIds = itemsToMove
        .filter((item) => item.type === "file")
        .map((item) => item.id);
      const folderIds = itemsToMove
        .filter((item) => item.type === "folder")
        .map((item) => item.id);

      if (fileIds.length > 0 || folderIds.length > 0) {
        const response = await fetch("/api/files/batch-operation", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("authToken")}`,
          },
          body: JSON.stringify({
            file_ids: fileIds,
            folder_ids: folderIds,
            target_folder_id: targetFolderId,
            operation: "move",
          }),
        });

        const data = await response.json();

        if (response.ok) {
          toast.success(data.message);
          // Trigger refresh - this would need to be communicated back to Dashboard
          window.location.reload(); // Simple approach for now
        } else {
          throw new Error(data.error || "Move operation failed");
        }
      }
    } catch (error) {
      console.error("Move error:", error);
      toast.error("Failed to move items");
    }

    setItemsToMove([]);
    setShowMoveDialog(false);
  };

  return (
    <>
      <Dashboard
        // Pass copy/paste handlers to Dashboard
        onCopy={handleCopy}
        onCut={handleCut}
        onMove={handleMove}
        onPaste={handlePaste}
        canPaste={true} // This would be determined by clipboard state
      />

      {/* Move Dialog */}
      <FolderPickerDialog
        open={showMoveDialog}
        onOpenChange={setShowMoveDialog}
        onConfirm={handleMoveConfirm}
        itemsToMove={itemsToMove}
        currentFolderId={null}
      />
    </>
  );
};

// Main wrapper component with clipboard provider
export const DashboardWithClipboard: React.FC = () => {
  // Handle paste operation
  const handlePasteItems = async (
    items: ClipboardItem[],
    targetFolderId: string | null,
  ): Promise<boolean> => {
    try {
      const fileIds = items
        .filter((ci) => ci.item.type === "file")
        .map((ci) => ci.item.id);
      const folderIds = items
        .filter((ci) => ci.item.type === "folder")
        .map((ci) => ci.item.id);

      const operation = items[0]?.operation === "copy" ? "copy" : "move";

      const response = await fetch("/api/files/batch-operation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("authToken")}`,
        },
        body: JSON.stringify({
          file_ids: fileIds,
          folder_ids: folderIds,
          target_folder_id: targetFolderId,
          operation,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        return true;
      } else {
        throw new Error(data.error || "Paste operation failed");
      }
    } catch (error) {
      console.error("Paste error:", error);
      return false;
    }
  };

  // Handle undo operation
  const handleUndoOperation = async (
    operation: FileOperation,
  ): Promise<boolean> => {
    try {
      toast.info("Undo functionality would be implemented here");
      return true;
    } catch (error) {
      console.error("Undo error:", error);
      return false;
    }
  };

  return (
    <FileClipboardProvider
      onPasteItems={handlePasteItems}
      onUndoOperation={handleUndoOperation}
    >
      <DashboardContent />
    </FileClipboardProvider>
  );
};

export default DashboardWithClipboard;
