import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { PaginationControls } from "@/components/ui/pagination-controls";
import { usePagination } from "@/hooks/usePagination";
import { FileIcon, getFileType } from "./FileIcon";
import {
  FiMoreHorizontal,
  FiDownload,
  FiShare2,
  FiEdit2,
  FiTrash2,
  FiFolder,
  FiInfo,
  FiCopy,
  FiScissors,
  FiClipboard,
} from "react-icons/fi";

interface FileItem {
  id: string;
  name: string;
  type: "file" | "folder";
  size?: number;
  modifiedAt: Date;
  createdAt?: Date;
  sharedWith?: number;
  sharedBy?: string;
  sharedAt?: Date;
  fileCount?: number;
  subfolderCount?: number;
  mimeType?: string;
  extension?: string;
}

interface FileGridProps {
  items: FileItem[];
  onItemClick: (item: FileItem) => void;
  onRename: (item: FileItem) => void;
  onDownload: (item: FileItem) => void;

  onShare: (item: FileItem) => void;
  onDetails?: (item: FileItem) => void;
  onCopy?: (item: FileItem) => void;
  onCut?: (item: FileItem) => void;
  onPaste?: () => void;
  canPaste?: boolean;
  isLoading?: boolean;
  onItemDragStart?: (item: FileItem) => void;
  onItemDragEnd?: () => void;
  onItemDrop?: (targetItem: FileItem, draggedItem: FileItem) => void;
  downloadButtonText?: string;
  downloadButtonIcon?: React.ComponentType<{ className?: string }>;
  enablePagination?: boolean;
  itemsPerPage?: number;
}

export const FileGrid: React.FC<FileGridProps> = ({
  items,
  onItemClick,
  onRename,
  onDownload,

  onShare,
  onDetails,
  onCopy,
  onCut,
  onPaste,
  canPaste = false,
  isLoading = false,
  onItemDragStart,
  onItemDragEnd,
  onItemDrop,
  downloadButtonText = "Download",
  downloadButtonIcon: DownloadIcon = FiDownload,
  enablePagination = true,
  itemsPerPage = 18,
}) => {
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const [draggedOver, setDraggedOver] = useState<string | null>(null);
  const [draggedItem, setDraggedItem] = useState<string | null>(null);

  // Pagination hook
  const pagination = usePagination({
    items,
    itemsPerPage,
  });

  // Use paginated items if pagination is enabled, otherwise use all items
  const displayItems = enablePagination ? pagination.paginatedItems : items;

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  if (isLoading) {
    return (
      <>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {Array.from({ length: itemsPerPage }).map((_, index) => (
            <div
              key={index}
              className="p-4 border rounded-lg bg-card animate-pulse"
            >
              <div className="h-12 bg-muted rounded mb-3"></div>
              <div className="h-4 bg-muted rounded mb-2"></div>
              <div className="h-3 bg-muted rounded w-2/3"></div>
            </div>
          ))}
        </div>
        {enablePagination && (
          <div className="mt-6">
            <div className="h-10 bg-muted rounded animate-pulse"></div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="space-y-6">
      <div
        className={`grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 transition-opacity duration-150 ${
          enablePagination && pagination.isTransitioning
            ? "opacity-50"
            : "opacity-100"
        }`}
      >
        <AnimatePresence mode="wait">
          {displayItems.map((item) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.2 }}
              className={`group relative ${
                draggedItem === item.id ? "opacity-50 scale-95" : ""
              }`}
            >
              <div
                className={`p-4 border rounded-lg bg-card hover:bg-accent cursor-pointer transition-all duration-200 ${
                  draggedOver === item.id && item.type === "folder"
                    ? "border-primary bg-primary/10 scale-105 shadow-lg"
                    : ""
                } ${draggedItem === item.id ? "cursor-grabbing" : "cursor-grab"}`}
                draggable={true}
                onMouseEnter={() => setHoveredItem(item.id)}
                onMouseLeave={() => setHoveredItem(null)}
                onDoubleClick={() => onItemClick(item)}
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", item.id);
                  e.dataTransfer.effectAllowed = "move";
                  setDraggedItem(item.id);
                  onItemDragStart?.(item);
                }}
                onDragEnd={() => {
                  setDraggedItem(null);
                  onItemDragEnd?.();
                  setDraggedOver(null);
                }}
                onDragOver={(e) => {
                  if (item.type === "folder") {
                    e.preventDefault();
                    setDraggedOver(item.id);
                  }
                }}
                onDragLeave={() => {
                  setDraggedOver(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const draggedItemId = e.dataTransfer.getData("text/plain");
                  const draggedItem = items.find((i) => i.id === draggedItemId);
                  if (
                    draggedItem &&
                    draggedItem.id !== item.id &&
                    item.type === "folder"
                  ) {
                    onItemDrop?.(item, draggedItem);
                  }
                  setDraggedOver(null);
                }}
              >
                {/* Drop indicator overlay for folders */}
                {draggedOver === item.id && item.type === "folder" && (
                  <div className="absolute inset-0 bg-primary/20 border-2 border-primary border-dashed rounded-lg flex items-center justify-center z-10">
                    <div className="bg-primary text-primary-foreground px-3 py-1 rounded-md text-sm font-medium">
                      Drop here
                    </div>
                  </div>
                )}

                {/* File/Folder Icon */}
                <div className="flex items-center justify-center mb-3">
                  {item.type === "folder" ? (
                    <FileIcon type="folder" className="h-12 w-12" />
                  ) : (
                    <FileIcon
                      type={getFileType(item.name)}
                      className="h-12 w-12"
                    />
                  )}
                </div>

                {/* File Name */}
                <h3
                  className="text-sm font-medium truncate mb-1"
                  title={item.name}
                >
                  {item.name}
                </h3>

                {/* File Details */}
                <div className="text-xs text-muted-foreground space-y-1">
                  {item.type === "file" ? (
                    <>
                      {item.size && <p>{formatFileSize(item.size)}</p>}
                      <p className="truncate">
                        {item.extension?.toUpperCase() || "FILE"}
                      </p>
                    </>
                  ) : (
                    <p>
                      {item.fileCount || 0} files, {item.subfolderCount || 0}{" "}
                      folders
                    </p>
                  )}
                  {item.sharedWith && item.sharedWith > 0 && (
                    <Badge variant="secondary" className="text-xs">
                      Shared with {item.sharedWith}
                    </Badge>
                  )}
                </div>

                {/* Actions Menu */}
                <div
                  className={`absolute top-2 right-2 transition-opacity ${
                    hoveredItem === item.id ? "opacity-100" : "opacity-0"
                  }`}
                >
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 bg-background/90 hover:bg-background border border-border/50 shadow-sm"
                        title="More options"
                      >
                        <FiMoreHorizontal className="h-4 w-4 text-muted-foreground hover:text-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {/* Copy/Paste Operations */}
                      {onCopy && (
                        <DropdownMenuItem onClick={() => onCopy(item)}>
                          <FiCopy className="mr-2 h-4 w-4" />
                          Copy
                        </DropdownMenuItem>
                      )}
                      {onCut && (
                        <DropdownMenuItem onClick={() => onCut(item)}>
                          <FiScissors className="mr-2 h-4 w-4" />
                          Cut
                        </DropdownMenuItem>
                      )}
                      {onPaste && canPaste && (
                        <DropdownMenuItem onClick={onPaste}>
                          <FiClipboard className="mr-2 h-4 w-4" />
                          Paste
                        </DropdownMenuItem>
                      )}

                      {(onCopy || onCut || onPaste) && (
                        <DropdownMenuSeparator />
                      )}

                      {onDetails && (
                        <DropdownMenuItem onClick={() => onDetails(item)}>
                          <FiInfo className="mr-2 h-4 w-4" />
                          Details
                        </DropdownMenuItem>
                      )}
                      {item.type === "file" && (
                        <>
                          <DropdownMenuItem onClick={() => onDownload(item)}>
                            <DownloadIcon className="mr-2 h-4 w-4" />
                            {downloadButtonText}
                          </DropdownMenuItem>
                        </>
                      )}
                      <DropdownMenuItem onClick={() => onShare(item)}>
                        <FiShare2 className="mr-2 h-4 w-4" />
                        Share
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => onRename(item)}>
                        <FiEdit2 className="mr-2 h-4 w-4" />
                        Rename
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Pagination Controls */}
      {enablePagination && pagination.totalPages > 1 && (
        <PaginationControls
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          onPageChange={pagination.goToPage}
          canGoPrevious={pagination.canGoPrevious}
          canGoNext={pagination.canGoNext}
          startIndex={pagination.startIndex}
          endIndex={pagination.endIndex}
          totalItems={pagination.totalItems}
          className="mt-6"
        />
      )}
    </div>
  );
};
