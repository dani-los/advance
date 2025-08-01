import React, { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { toast } from "sonner";
import { usePermissions } from "@/hooks/usePermissions";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { FileTypeErrorDialog } from "./FileTypeErrorDialog";
import { UploadNotAllowedDialog } from "./UploadNotAllowedDialog";
import { FiUpload, FiX } from "react-icons/fi";

interface FileUploadProps {
  onUpload: (files: File[]) => void;
  isUploading?: boolean;
  uploadProgress?: number;
  folderId?: string;
}

const ACCEPTED_FILE_TYPES = {
  // Documents
  "application/pdf": [".pdf"],
  "application/vnd.ms-excel": [".xls"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [
    ".xlsx",
  ],
  "application/msword": [".doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [
    ".docx",
  ],
  "application/vnd.ms-powerpoint": [".ppt"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [
    ".pptx",
  ],

  // Text files
  "text/plain": [".txt"],
  "text/csv": [".csv"],

  // CAD files
  "image/vnd.dwg": [".dwg"],
  "application/dxf": [".dxf"],
};

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

export const FileUpload: React.FC<FileUploadProps> = ({
  onUpload,
  isUploading = false,
  uploadProgress = 0,
  folderId,
}) => {
  const { canUploadFiles, userRole } = usePermissions();
  const [showErrorDialog, setShowErrorDialog] = useState(false);
  const [rejectedFileNames, setRejectedFileNames] = useState<string[]>([]);
  const [showUploadNotAllowed, setShowUploadNotAllowed] = useState(false);
  const [uploadNotAllowedReason, setUploadNotAllowedReason] = useState<
    "permissions" | "storage" | "disabled" | "role_restricted"
  >("permissions");

  const onDrop = useCallback(
    (acceptedFiles: File[], rejectedFiles: any[]) => {
      // Check permissions first
      if (!canUploadFiles) {
        console.warn("Upload blocked in FileUpload: No upload permission");
        setUploadNotAllowedReason("permissions");
        setShowUploadNotAllowed(true);
        return;
      }

      if (rejectedFiles.length > 0) {
        const rejectedNames = rejectedFiles.map((file) => file.file.name);
        setRejectedFileNames(rejectedNames);
        setShowErrorDialog(true);
      }

      if (acceptedFiles.length > 0) {
        onUpload(acceptedFiles);
      }
    },
    [onUpload, canUploadFiles],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED_FILE_TYPES,
    maxSize: MAX_FILE_SIZE,
    disabled: isUploading || !canUploadFiles,
  });

  return (
    <div className="space-y-4">
      <div
        {...getRootProps()}
        className={`
          border-2 border-dashed rounded-lg p-8 text-center transition-colors
          ${
            !canUploadFiles
              ? "border-muted-foreground/25 bg-muted/20 cursor-not-allowed opacity-60"
              : isDragActive
                ? "border-primary bg-primary/5 cursor-pointer"
                : "border-muted-foreground/25 hover:border-primary hover:bg-primary/5 cursor-pointer"
          }
          ${isUploading ? "opacity-50 cursor-not-allowed" : ""}
        `}
      >
        <input {...getInputProps()} />
        <div className="flex flex-col items-center space-y-4">
          <div className="p-4 rounded-full bg-primary/10">
            <FiUpload className="h-8 w-8 text-primary" />
          </div>
          <div>
            <h3 className="text-lg font-semibold">
              {!canUploadFiles
                ? "Upload Not Allowed"
                : isDragActive
                  ? "Drop files here"
                  : "Upload Files"}
            </h3>
            <p className="text-muted-foreground mt-2">
              {!canUploadFiles
                ? "You don't have permission to upload files"
                : "Drag and drop files here, or click to select files"}
            </p>
            {canUploadFiles && (
              <p className="text-sm text-muted-foreground mt-1">
                Accepted: PDF, Excel, Word, PowerPoint, AutoCAD (max 10MB)
              </p>
            )}
          </div>
          {!isDragActive && canUploadFiles && (
            <Button variant="outline" disabled={isUploading}>
              Choose Files
            </Button>
          )}
          {!canUploadFiles && (
            <Button
              variant="outline"
              disabled
              className="cursor-not-allowed"
              onClick={(e) => {
                e.stopPropagation();
                setUploadNotAllowedReason("permissions");
                setShowUploadNotAllowed(true);
              }}
            >
              Permission Required
            </Button>
          )}
        </div>
      </div>

      {isUploading && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span>Uploading files...</span>
            <span>{Math.round(uploadProgress)}%</span>
          </div>
          <Progress value={uploadProgress} className="h-2" />
        </div>
      )}

      {/* File Type Error Dialog */}
      <FileTypeErrorDialog
        isOpen={showErrorDialog}
        onClose={() => setShowErrorDialog(false)}
        rejectedFiles={rejectedFileNames}
      />

      {/* Upload Not Allowed Dialog */}
      <UploadNotAllowedDialog
        isOpen={showUploadNotAllowed}
        onClose={() => setShowUploadNotAllowed(false)}
        reason={uploadNotAllowedReason}
        userRole={userRole}
      />
    </div>
  );
};
