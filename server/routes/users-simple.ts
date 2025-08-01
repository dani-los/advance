import { Request, Response } from "express";
import { Op } from "sequelize";
import { User, File, Folder, SharedFile, FileActivity, Department } from "../db/connection";
import { getCurrentUser } from "../auth";

export const handleSearchUsers = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { q } = req.query;
    const searchTerm = (q as string)?.toLowerCase().trim();

    if (!searchTerm || searchTerm.length < 1) {
      return res.status(400).json({ error: "Please enter a search term" });
    }

    const users = await User.findAll({
      where: {
        id: {
          [Op.ne]: user.id, // Exclude current user
        },
        [Op.or]: [
          {
            name: {
              [Op.like]: `%${searchTerm}%`,
            },
          },
          {
            email: {
              [Op.like]: `%${searchTerm}%`,
            },
          },
        ],
      },
      include: [{ association: "department" }],
      limit: 10,
    });

    const userResults = users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      department: (u as any).department?.name || "Unknown",
      role: u.role,
    }));

    res.json({ users: userResults });
  } catch (error) {
    console.error("Search users error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleGetDashboardStats = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const totalFiles = await File.count({ where: { user_id: user.id } });
    const totalFolders = await Folder.count({ where: { user_id: user.id } });

    const files = await File.findAll({ where: { user_id: user.id } });
    const totalStorage = files.reduce((acc, file) => acc + file.size, 0);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const recentFiles = await File.count({
      where: {
        user_id: user.id,
        created_at: { [Op.gte]: sevenDaysAgo },
      },
    });

    const sharedByMeCount = await SharedFile.count({
      where: { from_user_id: user.id },
    });
    const sharedWithMeCount = await SharedFile.count({
      where: { to_user_id: user.id },
    });

    const recentActivities = await FileActivity.findAll({
      where: { user_id: user.id },
      include: [{ association: "file" }],
      order: [["created_at", "DESC"]],
      limit: 10,
    });

    const stats = {
      totalFiles,
      totalFolders,
      totalStorage,
      recentFiles,
      sharedByMeCount,
      sharedWithMeCount,
      recentActivities: recentActivities.map((activity) => ({
        id: activity.id,
        action: activity.action,
        fileName: (activity as any).file?.name || "Unknown",
        created_at: activity.created_at,
      })),
      storageLimit: 10 * 1024 * 1024 * 1024, // 10GB
    };

    res.json({ stats });
  } catch (error) {
    console.error("Get dashboard stats error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleGetRecentFiles = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { limit = 10 } = req.query;

    const files = await File.findAll({
      where: { user_id: user.id },
      include: [{ association: "folder" }],
      order: [["created_at", "DESC"]],
      limit: parseInt(limit as string),
    });

    const filesWithDetails = await Promise.all(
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
          sharedCount,
          folderName: (file as any).folder?.name || null,
        };
      }),
    );

    res.json({ files: filesWithDetails });
  } catch (error) {
    console.error("Get recent files error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleGetEligibleUsersForSharing = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    // Get current user's department
    const currentDept = await Department.findByPk(user.department_id, {
      include: [
        { model: Department, as: "parent" },
        { model: Department, as: "children" }
      ]
    });

    if (!currentDept) {
      return res.status(404).json({ error: "Your department not found" });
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

    // Get users from all eligible departments
    const allUsers = [];

    for (const dept of eligibleDepartments) {
      const users = await User.findAll({
        where: {
          department_id: dept.id,
          id: { [Op.ne]: user.id }, // Exclude current user
          role: { [Op.ne]: 'admin' }, // Exclude admin users from sharing
          status: 'active' // Only active users
        }
      });

      // Add department info to each user
      const usersWithDeptInfo = users.map(u => ({
        id: u.id,
        name: u.name,
        email: u.email,
        department: dept.name,
        department_id: dept.id,
        departmentLevel: dept.level,
        relationship: getDepartmentRelationship(dept, currentDept)
      }));

      allUsers.push(...usersWithDeptInfo);
    }

    res.json({
      currentDepartment: {
        id: currentDept.id,
        name: currentDept.name,
        level: currentDept.level,
        department_type: currentDept.department_type
      },
      eligibleUsers: allUsers
    });

  } catch (error) {
    console.error("Error getting eligible users for sharing:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

function getDepartmentRelationship(dept: any, currentDept: any) {
  if (dept.level > currentDept.level) {
    return "Child Department";
  } else if (dept.level < currentDept.level) {
    return "Parent Department";
  } else if (dept.level === 1 && currentDept.level === 1 &&
             dept.department_type !== currentDept.department_type) {
    return "Cross-Office";
  } else {
    return "Sibling Department";
  }
}
