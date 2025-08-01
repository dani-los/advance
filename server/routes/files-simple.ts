import { Request, Response } from "express";
import { z } from "zod";
import multer from "multer";
import fs from "fs";
import path from "path";
import { Op } from "sequelize";
import jwt from "jsonwebtoken";
import {
  File,
  Folder,
  SharedFile,
  FileActivity,
  User,
  Notification,
} from "../db/connection";
import { getCurrentUser } from "../auth";
import { handleCreateNotification } from "./notifications";

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key";

// Generate file-specific token for preview
export const handleGenerateFileToken = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { id } = req.params;

    // Verify user has access to this file
    const file = await File.findOne({
      where: { id, user_id: user.id },
    });

    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Generate token with file-specific information
    const token = jwt.sign(
      {
        userId: user.id,
        fileId: id,
        exp: Math.floor(Date.now() / 1000) + 60 * 60, // 1 hour expiry
      },
      JWT_SECRET,
    );

    res.json({ token, fileId: id });
  } catch (error) {
    console.error("Generate file token error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Public file serving for office viewers
export const handlePublicFileView = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { token } = req.query;

    if (!token) {
      return res.status(401).json({ error: "Token required" });
    }

    // Verify token
    let user;
    try {
      const decoded = jwt.verify(token as string, JWT_SECRET) as {
        userId: string;
        fileId: string;
      };

      // Check if token is for this specific file
      if (decoded.fileId !== id) {
        return res.status(403).json({ error: "Token not valid for this file" });
      }

      user = await User.findByPk(decoded.userId);
      if (!user) {
        return res.status(401).json({ error: "User not found" });
      }
    } catch (error) {
      return res.status(401).json({ error: "Invalid token" });
    }

    // Find the file
    const file = await File.findOne({
      where: { id, user_id: user.id },
    });

    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    let filePath = file.file_path;
    if (!filePath || !fs.existsSync(filePath)) {
      // Fallback to uploads directory
      let filename = file.file_path;
      if (filename?.includes("/")) {
        filename = filename.split("/").pop() || filename;
      }
      filePath = path.join(process.cwd(), "uploads", filename || "");
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File not found on disk" });
    }

    // Set headers for office viewers
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Content-Type", file.type || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${file.name}"`);
    res.setHeader("X-Frame-Options", "ALLOWALL");
    res.setHeader("Content-Security-Policy", "");

    // Stream the file
    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);

    fileStream.on("error", (error: any) => {
      console.error("File stream error:", error);
      if (!res.headersSent) {
        res.status(500).json({ error: "Error streaming file" });
      }
    });
  } catch (error) {
    console.error("Public file view error:", error);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error" });
    }
  }
};

// Validation schemas
const createFileSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  size: z.number().positive(),
  folder_id: z.string().nullable().optional(),
});

export const handleGetFiles = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { folder_id } = req.query;

    let whereClause: any = { user_id: user.id };
    if (folder_id && folder_id !== "null") {
      whereClause.folder_id = folder_id;
    } else {
      whereClause.folder_id = null;
    }

    const files = await File.findAll({
      where: whereClause,
      order: [["created_at", "DESC"]],
    });

    const filesWithSharedCount = await Promise.all(
      files.map(async (file) => {
        const sharedCount = await SharedFile.count({
          where: { file_id: file.id },
        });

        return {
          id: file.id,
          name: file.name,
          type: "file" as const,
          size: file.size,
          modifiedAt: file.updated_at,
          created_at: file.created_at,
          sharedWith: sharedCount,
          mimeType: file.type,
        };
      }),
    );

    res.json({ files: filesWithSharedCount });
  } catch (error) {
    console.error("Get files error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleFileUpload = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const files = req.files as multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ error: "No files uploaded" });
    }

    const { folder_id } = req.body;

    const uploadedFiles = [];

    for (const file of files) {
      // Check for duplicate file name in the same location
      const existingFile = await File.findOne({
        where: {
          name: file.originalname,
          folder_id: folder_id && folder_id !== "null" ? folder_id : null,
          user_id: user.id,
        },
      });

      if (existingFile) {
        return res.status(400).json({
          error: `File "${file.originalname}" already exists in this location`,
          duplicateFile: file.originalname,
        });
      }

      const newFile = await File.create({
        name: file.originalname,
        type: file.mimetype,
        size: file.size,
        folder_id: folder_id && folder_id !== "null" ? folder_id : null,
        user_id: user.id,
        path: file.path,
      });

      await FileActivity.create({
        file_id: newFile.id,
        user_id: user.id,
        action: "uploaded",
      });

      // Create notification for successful upload
      await handleCreateNotification(
        user.id,
        "File Uploaded",
        `Successfully uploaded "${newFile.name}"`,
        "upload",
        newFile.id,
        user.id,
      );

      uploadedFiles.push({
        id: newFile.id,
        name: newFile.name,
        type: "file" as const,
        size: newFile.size,
        modifiedAt: newFile.created_at,
        sharedWith: 0,
      });
    }

    // Check storage usage after uploads
    const totalStorage =
      (await File.sum("size", {
        where: { user_id: user.id },
      })) || 0;

    const storageLimit = 10 * 1024 * 1024 * 1024; // 10GB
    const storageUsagePercent = (totalStorage / storageLimit) * 100;
    const storageUsedGB = (totalStorage / (1024 * 1024 * 1024)).toFixed(2);

    // Create storage warning notifications (only if not already notified recently)
    const recentStorageNotification = await Notification.findOne({
      where: {
        user_id: user.id,
        type: {
          [Op.in]: ["storage_full", "info"],
        },
        created_at: {
          [Op.gte]: new Date(Date.now() - 24 * 60 * 60 * 1000), // Last 24 hours
        },
      },
      order: [["created_at", "DESC"]],
    });

    if (!recentStorageNotification) {
      if (storageUsagePercent >= 95) {
        await handleCreateNotification(
          user.id,
          "Storage Critical",
          `Your storage is ${storageUsagePercent.toFixed(1)}% full (${storageUsedGB} GB of 10 GB). Immediate action required!`,
          "storage_full",
          undefined,
          user.id,
        );
      } else if (storageUsagePercent >= 85) {
        await handleCreateNotification(
          user.id,
          "Storage Almost Full",
          `Your storage is ${storageUsagePercent.toFixed(1)}% full (${storageUsedGB} GB of 10 GB). Consider cleaning up files.`,
          "storage_full",
          undefined,
          user.id,
        );
      } else if (storageUsagePercent >= 75) {
        await handleCreateNotification(
          user.id,
          "Storage Warning",
          `Your storage is ${storageUsagePercent.toFixed(1)}% full (${storageUsedGB} GB of 10 GB). You're approaching your limit.`,
          "info",
          undefined,
          user.id,
        );
      }
    }

    res.status(201).json({
      files: uploadedFiles,
      message: `Successfully uploaded ${files.length} file(s)`,
    });
  } catch (error) {
    console.error("File upload error:", error);
    res.status(500).json({ error: "File upload failed" });
  }
};

export const handleCreateFile = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { name, type, size, folder_id } = createFileSchema.parse(req.body);

    const newFile = await File.create({
      name,
      type,
      size,
      folder_id: folder_id || null,
      user_id: user.id,
      path: `/uploads/placeholder-${Date.now()}-${name}`,
    });

    await FileActivity.create({
      file_id: newFile.id,
      user_id: user.id,
      action: "uploaded",
    });

    res.status(201).json({
      file: {
        id: newFile.id,
        name: newFile.name,
        type: "file" as const,
        size: newFile.size,
        modifiedAt: newFile.created_at,
        sharedWith: 0,
      },
      message: "File uploaded successfully",
    });
  } catch (error) {
    console.error("Create file error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleDeleteFile = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { id } = req.params;
    const file = await File.findOne({
      where: { id, user_id: user.id },
    });

    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    await file.destroy();

    await FileActivity.create({
      file_id: file.id,
      user_id: user.id,
      action: "deleted",
    });

    res.json({ message: "File deleted successfully" });
  } catch (error) {
    console.error("Delete file error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleGetFile = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { id } = req.params;

    // Check if file belongs to user or is shared with user
    const file = await File.findOne({
      where: { id },
      include: [
        {
          model: User,
          as: "user",
        },
      ],
    });

    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Check if user owns the file or it's shared with them
    const isOwner = file.user_id === user.id;
    const isSharedWithUser = !isOwner
      ? await SharedFile.findOne({
          where: { file_id: id, to_user_id: user.id },
        })
      : null;

    if (!isOwner && !isSharedWithUser) {
      return res.status(403).json({ error: "Access denied" });
    }

    // Return file metadata
    res.json({
      id: file.id,
      name: file.name,
      type: file.type,
      size: file.size,
      path: file.path,
      created_at: file.created_at,
      updated_at: file.updated_at,
      owner: file.user ? file.user.name : "Unknown",
    });
  } catch (error) {
    console.error("Get file error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleViewFile = async (req: Request, res: Response) => {
  try {
    // Check for token in query params for iframe usage
    let user = getCurrentUser(req);

    if (!user && req.query.token) {
      // Verify token from query parameter for iframe preview
      const token = req.query.token as string;
      try {
        const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
        user = await User.findByPk(decoded.userId);
      } catch (error) {
        return res.status(401).json({ error: "Invalid token" });
      }
    }

    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { id } = req.params;

    // Check if file belongs to user or is shared with user
    const file = await File.findOne({
      where: { id },
      include: [
        {
          model: User,
          as: "user",
        },
      ],
    });

    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Check if user owns the file or it's shared with them
    const isOwner = file.user_id === user.id;
    const isSharedWithUser = !isOwner
      ? await SharedFile.findOne({
          where: { file_id: id, to_user_id: user.id },
        })
      : null;

    if (!isOwner && !isSharedWithUser) {
      return res.status(403).json({ error: "Access denied" });
    }

    // Check if file exists on disk
    let filePath = file.path;

    // Handle cross-platform path issues - extract just the filename if path seems wrong
    if (
      filePath.includes("\\") ||
      filePath.includes("C:") ||
      !fs.existsSync(filePath)
    ) {
      // Extract just the filename from the Windows path
      let filename = filePath;
      // Handle Windows paths - split by both \ and / and get the last part
      if (filename.includes("\\")) {
        filename = filename.split("\\").pop() || filename;
      }
      if (filename.includes("/")) {
        filename = filename.split("/").pop() || filename;
      }
      filePath = path.join(process.cwd(), "uploads", filename);
    }

    // If path doesn't start with '/', it's relative to project root
    if (!path.isAbsolute(filePath)) {
      filePath = path.resolve(process.cwd(), filePath);
    }

    console.log("Trying to view file at path:", filePath);

    if (!fs.existsSync(filePath)) {
      console.log("File does not exist at:", filePath);
      return res
        .status(404)
        .json({ error: "File not found on disk", path: filePath });
    }

    // Log view activity
    await FileActivity.create({
      file_id: id,
      user_id: user.id,
      action: "viewed",
    });

    // Set appropriate headers for inline viewing and iframe embedding
    res.setHeader("Content-Disposition", `inline; filename="${file.name}"`);
    res.setHeader("Content-Type", file.type || "application/octet-stream");
    res.setHeader("Content-Length", file.size);

    // Add CORS headers for Office viewers and iframe embedding
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization",
    );
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader(
      "Content-Security-Policy",
      "frame-ancestors 'self' https://view.officeapps.live.com https://docs.google.com;",
    );
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

    // For security, only allow certain file types to be viewed inline
    const allowedViewTypes = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/gif",
      "image/svg+xml",
      "application/pdf",
      "text/plain",
      "text/csv",
      "text/html",
      "application/json",
      "video/mp4",
      "video/webm",
      "audio/mpeg",
      "audio/wav",
      // Office document types
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
      "application/vnd.openxmlformats-officedocument.presentationml.presentation", // .pptx
      "application/msword", // .doc
      "application/vnd.ms-excel", // .xls
      "application/vnd.ms-powerpoint", // .ppt
    ];

    if (!allowedViewTypes.includes(file.type)) {
      return res.status(400).json({
        error: "File type not supported for preview",
        supportedTypes: allowedViewTypes,
      });
    }

    // Stream the file for viewing
    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);

    fileStream.on("error", (error: any) => {
      console.error("File stream error:", error);
      if (!res.headersSent) {
        res.status(500).json({ error: "Error streaming file" });
      }
    });
  } catch (error) {
    console.error("View file error:", error);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error" });
    }
  }
};

export const handleUpdateFile = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { id } = req.params;
    const { name } = req.body;

    if (!name || name.trim() === "") {
      return res.status(400).json({ error: "File name is required" });
    }

    // Find the file
    const file = await File.findOne({
      where: { id, user_id: user.id },
    });

    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Check if a file with the new name already exists in the same folder
    const existingFile = await File.findOne({
      where: {
        folder_id: file.folder_id,
        name: name.trim(),
        user_id: user.id,
        id: { [Op.ne]: id }, // Exclude current file
      },
    });

    if (existingFile) {
      return res.status(400).json({
        error: "A file with this name already exists in this location",
      });
    }

    // Update file name
    await file.update({
      name: name.trim(),
    });

    // Create notification for successful file rename
    await handleCreateNotification(
      user.id,
      "File Renamed",
      `File "${file.name}" renamed to "${name.trim()}"`,
      "info",
    );

    res.json({
      message: "File renamed successfully",
      file: {
        id: file.id,
        name: file.name,
      },
    });
  } catch (error) {
    console.error("Update file error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleDownloadFile = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { id } = req.params;

    // Check if file belongs to user or is shared with user
    const file = await File.findOne({
      where: { id },
      include: [
        {
          model: User,
          as: "user",
        },
      ],
    });

    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Check if user owns the file or it's shared with them
    const isOwner = file.user_id === user.id;
    const isSharedWithUser = !isOwner
      ? await SharedFile.findOne({
          where: { file_id: id, to_user_id: user.id },
        })
      : null;

    if (!isOwner && !isSharedWithUser) {
      return res.status(403).json({ error: "Access denied" });
    }

    // Check if file exists on disk
    let filePath = file.path;

    // Handle cross-platform path issues - extract just the filename if path seems wrong
    if (
      filePath.includes("\\") ||
      filePath.includes("C:") ||
      !fs.existsSync(filePath)
    ) {
      // Extract just the filename from the Windows path
      let filename = filePath;
      // Handle Windows paths - split by both \ and / and get the last part
      if (filename.includes("\\")) {
        filename = filename.split("\\").pop() || filename;
      }
      if (filename.includes("/")) {
        filename = filename.split("/").pop() || filename;
      }
      filePath = path.join(process.cwd(), "uploads", filename);
    }

    // If path doesn't start with '/', it's relative to project root
    if (!path.isAbsolute(filePath)) {
      filePath = path.resolve(process.cwd(), filePath);
    }

    console.log("Trying to download file at path:", filePath);

    if (!fs.existsSync(filePath)) {
      console.log("File does not exist at:", filePath);
      return res
        .status(404)
        .json({ error: "File not found on disk", path: filePath });
    }

    // Log download activity
    await FileActivity.create({
      file_id: id,
      user_id: user.id,
      action: "downloaded",
    });

    // Use Express's built-in download method
    res.download(filePath, file.name, (err) => {
      if (err) {
        console.error("Download error:", err);
        if (!res.headersSent) {
          res.status(500).json({ error: "Error downloading file" });
        }
      }
    });
  } catch (error) {
    console.error("Download file error:", error);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal server error" });
    }
  }
};

const shareFileSchema = z.object({
  userIds: z.array(z.string().uuid()),
});

const moveFileSchema = z.object({
  target_folder_id: z.string().uuid().nullable(),
});

const copyFileSchema = z.object({
  target_folder_id: z.string().uuid().nullable(),
  new_name: z.string().optional(),
});

const batchOperationSchema = z.object({
  file_ids: z.array(z.string().uuid()),
  folder_ids: z.array(z.string().uuid()).optional(),
  target_folder_id: z.string().uuid().nullable(),
  operation: z.enum(["move", "copy"]),
});

export const handleMoveFile = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { id: fileId } = req.params;
    const { target_folder_id } = moveFileSchema.parse(req.body);

    // Check if file exists and belongs to user
    const file = await File.findOne({
      where: { id: fileId, user_id: user.id },
    });

    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // If moving to a folder, verify the folder exists and belongs to user
    if (target_folder_id) {
      const targetFolder = await Folder.findOne({
        where: { id: target_folder_id, user_id: user.id },
      });

      if (!targetFolder) {
        return res.status(404).json({ error: "Target folder not found" });
      }
    }

    // Update file's folder_id
    await file.update({
      folder_id: target_folder_id,
    });

    // Log file activity
    await FileActivity.create({
      file_id: fileId,
      user_id: user.id,
      action: "moved",
    });

    res.json({
      message: target_folder_id
        ? "File moved to folder successfully"
        : "File moved to root successfully",
    });
  } catch (error) {
    console.error("Move file error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleCopyFile = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { id: fileId } = req.params;
    const { target_folder_id, new_name } = copyFileSchema.parse(req.body);

    // Check if file exists and belongs to user
    const originalFile = await File.findOne({
      where: { id: fileId, user_id: user.id },
    });

    if (!originalFile) {
      return res.status(404).json({ error: "File not found" });
    }

    // If copying to a folder, verify the folder exists and belongs to user
    if (target_folder_id) {
      const targetFolder = await Folder.findOne({
        where: { id: target_folder_id, user_id: user.id },
      });

      if (!targetFolder) {
        return res.status(404).json({ error: "Target folder not found" });
      }
    }

    // Generate new filename if not provided
    const fileName = new_name || `Copy of ${originalFile.name}`;

    // Check for filename conflicts
    const existingFile = await File.findOne({
      where: {
        name: fileName,
        folder_id: target_folder_id,
        user_id: user.id,
      },
    });

    if (existingFile) {
      return res.status(400).json({
        error: `File "${fileName}" already exists in this location`,
        duplicateFile: fileName,
      });
    }

    // Copy the file (create new record)
    const copiedFile = await File.create({
      name: fileName,
      type: originalFile.type,
      size: originalFile.size,
      user_id: user.id,
      folder_id: target_folder_id,
      file_path: originalFile.file_path, // Same physical file
    });

    // Log file activity
    await FileActivity.create({
      file_id: copiedFile.id,
      user_id: user.id,
      action: "copied",
    });

    res.json({
      message: `File copied successfully as "${fileName}"`,
      file: copiedFile,
    });
  } catch (error) {
    console.error("Copy file error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleBatchFileOperation = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const {
      file_ids,
      folder_ids = [],
      target_folder_id,
      operation,
    } = batchOperationSchema.parse(req.body);

    // Verify target folder if specified
    if (target_folder_id) {
      const targetFolder = await Folder.findOne({
        where: { id: target_folder_id, user_id: user.id },
      });

      if (!targetFolder) {
        return res.status(404).json({ error: "Target folder not found" });
      }
    }

    const results: any[] = [];
    let successCount = 0;
    let errorCount = 0;

    // Handle files
    for (const fileId of file_ids) {
      try {
        const file = await File.findOne({
          where: { id: fileId, user_id: user.id },
        });

        if (!file) {
          results.push({ id: fileId, error: "File not found" });
          errorCount++;
          continue;
        }

        if (operation === "move") {
          await file.update({ folder_id: target_folder_id });
          await FileActivity.create({
            file_id: fileId,
            user_id: user.id,
            action: "moved",
          });
        } else if (operation === "copy") {
          // Generate unique name for copy
          let copyName = `Copy of ${file.name}`;
          let counter = 1;

          while (
            await File.findOne({
              where: {
                name: copyName,
                folder_id: target_folder_id,
                user_id: user.id,
              },
            })
          ) {
            copyName = `Copy (${counter}) of ${file.name}`;
            counter++;
          }

          const copiedFile = await File.create({
            name: copyName,
            type: file.type,
            size: file.size,
            user_id: user.id,
            folder_id: target_folder_id,
            file_path: file.file_path,
          });

          await FileActivity.create({
            file_id: copiedFile.id,
            user_id: user.id,
            action: "copied",
          });
        }

        results.push({ id: fileId, success: true });
        successCount++;
      } catch (error) {
        console.error(`Error processing file ${fileId}:`, error);
        results.push({ id: fileId, error: "Processing failed" });
        errorCount++;
      }
    }

    // Handle folders (similar logic for folders)
    for (const folderId of folder_ids) {
      try {
        const folder = await Folder.findOne({
          where: { id: folderId, user_id: user.id },
        });

        if (!folder) {
          results.push({ id: folderId, error: "Folder not found" });
          errorCount++;
          continue;
        }

        // Prevent moving folder into itself or its descendants
        if (operation === "move" && target_folder_id === folderId) {
          results.push({
            id: folderId,
            error: "Cannot move folder into itself",
          });
          errorCount++;
          continue;
        }

        if (operation === "move") {
          await folder.update({ parent_id: target_folder_id });
        } else if (operation === "copy") {
          // Generate unique name for copy
          let copyName = `Copy of ${folder.name}`;
          let counter = 1;

          while (
            await Folder.findOne({
              where: {
                name: copyName,
                parent_id: target_folder_id,
                user_id: user.id,
              },
            })
          ) {
            copyName = `Copy (${counter}) of ${folder.name}`;
            counter++;
          }

          await Folder.create({
            name: copyName,
            user_id: user.id,
            parent_id: target_folder_id,
          });
        }

        results.push({ id: folderId, success: true });
        successCount++;
      } catch (error) {
        console.error(`Error processing folder ${folderId}:`, error);
        results.push({ id: folderId, error: "Processing failed" });
        errorCount++;
      }
    }

    res.json({
      message: `${operation} operation completed: ${successCount} succeeded, ${errorCount} failed`,
      results,
      successCount,
      errorCount,
    });
  } catch (error) {
    console.error("Batch operation error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleShareFile = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { id: fileId } = req.params;
    const { userIds } = shareFileSchema.parse(req.body);

    // Check if file exists and user has access (owns it or it's shared with them)
    const file = await File.findOne({
      where: { id: fileId },
      include: [
        {
          model: User,
          as: "user",
        },
      ],
    });

    if (!file) {
      return res.status(404).json({ error: "File not found" });
    }

    // Check if user owns the file or it's shared with them
    const isOwner = file.user_id === user.id;
    const isSharedWithUser = !isOwner
      ? await SharedFile.findOne({
          where: { file_id: fileId, to_user_id: user.id },
        })
      : null;

    if (!isOwner && !isSharedWithUser) {
      return res.status(403).json({
        error: "Access denied - you don't have permission to share this file",
      });
    }

    // Verify target users exist
    const targetUsers = await User.findAll({
      where: { id: userIds },
    });

    if (targetUsers.length !== userIds.length) {
      return res.status(400).json({ error: "One or more users not found" });
    }

    // Create shared file records
    const sharedFiles = [];
    for (const userId of userIds) {
      // Check if already shared with this user
      const existingShare = await SharedFile.findOne({
        where: { file_id: fileId, from_user_id: user.id, to_user_id: userId },
      });

      if (!existingShare) {
        const sharedFile = await SharedFile.create({
          file_id: fileId,
          from_user_id: user.id,
          to_user_id: userId,
        });
        sharedFiles.push(sharedFile);

        // Log file activity
        await FileActivity.create({
          file_id: fileId,
          user_id: user.id,
          action: "shared",
        });

        // Create notification for the recipient
        await handleCreateNotification(
          userId,
          "File Shared",
          `${user.name} shared "${file.name}" with you`,
          "share",
          fileId,
          user.id,
        );
      }
    }

    // Create confirmation notification for the sharer
    if (sharedFiles.length > 0) {
      const targetUserNames = targetUsers
        .filter((u) => userIds.includes(u.id))
        .map((u) => u.name)
        .join(", ");

      await handleCreateNotification(
        user.id,
        "File Shared Successfully",
        `You shared "${file.name}" with ${targetUserNames}`,
        "info",
        fileId,
        user.id,
      );
    }

    res.json({
      message: `File shared with ${sharedFiles.length} user(s)`,
      sharedWith: sharedFiles.length,
    });
  } catch (error) {
    console.error("Share file error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleGetSharedFiles = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    // Get files shared with the current user
    const sharedWithMe = await SharedFile.findAll({
      where: { to_user_id: user.id },
      include: [
        {
          model: File,
          as: "file",
          include: [
            {
              model: User,
              as: "user",
              attributes: ["id", "name"],
            },
          ],
        },
      ],
      order: [["shared_at", "DESC"]],
    });

    // Get files shared by the current user
    const sharedByMe = await SharedFile.findAll({
      where: { from_user_id: user.id },
      include: [
        {
          model: File,
          as: "file",
        },
        {
          model: User,
          as: "toUser",
          attributes: ["id", "name"],
        },
      ],
      order: [["shared_at", "DESC"]],
    });

    // Format files shared with me
    const sharedWithMeFormatted = sharedWithMe.map((share: any) => ({
      id: share.file.id,
      name: share.file.name,
      type: "file" as const,
      size: share.file.size,
      modifiedAt: share.file.updated_at,
      sharedAt: share.shared_at,
      sharedBy: share.file.user.name,
    }));

    // Format files shared by me - group by file
    const sharedByMeGrouped = sharedByMe.reduce((acc: any, share: any) => {
      const fileId = share.file.id;
      if (!acc[fileId]) {
        acc[fileId] = {
          id: share.file.id,
          name: share.file.name,
          type: "file" as const,
          size: share.file.size,
          modifiedAt: share.file.updated_at,
          sharedWith: 0,
          sharedWithUsers: [],
        };
      }
      acc[fileId].sharedWith += 1;
      acc[fileId].sharedWithUsers.push(share.toUser.name);
      return acc;
    }, {});

    const sharedByMeFormatted = Object.values(sharedByMeGrouped);

    res.json({
      sharedWithMe: sharedWithMeFormatted,
      sharedByMe: sharedByMeFormatted,
    });
  } catch (error) {
    console.error("Get shared files error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};
