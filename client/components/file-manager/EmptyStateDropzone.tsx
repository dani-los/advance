import React from "react";
import { useDropzone } from "react-dropzone";
import { Button } from "@/components/ui/button";
import { FiUpload, FiFolder, FiPlus, FiClipboard } from "react-icons/fi";

interface EmptyStateDropzoneProps {
  onUpload: (files: File[]) => void;
  onCreateFolder: () => void;
  currentFolderId?: string | null;
  isUploading?: boolean;
  // Optional clipboard functionality
  clipboardItemCount?: number;
  onPaste?: () => void;
}

export const EmptyStateDropzone: React.FC<EmptyStateDropzoneProps> = ({
  onUpload,
  onCreateFolder,
  currentFolderId = null,
  isUploading = false,
  clipboardItemCount = 0,
  onPaste,
}) => {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: onUpload,
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.ms-excel": [".xls"],
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [
        ".xlsx",
      ],
      "application/msword": [".doc"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        [".docx"],
      "application/vnd.ms-powerpoint": [".ppt"],
      "application/vnd.openxmlformats-officedocument.presentationml.presentation":
        [".pptx"],
      "image/*": [".png", ".jpg", ".jpeg", ".gif", ".svg"],
      "text/*": [".txt", ".csv"],
    },
    maxSize: 10 * 1024 * 1024, // 10MB
    disabled: isUploading,
  });

  return (
    <div className="flex-1 flex items-center justify-center">
      <div
        {...getRootProps()}
        className={`
          w-full max-w-2xl mx-auto p-12 text-center
          border-2 border-dashed rounded-xl cursor-pointer transition-all duration-200
          ${
            isDragActive
              ? "border-primary bg-primary/5 scale-105"
              : "border-muted-foreground/25 hover:border-primary hover:bg-primary/2"
          }
          ${isUploading ? "opacity-50 cursor-not-allowed" : ""}
        `}
      >
        <input {...getInputProps()} />

        <div className="space-y-6">
          {/* Icon */}
          <div className="flex justify-center">
            <div
              className={`p-6 rounded-full transition-colors ${
                isDragActive ? "bg-primary/20" : "bg-muted/50"
              }`}
            >
              <FiUpload
                className={`h-16 w-16 transition-colors ${
                  isDragActive ? "text-primary" : "text-muted-foreground"
                }`}
              />
            </div>
          </div>

          {/* Content */}
          <div className="space-y-3">
            <h3 className="text-2xl font-semibold">
              {isDragActive ? "Drop your files here!" : "No files yet"}
            </h3>
            <p className="text-muted-foreground text-lg">
              {isDragActive
                ? "Release to upload your files"
                : "Click to upload files"}
            </p>
            <p className="text-sm text-muted-foreground">
              Supports: PDF, Office docs, Images, Text files (max 10MB each)
            </p>
          </div>

          {/* Actions */}
          {!isDragActive && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <Button
                variant="outline"
                size="lg"
                onClick={(e) => {
                  e.stopPropagation();
                  onCreateFolder();
                }}
                disabled={isUploading}
              >
                <FiFolder className="h-5 w-5 mr-2" />
                Create Folder
              </Button>
              {clipboardItemCount > 0 && onPaste && (
                <Button
                  variant="outline"
                  size="lg"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPaste();
                  }}
                  disabled={isUploading}
                >
                  <FiClipboard className="h-5 w-5 mr-2" />
                  Paste {clipboardItemCount} item
                  {clipboardItemCount === 1 ? "" : "s"}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
