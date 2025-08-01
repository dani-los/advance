import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FiAlertTriangle, FiFile, FiFileText, FiX } from "react-icons/fi";

interface FileTypeErrorDialogProps {
  isOpen: boolean;
  onClose: () => void;
  rejectedFiles: string[];
}

export const FileTypeErrorDialog: React.FC<FileTypeErrorDialogProps> = ({
  isOpen,
  onClose,
  rejectedFiles,
}) => {
  const allowedTypes = [
    {
      category: "Documents",
      types: ["PDF", "DOC", "DOCX", "XLS", "XLSX", "PPT", "PPTX"],
    },
    { category: "Text Files", types: ["TXT", "CSV"] },
    { category: "CAD Files", types: ["DWG", "DXF"] },
  ];

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center space-x-2 text-destructive">
            <FiAlertTriangle className="h-5 w-5" />
            <span>File Type Not Supported</span>
          </DialogTitle>
          <DialogDescription>
            The following files cannot be uploaded because they are not
            supported file types.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Rejected Files */}
          {rejectedFiles.length > 0 && (
            <Alert className="border-destructive/20 bg-destructive/5">
              <FiX className="h-4 w-4 text-destructive" />
              <AlertDescription>
                <div className="space-y-3">
                  <p className="font-medium text-destructive">
                    Rejected files:
                  </p>
                  <div className="max-h-32 overflow-y-auto bg-background rounded-md border p-3">
                    <div className="space-y-2">
                      {rejectedFiles.map((fileName, index) => (
                        <div
                          key={index}
                          className="flex items-center space-x-2 py-1"
                        >
                          <FiFile className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                          <span className="text-sm text-muted-foreground break-all">
                            {fileName}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </AlertDescription>
            </Alert>
          )}

          {/* Allowed File Types */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2">
              <FiFileText className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium">Supported file types:</span>
            </div>

            <div className="space-y-3">
              {allowedTypes.map((group, index) => (
                <div key={index}>
                  <p className="text-xs font-medium text-muted-foreground mb-1">
                    {group.category}:
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {group.types.map((type) => (
                      <Badge key={type} variant="secondary" className="text-xs">
                        {type}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Action Button */}
          <div className="flex justify-center pt-4">
            <Button onClick={onClose} className="min-w-32 px-8">
              I Understand
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
