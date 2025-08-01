import express from "express";
import cors from "cors";
import { handleDemo } from "./routes/demo";
import { authenticateToken } from "./auth";
import { initializeDatabase } from "./db/init";
import { upload, handleUploadError } from "./middleware/upload";
import {
  checkMaintenanceMode,
  checkMaintenanceModeForAuth,
} from "./middleware/maintenance";

// Auth routes
import {
  handleLogin,
  handleRegister,
  handleMe,
  handleLogout,
  handleGetDepartments,
  handleFixUserPasswords,
  handlePasswordResetRequest,
  handlePasswordReset,
} from "./routes/auth";

// File routes
import {
  handleGetFiles,
  handleGetFile,
  handleCreateFile,
  handleFileUpload,
  handleUpdateFile,
  handleDownloadFile,
  handleViewFile,
  handleShareFile,
  handleGetSharedFiles,
  handleMoveFile,
  handleCopyFile,
  handleBatchFileOperation,
  handlePublicFileView,
  handleGenerateFileToken,
} from "./routes/files-simple";

// Folder routes
import {
  handleGetFolders,
  handleGetFolder,
  handleGetFolderPath,
  handleCreateFolder,
  handleUpdateFolder,
  handleGetFolderTree,
} from "./routes/folders-simple";

// User routes
import {
  handleSearchUsers,
  handleGetDashboardStats,
  handleGetRecentFiles,
  handleGetEligibleUsersForSharing,
} from "./routes/users-simple";
import {
  handleSendVerificationCode,
  handleVerifyCode,
  handleGetVerificationStatus,
} from "./routes/emailVerification";

// Search routes
import { handleRecursiveSearch } from "./routes/search";

// Notification routes
import {
  handleGetNotifications,
  handleMarkNotificationsRead,
  handleMarkAllNotificationsRead,
  handleClearAllNotifications,
} from "./routes/notifications";

// Demo notification routes
import {
  handleCreateDemoNotifications,
  handleCreateUrgentNotification,
  handleTestRealTimeNotification,
} from "./routes/demo-notifications";

// Profile routes
import {
  handleUpdateProfile,
  handleChangePassword,
  handleGetSettings,
  handleUpdateSettings,
  handleDeleteAccount,
  handleExportUserData,
} from "./routes/profile";

// Admin routes
import {
  requireAdmin,
  getStatistics,
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  updateUserStatus,
  resetUserPassword,
  showUserPassword,
  fixUsersWithoutPlainPasswords,
  getDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  getActivityLogs,
  getActivitySummary,
  getStorageByUsers,
  getStorageByDepartments,
  getStorageSettings,
  updateStorageSettings,
  updateUserStorageLimit,
  updateDepartmentStorageLimit,
  getGlobalSettings,
  updateGlobalSettings,
  getSettingsByCategory,
  resetSettingsToDefaults,
  toggleMaintenanceMode,
  getSystemAlerts,
  getAnnouncements,
  getNotificationSettings,
  getUserActivities,
  getSystemHealth,
  getFileTypesAnalytics,
  getDepartmentUsersAnalytics,
  getUsersAnalytics,
  getMonthlyActivityAnalytics,
  getStorageAnalytics,
  getSecurityAuditLogs,
  getSecurityAuditSummary,
  unlockUserAccount,
  getLockedAccounts,
  resetUserFailedAttempts,
  restructureDepartmentsEndpoint,
  getHierarchicalDepartments,
  getTransmissionEligibleDepartments,
} from "./routes/admin";

// Backup routes
import {
  getBackupJobs,
  createBackupJob,
  runBackupJob,
  getBackupJob,
  deleteBackupJob,
  getBackupHistory,
  getBackupStats,
  cleanupOldBackups,
  getSystemHealthWithBackups,
  setAutomaticBackups,
  getBackupSchedulerStatus,
} from "./routes/backup";

// Secure backup routes
import {
  getCloudBackupConfig,
  updateCloudBackupConfig,
  testCloudConnection,
  getEmailConfig,
  updateEmailConfig,
  testEmailConfig,
  getBackupLogs,
  getBackupMetrics,
  exportBackupLogs,
  clearOldLogs,
  downloadEncryptedBackup,
  listEncryptedBackups,
  deleteEncryptedBackup,
  getSecurityAudit,
  runSecurityScan,
} from "./routes/secureBackup";

// Secure backup authentication middleware
import { secureBackupMiddleware } from "./middleware/backupAuth";

// Initialize backup scheduler
import { backupScheduler } from "./services/backupScheduler";
import { backupService } from "./services/backupService";

// Password security routes
import {
  generatePasswordOptionsEndpoint,
  validatePasswordEndpoint,
  getPasswordPolicy,
  getUserSecurityStatus,
  getPasswordOptionsForUser,
  bulkSecurityCheck,
} from "./routes/passwordSecurity";

// Permission middleware
import {
  initializePermissions,
  requirePermission,
  preventUnauthorizedDeletion,
  enforceOwnDataAccess,
  auditSensitiveAction,
  validateDataIntegrity,
  rateLimitSensitiveOperations,
  requireSecureAdminAccess,
  sanitizeUserDataResponse,
} from "./middleware/permissions";

// Setup routes
import {
  createAdminUser,
  createTestUsers,
  promoteUserToAdmin,
  debugUsers,
  createTestData,
} from "./routes/setup";

// Fix users route
import { recreateTestUsers, fixAllUsersPasswords } from "./routes/fix-users";

// Admin health middleware
import { ensureAdminExists } from "./middleware/admin-health";

export function createServer() {
  const app = express();

  // Initialize database (async, don't block server start)
  initializeDatabase()
    .then(async () => {
      // Initialize backup scheduler after database is ready
      console.log("🗂️ Setting up backup scheduler integration...");
      backupService.setSchedulerCallback((jobId: string, schedule: string) => {
        backupScheduler.scheduleJob(jobId, schedule);
      });

      // Check database settings for automatic backups
      await backupScheduler.checkDatabaseSettingsAndStart();

      console.log("✅ Backup scheduler integration complete");
    })
    .catch((error) => {
      console.error("Failed to initialize database:", error);
    });

  // Middleware
  app.use(cors());
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true, limit: "10mb" }));

  // Maintenance mode check (before other routes but after parsing)
  app.use(checkMaintenanceMode);

  // Serve uploaded files
  app.use("/uploads", express.static("uploads"));

  // Health check
  app.get("/api/ping", (_req, res) => {
    res.json({ message: "FileVault API is running!" });
  });

  // Setup routes (public - for development/testing)
  app.post("/api/setup/admin", createAdminUser);
  app.post("/api/setup/test-users", createTestUsers);
  app.post("/api/setup/test-data", createTestData);
  app.post("/api/setup/promote-admin", promoteUserToAdmin);
  app.post("/api/setup/ensure-users", async (req, res) => {
    try {
      const { ensureTestUsers } = await import("./db/init");
      await ensureTestUsers();
      res.json({ message: "Test users ensured successfully" });
    } catch (error) {
      console.error("Error ensuring test users:", error);
      res.status(500).json({ error: "Failed to ensure test users" });
    }
  });
  app.post("/api/setup/recreate-users", recreateTestUsers);
  app.post("/api/setup/fix-all-users", fixAllUsersPasswords);
  app.get("/api/setup/debug", debugUsers);

  // Public health check endpoint
  app.get("/api/health", async (req, res) => {
    try {
      const { User } = await import("./db/connection");
      const adminExists = await User.findOne({
        where: { email: "admin@example.com" },
      });
      const aliceExists = await User.findOne({
        where: { email: "alice@example.com" },
      });

      res.json({
        status: "healthy",
        database: "connected",
        testUsers: {
          admin: !!adminExists,
          alice: !!aliceExists,
        },
        credentials: {
          admin: "admin@example.com / admin123",
          user: "alice@example.com / alice123",
        },
      });
    } catch (error) {
      res.status(500).json({
        status: "unhealthy",
        error: "Database connection failed",
      });
    }
  });

  // Public routes (no authentication required)
  app.post("/api/auth/login", handleLogin);
  app.post("/api/auth/register", handleRegister);
  app.get("/api/auth/departments", handleGetDepartments);
  app.post("/api/auth/reset-password-request", handlePasswordResetRequest);
  app.post("/api/auth/reset-password", handlePasswordReset);

  // Admin route to fix user passwords (remove in production)
  app.post("/api/admin/fix-passwords", handleFixUserPasswords);

  // Demo route (keep for compatibility)
  app.get("/api/demo", handleDemo);

  // Auth routes (protected) - these need to be defined before the general middleware
  app.get(
    "/api/auth/me",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleMe,
  );
  app.post(
    "/api/auth/logout",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleLogout,
  );

  // User routes (protected)
  app.get(
    "/api/users/search",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleSearchUsers,
  );
  app.get(
    "/api/users/eligible-for-sharing",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetEligibleUsersForSharing,
  );
  app.get(
    "/api/dashboard/stats",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetDashboardStats,
  );
  app.get(
    "/api/files/recent",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetRecentFiles,
  );

  // Search routes (protected)
  app.get(
    "/api/search/recursive",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleRecursiveSearch,
  );

  // Notification routes (protected)
  app.get(
    "/api/notifications",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetNotifications,
  );
  app.post(
    "/api/notifications/mark-read",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleMarkNotificationsRead,
  );
  app.post(
    "/api/notifications/mark-all-read",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleMarkAllNotificationsRead,
  );
  app.delete(
    "/api/notifications/clear-all",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleClearAllNotifications,
  );

  // Demo notification routes (for testing)
  app.post(
    "/api/notifications/demo",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleCreateDemoNotifications,
  );
  app.post(
    "/api/notifications/urgent",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleCreateUrgentNotification,
  );
  app.post(
    "/api/notifications/test-realtime",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleTestRealTimeNotification,
  );

  // Profile routes (protected)
  app.put(
    "/api/profile/update",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleUpdateProfile,
  );
  app.put(
    "/api/profile/change-password",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleChangePassword,
  );
  app.get(
    "/api/settings",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetSettings,
  );
  app.put(
    "/api/settings/:type",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleUpdateSettings,
  );
  app.delete(
    "/api/profile/delete",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleDeleteAccount,
  );
  app.get(
    "/api/profile/export",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleExportUserData,
  );

  // Folder routes (protected)
  app.get(
    "/api/folders",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetFolders,
  );
  app.get(
    "/api/folders/tree",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetFolderTree,
  );
  app.get(
    "/api/folders/:id",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetFolder,
  );
  app.get(
    "/api/folders/:id/path",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetFolderPath,
  );
  app.post(
    "/api/folders",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleCreateFolder,
  );
  app.put(
    "/api/folders/:id",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleUpdateFolder,
  );

  // File routes (protected)
  app.get(
    "/api/files",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetFiles,
  );
  app.get(
    "/api/files/shared",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetSharedFiles,
  );
  app.get(
    "/api/files/:id",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGetFile,
  );
  app.post(
    "/api/files",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleCreateFile,
  );
  app.post(
    "/api/files/upload",
    authenticateToken,
    checkMaintenanceModeForAuth,
    upload.array("files", 10),
    handleFileUpload,
  );

  // Add upload error handler immediately after the upload route
  app.use("/api/files/upload", handleUploadError);
  app.put(
    "/api/files/:id",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleUpdateFile,
  );

  app.get(
    "/api/files/:id/download",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleDownloadFile,
  );
  // OPTIONS handler for CORS preflight
  app.options("/api/files/:id/view", (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization",
    );
    res.setHeader("Access-Control-Max-Age", "86400");
    res.status(200).end();
  });

  app.get(
    "/api/files/:id/view",
    // Conditional auth - check token in header or query
    (req, res, next) => {
      if (req.query.token) {
        // For iframe embedding, token in query
        next();
      } else {
        // Regular auth for direct access
        authenticateToken(req, res, next);
      }
    },
    checkMaintenanceModeForAuth,
    handleViewFile,
  );
  // Generate file token for preview
  app.post(
    "/api/files/:id/token",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleGenerateFileToken,
  );
  // Public file view for office viewers
  app.get("/api/files/:id/public", handlePublicFileView);
  app.post(
    "/api/files/:id/share",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleShareFile,
  );
  app.put(
    "/api/files/:id/move",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleMoveFile,
  );
  app.post(
    "/api/files/:id/copy",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleCopyFile,
  );
  app.post(
    "/api/files/batch-operation",
    authenticateToken,
    checkMaintenanceModeForAuth,
    handleBatchFileOperation,
  );

  // Middleware will be applied directly to individual routes

  // Email verification routes (admin only)
  app.post(
    "/api/admin/email-verification/send-code",
    authenticateToken,
    handleSendVerificationCode,
  );
  app.post(
    "/api/admin/email-verification/verify-code",
    authenticateToken,
    handleVerifyCode,
  );
  app.get(
    "/api/admin/email-verification/status",
    authenticateToken,
    handleGetVerificationStatus,
  );

  // Admin routes (protected + permission-based access)
  app.get(
    "/api/admin/statistics",
    authenticateToken,
    initializePermissions,
    ensureAdminExists,
    requireAdmin,
    getStatistics,
  );
  app.get(
    "/api/admin/users",
    authenticateToken,
    initializePermissions,
    ensureAdminExists,
    requireAdmin,
    getUsers,
  );
  app.post(
    "/api/admin/users",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    createUser,
  );
  app.put(
    "/api/admin/users/:id",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    updateUser,
  );
  app.delete(
    "/api/admin/users/:id",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    deleteUser,
  );
  app.patch(
    "/api/admin/users/:id/status",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    updateUserStatus,
  );
  app.post(
    "/api/admin/users/:id/reset-password",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    resetUserPassword,
  );

  // Admin-only endpoint to show current password
  app.get(
    "/api/admin/users/:id/show-password",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    auditSensitiveAction("password_view"),
    showUserPassword,
  );

  // Helper endpoint to fix existing users without plain passwords
  app.post(
    "/api/admin/fix-users-plain-passwords",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    fixUsersWithoutPlainPasswords,
  );

  app.get(
    "/api/admin/departments",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getDepartments,
  );
  app.post(
    "/api/admin/departments",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    createDepartment,
  );
  app.put(
    "/api/admin/departments/:id",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    updateDepartment,
  );
  app.delete(
    "/api/admin/departments/:id",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    deleteDepartment,
  );
  app.post(
    "/api/admin/departments/restructure",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    restructureDepartmentsEndpoint,
  );
  app.get(
    "/api/admin/departments/hierarchical",
    authenticateToken,
    initializePermissions,
    getHierarchicalDepartments,
  );
  app.get(
    "/api/admin/departments/:departmentId/transmission-eligible",
    authenticateToken,
    initializePermissions,
    getTransmissionEligibleDepartments,
  );

  app.get(
    "/api/admin/activity-logs",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getActivityLogs,
  );
  app.get(
    "/api/admin/activity-summary",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getActivitySummary,
  );
  app.get(
    "/api/admin/storage/users",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getStorageByUsers,
  );
  app.get(
    "/api/admin/storage/departments",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getStorageByDepartments,
  );
  app.get(
    "/api/admin/storage/settings",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getStorageSettings,
  );
  app.put(
    "/api/admin/storage/settings",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    updateStorageSettings,
  );
  app.patch(
    "/api/admin/users/:userId/storage-limit",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    updateUserStorageLimit,
  );
  app.patch(
    "/api/admin/departments/:departmentId/storage-limit",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    updateDepartmentStorageLimit,
  );

  app.get(
    "/api/admin/settings",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getGlobalSettings,
  );
  app.put(
    "/api/admin/settings",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    updateGlobalSettings,
  );

  app.get(
    "/api/admin/settings/:category",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getSettingsByCategory,
  );

  app.post(
    "/api/admin/settings/reset",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    resetSettingsToDefaults,
  );

  app.post(
    "/api/admin/maintenance/toggle",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    toggleMaintenanceMode,
  );

  app.get(
    "/api/admin/system/health",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getSystemHealthWithBackups,
  );

  // Backup management routes
  app.get(
    "/api/admin/system/backups",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getBackupJobs,
  );

  app.post(
    "/api/admin/system/backups",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    createBackupJob,
  );

  app.get(
    "/api/admin/system/backups/:jobId",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getBackupJob,
  );

  app.post(
    "/api/admin/system/backups/:jobId/run",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    runBackupJob,
  );

  app.delete(
    "/api/admin/system/backups/:jobId",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    deleteBackupJob,
  );

  app.get(
    "/api/admin/system/backup-history",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getBackupHistory,
  );

  app.get(
    "/api/admin/system/backup-stats",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getBackupStats,
  );

  app.post(
    "/api/admin/system/backup-cleanup",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    cleanupOldBackups,
  );

  app.post(
    "/api/admin/system/automatic-backups",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    setAutomaticBackups,
  );

  app.get(
    "/api/admin/system/backup-scheduler-status",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getBackupSchedulerStatus,
  );

  // Secure backup endpoints
  app.get(
    "/api/admin/cloud-backup-config",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getCloudBackupConfig,
  );

  app.put(
    "/api/admin/cloud-backup-config",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    updateCloudBackupConfig,
  );

  app.post(
    "/api/admin/test-cloud-connection",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    testCloudConnection,
  );

  app.get(
    "/api/admin/email-config",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getEmailConfig,
  );

  app.put(
    "/api/admin/email-config",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    updateEmailConfig,
  );

  app.post(
    "/api/admin/test-email",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    testEmailConfig,
  );

  app.get(
    "/api/admin/backup-logs",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getBackupLogs,
  );

  app.get(
    "/api/admin/backup-metrics",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getBackupMetrics,
  );

  app.get(
    "/api/admin/backup-logs/export",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    exportBackupLogs,
  );

  app.post(
    "/api/admin/backup-logs/clear",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    clearOldLogs,
  );

  app.get(
    "/api/admin/encrypted-backups",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    listEncryptedBackups,
  );

  app.get(
    "/api/admin/encrypted-backups/:backupId/download",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    downloadEncryptedBackup,
  );

  app.delete(
    "/api/admin/encrypted-backups/:backupId",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    deleteEncryptedBackup,
  );

  app.get(
    "/api/admin/security-audit",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getSecurityAudit,
  );

  app.post(
    "/api/admin/security-scan",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    runSecurityScan,
  );

  app.get(
    "/api/admin/alerts",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getSystemAlerts,
  );
  app.get(
    "/api/admin/announcements",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getAnnouncements,
  );
  app.get(
    "/api/admin/notification-settings",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getNotificationSettings,
  );
  app.get(
    "/api/admin/user-activities",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getUserActivities,
  );

  // Security Management Routes
  app.get(
    "/api/admin/security/audit-logs",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getSecurityAuditLogs,
  );

  // Routes for SecurityAuditLogs frontend component
  app.get(
    "/api/admin/security-audit-logs",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getSecurityAuditLogs,
  );
  app.get(
    "/api/admin/security-audit-summary",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getSecurityAuditSummary,
  );

  app.get(
    "/api/admin/security/locked-accounts",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getLockedAccounts,
  );
  app.post(
    "/api/admin/security/unlock-account/:userId",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    unlockUserAccount,
  );
  app.post(
    "/api/admin/security/reset-attempts/:userId",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    resetUserFailedAttempts,
  );

  // Password Security API endpoints
  app.get(
    "/api/security/password-policy",
    authenticateToken,
    checkMaintenanceModeForAuth,
    getPasswordPolicy,
  );
  app.post(
    "/api/security/validate-password",
    authenticateToken,
    checkMaintenanceModeForAuth,
    validatePasswordEndpoint,
  );
  app.get(
    "/api/security/generate-passwords",
    authenticateToken,
    checkMaintenanceModeForAuth,
    generatePasswordOptionsEndpoint,
  );
  app.get(
    "/api/security/user/:userId/status",
    authenticateToken,
    checkMaintenanceModeForAuth,
    getUserSecurityStatus,
  );
  app.get(
    "/api/admin/security/password-options",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getPasswordOptionsForUser,
  );
  app.post(
    "/api/admin/security/bulk-check",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    bulkSecurityCheck,
  );

  // Analytics endpoints
  app.get(
    "/api/admin/analytics/file-types",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getFileTypesAnalytics,
  );
  app.get(
    "/api/admin/analytics/department-users",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getDepartmentUsersAnalytics,
  );
  app.get(
    "/api/admin/analytics/users",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getUsersAnalytics,
  );
  app.get(
    "/api/admin/analytics/monthly-activity",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getMonthlyActivityAnalytics,
  );
  app.get(
    "/api/admin/analytics/storage",
    authenticateToken,
    initializePermissions,
    requireAdmin,
    getStorageAnalytics,
  );

  // Upload error handler
  app.use(handleUploadError);

  return app;
}
