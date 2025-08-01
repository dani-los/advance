import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  FiFile,
  FiUser,
  FiCalendar,
  FiHardDrive,
  FiShare2,
} from "react-icons/fi";
import { SharedFileItem } from "@shared/api";

interface FileDetailsDialogProps {
  file: SharedFileItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const FileDetailsDialog: React.FC<FileDetailsDialogProps> = ({
  file,
  open,
  onOpenChange,
}) => {
  if (!file) return null;

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return "Unknown";
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return Math.round((bytes / Math.pow(1024, i)) * 100) / 100 + " " + sizes[i];
  };

  const formatDate = (date: Date | string | null | undefined) => {
    if (!date) return "Unknown";

    let parsedDate: Date;
    if (typeof date === "string") {
      parsedDate = new Date(date);
    } else {
      parsedDate = date;
    }

    // Check if the date is valid
    if (isNaN(parsedDate.getTime())) {
      return "Unknown";
    }

    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(parsedDate);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center space-x-2">
            <FiFile className="h-5 w-5 text-primary" />
            <span className="truncate">File Details</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 overflow-hidden">
          {/* File Icon and Name */}
          <div className="flex items-center space-x-3">
            <div className="p-3 rounded-lg bg-primary/10">
              <FiFile className="h-6 w-6 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-medium truncate">{file.name}</h3>
              <Badge variant="secondary" className="mt-1">
                {file.type}
              </Badge>
            </div>
          </div>

          {/* Shared By - Prominent Section */}
          {file.sharedBy && (
            <div className="p-4 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex-shrink-0">
                  <FiUser className="h-4 w-4 text-blue-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
                    Shared by
                  </p>
                  <p className="font-semibold text-blue-700 dark:text-blue-300 truncate">
                    {file.sharedBy}
                  </p>
                </div>
              </div>
            </div>
          )}

          <Separator />

          {/* File Details */}
          <div className="space-y-4">
            {/* Shared Date */}
            {file.sharedAt && (
              <div className="flex items-center space-x-3 min-w-0">
                <FiShare2 className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">Shared on</p>
                  <p className="text-sm text-muted-foreground truncate">
                    {formatDate(file.sharedAt)}
                  </p>
                </div>
              </div>
            )}

            {/* File Size */}
            <div className="flex items-center space-x-3 min-w-0">
              <FiHardDrive className="h-4 w-4 text-muted-foreground flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">Size</p>
                <p className="text-sm text-muted-foreground truncate">
                  {formatFileSize(file.size)}
                </p>
              </div>
            </div>

            {/* Modified Date */}
            <div className="flex items-center space-x-3 min-w-0">
              <FiCalendar className="h-4 w-4 text-muted-foreground flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">Last modified</p>
                <p className="text-sm text-muted-foreground truncate">
                  {formatDate(file.modifiedAt)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
