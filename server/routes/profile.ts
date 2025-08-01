import { Request, Response } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import {
  User,
  File,
  Folder,
  SharedFile,
  FileActivity,
  Department,
} from "../db/connection";
import { getCurrentUser } from "../auth";

// Validation schemas
const updateProfileSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z.string().email("Invalid email address"),
  department_id: z
    .union([z.string(), z.number()])
    .optional()
    .transform((val) =>
      val === undefined || val === null || val === "" ? undefined : String(val),
    ),
  bio: z.string().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(6, "New password must be at least 6 characters"),
  forceChange: z.boolean().optional(),
});

const settingsSchema = z.object({
  emailNotifications: z.boolean().optional(),
  shareNotifications: z.boolean().optional(),
  uploadNotifications: z.boolean().optional(),
  activityDigest: z.boolean().optional(),
  securityAlerts: z.boolean().optional(),
  profileVisible: z.boolean().optional(),
  activityVisible: z.boolean().optional(),
  allowFileSharing: z.boolean().optional(),
  showOnlineStatus: z.boolean().optional(),
  autoDeleteOldFiles: z.boolean().optional(),
  autoDeleteDays: z.number().optional(),
  maxFileSize: z.number().optional(),
  compressionEnabled: z.boolean().optional(),
});

export const handleUpdateProfile = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { name, email, department_id, bio } = updateProfileSchema.parse(
      req.body,
    );

    // Check if email is already taken by another user
    if (email !== user.email) {
      const { Op } = require("sequelize");
      const existingUser = await User.findOne({
        where: {
          email,
          id: { [Op.ne]: user.id },
        },
      });
      if (existingUser) {
        return res.status(400).json({ error: "Email already in use" });
      }
    }

    // Verify department exists if provided
    if (department_id) {
      const department = await Department.findByPk(department_id);
      if (!department) {
        return res.status(400).json({ error: "Invalid department" });
      }
    }

    // Update user
    await user.update({
      name,
      email,
      department_id: department_id || null,
      bio: bio || null,
    });

    // Fetch updated user with department
    const updatedUser = await User.findByPk(user.id, {
      include: [{ model: Department, as: "department" }],
    });

    res.json({
      message: "Profile updated successfully",
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
        department_id: updatedUser.department_id,
        department: (updatedUser as any).department?.name,
        bio: updatedUser.bio,
        created_at: updatedUser.created_at,
        last_login_at: updatedUser.last_login_at,
      },
    });
  } catch (error) {
    console.error("Update profile error:", error);
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors[0].message });
    }
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleChangePassword = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { currentPassword, newPassword, forceChange } =
      changePasswordSchema.parse(req.body);

    // Fetch user with password field for verification
    const userWithPassword = await User.findByPk(user.id, {
      attributes: ["id", "password", "plain_password"], // Only fetch what we need
    });

    if (!userWithPassword) {
      return res.status(404).json({ error: "User not found" });
    }

    // Verify current password
    const isCurrentPasswordValid = await bcrypt.compare(
      currentPassword,
      userWithPassword.password,
    );
    if (!isCurrentPasswordValid) {
      return res.status(400).json({ error: "Current password is incorrect" });
    }

    // Prepare update data
    const updateData: any = {
      password: newPassword,
      plain_password: newPassword, // Store plain password for admin access
    };

    // If this is a forced password change, clear the flag
    if (forceChange) {
      updateData.force_password_change = false;
    }

    // Update password - let Sequelize hooks handle the hashing
    // Don't hash manually since the beforeUpdate hook will do it
    await userWithPassword.update(updateData);

    console.log(
      `Password changed successfully for user: ${user.email}${forceChange ? " (forced change)" : ""}`,
    );
    res.json({
      message: "Password changed successfully",
      force_password_change_cleared: forceChange || false,
    });
  } catch (error) {
    console.error("Change password error:", error);
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors[0].message });
    }
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleGetSettings = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    // For now, return default settings (in a real app, you'd store these in the database)
    const settings = {
      notifications: {
        emailNotifications: user.email_notifications ?? true,
        shareNotifications: user.share_notifications ?? true,
        uploadNotifications: user.upload_notifications ?? false,
        activityDigest: user.activity_digest ?? true,
        securityAlerts: user.security_alerts ?? true,
      },
      privacy: {
        profileVisible: user.profile_visible ?? true,
        activityVisible: user.activity_visible ?? false,
        allowFileSharing: user.allow_file_sharing ?? true,
        showOnlineStatus: user.show_online_status ?? true,
      },
      storage: {
        autoDeleteOldFiles: user.auto_delete_old_files ?? false,
        autoDeleteDays: user.auto_delete_days ?? 30,
        maxFileSize: user.max_file_size ?? 10,
        compressionEnabled: user.compression_enabled ?? true,
      },
    };

    res.json(settings);
  } catch (error) {
    console.error("Get settings error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleUpdateSettings = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { type } = req.params;
    const settings = settingsSchema.parse(req.body);

    // Update user settings based on type
    const updateData: any = {};

    if (type === "notifications") {
      if (settings.emailNotifications !== undefined)
        updateData.email_notifications = settings.emailNotifications;
      if (settings.shareNotifications !== undefined)
        updateData.share_notifications = settings.shareNotifications;
      if (settings.uploadNotifications !== undefined)
        updateData.upload_notifications = settings.uploadNotifications;
      if (settings.activityDigest !== undefined)
        updateData.activity_digest = settings.activityDigest;
      if (settings.securityAlerts !== undefined)
        updateData.security_alerts = settings.securityAlerts;
    } else if (type === "privacy") {
      if (settings.profileVisible !== undefined)
        updateData.profile_visible = settings.profileVisible;
      if (settings.activityVisible !== undefined)
        updateData.activity_visible = settings.activityVisible;
      if (settings.allowFileSharing !== undefined)
        updateData.allow_file_sharing = settings.allowFileSharing;
      if (settings.showOnlineStatus !== undefined)
        updateData.show_online_status = settings.showOnlineStatus;
    } else if (type === "storage") {
      if (settings.autoDeleteOldFiles !== undefined)
        updateData.auto_delete_old_files = settings.autoDeleteOldFiles;
      if (settings.autoDeleteDays !== undefined)
        updateData.auto_delete_days = settings.autoDeleteDays;
      if (settings.maxFileSize !== undefined)
        updateData.max_file_size = settings.maxFileSize;
      if (settings.compressionEnabled !== undefined)
        updateData.compression_enabled = settings.compressionEnabled;
    } else {
      return res.status(400).json({ error: "Invalid settings type" });
    }

    await user.update(updateData);

    res.json({ message: `${type} settings updated successfully` });
  } catch (error) {
    console.error("Update settings error:", error);
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors[0].message });
    }
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleDeleteAccount = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    // Delete user's files and folders (cascade should handle this, but let's be explicit)
    await File.destroy({ where: { user_id: user.id } });
    await Folder.destroy({ where: { user_id: user.id } });
    await SharedFile.destroy({ where: { from_user_id: user.id } });
    await SharedFile.destroy({ where: { to_user_id: user.id } });
    await FileActivity.destroy({ where: { user_id: user.id } });

    // Delete the user
    await user.destroy();

    res.json({ message: "Account deleted successfully" });
  } catch (error) {
    console.error("Delete account error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleExportUserData = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    res.json({
      message:
        "Data export is currently unavailable. Please contact your administrator for assistance with data export requests.",
      contact:
        "For data export requests, please reach out to your system administrator or IT support team.",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Export user data error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};
