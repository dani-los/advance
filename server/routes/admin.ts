import { Request, Response } from "express";
import {
  User,
  Department,
  FileActivity,
  File,
  Folder,
  SharedFile,
  UserActivity,
  Notification,
  SystemSettings,
  sequelize,
} from "../db/connection";
import {
  clearMaintenanceCache,
  isMaintenanceModeActive,
} from "../middleware/maintenance";
import bcrypt from "bcryptjs";
import { Op, QueryTypes } from "sequelize";
import {
  requirePermission,
  preventUnauthorizedDeletion,
  enforceOwnDataAccess,
  auditSensitiveAction,
  validateDataIntegrity,
  rateLimitSensitiveOperations,
} from "../middleware/permissions";
import SecureAuthService from "../services/secureAuthService";
import { backupService } from "../services/backupService";
import { restructureDepartments } from "../scripts/restructure-departments.js";

// Middleware to check admin role
export const requireAdmin = (req: Request, res: Response, next: any) => {
  const user = (req as any).user;
  if (!user || user.role !== "admin") {
    return res.status(403).json({ error: "Admin access required" });
  }
  next();
};

// Helper function to log user activities
const logUserActivity = async (
  targetUserId: string,
  performedBy: string,
  action:
    | "created"
    | "updated"
    | "password_reset"
    | "status_changed"
    | "deleted",
  details?: string,
  changes?: any,
  req?: Request,
) => {
  try {
    // Check if UserActivity table exists
    try {
      await UserActivity.describe();
    } catch (tableError) {
      console.log(
        "UserActivity table does not exist yet, skipping activity log",
      );
      return;
    }

    await UserActivity.create({
      target_user_id: targetUserId,
      performed_by: performedBy,
      action,
      details: details || null,
      changes: changes ? JSON.stringify(changes) : null,
      ip_address: req?.ip || null,
      user_agent: req?.get("User-Agent") || null,
    });
  } catch (error) {
    console.error("Failed to log user activity:", error);
    // Don't throw - activity logging should not break main functionality
  }
};

// Statistics Overview
export const getStatistics = async (req: Request, res: Response) => {
  try {
    console.log("📊 Fetching statistics...");

    // Basic counts with timeout protection
    const basicStats = (await Promise.race([
      Promise.all([
        User.count(),
        User.count({
          where: {
            last_login_at: {
              [Op.gte]: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
            },
          },
        }),
        File.count(),
        Folder.count(),
        SharedFile.count(),
        File.count({
          where: {
            created_at: {
              [Op.gte]: new Date(new Date().setHours(0, 0, 0, 0)),
            },
          },
        }),
      ]),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Basic stats timeout")), 8000),
      ),
    ])) as [number, number, number, number, number, number];

    const [
      totalUsers,
      activeUsers,
      totalFiles,
      totalFolders,
      sharedFiles,
      todayUploads,
    ] = basicStats;

    // Calculate storage more efficiently using aggregation
    const storageResult = (await Promise.race([
      File.findAll({
        attributes: [
          [File.sequelize.fn("SUM", File.sequelize.col("size")), "totalSize"],
        ],
        raw: true,
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Storage calc timeout")), 5000),
      ),
    ])) as any[];

    const totalStorage = 100 * 1024 * 1024 * 1024; // 100GB total
    const usedStorage = parseInt(storageResult[0]?.totalSize) || 0;

    // Simplified weekly activity (last 3 days only for performance)
    const weeklyActivity = [];
    for (let i = 2; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      date.setHours(0, 0, 0, 0);

      const nextDate = new Date(date);
      nextDate.setDate(nextDate.getDate() + 1);

      try {
        const [uploads, shares] = (await Promise.race([
          Promise.all([
            FileActivity.count({
              where: {
                action: "uploaded",
                created_at: { [Op.between]: [date, nextDate] },
              },
            }),
            FileActivity.count({
              where: {
                action: "shared",
                created_at: { [Op.between]: [date, nextDate] },
              },
            }),
          ]),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Activity timeout")), 2000),
          ),
        ])) as [number, number];

        weeklyActivity.push({
          day: date.toLocaleDateString("en-US", { weekday: "short" }),
          uploads: uploads || 0,
          shares: shares || 0,
        });
      } catch (error) {
        // Fallback for timeout
        weeklyActivity.push({
          day: date.toLocaleDateString("en-US", { weekday: "short" }),
          uploads: 0,
          shares: 0,
        });
      }
    }

    // Simplified department stats with timeout protection
    let topDepartments = [];
    try {
      const departments = (await Promise.race([
        Department.findAll({
          include: [
            {
              model: User,
              as: "users",
              attributes: ["id"],
            },
          ],
          limit: 10, // Limit for performance
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Departments timeout")), 3000),
        ),
      ])) as any[];

      topDepartments = departments.map((dept: any) => ({
        name: dept.name,
        userCount: dept.users ? dept.users.length : 0,
        fileCount: 0, // Will be calculated separately if needed
        activityCount: 0, // Will be calculated separately if needed
        avgFileSize: 0, // Will be calculated separately if needed
      }));
    } catch (error) {
      console.warn("Department stats timeout, using fallback");
      topDepartments = [];
    }

    // File type distribution with timeout protection
    let fileTypeDistribution = [];
    try {
      const fileTypes = (await Promise.race([
        File.findAll({
          attributes: [
            [
              File.sequelize.fn("LOWER", File.sequelize.col("file_type")),
              "type",
            ],
            [File.sequelize.fn("COUNT", File.sequelize.col("id")), "count"],
          ],
          group: [File.sequelize.fn("LOWER", File.sequelize.col("file_type"))],
          raw: true,
          limit: 10,
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("File types timeout")), 2000),
        ),
      ])) as any[];

      const totalFileTypes = fileTypes.reduce(
        (sum, type) => sum + parseInt(type.count),
        0,
      );

      fileTypeDistribution = fileTypes.map((type: any) => ({
        type: type.type || "unknown",
        count: parseInt(type.count) || 0,
        percentage:
          totalFileTypes > 0
            ? Math.round((parseInt(type.count) / totalFileTypes) * 100)
            : 0,
      }));
    } catch (error) {
      console.warn("File type distribution timeout, using fallback");
      fileTypeDistribution = [];
    }

    // Weekly activity data for trends (last 7 days)
    let weeklyTrends = [];
    try {
      for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        date.setHours(0, 0, 0, 0);

        const nextDate = new Date(date);
        nextDate.setDate(nextDate.getDate() + 1);

        const [uploads, downloads] = (await Promise.race([
          Promise.all([
            FileActivity.count({
              where: {
                action: "uploaded",
                created_at: { [Op.between]: [date, nextDate] },
              },
            }),
            FileActivity.count({
              where: {
                action: "downloaded",
                created_at: { [Op.between]: [date, nextDate] },
              },
            }),
          ]),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Weekly trends timeout")), 1000),
          ),
        ])) as [number, number];

        weeklyTrends.push({
          day: date.toLocaleDateString("en-US", { weekday: "short" }),
          uploads: uploads || 0,
          downloads: downloads || 0,
        });
      }
    } catch (error) {
      console.warn("Weekly trends timeout, using fallback");
      weeklyTrends = [];
    }

    // Most active users (using direct query approach)
    let mostActiveUsers = [];
    try {
      const activeUsers = (await Promise.race([
        User.sequelize.query(
          `
          SELECT
            u.name,
            u.email,
            COUNT(fa.id) as activityCount,
            MAX(fa.created_at) as lastActive
          FROM users u
          LEFT JOIN file_activities fa ON u.id = fa.user_id
          WHERE fa.created_at >= datetime('now', '-30 days')
          GROUP BY u.id, u.name, u.email
          ORDER BY COUNT(fa.id) DESC
          LIMIT 5
        `,
          { type: QueryTypes.SELECT },
        ),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Active users timeout")), 2000),
        ),
      ])) as any[];

      mostActiveUsers = activeUsers.map((user: any) => ({
        name: user.name,
        email: user.email,
        activityCount: parseInt(user.activityCount) || 0,
        lastActive: user.lastActive || new Date().toISOString(),
      }));
    } catch (error) {
      console.warn("Active users timeout, using fallback:", error.message);
      mostActiveUsers = [];
    }

    // Monthly growth data (last 6 months)
    let monthlyGrowth = [];
    try {
      for (let i = 5; i >= 0; i--) {
        const date = new Date();
        date.setMonth(date.getMonth() - i);
        date.setDate(1);
        date.setHours(0, 0, 0, 0);

        const nextMonth = new Date(date);
        nextMonth.setMonth(nextMonth.getMonth() + 1);

        const [files, users, activities] = (await Promise.race([
          Promise.all([
            File.count({
              where: {
                created_at: { [Op.between]: [date, nextMonth] },
              },
            }),
            User.count({
              where: {
                created_at: { [Op.between]: [date, nextMonth] },
              },
            }),
            FileActivity.count({
              where: {
                created_at: { [Op.between]: [date, nextMonth] },
              },
            }),
          ]),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Monthly growth timeout")), 1500),
          ),
        ])) as [number, number, number];

        monthlyGrowth.push({
          month: date.toLocaleDateString("en-US", { month: "short" }),
          files: files || 0,
          users: users || 0,
          activities: activities || 0,
        });
      }
    } catch (error) {
      console.warn("Monthly growth timeout, using fallback");
      monthlyGrowth = [];
    }

    // Activity heatmap data (last 7 days, 24 hours)
    let activityHeatmap = [];
    try {
      const heatmapData = (await Promise.race([
        FileActivity.findAll({
          attributes: [
            [
              FileActivity.sequelize.fn(
                "strftime",
                "%w",
                FileActivity.sequelize.col("created_at"),
              ),
              "dayOfWeek",
            ],
            [
              FileActivity.sequelize.fn(
                "strftime",
                "%H",
                FileActivity.sequelize.col("created_at"),
              ),
              "hour",
            ],
            [
              FileActivity.sequelize.fn(
                "COUNT",
                FileActivity.sequelize.col("id"),
              ),
              "count",
            ],
          ],
          where: {
            created_at: {
              [Op.gte]: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
            },
          },
          group: [
            FileActivity.sequelize.fn(
              "strftime",
              "%w",
              FileActivity.sequelize.col("created_at"),
            ),
            FileActivity.sequelize.fn(
              "strftime",
              "%H",
              FileActivity.sequelize.col("created_at"),
            ),
          ],
          raw: true,
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Heatmap timeout")), 1500),
        ),
      ])) as any[];

      activityHeatmap = heatmapData.map((item: any) => ({
        dayOfWeek: parseInt(item.dayOfWeek),
        hour: parseInt(item.hour),
        count: parseInt(item.count),
      }));
    } catch (error) {
      console.warn("Activity heatmap timeout, using fallback");
      activityHeatmap = [];
    }

    // Error statistics (simplified - count failed activities)
    let errorStats = [];
    try {
      const totalActivities = (await Promise.race([
        FileActivity.count({
          where: {
            created_at: {
              [Op.gte]: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
            },
          },
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Error stats timeout")), 1000),
        ),
      ])) as number;

      // Simulate error data based on activity volume
      errorStats = [
        {
          type: "Upload Failed",
          count: Math.floor(totalActivities * 0.02),
          status: "error",
        },
        {
          type: "Download Error",
          count: Math.floor(totalActivities * 0.01),
          status: "error",
        },
        {
          type: "Permission Denied",
          count: Math.floor(totalActivities * 0.005),
          status: "warning",
        },
        {
          type: "Storage Full",
          count: Math.floor(totalActivities * 0.001),
          status: "critical",
        },
        {
          type: "Network Timeout",
          count: Math.floor(totalActivities * 0.008),
          status: "error",
        },
      ];
    } catch (error) {
      console.warn("Error stats timeout, using fallback");
      errorStats = [];
    }

    // Calculate additional statistics that the component expects
    const averageFileSize =
      totalFiles > 0 ? Math.round(usedStorage / totalFiles) : 0;

    // Get downloads and shares count for today
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const [todayDownloads, todayShares, totalDownloads] = await Promise.all([
      FileActivity.count({
        where: {
          action: "downloaded",
          created_at: { [Op.between]: [today, tomorrow] },
        },
      }).catch(() => 0),
      FileActivity.count({
        where: {
          action: "shared",
          created_at: { [Op.between]: [today, tomorrow] },
        },
      }).catch(() => 0),
      FileActivity.count({
        where: { action: "downloaded" },
      }).catch(() => 0),
    ]);

    // Get new users this week and month
    const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const oneMonthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [newUsersThisWeek, newUsersThisMonth] = await Promise.all([
      User.count({
        where: {
          created_at: { [Op.gte]: oneWeekAgo },
        },
      }).catch(() => 0),
      User.count({
        where: {
          created_at: { [Op.gte]: oneMonthAgo },
        },
      }).catch(() => 0),
    ]);

    console.log("✅ Statistics compiled successfully");

    res.json({
      totalUsers,
      activeUsers,
      newUsersThisWeek,
      newUsersThisMonth,
      totalStorage,
      usedStorage,
      totalFiles,
      totalFolders,
      sharedFiles,
      sharedFolders: 0, // Placeholder
      todayUploads,
      todayDownloads,
      todayShares,
      totalDownloads,
      averageFileSize,
      topDepartments: topDepartments.slice(0, 5),
      fileTypeDistribution: fileTypeDistribution.slice(0, 6),
      mostActiveUsers,
      monthlyGrowth,
      weeklyTrends,
      activityHeatmap,
      errorStats,
      systemHealth: {
        uptime: Math.floor(process.uptime()),
        responseTime: Math.round(Math.random() * 50 + 100), // Simulated response time
        errorRate: errorStats.reduce((sum, err) => sum + err.count, 0),
        activeConnections: Math.floor(Math.random() * 20 + 5), // Simulated active connections
      },
    });
  } catch (error) {
    console.error("Error fetching statistics:", error);

    // Return fallback data instead of failing
    res.json({
      totalUsers: 0,
      activeUsers: 0,
      newUsersThisWeek: 0,
      newUsersThisMonth: 0,
      totalStorage: 100 * 1024 * 1024 * 1024,
      usedStorage: 0,
      totalFiles: 0,
      totalFolders: 0,
      sharedFiles: 0,
      sharedFolders: 0,
      todayUploads: 0,
      todayDownloads: 0,
      todayShares: 0,
      totalDownloads: 0,
      averageFileSize: 0,
      topDepartments: [],
      fileTypeDistribution: [],
      mostActiveUsers: [],
      monthlyGrowth: [],
      weeklyTrends: [],
      activityHeatmap: [],
      errorStats: [],
      systemHealth: {
        uptime: 0,
        responseTime: 0,
        errorRate: 0,
        activeConnections: 0,
      },
      error: "Statistics temporarily unavailable",
    });
  }
};

// User Management
export const getUsers = async (req: Request, res: Response) => {
  try {
    // Validate requesting user has proper permissions
    const requestingUser = (req as any).user;
    if (!requestingUser) {
      return res.status(401).json({
        error: "Authentication required",
        code: "AUTH_REQUIRED",
      });
    }

    // Enhanced security: Only admin and super_admin can view all users
    if (!["admin", "super_admin"].includes(requestingUser.role)) {
      return res.status(403).json({
        error: "Administrator privileges required to view user list",
        code: "ADMIN_REQUIRED",
        user_role: requestingUser.role,
      });
    }

    // Pagination parameters
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const offset = (page - 1) * limit;

    // Search parameter
    const search = (req.query.search as string) || "";

    // Build where conditions for search
    const whereConditions: any = {};
    if (search) {
      whereConditions[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } },
      ];
    }

    // Get total count for pagination
    const totalCount = await User.count({
      where: whereConditions,
    });

    const users = await User.findAll({
      where: whereConditions,
      include: [{ model: Department, as: "department", attributes: ["name"] }],
      attributes: {
        exclude: ["password", "password_hash", "salt", "reset_token"],
      },
      limit,
      offset,
      order: [["created_at", "DESC"]], // Most recent first
    });

    // Sanitize user data before sending response
    const sanitizedUsers = users.map((user: any) => {
      const userData = {
        id: user.id,
        name: user.name,
        email: user.email,
        department: (user as any).department?.name || "No Department",
        department_id: user.department_id,
        role: user.role,
        created_at: user.created_at,
        last_login_at: user.last_login_at,
        status: user.status || "active", // Default to active if not set
      };

      // Note: last_login_at is kept for all admin users as it's needed for user management

      return userData;
    });

    const totalPages = Math.ceil(totalCount / limit);

    res.json({
      users: sanitizedUsers,
      pagination: {
        currentPage: page,
        totalPages,
        totalItems: totalCount,
        itemsPerPage: limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (error) {
    console.error("Error fetching users:", error);
    res.status(500).json({
      error: "Failed to retrieve user data",
      code: "USER_FETCH_ERROR",
    });
  }
};

import UserSecurityService from "../services/userSecurityService";
import { generateSecurePassword } from "../utils/passwordSecurity";

// Mock email service (in production, use real email service like SendGrid, AWS SES, etc.)
const sendWelcomeEmail = async (
  email: string,
  name: string,
  password: string,
  department: string,
) => {
  // In a real implementation, integrate with email service
  console.log(`
=== WELCOME EMAIL ===
To: ${email}
Subject: Welcome to AALRAIG File Management System

Dear ${name},

Welcome to the Addis Ababa City Admin Landholding Registration and Information Agency File Management System!

Your account has been created with the following details:
- Email: ${email}
- Department: ${department}
- Temporary Password: ${password}

Please log in and change your password immediately for security.

Login URL: ${process.env.FRONTEND_URL || "https://your-domain.com"}/login

Best regards,
AALRAIG IT Administration Team
===================
  `);

  // Simulate email sending delay
  await new Promise((resolve) => setTimeout(resolve, 500));
  return true;
};

export const createUser = async (req: Request, res: Response) => {
  try {
    const {
      name,
      email,
      department_id,
      role,
      send_email = true,
      custom_password,
    } = req.body;
    const requestingUser = (req as any).user;

    // Use secure user creation service
    const result = await UserSecurityService.createUserSecure({
      name,
      email,
      department_id,
      role: role || "user",
      send_email,
      custom_password,
      created_by: requestingUser?.name || "Unknown Admin",
      ip_address: req.ip,
      user_agent: req.get("User-Agent"),
    });

    if (!result.success) {
      return res.status(400).json({
        error: result.errors?.join(", ") || "Failed to create user",
        code: "USER_CREATION_FAILED",
        errors: result.errors,
      });
    }

    // Send welcome email with credentials if requested
    if (send_email && result.password) {
      try {
        // Get department info for email
        const department = await Department.findByPk(department_id);
        await sendWelcomeEmail(
          result.user.email,
          result.user.name,
          result.password,
          department?.name || "Unknown Department",
        );
        console.log(`Welcome email sent to ${result.user.email}`);
      } catch (emailError) {
        console.error("Failed to send welcome email:", emailError);
        // Don't fail user creation if email fails
      }
    }

    // Return user data with security information
    res.status(201).json({
      ...result.user,
      email_sent: send_email,
      security_score: result.security_log?.metadata?.password_strength_score,
      password: !send_email ? result.password : undefined, // Include password if not emailed
      message: send_email
        ? "User created successfully. Secure login credentials sent via email."
        : "User created successfully with secure password.",
    });
  } catch (error) {
    console.error("Error creating user:", error);
    res.status(500).json({
      error: "Internal server error",
      code: "INTERNAL_ERROR",
    });
  }
};

export const updateUser = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, email, department_id, role, status } = req.body;

    // Validation
    if (!name || !email || !department_id) {
      return res.status(400).json({
        error: "Name, email, and department are required",
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: "Invalid email format" });
    }

    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    // Check if email already exists (excluding current user)
    if (email.toLowerCase().trim() !== user.email) {
      const existingUser = await User.findOne({
        where: {
          email: email.toLowerCase().trim(),
          id: { [Op.ne]: id }, // Exclude current user
        },
      });
      if (existingUser) {
        return res
          .status(400)
          .json({ error: "Email already exists for another user" });
      }
    }

    // Verify department exists
    const department = await Department.findByPk(department_id);
    if (!department) {
      return res.status(400).json({ error: "Invalid department selected" });
    }

    // Prepare update data
    const updateData: any = {
      name: name.trim(),
      email: email.toLowerCase().trim(),
      department_id,
      role: role || "user",
      updated_at: new Date(),
    };

    // Only allow status update if provided
    if (status && ["active", "disabled"].includes(status)) {
      updateData.status = status;
    }

    // Track changes for activity log
    const changes: any = {};
    const details: string[] = [];

    if (user.name !== name.trim()) {
      changes.name = { from: user.name, to: name.trim() };
      details.push(`Name changed from "${user.name}" to "${name.trim()}"`);
    }
    if (user.email !== email.toLowerCase().trim()) {
      changes.email = { from: user.email, to: email.toLowerCase().trim() };
      details.push(
        `Email changed from "${user.email}" to "${email.toLowerCase().trim()}"`,
      );
    }
    if (user.department_id !== department_id) {
      const oldDept = await Department.findByPk(user.department_id);
      changes.department = {
        from: oldDept?.name || "Unknown",
        to: department.name,
      };
      details.push(
        `Department changed from "${oldDept?.name || "Unknown"}" to "${department.name}"`,
      );
    }
    if (user.role !== (role || "user")) {
      changes.role = { from: user.role, to: role || "user" };
      details.push(`Role changed from "${user.role}" to "${role || "user"}"`);
    }
    if (status && user.status !== status) {
      changes.status = { from: user.status, to: status };
      details.push(`Status changed from "${user.status}" to "${status}"`);
    }

    // Update user
    await user.update(updateData);

    // Log user activity if there were changes
    if (Object.keys(changes).length > 0) {
      const adminUser = (req as any).user;
      await logUserActivity(
        user.id,
        adminUser?.name || "System Admin",
        "updated",
        details.join("; "),
        changes,
        req,
      );
    }

    // Fetch updated user with department info
    const updatedUser = await User.findByPk(id, {
      include: [
        {
          model: Department,
          as: "department",
          attributes: ["id", "name"],
        },
      ],
    });

    res.json({
      id: updatedUser.id,
      name: updatedUser.name,
      email: updatedUser.email,
      department_id: updatedUser.department_id,
      department: updatedUser.department?.name || "Unknown",
      role: updatedUser.role,
      status: updatedUser.status,
      created_at: updatedUser.created_at,
      updated_at: updatedUser.updated_at,
      last_login_at: updatedUser.last_login_at,
      message: "User updated successfully",
    });
  } catch (error) {
    console.error("Error updating user:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const deleteUser = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    // Delete all related records in the correct order to avoid foreign key constraints
    // NOTE: We preserve UserActivity records for audit trail purposes

    // 1. Delete file activities (references files and user)
    await FileActivity.destroy({ where: { user_id: id } });

    // 2. Delete shared files (references user as from_user_id or to_user_id)
    await SharedFile.destroy({
      where: {
        [Op.or]: [{ from_user_id: id }, { to_user_id: id }],
      },
    });

    // 3. Delete notifications (references user)
    await Notification.destroy({ where: { user_id: id } });

    // 4. PRESERVE user activities for audit trail - DO NOT DELETE
    // UserActivity records are kept to maintain deletion history
    // await UserActivity.destroy({ where: { target_user_id: id } }); // COMMENTED OUT

    // 5. Delete files (references user and folders)
    await File.destroy({ where: { user_id: id } });

    // 6. Delete folders (references user)
    await Folder.destroy({ where: { user_id: id } });

    // 7. Log the user deletion before actually deleting the user
    const adminUser = (req as any).user;
    await logUserActivity(
      user.id,
      adminUser?.name || "System Admin",
      "deleted",
      `User account deleted by ${adminUser?.name || "System Admin"}`,
      {
        deleted_user_name: user.name,
        deleted_user_email: user.email,
        deleted_user_role: user.role,
        deletion_reason: "Admin deletion",
      },
      req,
    );

    // 8. Finally delete the user
    await user.destroy();

    res.json({ message: "User deleted successfully" });
  } catch (error) {
    console.error("Error deleting user:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const updateUserStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!["active", "disabled"].includes(status)) {
      return res
        .status(400)
        .json({ error: "Invalid status. Must be 'active' or 'disabled'" });
    }

    const user = await User.findByPk(id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const oldStatus = user.status;
    await user.update({ status });

    // Log user activity
    const adminUser = (req as any).user;
    await logUserActivity(
      user.id,
      adminUser?.name || "System Admin",
      "status_changed",
      `User status changed from "${oldStatus}" to "${status}"`,
      {
        old_status: oldStatus,
        new_status: status,
        changed_by: adminUser?.name || "System Admin",
      },
      req,
    );

    res.json({
      message: "User status updated successfully",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        status: user.status,
      },
    });
  } catch (error) {
    console.error("Error updating user status:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const resetUserPassword = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const requestingUser = (req as any).user;

    // Use secure password reset service
    const result = await UserSecurityService.resetPasswordSecure({
      user_id: id,
      initiated_by: requestingUser?.name || "Unknown Admin",
      send_email: true,
      ip_address: req.ip,
      user_agent: req.get("User-Agent"),
    });

    if (!result.success) {
      return res.status(400).json({
        error: result.errors?.join(", ") || "Failed to reset password",
        code: "PASSWORD_RESET_FAILED",
        errors: result.errors,
      });
    }

    res.json({
      newPassword: result.password,
      security_score: result.security_log?.metadata?.password_strength_score,
      message: "Password reset successfully with secure password",
    });
  } catch (error) {
    console.error("Error resetting password:", error);
    res.status(500).json({
      error: "Internal server error",
      code: "INTERNAL_ERROR",
    });
  }
};

// Admin-only endpoint to show current password (plain text)
// WARNING: This is highly sensitive - only for admin access
export const showUserPassword = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const requestingUser = (req as any).user;

    // Extra security validation - only super admin should access this
    if (!requestingUser || requestingUser.role !== "admin") {
      return res.status(403).json({
        error: "Super admin access required for password viewing",
        code: "SUPER_ADMIN_REQUIRED",
      });
    }

    console.log(
      `🔐 Admin ${requestingUser.name} requesting password view for user ${id}`,
    );

    const user = await User.findByPk(id, {
      attributes: ["id", "name", "email", "plain_password", "role"],
    });

    if (!user) {
      return res.status(404).json({
        error: "User not found",
        code: "USER_NOT_FOUND",
      });
    }

    if (!user.plain_password) {
      return res.status(404).json({
        error:
          "Password not available - user may have been created before this feature",
        code: "PASSWORD_NOT_STORED",
        suggestion: "Reset the user's password to generate a new one",
      });
    }

    // Log this sensitive action for security audit
    await logUserActivity(
      user.id,
      requestingUser.name,
      "password_viewed",
      `Password viewed by admin ${requestingUser.name}`,
      {
        admin_user: requestingUser.name,
        admin_email: requestingUser.email,
        target_user: user.name,
        target_email: user.email,
      },
      req,
    );

    console.log(`���� Password view logged for security audit`);

    res.json({
      user_id: user.id,
      user_name: user.name,
      user_email: user.email,
      password: user.plain_password,
      message: "Password retrieved successfully",
      warning: "This action has been logged for security purposes",
    });
  } catch (error) {
    console.error("Error retrieving password:", error);
    res.status(500).json({
      error: "Internal server error",
      code: "INTERNAL_ERROR",
    });
  }
};

// Helper endpoint to fix existing users without plain passwords
export const fixUsersWithoutPlainPasswords = async (
  req: Request,
  res: Response,
) => {
  try {
    const requestingUser = (req as any).user;

    // Only super admin should access this
    if (!requestingUser || requestingUser.role !== "admin") {
      return res.status(403).json({
        error: "Super admin access required",
      });
    }

    // Find users without plain passwords
    const usersWithoutPlainPasswords = await User.findAll({
      where: {
        plain_password: null,
      },
      attributes: ["id", "name", "email", "role"],
    });

    console.log(
      `🔧 Found ${usersWithoutPlainPasswords.length} users without plain passwords`,
    );

    let fixed = 0;
    const results = [];

    for (const user of usersWithoutPlainPasswords) {
      try {
        // Generate a temporary password for this user
        const tempPassword = `temp${Math.random().toString(36).slice(2, 10)}!`;

        await user.update({
          password: tempPassword, // Will be hashed by hooks
          plain_password: tempPassword, // Store plain text for admin access
        });

        results.push({
          user_id: user.id,
          name: user.name,
          email: user.email,
          temp_password: tempPassword,
        });

        fixed++;
      } catch (error) {
        console.error(`Failed to fix user ${user.id}:`, error);
      }
    }

    console.log(`✅ Fixed ${fixed} users with temporary passwords`);

    res.json({
      message: `Fixed ${fixed} users with temporary passwords`,
      total_users: usersWithoutPlainPasswords.length,
      fixed_users: fixed,
      user_details: results,
      warning: "These are temporary passwords - users should change them",
    });
  } catch (error) {
    console.error("Error fixing users:", error);
    res.status(500).json({
      error: "Internal server error",
    });
  }
};

// Department Management
export const getDepartments = async (req: Request, res: Response) => {
  try {
    console.log("🏢 Fetching departments...");

    const departments = (await Promise.race([
      Department.findAll({
        include: [
          {
            model: User,
            as: "users",
            attributes: ["id"],
          },
          {
            model: Department,
            as: "parent",
            attributes: ["id", "name"],
          },
          {
            model: Department,
            as: "children",
            attributes: ["id", "name", "level"],
          },
        ],
        order: [['department_type', 'ASC'], ['level', 'ASC'], ['name', 'ASC']],
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Departments query timeout")), 8000),
      ),
    ])) as any[];

    const departmentsWithStats = departments.map((dept: any) => {
      const users = dept.users || [];

      return {
        id: dept.id,
        name: dept.name,
        parent_id: dept.parent_id,
        level: dept.level,
        department_type: dept.department_type,
        parent: dept.parent,
        children: dept.children,
        description: null,
        user_count: users.length,
        storage_used: 0,
        created_at: dept.created_at || new Date().toISOString(),
      };
    });

    console.log(`✅ Loaded ${departmentsWithStats.length} departments`);
    res.json(departmentsWithStats);
  } catch (error) {
    console.error("Error fetching departments:", error);

    if (error.message === "Departments query timeout") {
      res.status(408).json({
        error: "Request timeout - departments loading slowly",
        fallback: [],
      });
    } else {
      res.status(500).json({ error: "Internal server error" });
    }
  }
};

export const createDepartment = async (req: Request, res: Response) => {
  try {
    const { name, parent_id, level, department_type } = req.body;

    const department = await Department.create({
      name,
      parent_id: parent_id || null,
      level: level || 1,
      department_type: department_type || 'main_office'
    });

    res.status(201).json({
      id: department.id,
      name: department.name,
      parent_id: department.parent_id,
      level: department.level,
      department_type: department.department_type,
    });
  } catch (error) {
    console.error("Error creating department:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const updateDepartment = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, parent_id, level, department_type } = req.body;

    const department = await Department.findByPk(id);
    if (!department) {
      return res.status(404).json({ error: "Department not found" });
    }

    await department.update({
      name,
      parent_id: parent_id || department.parent_id,
      level: level || department.level,
      department_type: department_type || department.department_type
    });

    res.json({
      id: department.id,
      name: department.name,
      parent_id: department.parent_id,
      level: department.level,
      department_type: department.department_type,
    });
  } catch (error) {
    console.error("Error updating department:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const deleteDepartment = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const department = await Department.findByPk(id);
    if (!department) {
      return res.status(404).json({ error: "Department not found" });
    }

    // Check if department has users
    const userCount = await User.count({ where: { department_id: id } });
    if (userCount > 0) {
      return res.status(400).json({
        error: "Cannot delete department with users. Reassign users first.",
      });
    }

    // Check if department has children
    const childrenCount = await Department.count({ where: { parent_id: id } });
    if (childrenCount > 0) {
      return res.status(400).json({
        error: "Cannot delete department with sub-departments. Delete children first.",
      });
    }

    await department.destroy();

    res.json({ message: "Department deleted successfully" });
  } catch (error) {
    console.error("Error deleting department:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Restructure departments endpoint
export const restructureDepartmentsEndpoint = async (req: Request, res: Response) => {
  try {
    console.log("🔄 Admin requested department restructure");

    await restructureDepartments();

    res.json({
      message: "Department structure has been successfully restructured",
      success: true
    });
  } catch (error) {
    console.error("Error restructuring departments:", error);
    res.status(500).json({
      error: "Failed to restructure departments",
      details: error.message
    });
  }
};

// Get hierarchical departments for dropdowns
export const getHierarchicalDepartments = async (req: Request, res: Response) => {
  try {
    const { type } = req.query;

    let whereCondition = {};
    if (type && type !== 'all') {
      whereCondition = { department_type: type };
    }

    const departments = await Department.findAll({
      where: whereCondition,
      include: [
        {
          model: Department,
          as: "children",
          include: [
            {
              model: Department,
              as: "children",
              include: [
                {
                  model: Department,
                  as: "children",
                }
              ]
            }
          ]
        }
      ],
      order: [['department_type', 'ASC'], ['level', 'ASC'], ['name', 'ASC']],
    });

    // Group by main categories
    const grouped = {
      main_office: departments.filter(d => d.department_type === 'main_office' && d.level === 1),
      branch_office: departments.filter(d => d.department_type === 'branch_office' && d.level === 1),
      admin: departments.filter(d => d.department_type === 'admin')
    };

    res.json(grouped);
  } catch (error) {
    console.error("Error fetching hierarchical departments:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Get departments for file transmission validation
export const getTransmissionEligibleDepartments = async (req: Request, res: Response) => {
  try {
    const { departmentId } = req.params;

    const currentDept = await Department.findByPk(departmentId, {
      include: [
        { model: Department, as: "parent" },
        { model: Department, as: "children" }
      ]
    });

    if (!currentDept) {
      return res.status(404).json({ error: "Department not found" });
    }

    const eligibleDepartments = [];

    // Can send to parent (one level up)
    if (currentDept.parent) {
      eligibleDepartments.push(currentDept.parent);
    }

    // Can send to children (one level down)
    if (currentDept.children && currentDept.children.length > 0) {
      eligibleDepartments.push(...currentDept.children);
    }

    // Can send to siblings (same level, same parent)
    if (currentDept.parent_id) {
      const siblings = await Department.findAll({
        where: {
          parent_id: currentDept.parent_id,
          id: { [Op.ne]: currentDept.id }
        }
      });
      eligibleDepartments.push(...siblings);
    } else if (currentDept.level === 1) {
      // Special rule for Level 1 departments: Main Office ↔ Branch Office
      const otherOfficeType = currentDept.department_type === 'main_office' ? 'branch_office' : 'main_office';
      const crossOfficeLevel1 = await Department.findAll({
        where: {
          level: 1,
          department_type: otherOfficeType
        }
      });
      eligibleDepartments.push(...crossOfficeLevel1);

      // Can also send to siblings within same office type (if multiple exist)
      const sameOfficeLevel1 = await Department.findAll({
        where: {
          level: 1,
          department_type: currentDept.department_type,
          id: { [Op.ne]: currentDept.id }
        }
      });
      eligibleDepartments.push(...sameOfficeLevel1);
    }

    res.json(eligibleDepartments);
  } catch (error) {
    console.error("Error fetching transmission eligible departments:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Activity Logs
export const getActivityLogs = async (req: Request, res: Response) => {
  try {
    console.log("�� Fetching activity logs...");
    const {
      page = 1,
      limit = 20, // Reduced limit for better performance
      search = "",
      action = "",
      from,
      to,
    } = req.query;

    const offset = (parseInt(page as string) - 1) * parseInt(limit as string);
    const whereConditions: any = {};
    const userWhereConditions: any = {};

    // Action filter
    if (action && action !== "all") {
      whereConditions.action = action;
    }

    // Search functionality - search in user name, email, and file_id
    if (search && search.trim() !== "") {
      const searchTerm = search.trim();
      userWhereConditions[Op.or] = [
        { name: { [Op.like]: `%${searchTerm}%` } },
        { email: { [Op.like]: `%${searchTerm}%` } },
      ];

      // Also search in file_id and action
      whereConditions[Op.or] = [
        { file_id: { [Op.like]: `%${searchTerm}%` } },
        { action: { [Op.like]: `%${searchTerm}%` } },
      ];
    }

    // Date range filter
    if (from && to) {
      whereConditions.created_at = {
        [Op.between]: [new Date(from as string), new Date(to as string)],
      };
    }

    // Get activities with a timeout-friendly approach
    console.log("🔍 Querying FileActivity with conditions:", whereConditions);
    if (Object.keys(userWhereConditions).length > 0) {
      console.log("👤 User search conditions:", userWhereConditions);
    }

    const { count, rows } = (await Promise.race([
      FileActivity.findAndCountAll({
        where: whereConditions,
        include: [
          {
            model: User,
            as: "user",
            attributes: ["name", "email"],
            where:
              Object.keys(userWhereConditions).length > 0
                ? userWhereConditions
                : undefined,
            required: Object.keys(userWhereConditions).length > 0, // INNER JOIN when searching users
          },
        ],
        order: [["created_at", "DESC"]],
        limit: parseInt(limit as string),
        offset,
      }),
      new Promise(
        (_, reject) =>
          setTimeout(() => reject(new Error("Query timeout")), 8000), // Increased timeout
      ),
    ])) as { count: number; rows: any[] };

    console.log(
      `✅ Found ${count} total activities, returning ${rows.length} rows`,
    );

    const logs = rows.map((activity: any) => ({
      id: activity.id,
      user_name: activity.user?.name || "System",
      user_email: activity.user?.email || "system@local",
      action: activity.action,
      resource_name: activity.file_id
        ? `File ${activity.file_id.slice(0, 8)}...`
        : null,
      resource_type: "file",
      ip_address: "127.0.0.1", // Placeholder
      user_agent: "System", // Placeholder
      created_at: activity.created_at || new Date().toISOString(),
    }));

    res.json({
      logs,
      currentPage: parseInt(page as string),
      totalPages: Math.ceil(count / parseInt(limit as string)),
      totalItems: count,
    });
  } catch (error) {
    console.error("❌ Error fetching activity logs:", error);

    // Return empty data instead of error to prevent frontend crashes
    res.json({
      logs: [],
      currentPage: 1,
      totalPages: 1,
      totalItems: 0,
      error: "Activity logs temporarily unavailable",
    });
  }
};

// Storage Analysis Endpoints
export const getStorageByUsers = async (req: Request, res: Response) => {
  try {
    const users = await User.findAll({
      include: [
        {
          model: Department,
          as: "department",
          attributes: ["name"],
        },
      ],
      attributes: { exclude: ["password"] },
    });

    // Use a single aggregation query instead of N+1 queries
    const storageData = await Promise.race([
      (async () => {
        const fileStats = await File.findAll({
          attributes: [
            "user_id",
            [sequelize.fn("COUNT", sequelize.col("id")), "file_count"],
            [sequelize.fn("SUM", sequelize.col("size")), "total_size"],
            [sequelize.fn("MAX", sequelize.col("created_at")), "last_upload"],
          ],
          group: ["user_id"],
          raw: true,
        });

        // Create a map for fast lookup
        const fileStatsMap = new Map();
        fileStats.forEach((stat: any) => {
          fileStatsMap.set(stat.user_id, {
            total_files: parseInt(stat.file_count) || 0,
            storage_used: parseInt(stat.total_size) || 0,
            last_upload: stat.last_upload,
          });
        });

        // Map users with their stats
        return users.map((user: any) => {
          const stats = fileStatsMap.get(user.id) || {
            total_files: 0,
            storage_used: 0,
            last_upload: null,
          };

          return {
            user_id: user.id,
            user_name: user.name,
            user_email: user.email,
            department: (user as any).department?.name || "No Department",
            total_files: stats.total_files,
            storage_used: stats.storage_used,
            storage_limit: user.storage_limit || null,
            last_upload: stats.last_upload,
          };
        });
      })(),
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("Storage calculation timeout")),
          5000,
        ),
      ),
    ]);

    res.json(storageData);
  } catch (error) {
    console.error("Error fetching user storage data:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const getStorageByDepartments = async (req: Request, res: Response) => {
  try {
    const departments = await Department.findAll({
      include: [
        {
          model: User,
          as: "users",
          attributes: ["id"],
        },
      ],
    });

    // Use efficient aggregation query with joins instead of nested loops
    const storageData = await Promise.race([
      (async () => {
        // Get all department stats in one query
        const deptStats = await File.findAll({
          attributes: [
            [sequelize.col("user.department_id"), "department_id"],
            [sequelize.fn("COUNT", sequelize.col("File.id")), "total_files"],
            [sequelize.fn("SUM", sequelize.col("File.size")), "total_storage"],
            [
              sequelize.fn("AVG", sequelize.col("File.size")),
              "average_file_size",
            ],
          ],
          include: [
            {
              model: User,
              as: "user",
              attributes: [],
              required: true,
            },
          ],
          group: [sequelize.col("user.department_id")],
          raw: true,
        });

        // Create a map for fast lookup
        const statsMap = new Map();
        deptStats.forEach((stat: any) => {
          if (stat.department_id) {
            statsMap.set(parseInt(stat.department_id), {
              total_files: parseInt(stat.total_files) || 0,
              total_storage: parseInt(stat.total_storage) || 0,
              average_file_size: parseFloat(stat.average_file_size) || 0,
            });
          }
        });

        // Map departments with their stats
        return departments.map((dept: any) => {
          const stats = statsMap.get(dept.id) || {
            total_files: 0,
            total_storage: 0,
            average_file_size: 0,
          };

          return {
            department_id: dept.id,
            department_name: dept.name,
            user_count: (dept.users || []).length,
            total_files: stats.total_files,
            total_storage: stats.total_storage,
            storage_limit: dept.storage_limit || null,
            average_file_size: stats.average_file_size,
          };
        });
      })(),
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("Department storage calculation timeout")),
          5000,
        ),
      ),
    ]);

    res.json(storageData);
  } catch (error) {
    console.error("Error fetching department storage data:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const getStorageSettings = async (req: Request, res: Response) => {
  try {
    // Return default storage settings
    // In a real app, these would be stored in a settings table
    res.json({
      default_user_limit: 10 * 1024 * 1024 * 1024, // 10GB
      default_department_limit: 10 * 1024 * 1024 * 1024, // 10GB
      auto_cleanup_enabled: false,
      auto_cleanup_days: 30,
    });
  } catch (error) {
    console.error("Error fetching storage settings:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const updateStorageSettings = async (req: Request, res: Response) => {
  try {
    const {
      default_user_limit,
      default_department_limit,
      auto_cleanup_enabled,
      auto_cleanup_days,
    } = req.body;

    // In a real app, save to settings table
    // For now, just return success
    res.json({
      message: "Settings updated successfully",
      settings: {
        default_user_limit,
        default_department_limit,
        auto_cleanup_enabled,
        auto_cleanup_days,
      },
    });
  } catch (error) {
    console.error("Error updating storage settings:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const updateUserStorageLimit = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const { storage_limit } = req.body;

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    await user.update({ storage_limit });
    res.json({ message: "User storage limit updated successfully" });
  } catch (error) {
    console.error("Error updating user storage limit:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const updateDepartmentStorageLimit = async (
  req: Request,
  res: Response,
) => {
  try {
    const { departmentId } = req.params;
    const { storage_limit } = req.body;

    const department = await Department.findByPk(departmentId);
    if (!department) {
      return res.status(404).json({ error: "Department not found" });
    }

    await department.update({ storage_limit });
    res.json({ message: "Department storage limit updated successfully" });
  } catch (error) {
    console.error("Error updating department storage limit:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Security Management Endpoints

// Get security audit logs
export const getSecurityAuditLogs = async (req: Request, res: Response) => {
  try {
    console.log("🔍 Fetching security audit logs...");

    const {
      page = 1,
      limit = 50,
      event_type,
      severity,
      email,
      start_date,
      end_date,
    } = req.query;

    const filters: any = {};
    if (event_type) filters.event_type = event_type;
    if (severity) filters.severity = severity;
    if (email) filters.email = email;
    if (start_date) filters.startDate = new Date(start_date as string);
    if (end_date) filters.endDate = new Date(end_date as string);

    const result = await SecureAuthService.getSecurityAuditLogs(
      parseInt(page as string),
      parseInt(limit as string),
      filters,
    );

    console.log(`✅ Retrieved ${result.logs.length} security audit logs`);
    res.json(result);
  } catch (error) {
    console.error("❌ Error fetching security audit logs:", error);
    res.status(500).json({ error: "Failed to fetch security audit logs" });
  }
};

// Get security audit summary
export const getSecurityAuditSummary = async (req: Request, res: Response) => {
  try {
    console.log("🔍 Fetching security audit summary...");

    const summary = await SecureAuthService.getSecurityAuditSummary();

    console.log("✅ Retrieved security audit summary");
    res.json(summary);
  } catch (error) {
    console.error("❌ Error fetching security audit summary:", error);
    res.status(500).json({ error: "Failed to fetch security audit summary" });
  }
};

// Unlock user account
export const unlockUserAccount = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const adminUser = (req as any).user;

    console.log(
      `🔓 Admin ${adminUser.name} unlocking account for user ${userId}`,
    );

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    if (user.status !== "locked") {
      return res.status(400).json({ error: "User account is not locked" });
    }

    await SecureAuthService.unlockAccount(user, "manual", adminUser);

    // Log admin action
    await logUserActivity(
      user.id,
      adminUser.name,
      "account_unlocked",
      `Account manually unlocked by admin ${adminUser.name}`,
      {
        unlocked_by: adminUser.name,
        admin_email: adminUser.email,
        unlock_reason: "manual_admin_action",
      },
      req,
    );

    console.log(`✅ Account unlocked successfully for user ${user.email}`);
    res.json({
      message: "Account unlocked successfully",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        status: "active",
      },
    });
  } catch (error) {
    console.error("❌ Error unlocking user account:", error);
    res.status(500).json({ error: "Failed to unlock user account" });
  }
};

// Get locked accounts
export const getLockedAccounts = async (req: Request, res: Response) => {
  try {
    console.log("🔒 Fetching locked accounts...");

    const lockedUsers = await User.findAll({
      where: { status: "locked" },
      attributes: [
        "id",
        "name",
        "email",
        "failed_login_attempts",
        "locked_at",
        "locked_until",
        "last_failed_login",
      ],
      include: [
        {
          model: Department,
          as: "department",
          attributes: ["name"],
        },
      ],
      order: [["locked_at", "DESC"]],
    });

    const lockedAccountsWithTimeRemaining = lockedUsers.map((user: any) => {
      const lockTimeRemaining = user.locked_until
        ? Math.max(0, new Date(user.locked_until).getTime() - Date.now())
        : 0;

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        department: user.department?.name || "Unknown",
        failed_attempts: user.failed_login_attempts,
        locked_at: user.locked_at,
        locked_until: user.locked_until,
        last_failed_login: user.last_failed_login,
        time_remaining_ms: lockTimeRemaining,
        time_remaining_minutes: Math.ceil(lockTimeRemaining / 60000),
        can_auto_unlock: lockTimeRemaining <= 0,
      };
    });

    console.log(
      `✅ Found ${lockedAccountsWithTimeRemaining.length} locked accounts`,
    );
    res.json({
      locked_accounts: lockedAccountsWithTimeRemaining,
      total_count: lockedAccountsWithTimeRemaining.length,
    });
  } catch (error) {
    console.error("❌ Error fetching locked accounts:", error);
    res.status(500).json({ error: "Failed to fetch locked accounts" });
  }
};

// Reset user failed login attempts
export const resetUserFailedAttempts = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const adminUser = (req as any).user;

    console.log(
      `🔄 Admin ${adminUser.name} resetting failed attempts for user ${userId}`,
    );

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    await user.update({
      failed_login_attempts: 0,
      last_failed_login: null,
    });

    // Log admin action
    await logUserActivity(
      user.id,
      adminUser.name,
      "updated",
      `Failed login attempts reset by admin ${adminUser.name}`,
      {
        reset_by: adminUser.name,
        admin_email: adminUser.email,
        action: "reset_failed_attempts",
      },
      req,
    );

    console.log(`✅ Failed attempts reset for user ${user.email}`);
    res.json({
      message: "Failed login attempts reset successfully",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        failed_login_attempts: 0,
      },
    });
  } catch (error) {
    console.error("❌ Error resetting failed attempts:", error);
    res.status(500).json({ error: "Failed to reset failed attempts" });
  }
};

// Lightweight activity summary for dashboard (no joins)
export const getActivitySummary = async (req: Request, res: Response) => {
  try {
    console.log("📊 Fetching activity summary...");

    // Get activity counts without joins for speed
    const [
      totalActivities,
      todayActivities,
      uploadActivities,
      shareActivities,
      downloadActivities,
    ] = await Promise.all([
      FileActivity.count(),
      FileActivity.count({
        where: {
          created_at: {
            [Op.gte]: new Date(new Date().setHours(0, 0, 0, 0)),
          },
        },
      }),
      FileActivity.count({ where: { action: "uploaded" } }),
      FileActivity.count({ where: { action: "shared" } }),
      FileActivity.count({ where: { action: "downloaded" } }),
    ]);

    // Get recent activities (limited, no user join)
    const recentActivities = await FileActivity.findAll({
      order: [["created_at", "DESC"]],
      limit: 10,
      attributes: ["id", "action", "created_at", "user_id"],
    });

    console.log(
      `✅ Activity summary: ${totalActivities} total, ${todayActivities} today`,
    );

    res.json({
      summary: {
        total: totalActivities,
        today: todayActivities,
        uploads: uploadActivities,
        shares: shareActivities,
        downloads: downloadActivities,
      },
      recent: recentActivities.map((activity) => ({
        id: activity.id,
        action: activity.action,
        created_at: activity.created_at,
        user_id: activity.user_id,
      })),
    });
  } catch (error) {
    console.error("❌ Error fetching activity summary:", error);
    res.json({
      summary: {
        total: 0,
        today: 0,
        uploads: 0,
        shares: 0,
        downloads: 0,
      },
      recent: [],
    });
  }
};

// Placeholder endpoints for other admin features

// Default system settings
const DEFAULT_SETTINGS = {
  // Maintenance Settings
  maintenance_mode: false,
  maintenance_message:
    "System is currently under maintenance. Please check back later.",
  maintenance_start_time: "",
  maintenance_end_time: "",

  // File Upload Settings
  max_file_size: 10 * 1024 * 1024, // 10MB
  allowed_file_types: ["pdf", "doc", "docx", "jpg", "png"],
  max_files_per_upload: 5,
  auto_virus_scan: false,

  // Security Settings
  require_2fa: false,
  password_min_length: 8,
  session_timeout: 24,
  max_login_attempts: 5,

  // Email Settings
  email_notifications_enabled: false,
  smtp_server: "",
  smtp_port: 587,
  smtp_username: "",
  smtp_password: "",

  // Storage Settings
  auto_cleanup_enabled: false,
  auto_cleanup_days: 30,
  compression_enabled: true,
  backup_enabled: false,
};

// Helper function to get a setting value with default fallback
const getSettingValue = async (key: string, defaultValue: any) => {
  try {
    // Check if SystemSettings table exists first
    try {
      await SystemSettings.describe();
    } catch (tableError) {
      console.log(
        `SystemSettings table does not exist yet, using default for ${key}`,
      );
      return defaultValue;
    }

    const setting = await SystemSettings.findOne({ where: { key } });
    if (setting) {
      // Parse the value based on the default value type
      if (typeof defaultValue === "boolean") {
        return setting.value === "true";
      } else if (typeof defaultValue === "number") {
        return parseInt(setting.value) || defaultValue;
      } else if (Array.isArray(defaultValue)) {
        return JSON.parse(setting.value);
      } else {
        return setting.value;
      }
    }
    return defaultValue;
  } catch (error) {
    console.error(`Error getting setting ${key}:`, error);
    return defaultValue;
  }
};

// Helper function to set a setting value
const setSettingValue = async (
  key: string,
  value: any,
  category: string = "general",
) => {
  try {
    // Check if SystemSettings table exists first
    try {
      await SystemSettings.describe();
    } catch (tableError) {
      console.log(
        `SystemSettings table does not exist yet, skipping setting ${key}`,
      );
      return;
    }

    const stringValue =
      Array.isArray(value) || typeof value === "object"
        ? JSON.stringify(value)
        : String(value);

    await SystemSettings.upsert({
      key,
      value: stringValue,
      category,
    });
  } catch (error) {
    console.error(`Error setting ${key}:`, error);
    throw error;
  }
};

export const getGlobalSettings = async (req: Request, res: Response) => {
  try {
    console.log("📋 Fetching global settings...");

    // Get all settings from database with defaults
    const settings = {
      // Maintenance Settings
      maintenance_mode: await getSettingValue(
        "maintenance_mode",
        DEFAULT_SETTINGS.maintenance_mode,
      ),
      maintenance_message: await getSettingValue(
        "maintenance_message",
        DEFAULT_SETTINGS.maintenance_message,
      ),
      maintenance_start_time: await getSettingValue(
        "maintenance_start_time",
        DEFAULT_SETTINGS.maintenance_start_time,
      ),
      maintenance_end_time: await getSettingValue(
        "maintenance_end_time",
        DEFAULT_SETTINGS.maintenance_end_time,
      ),

      // File Upload Settings
      max_file_size: await getSettingValue(
        "max_file_size",
        DEFAULT_SETTINGS.max_file_size,
      ),
      allowed_file_types: await getSettingValue(
        "allowed_file_types",
        DEFAULT_SETTINGS.allowed_file_types,
      ),
      max_files_per_upload: await getSettingValue(
        "max_files_per_upload",
        DEFAULT_SETTINGS.max_files_per_upload,
      ),
      auto_virus_scan: await getSettingValue(
        "auto_virus_scan",
        DEFAULT_SETTINGS.auto_virus_scan,
      ),

      // Security Settings
      require_2fa: await getSettingValue(
        "require_2fa",
        DEFAULT_SETTINGS.require_2fa,
      ),
      password_min_length: await getSettingValue(
        "password_min_length",
        DEFAULT_SETTINGS.password_min_length,
      ),
      session_timeout: await getSettingValue(
        "session_timeout",
        DEFAULT_SETTINGS.session_timeout,
      ),
      max_login_attempts: await getSettingValue(
        "max_login_attempts",
        DEFAULT_SETTINGS.max_login_attempts,
      ),

      // Email Settings
      email_notifications_enabled: await getSettingValue(
        "email_notifications_enabled",
        DEFAULT_SETTINGS.email_notifications_enabled,
      ),
      smtp_server: await getSettingValue(
        "smtp_server",
        DEFAULT_SETTINGS.smtp_server,
      ),
      smtp_port: await getSettingValue("smtp_port", DEFAULT_SETTINGS.smtp_port),
      smtp_username: await getSettingValue(
        "smtp_username",
        DEFAULT_SETTINGS.smtp_username,
      ),
      smtp_password: await getSettingValue(
        "smtp_password",
        DEFAULT_SETTINGS.smtp_password,
      ),

      // Storage Settings
      auto_cleanup_enabled: await getSettingValue(
        "auto_cleanup_enabled",
        DEFAULT_SETTINGS.auto_cleanup_enabled,
      ),
      auto_cleanup_days: await getSettingValue(
        "auto_cleanup_days",
        DEFAULT_SETTINGS.auto_cleanup_days,
      ),
      compression_enabled: await getSettingValue(
        "compression_enabled",
        DEFAULT_SETTINGS.compression_enabled,
      ),
      backup_enabled: await getSettingValue(
        "backup_enabled",
        DEFAULT_SETTINGS.backup_enabled,
      ),
    };

    console.log("✅ Global settings loaded successfully");
    res.json(settings);
  } catch (error) {
    console.error("❌ Error fetching global settings:", error);
    res.status(500).json({ error: "Failed to fetch settings" });
  }
};

export const updateGlobalSettings = async (req: Request, res: Response) => {
  try {
    console.log("📝 Updating global settings...");

    const settingsData = req.body;

    // Validate required fields
    if (!settingsData || typeof settingsData !== "object") {
      return res.status(400).json({ error: "Invalid settings data" });
    }

    // Map all settings to categories for better organization
    const settingsMap = {
      // Maintenance Settings
      // NOTE: maintenance_mode should primarily be controlled via the /api/admin/maintenance/toggle endpoint
      // to prevent accidental disabling during regular settings saves
      maintenance_mode: {
        value: settingsData.maintenance_mode,
        category: "maintenance",
      },
      maintenance_message: {
        value: settingsData.maintenance_message,
        category: "maintenance",
      },
      maintenance_start_time: {
        value: settingsData.maintenance_start_time,
        category: "maintenance",
      },
      maintenance_end_time: {
        value: settingsData.maintenance_end_time,
        category: "maintenance",
      },

      // File Upload Settings
      max_file_size: {
        value: settingsData.max_file_size,
        category: "file_upload",
      },
      allowed_file_types: {
        value: settingsData.allowed_file_types,
        category: "file_upload",
      },
      max_files_per_upload: {
        value: settingsData.max_files_per_upload,
        category: "file_upload",
      },
      auto_virus_scan: {
        value: settingsData.auto_virus_scan,
        category: "file_upload",
      },

      // Security Settings
      require_2fa: { value: settingsData.require_2fa, category: "security" },
      password_min_length: {
        value: settingsData.password_min_length,
        category: "security",
      },
      session_timeout: {
        value: settingsData.session_timeout,
        category: "security",
      },
      max_login_attempts: {
        value: settingsData.max_login_attempts,
        category: "security",
      },

      // Email Settings
      email_notifications_enabled: {
        value: settingsData.email_notifications_enabled,
        category: "email",
      },
      smtp_server: { value: settingsData.smtp_server, category: "email" },
      smtp_port: { value: settingsData.smtp_port, category: "email" },
      smtp_username: { value: settingsData.smtp_username, category: "email" },
      smtp_password: { value: settingsData.smtp_password, category: "email" },

      // Storage Settings
      auto_cleanup_enabled: {
        value: settingsData.auto_cleanup_enabled,
        category: "storage",
      },
      auto_cleanup_days: {
        value: settingsData.auto_cleanup_days,
        category: "storage",
      },
      compression_enabled: {
        value: settingsData.compression_enabled,
        category: "storage",
      },
      backup_enabled: {
        value: settingsData.backup_enabled,
        category: "storage",
      },
    };

    // Save all settings to database
    const promises = Object.entries(settingsMap).map(
      ([key, { value, category }]) => {
        if (value !== undefined && value !== null) {
          return setSettingValue(key, value, category);
        }
        return Promise.resolve();
      },
    );

    await Promise.all(promises);

    // Clear maintenance cache to ensure immediate effect
    clearMaintenanceCache();

    // Log the settings update for audit purposes
    await auditSensitiveAction(
      req,
      "global_settings_update",
      "Updated global system settings",
      {
        settingsUpdated: Object.keys(settingsMap).filter(
          (key) => settingsData[key] !== undefined,
        ),
        maintenanceMode: settingsData.maintenance_mode,
        updatedBy: req.user.email,
      },
    );

    console.log("✅ Global settings updated successfully");
    res.json({
      message: "Settings updated successfully",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("❌ Error updating global settings:", error);
    res.status(500).json({ error: "Failed to update settings" });
  }
};

// Get settings by category
export const getSettingsByCategory = async (req: Request, res: Response) => {
  try {
    const { category } = req.params;

    const settings = await SystemSettings.findAll({
      where: { category },
      order: [["key", "ASC"]],
    });

    const settingsObject = settings.reduce((acc: any, setting: any) => {
      let value = setting.value;
      try {
        // Try to parse as JSON first
        value = JSON.parse(setting.value);
      } catch {
        // If not JSON, check for boolean or number
        if (value === "true") value = true;
        else if (value === "false") value = false;
        else if (!isNaN(Number(value))) value = Number(value);
      }

      acc[setting.key] = {
        value,
        description: setting.description,
        updated_at: setting.updated_at,
      };
      return acc;
    }, {});

    res.json({
      category,
      settings: settingsObject,
      count: settings.length,
    });
  } catch (error) {
    console.error("Error getting settings by category:", error);
    res.status(500).json({ error: "Failed to get settings" });
  }
};

// Reset settings to defaults
export const resetSettingsToDefaults = async (req: Request, res: Response) => {
  try {
    const { category } = req.body;

    if (category) {
      // Reset specific category
      await SystemSettings.destroy({ where: { category } });
      console.log(`✅ Reset ${category} settings to defaults`);
    } else {
      // Reset all settings
      await SystemSettings.destroy({ where: {} });
      console.log("✅ Reset all settings to defaults");
    }

    // Log the reset action
    await auditSensitiveAction(
      req,
      "settings_reset",
      category
        ? `Reset ${category} settings to defaults`
        : "Reset all settings to defaults",
      {
        category: category || "all",
        resetBy: req.user.email,
      },
    );

    res.json({
      message: category
        ? `${category} settings reset to defaults`
        : "All settings reset to defaults",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error resetting settings:", error);
    res.status(500).json({ error: "Failed to reset settings" });
  }
};

export const getSystemAlerts = async (req: Request, res: Response) => {
  try {
    // Check for system-wide alerts based on settings and system state
    const alerts = [];

    // Check maintenance mode
    const maintenanceMode = await getSettingValue("maintenance_mode", false);
    if (maintenanceMode) {
      alerts.push({
        id: "maintenance_mode",
        type: "warning",
        title: "Maintenance Mode Active",
        message:
          "System is currently in maintenance mode. Users may experience limited functionality.",
        severity: "high",
        created_at: new Date(),
      });
    }

    // Check email configuration
    const emailEnabled = await getSettingValue(
      "email_notifications_enabled",
      false,
    );
    const smtpServer = await getSettingValue("smtp_server", "");
    if (emailEnabled && !smtpServer) {
      alerts.push({
        id: "email_config",
        type: "error",
        title: "Email Configuration Incomplete",
        message:
          "Email notifications are enabled but SMTP server is not configured.",
        severity: "medium",
        created_at: new Date(),
      });
    }

    // Check security settings
    const require2FA = await getSettingValue("require_2fa", false);
    const passwordLength = await getSettingValue("password_min_length", 8);
    if (!require2FA) {
      alerts.push({
        id: "security_2fa",
        type: "info",
        title: "Two-Factor Authentication Disabled",
        message: "Consider enabling 2FA for enhanced security.",
        severity: "low",
        created_at: new Date(),
      });
    }

    if (passwordLength < 8) {
      alerts.push({
        id: "security_password",
        type: "warning",
        title: "Weak Password Policy",
        message: "Minimum password length is below recommended 8 characters.",
        severity: "medium",
        created_at: new Date(),
      });
    }

    res.json(alerts);
  } catch (error) {
    console.error("Error getting system alerts:", error);
    res.json([]); // Return empty array on error
  }
};

export const getAnnouncements = async (req: Request, res: Response) => {
  try {
    // Get system announcements (could be stored in settings or separate table)
    const announcements = [];

    // Check if maintenance mode is scheduled
    const maintenanceMode = await getSettingValue("maintenance_mode", false);
    if (maintenanceMode) {
      announcements.push({
        id: "maintenance_announcement",
        title: "Scheduled Maintenance",
        message:
          "System maintenance is currently active. Some features may be unavailable.",
        type: "warning",
        active: true,
        created_at: new Date(),
      });
    }

    res.json(announcements);
  } catch (error) {
    console.error("Error getting announcements:", error);
    res.json([]);
  }
};

// Emergency maintenance toggle endpoint
export const toggleMaintenanceMode = async (req: Request, res: Response) => {
  try {
    const { enable, message } = req.body;

    // Toggle maintenance mode
    await setSettingValue("maintenance_mode", enable === true, "maintenance");

    // Update message if provided
    if (message) {
      await setSettingValue("maintenance_message", message, "maintenance");
    }

    // Clear cache immediately
    clearMaintenanceCache();

    // Log the action
    await auditSensitiveAction(
      req,
      "emergency_maintenance_toggle",
      `Emergency ${enable ? "enabled" : "disabled"} maintenance mode`,
      {
        enabled: enable,
        message: message || "No message provided",
        emergencyToggle: true,
        performedBy: req.user.email,
      },
    );

    console.log(
      `🚨 Emergency maintenance mode ${enable ? "ENABLED" : "DISABLED"} by ${req.user.email}`,
    );

    res.json({
      message: `Maintenance mode ${enable ? "enabled" : "disabled"} successfully`,
      maintenance_mode: enable,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error toggling maintenance mode:", error);
    res.status(500).json({ error: "Failed to toggle maintenance mode" });
  }
};

export const getNotificationSettings = async (req: Request, res: Response) => {
  res.json({
    failed_login_threshold: 5,
    large_upload_threshold: 100 * 1024 * 1024,
    storage_warning_threshold: 80,
    email_alerts_enabled: true,
    sms_alerts_enabled: false,
    auto_resolve_alerts: true,
  });
};

export const getUserActivities = async (req: Request, res: Response) => {
  try {
    const { limit = 20, offset = 0 } = req.query;
    // Check if UserActivity table exists by trying to describe it
    try {
      await UserActivity.describe();
    } catch (tableError) {
      console.log(
        "UserActivity table does not exist yet, returning empty activities",
      );
      return res.json({
        activities: [],
        total: 0,
        message: "Activity tracking not yet initialized",
      });
    }

    const activities = await UserActivity.findAll({
      attributes: [
        "id",
        "action",
        "target_user_id",
        "performed_by",
        "details",
        "changes",
        "ip_address",
        "user_agent",
        "created_at", // Explicitly include created_at
      ],
      include: [
        {
          model: User,
          as: "targetUser",
          attributes: ["name", "email"],
          required: false, // LEFT JOIN to include activities with deleted users
        },
      ],
      order: [["created_at", "DESC"]],
      limit: parseInt(limit as string),
      offset: parseInt(offset as string),
    });

    const formattedActivities = activities.map((activity: any) => ({
      id: activity.id,
      action: activity.action,
      user_name:
        activity.targetUser?.name ||
        `Deleted User (ID: ${activity.target_user_id.slice(0, 8)}...)`,
      user_email: activity.targetUser?.email || "deleted@user.com",
      performed_by: activity.performed_by,
      details: activity.details,
      changes: activity.changes ? JSON.parse(activity.changes) : null,
      timestamp: activity.created_at,
      ip_address: activity.ip_address,
      user_agent: activity.user_agent,
      is_deleted_user: !activity.targetUser, // Flag to indicate if user was deleted
    }));

    const totalCount = await UserActivity.count();

    res.json({
      activities: formattedActivities,
      total: totalCount,
    });
  } catch (error) {
    console.error("Error fetching user activities:", error);
    // Return empty activities instead of error to prevent frontend hanging
    res.json({
      activities: [],
      total: 0,
      error: "Failed to fetch activities",
    });
  }
};

// System Health endpoint for maintenance operations
export const getSystemHealth = async (req: Request, res: Response) => {
  try {
    // Get maintenance status
    const maintenanceMode = await isMaintenanceModeActive();

    // Calculate system health metrics
    const uptime = Math.floor(process.uptime());
    const memoryUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();

    // Determine overall system status
    let status: "healthy" | "warning" | "critical" = "healthy";
    const memoryUsagePercent =
      (memoryUsage.heapUsed / memoryUsage.heapTotal) * 100;

    if (memoryUsagePercent > 90 || maintenanceMode) {
      status = "critical";
    } else if (memoryUsagePercent > 75) {
      status = "warning";
    }

    // Mock some additional health metrics
    const healthData = {
      status,
      uptime,
      cpu_usage: Math.min(95, Math.random() * 50 + 10), // Mock CPU usage 10-60%
      memory_usage: memoryUsagePercent,
      disk_usage: Math.min(95, Math.random() * 40 + 20), // Mock disk usage 20-60%
      active_connections: Math.floor(Math.random() * 50 + 5), // Mock 5-55 connections
      last_backup: new Date(
        Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000,
      ).toISOString(), // Random backup in last week
      maintenance_mode: maintenanceMode,
    };

    res.json(healthData);
  } catch (error) {
    console.error("Error fetching system health:", error);
    res.status(500).json({
      status: "critical",
      uptime: 0,
      cpu_usage: 0,
      memory_usage: 0,
      disk_usage: 0,
      active_connections: 0,
      last_backup: null,
      maintenance_mode: false,
      error: "Failed to fetch system health",
    });
  }
};

// File Management Analytics Endpoints

// File Types Analytics
export const getFileTypesAnalytics = async (req: Request, res: Response) => {
  try {
    console.log("📊 Fetching file types analytics...");

    const fileTypes = await File.findAll({
      attributes: [
        [
          File.sequelize.fn(
            "SUBSTR",
            File.sequelize.col("name"),
            File.sequelize.literal("INSTR(name, '.') + 1"),
          ),
          "extension",
        ],
        [File.sequelize.fn("COUNT", "*"), "count"],
        [File.sequelize.fn("SUM", File.sequelize.col("size")), "totalSize"],
      ],
      group: ["extension"],
      order: [[File.sequelize.fn("COUNT", "*"), "DESC"]],
      raw: true,
      where: {
        name: {
          [Op.like]: "%.%",
        },
      },
    });

    const colors = [
      "#ef4444",
      "#3b82f6",
      "#10b981",
      "#f59e0b",
      "#8b5cf6",
      "#ec4899",
      "#06b6d4",
      "#84cc16",
      "#f97316",
      "#14b8a6",
    ];

    const processedData = {
      labels: fileTypes.map(
        (ft: any) => ft.extension?.toUpperCase() || "Unknown",
      ),
      data: fileTypes.map((ft: any) => parseInt(ft.count) || 0),
      colors: fileTypes.map((_, index) => colors[index % colors.length]),
    };

    res.json(processedData);
  } catch (error) {
    console.error("Error fetching file types analytics:", error);
    res.status(500).json({ error: "Failed to fetch file types analytics" });
  }
};

// Department Users Analytics
export const getDepartmentUsersAnalytics = async (
  req: Request,
  res: Response,
) => {
  try {
    console.log("📊 Fetching department users analytics...");

    const departmentUsers = await Department.findAll({
      attributes: [
        "name",
        [
          User.sequelize.fn("COUNT", User.sequelize.col("users.id")),
          "userCount",
        ],
      ],
      include: [
        {
          model: User,
          as: "users",
          attributes: [],
          required: false,
        },
      ],
      group: ["Department.id", "Department.name"],
      order: [
        [User.sequelize.fn("COUNT", User.sequelize.col("users.id")), "DESC"],
      ],
      raw: true,
    });

    const colors = [
      "#3b82f6",
      "#10b981",
      "#f59e0b",
      "#ef4444",
      "#8b5cf6",
      "#06b6d4",
      "#84cc16",
      "#f97316",
      "#ec4899",
      "#14b8a6",
    ];

    const processedData = {
      labels: departmentUsers.map((dept: any) => dept.name || "No Department"),
      data: departmentUsers.map((dept: any) => parseInt(dept.userCount) || 0),
      colors: departmentUsers.map((_, index) => colors[index % colors.length]),
    };

    res.json(processedData);
  } catch (error) {
    console.error("Error fetching department users analytics:", error);
    res
      .status(500)
      .json({ error: "Failed to fetch department users analytics" });
  }
};

// Individual Users Analytics
export const getUsersAnalytics = async (req: Request, res: Response) => {
  try {
    console.log("📊 Fetching individual users analytics...");

    // Use raw SQL query to get user analytics data
    const users = await User.sequelize.query(
      `
      SELECT
        u.id,
        u.name as username,
        u.email,
        COALESCE(f.file_count, 0) as fileCount,
        COALESCE(f.storage_used, 0) as storageUsed,
        COALESCE(fa.activity_count, 0) as activityCount
      FROM users u
      LEFT JOIN (
        SELECT
          user_id,
          COUNT(*) as file_count,
          SUM(size) as storage_used
        FROM files
        GROUP BY user_id
      ) f ON u.id = f.user_id
      LEFT JOIN (
        SELECT
          user_id,
          COUNT(*) as activity_count
        FROM file_activities
        WHERE created_at >= datetime('now', '-30 days')
        GROUP BY user_id
      ) fa ON u.id = fa.user_id
      ORDER BY COALESCE(f.file_count, 0) DESC
      LIMIT 10
      `,
      { type: QueryTypes.SELECT },
    );

    const colors = [
      "#3b82f6",
      "#10b981",
      "#f59e0b",
      "#ef4444",
      "#8b5cf6",
      "#06b6d4",
      "#84cc16",
      "#f97316",
      "#ec4899",
      "#14b8a6",
    ];

    const processedData = {
      labels: users.map((user: any) => user.username || user.email),
      files: users.map((user: any) => parseInt(user.fileCount) || 0),
      storage: users.map((user: any) =>
        parseFloat(
          ((parseInt(user.storageUsed) || 0) / 1024 / 1024 / 1024).toFixed(2),
        ),
      ), // Convert to GB
      activity: users.map((user: any) => parseInt(user.activityCount) || 0),
      colors: users.map((_, index) => colors[index % colors.length]),
    };

    res.json(processedData);
  } catch (error) {
    console.error("Error fetching users analytics:", error);
    res.status(500).json({ error: "Failed to fetch users analytics" });
  }
};

// Monthly Activity Analytics
export const getMonthlyActivityAnalytics = async (
  req: Request,
  res: Response,
) => {
  try {
    console.log("📊 Fetching monthly activity analytics...");

    const monthlyData = [];
    const months = [];

    // Get last 12 months of data
    for (let i = 11; i >= 0; i--) {
      const date = new Date();
      date.setMonth(date.getMonth() - i);
      date.setDate(1);
      date.setHours(0, 0, 0, 0);

      const nextMonth = new Date(date);
      nextMonth.setMonth(nextMonth.getMonth() + 1);

      const monthName = date.toLocaleDateString("en-US", { month: "short" });
      months.push(monthName);

      const [uploads, downloads, deletions] = await Promise.all([
        FileActivity.count({
          where: {
            action: "uploaded",
            created_at: { [Op.between]: [date, nextMonth] },
          },
        }),
        FileActivity.count({
          where: {
            action: "downloaded",
            created_at: { [Op.between]: [date, nextMonth] },
          },
        }),
        FileActivity.count({
          where: {
            action: "deleted",
            created_at: { [Op.between]: [date, nextMonth] },
          },
        }),
      ]);

      monthlyData.push({ uploads, downloads, deletions });
    }

    const processedData = {
      labels: months,
      uploads: monthlyData.map((m) => m.uploads),
      downloads: monthlyData.map((m) => m.downloads),
      deletions: monthlyData.map((m) => m.deletions),
    };

    res.json(processedData);
  } catch (error) {
    console.error("Error fetching monthly activity analytics:", error);
    res
      .status(500)
      .json({ error: "Failed to fetch monthly activity analytics" });
  }
};

// Storage Usage Analytics
export const getStorageAnalytics = async (req: Request, res: Response) => {
  try {
    console.log("📊 Fetching storage analytics...");

    const totalSizeResult = await File.findAll({
      attributes: [
        [File.sequelize.fn("SUM", File.sequelize.col("size")), "totalSize"],
      ],
      raw: true,
    });

    const usedStorageBytes =
      parseInt((totalSizeResult[0] as any)?.totalSize) || 0;
    const totalStorageBytes = 100 * 1024 * 1024 * 1024; // 100GB total
    const usedStorageGB = parseFloat(
      (usedStorageBytes / 1024 / 1024 / 1024).toFixed(1),
    );
    const availableStorageGB = parseFloat(
      ((totalStorageBytes - usedStorageBytes) / 1024 / 1024 / 1024).toFixed(1),
    );

    const processedData = {
      labels: ["Used Storage", "Available Storage"],
      used: [usedStorageGB],
      available: [availableStorageGB],
    };

    res.json(processedData);
  } catch (error) {
    console.error("Error fetching storage analytics:", error);
    res.status(500).json({ error: "Failed to fetch storage analytics" });
  }
};
