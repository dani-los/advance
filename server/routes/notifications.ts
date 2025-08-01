import { Request, Response } from "express";
import { z } from "zod";
import { Notification, User, File } from "../db/connection";
import { getCurrentUser } from "../auth";
import { Op } from "sequelize";

const markReadSchema = z.object({
  notificationIds: z.array(z.string().uuid()),
});

export const handleGetNotifications = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { limit = 20, offset = 0, unread_only = false } = req.query;

    const whereClause: any = { user_id: user.id };
    if (unread_only === "true") {
      whereClause.is_read = false;
    }

    const notifications = await Notification.findAll({
      where: whereClause,
      include: [
        {
          model: File,
          as: "relatedFile",
          attributes: ["id", "name"],
          required: false,
        },
        {
          model: User,
          as: "relatedUser",
          attributes: ["id", "name"],
          required: false,
        },
      ],
      order: [["created_at", "DESC"]],
      limit: parseInt(limit as string),
      offset: parseInt(offset as string),
    });

    const formattedNotifications = notifications.map((notification) => ({
      id: notification.id,
      title: notification.title,
      message: notification.message,
      type: notification.type,
      isRead: notification.is_read,
      createdAt: notification.created_at || new Date(), // Ensure valid timestamp
      relatedFile: (notification as any).relatedFile,
      relatedUser: (notification as any).relatedUser,
    }));

    const unreadCount = await Notification.count({
      where: { user_id: user.id, is_read: false },
    });

    res.json({
      notifications: formattedNotifications,
      unreadCount,
      hasMore: notifications.length === parseInt(limit as string),
    });
  } catch (error) {
    console.error("Get notifications error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleMarkNotificationsRead = async (
  req: Request,
  res: Response,
) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { notificationIds } = markReadSchema.parse(req.body);

    await Notification.update(
      { is_read: true },
      {
        where: {
          id: notificationIds,
          user_id: user.id,
        },
      },
    );

    const unreadCount = await Notification.count({
      where: { user_id: user.id, is_read: false },
    });

    res.json({
      message: "Notifications marked as read",
      unreadCount,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: "Invalid input data" });
    }
    console.error("Mark notifications read error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleMarkAllNotificationsRead = async (
  req: Request,
  res: Response,
) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    await Notification.update(
      { is_read: true },
      {
        where: {
          user_id: user.id,
          is_read: false,
        },
      },
    );

    res.json({
      message: "All notifications marked as read",
      unreadCount: 0,
    });
  } catch (error) {
    console.error("Mark all notifications read error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleClearAllNotifications = async (
  req: Request,
  res: Response,
) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    await Notification.destroy({
      where: {
        user_id: user.id,
      },
    });

    res.json({
      message: "All notifications cleared",
      unreadCount: 0,
    });
  } catch (error) {
    console.error("Clear all notifications error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleCreateNotification = async (
  userId: string,
  title: string,
  message: string,
  type:
    | "share"
    | "upload"
    | "download"
    | "error"
    | "info"
    | "folder_created"
    | "storage_full",
  relatedFileId?: string,
  relatedUserId?: string,
) => {
  try {
    const notification = await Notification.create({
      user_id: userId,
      title,
      message,
      type,
      related_file_id: relatedFileId || null,
      related_user_id: relatedUserId || null,
    });

    return notification;
  } catch (error) {
    console.error("Create notification error:", error);
    throw error;
  }
};

// Broadcast folder creation notification to department members
export const handleBroadcastFolderCreation = async (
  creatorUserId: string,
  folderName: string,
  folderPath: string,
) => {
  try {
    // Get the creator's information and department
    const creator = await User.findByPk(creatorUserId, {
      include: [{ association: "department" }],
    });

    if (!creator) {
      console.error("Creator user not found for folder broadcast");
      return;
    }

    // Find other users in the same department (excluding the creator)
    const departmentUsers = await User.findAll({
      where: {
        department_id: creator.department_id,
        id: { [Op.ne]: creatorUserId }, // Exclude creator
        status: "active", // Only notify active users
      },
    });

    // Create notifications for all department members with staggered timestamps
    const notifications = departmentUsers.map((user, index) => ({
      user_id: user.id,
      title: "New Folder Created",
      message: `${creator.name} created a new folder "${folderName}" in ${folderPath}`,
      type: "info" as const,
      related_user_id: creatorUserId,
      // Stagger creation time by a few seconds to ensure unique timestamps
      created_at: new Date(Date.now() - index * 1000),
    }));

    if (notifications.length > 0) {
      await Notification.bulkCreate(notifications);
      console.log(
        `Broadcasted folder creation notification to ${notifications.length} department members`,
      );
    }

    return notifications.length;
  } catch (error) {
    console.error("Error broadcasting folder creation:", error);
    throw error;
  }
};
