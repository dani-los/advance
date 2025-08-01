import { Request, Response } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { User, Department } from "../db/connection";
import { jwtUtils, getCurrentUser } from "../auth";
import {
  isMaintenanceModeActive,
  getMaintenanceMessage,
} from "../middleware/maintenance";
import SecureAuthService from "../services/secureAuthService";

// Validation schemas
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  recaptcha_token: z.string().min(1),
});

const registerSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6),
  department_id: z.string().transform((val) => parseInt(val, 10)),
});

const resetPasswordRequestSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z.object({
  email: z.string().email(),
  code: z.string().min(6).max(6),
  newPassword: z.string().min(6),
});

export const handleLogin = async (req: Request, res: Response) => {
  try {
    const { email, password, recaptcha_token } = loginSchema.parse(req.body);
    console.log("Login attempt for email:", email);
    console.log("NODE_ENV:", process.env.NODE_ENV);

    // Check maintenance mode first
    if (await isMaintenanceModeActive()) {
      return res.status(503).json({
        error: "System is under maintenance",
        message: await getMaintenanceMessage(),
        maintenance: true,
      });
    }

    // Temporarily disable reCAPTCHA verification for debugging
    console.log("⚠️ reCAPTCHA verification temporarily disabled for debugging");

    // Use secure authentication service
    const authResult = await SecureAuthService.authenticateUser(
      {
        email,
        password,
        ip_address: req.ip,
        user_agent: req.get("User-Agent"),
      },
      req,
    );

    if (!authResult.success) {
      return res.status(401).json({
        error: authResult.message,
        accountLocked: authResult.accountLocked,
        attemptsRemaining: authResult.attemptsRemaining,
        lockoutDuration: authResult.lockoutDuration,
      });
    }

    // Generate JWT token for successful login
    const token = jwtUtils.sign({
      userId: authResult.user!.id,
      email: authResult.user!.email,
      role: authResult.user!.role,
    });

    res.json({
      message: "Login successful",
      token,
      user: authResult.user,
    });
  } catch (error: any) {
    console.error("Login error:", error);
    res.status(500).json({
      error: "Internal server error",
      message: "Authentication system temporarily unavailable",
    });
  }
};

export const handleRegister = async (req: Request, res: Response) => {
  try {
    const { name, email, password, department_id } = registerSchema.parse(
      req.body,
    );

    // Check maintenance mode - block all registrations during maintenance
    const isMaintenanceActive = await isMaintenanceModeActive();
    if (isMaintenanceActive) {
      const maintenanceMessage = await getMaintenanceMessage();
      return res.status(503).json({
        error: "Registration unavailable during maintenance",
        message: maintenanceMessage,
        maintenance: true,
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) {
      return res.status(400).json({ error: "Email already registered" });
    }

    // Check if department exists
    const department = await Department.findByPk(department_id);
    if (!department) {
      return res.status(400).json({ error: "Invalid department" });
    }

    // Create user (password will be hashed automatically)
    const newUser = await User.create({
      name,
      email,
      password,
      department_id,
      role: "user", // Default role
      force_password_change: true, // Force password change on first login
    });

    // Generate token
    const token = jwtUtils.sign({
      userId: newUser.id,
      email: newUser.email,
      role: newUser.role,
    });

    // Return user data (without password)
    const userData = {
      id: newUser.id,
      name: newUser.name,
      email: newUser.email,
      role: newUser.role,
      department: department.name,
    };

    res.status(201).json({
      token,
      user: userData,
      message: "Registration successful",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: "Invalid input data" });
    }
    console.error("Registration error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleMe = async (req: Request, res: Response) => {
  try {
    const user = getCurrentUser(req);
    if (!user) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const userData = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: (user as any).department?.name || "Unknown",
      department_id: user.department_id,
      bio: user.bio,
      created_at: user.created_at,
      last_login_at: user.last_login_at,
      force_password_change: user.force_password_change,
    };

    res.json({ user: userData });
  } catch (error) {
    console.error("Get user error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleLogout = async (req: Request, res: Response) => {
  // In a real app with proper JWT, you might want to blacklist the token
  // For this demo, we'll just return success as the client will remove the token
  res.json({ message: "Logout successful" });
};

// Simple in-memory store for reset codes (in production, use Redis or database)
const resetCodes = new Map<string, { code: string; expires: Date }>();

export const handlePasswordResetRequest = async (
  req: Request,
  res: Response,
) => {
  try {
    const { email } = resetPasswordRequestSchema.parse(req.body);

    // Check if user exists
    const user = await User.findOne({ where: { email } });
    if (!user) {
      // Don't reveal if email exists or not for security
      return res.json({
        message: "If the email exists, a reset code has been sent.",
      });
    }

    // Generate 6-digit reset code
    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    // Store reset code
    resetCodes.set(email, { code: resetCode, expires });

    // In production, send email with reset code
    console.log(`Reset code for ${email}: ${resetCode}`);

    res.json({ message: "If the email exists, a reset code has been sent." });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: "Invalid input data" });
    }
    console.error("Password reset request error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handlePasswordReset = async (req: Request, res: Response) => {
  try {
    const { email, code, newPassword } = resetPasswordSchema.parse(req.body);

    // Check reset code
    const resetData = resetCodes.get(email);
    if (!resetData) {
      return res.status(400).json({ error: "Invalid or expired reset code" });
    }

    if (resetData.code !== code) {
      return res.status(400).json({ error: "Invalid reset code" });
    }

    if (new Date() > resetData.expires) {
      resetCodes.delete(email);
      return res.status(400).json({ error: "Reset code has expired" });
    }

    // Find user and update password
    const user = await User.findOne({ where: { email } });
    if (!user) {
      return res.status(400).json({ error: "User not found" });
    }

    // Update password (will be hashed by Sequelize hooks)
    await user.update({ password: newPassword });

    // Remove reset code
    resetCodes.delete(email);

    res.json({ message: "Password reset successfully" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: "Invalid input data" });
    }
    console.error("Password reset error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const handleGetDepartments = async (req: Request, res: Response) => {
  try {
    // Return only main_office and branch_office departments (not admin)
    const departments = await Department.findAll({
      where: {
        department_type: ['main_office', 'branch_office']
      },
      include: [
        {
          model: Department,
          as: "parent",
          attributes: ["id", "name"],
        },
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
        },
      ],
      order: [['department_type', 'ASC'], ['level', 'ASC'], ['name', 'ASC']],
    });

    // Group by main categories
    const grouped = {
      main_office: departments.filter(d => d.department_type === 'main_office' && d.level === 1),
      branch_office: departments.filter(d => d.department_type === 'branch_office' && d.level === 1),
    };

    res.json({ departments: grouped });
  } catch (error) {
    console.error("Get departments error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Admin endpoint to fix existing user passwords (DISABLED IN PRODUCTION)
export const handleFixUserPasswords = async (req: Request, res: Response) => {
  try {
    // Disable this endpoint in production for security
    if (process.env.NODE_ENV === "production") {
      return res.status(404).json({ error: "Endpoint not available" });
    }

    const { adminKey, email } = req.body;

    // Admin key check using environment variable
    const expectedAdminKey = process.env.ADMIN_FIX_KEY;
    if (!expectedAdminKey || adminKey !== expectedAdminKey) {
      return res.status(403).json({ error: "Access denied" });
    }

    let users;
    if (email) {
      // Fix specific user
      const user = await User.findOne({ where: { email } });
      users = user ? [user] : [];
    } else {
      // Fix all users
      users = await User.findAll();
    }

    const results = [];

    for (const user of users) {
      try {
        // Check if password looks like it's already hashed (starts with $2a, $2b, etc.)
        const isAlreadyHashed = user.password && user.password.startsWith("$2");

        if (!isAlreadyHashed) {
          // Password is not hashed, hash it
          const salt = await bcrypt.genSalt(10);
          const hashedPassword = await bcrypt.hash(
            user.password || "password123",
            salt,
          );
          await user.update({ password: hashedPassword });

          results.push({
            email: user.email,
            status: "hashed_existing_password",
            wasHashed: false,
          });

          console.log(`Hashed password for user: ${user.email}`);
        } else {
          results.push({
            email: user.email,
            status: "already_hashed",
            wasHashed: true,
          });
        }
      } catch (error) {
        results.push({
          email: user.email,
          status: "error",
          error: error.message,
        });
      }
    }

    res.json({
      message: "Password fix process completed",
      results,
    });
  } catch (error) {
    console.error("Fix passwords error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};
