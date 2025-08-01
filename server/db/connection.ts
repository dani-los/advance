import { Sequelize, DataTypes, Model, Optional } from "sequelize";
import bcrypt from "bcryptjs";

// Database connection
const sequelize = new Sequelize({
  dialect: "sqlite",
  storage: "./file_manager.db",
  logging: false, // Disabled for performance
});

// User attributes interface
interface UserAttributes {
  id: string;
  name: string;
  email: string;
  password: string;
  plain_password?: string | null; // Admin-only access, never exposed to public APIs
  department_id: number;
  role: "admin" | "user";
  status?: "active" | "disabled" | "locked";
  bio?: string | null;
  last_login_at?: Date | null;
  force_password_change?: boolean;
  // Security fields
  failed_login_attempts?: number;
  last_failed_login?: Date | null;
  locked_at?: Date | null;
  locked_until?: Date | null;
  unlock_token?: string | null;
  // Notification settings
  email_notifications?: boolean;
  share_notifications?: boolean;
  upload_notifications?: boolean;
  activity_digest?: boolean;
  security_alerts?: boolean;
  // Privacy settings
  profile_visible?: boolean;
  activity_visible?: boolean;
  allow_file_sharing?: boolean;
  show_online_status?: boolean;
  // Storage settings
  auto_delete_old_files?: boolean;
  auto_delete_days?: number;
  max_file_size?: number;
  compression_enabled?: boolean;
  storage_limit?: number | null;
  created_at?: Date;
  updated_at?: Date;
}

interface UserCreationAttributes
  extends Optional<UserAttributes, "id" | "created_at" | "updated_at"> {}

// Department attributes interface
interface DepartmentAttributes {
  id: number;
  name: string;
  parent_id?: number | null;
  level: number;
  department_type: 'main_office' | 'branch_office' | 'admin';
  storage_limit?: number | null;
  created_at?: Date;
  updated_at?: Date;
}

interface DepartmentCreationAttributes
  extends Optional<DepartmentAttributes, "id" | "created_at" | "updated_at"> {}

// Folder attributes interface
interface FolderAttributes {
  id: string;
  name: string;
  parent_id?: string | null;
  user_id: string;
  path: string;
  full_path: string;
  created_at?: Date;
  updated_at?: Date;
}

interface FolderCreationAttributes
  extends Optional<FolderAttributes, "id" | "created_at" | "updated_at"> {}

// File attributes interface
interface FileAttributes {
  id: string;
  folder_id?: string | null;
  user_id: string;
  name: string;
  type: string;
  size: number;
  path: string;
  created_at?: Date;
  updated_at?: Date;
}

interface FileCreationAttributes
  extends Optional<FileAttributes, "id" | "created_at" | "updated_at"> {}

// SharedFile attributes interface
interface SharedFileAttributes {
  id: string;
  file_id: string;
  from_user_id: string;
  to_user_id: string;
  shared_at?: Date;
}

interface SharedFileCreationAttributes
  extends Optional<SharedFileAttributes, "id"> {}

// FileActivity attributes interface
interface FileActivityAttributes {
  id: string;
  file_id: string;
  user_id: string;
  action: "uploaded" | "shared" | "renamed" | "deleted" | "downloaded";
  created_at?: Date;
}

interface FileActivityCreationAttributes
  extends Optional<FileActivityAttributes, "id" | "created_at"> {}

// Notification attributes interface
interface NotificationAttributes {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: "share" | "upload" | "download" | "error" | "info";
  is_read: boolean;
  related_file_id?: string | null;
  related_user_id?: string | null;
  created_at?: Date;
  updated_at?: Date;
}

interface NotificationCreationAttributes
  extends Optional<
    NotificationAttributes,
    "id" | "is_read" | "created_at" | "updated_at"
  > {}

// UserActivity attributes interface
interface UserActivityAttributes {
  id: string;
  target_user_id: string;
  performed_by: string;
  action:
    | "created"
    | "updated"
    | "password_reset"
    | "status_changed"
    | "deleted";
  details?: string | null;
  changes?: string | null; // JSON string of changes made
  ip_address?: string | null;
  user_agent?: string | null;
  created_at?: Date;
}

interface UserActivityCreationAttributes
  extends Optional<UserActivityAttributes, "id" | "created_at"> {}

// SystemSettings attributes interface
interface SystemSettingsAttributes {
  id: number;
  key: string;
  value: string;
  category: string;
  description?: string | null;
  created_at?: Date;
  updated_at?: Date;
}

interface SystemSettingsCreationAttributes
  extends Optional<
    SystemSettingsAttributes,
    "id" | "created_at" | "updated_at"
  > {}

// SecurityAudit attributes interface
interface SecurityAuditAttributes {
  id: string;
  user_id?: string | null;
  email: string;
  event_type:
    | "failed_login"
    | "successful_login"
    | "account_locked"
    | "account_unlocked"
    | "suspicious_activity";
  ip_address?: string | null;
  user_agent?: string | null;
  details?: string | null;
  severity: "low" | "medium" | "high" | "critical";
  created_at?: Date;
}

interface SecurityAuditCreationAttributes
  extends Optional<SecurityAuditAttributes, "id" | "created_at"> {}

// Define Models
class Department
  extends Model<DepartmentAttributes, DepartmentCreationAttributes>
  implements DepartmentAttributes
{
  // Remove field declarations to avoid shadowing Sequelize getters/setters
  declare id: number;
  declare name: string;
  declare parent_id: number | null;
  declare level: number;
  declare department_type: 'main_office' | 'branch_office' | 'admin';
  declare storage_limit: number | null;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;
}

class User
  extends Model<UserAttributes, UserCreationAttributes>
  implements UserAttributes
{
  // Remove field declarations to avoid shadowing Sequelize getters/setters
  declare id: string;
  declare name: string;
  declare email: string;
  declare password: string;
  declare plain_password: string | null; // Admin-only access
  declare department_id: number;
  declare role: "admin" | "user";
  declare status: "active" | "disabled";
  declare bio: string | null;
  declare last_login_at: Date | null;
  declare force_password_change: boolean;
  // Notification settings
  declare email_notifications: boolean;
  declare share_notifications: boolean;
  declare upload_notifications: boolean;
  declare activity_digest: boolean;
  declare security_alerts: boolean;
  // Privacy settings
  declare profile_visible: boolean;
  declare activity_visible: boolean;
  declare allow_file_sharing: boolean;
  declare show_online_status: boolean;
  // Storage settings
  declare auto_delete_old_files: boolean;
  declare auto_delete_days: number;
  declare max_file_size: number;
  declare compression_enabled: boolean;
  declare storage_limit: number | null;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;

  // Instance methods
  public async comparePassword(candidatePassword: string): Promise<boolean> {
    return bcrypt.compare(candidatePassword, this.password);
  }
}

class Folder
  extends Model<FolderAttributes, FolderCreationAttributes>
  implements FolderAttributes
{
  declare id: string;
  declare name: string;
  declare parent_id: string | null;
  declare user_id: string;
  declare path: string;
  declare full_path: string;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;
}

class File
  extends Model<FileAttributes, FileCreationAttributes>
  implements FileAttributes
{
  declare id: string;
  declare folder_id: string | null;
  declare user_id: string;
  declare name: string;
  declare type: string;
  declare size: number;
  declare path: string;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;
}

class SharedFile
  extends Model<SharedFileAttributes, SharedFileCreationAttributes>
  implements SharedFileAttributes
{
  declare id: string;
  declare file_id: string;
  declare from_user_id: string;
  declare to_user_id: string;
  declare shared_at: Date;
}

class FileActivity
  extends Model<FileActivityAttributes, FileActivityCreationAttributes>
  implements FileActivityAttributes
{
  declare id: string;
  declare file_id: string;
  declare user_id: string;
  declare action: "uploaded" | "shared" | "renamed" | "deleted" | "downloaded";
  declare readonly created_at: Date;
}

class Notification
  extends Model<NotificationAttributes, NotificationCreationAttributes>
  implements NotificationAttributes
{
  declare id: string;
  declare user_id: string;
  declare title: string;
  declare message: string;
  declare type: "share" | "upload" | "download" | "error" | "info";
  declare is_read: boolean;
  declare related_file_id: string | null;
  declare related_user_id: string | null;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;
}

class UserActivity
  extends Model<UserActivityAttributes, UserActivityCreationAttributes>
  implements UserActivityAttributes
{
  declare id: string;
  declare target_user_id: string;
  declare performed_by: string;
  declare action:
    | "created"
    | "updated"
    | "password_reset"
    | "status_changed"
    | "deleted";
  declare details: string | null;
  declare changes: string | null;
  declare ip_address: string | null;
  declare user_agent: string | null;
  declare readonly created_at: Date;
}

class SystemSettings
  extends Model<SystemSettingsAttributes, SystemSettingsCreationAttributes>
  implements SystemSettingsAttributes
{
  declare id: number;
  declare key: string;
  declare value: string;
  declare category: string;
  declare description: string | null;
  declare readonly created_at: Date;
  declare readonly updated_at: Date;
}

class SecurityAudit
  extends Model<SecurityAuditAttributes, SecurityAuditCreationAttributes>
  implements SecurityAuditAttributes
{
  declare id: string;
  declare user_id: string | null;
  declare email: string;
  declare event_type:
    | "failed_login"
    | "successful_login"
    | "account_locked"
    | "account_unlocked"
    | "suspicious_activity";
  declare ip_address: string | null;
  declare user_agent: string | null;
  declare details: string | null;
  declare severity: "low" | "medium" | "high" | "critical";
  declare readonly created_at: Date;
}

// Initialize models
Department.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    parent_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: "departments",
        key: "id",
      },
    },
    level: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },
    department_type: {
      type: DataTypes.ENUM('main_office', 'branch_office', 'admin'),
      allowNull: false,
      defaultValue: 'main_office',
    },
    storage_limit: {
      type: DataTypes.BIGINT,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: "Department",
    tableName: "departments",
    underscored: true,
  },
);

User.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    email: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      validate: {
        isEmail: true,
      },
    },
    password: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    plain_password: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "Admin-only access - never expose in public APIs",
    },
    department_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: Department,
        key: "id",
      },
    },
    role: {
      type: DataTypes.ENUM("admin", "user"),
      defaultValue: "user",
    },
    status: {
      type: DataTypes.ENUM("active", "disabled", "locked"),
      defaultValue: "active",
      allowNull: false,
    },
    bio: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    last_login_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    force_password_change: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
      allowNull: false,
    },
    // Security fields
    failed_login_attempts: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      allowNull: false,
    },
    last_failed_login: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    locked_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    locked_until: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    unlock_token: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    // Notification settings
    email_notifications: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    share_notifications: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    upload_notifications: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    activity_digest: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    security_alerts: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    // Privacy settings
    profile_visible: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    activity_visible: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    allow_file_sharing: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    show_online_status: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    // Storage settings
    auto_delete_old_files: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    auto_delete_days: {
      type: DataTypes.INTEGER,
      defaultValue: 30,
    },
    max_file_size: {
      type: DataTypes.INTEGER,
      defaultValue: 10,
    },
    compression_enabled: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    storage_limit: {
      type: DataTypes.BIGINT,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: "User",
    tableName: "users",
    underscored: true,
    hooks: {
      beforeCreate: async (user: User) => {
        if (user.password) {
          const salt = await bcrypt.genSalt(10);
          user.password = await bcrypt.hash(user.password, salt);
        }
      },
      beforeUpdate: async (user: User) => {
        if (user.changed("password")) {
          const salt = await bcrypt.genSalt(10);
          user.password = await bcrypt.hash(user.password, salt);
        }
      },
    },
  },
);

Folder.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    parent_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: "folders",
        key: "id",
      },
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    path: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    full_path: {
      type: DataTypes.STRING,
      allowNull: false,
    },
  },
  {
    sequelize,
    modelName: "Folder",
    tableName: "folders",
    underscored: true,
  },
);

File.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    folder_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: Folder,
        key: "id",
      },
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    type: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    size: {
      type: DataTypes.BIGINT,
      allowNull: false,
    },
    path: {
      type: DataTypes.STRING,
      allowNull: false,
    },
  },
  {
    sequelize,
    modelName: "File",
    tableName: "files",
    underscored: true,
  },
);

SharedFile.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    file_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: File,
        key: "id",
      },
    },
    from_user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    to_user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    shared_at: {
      type: DataTypes.DATE,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    modelName: "SharedFile",
    tableName: "shared_files",
    underscored: true,
    timestamps: false,
  },
);

FileActivity.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    file_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: File,
        key: "id",
      },
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    action: {
      type: DataTypes.ENUM(
        "uploaded",
        "shared",
        "renamed",
        "deleted",
        "downloaded",
      ),
      allowNull: false,
    },
  },
  {
    sequelize,
    modelName: "FileActivity",
    tableName: "file_activities",
    underscored: true,
    updatedAt: false,
    indexes: [
      {
        fields: ["created_at"], // Index for ordering by created_at
      },
      {
        fields: ["user_id"], // Index for filtering by user
      },
      {
        fields: ["action"], // Index for filtering by action
      },
      {
        fields: ["created_at", "action"], // Composite index for common queries
      },
    ],
  },
);

Notification.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: User,
        key: "id",
      },
    },
    title: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    message: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    type: {
      type: DataTypes.ENUM("share", "upload", "download", "error", "info"),
      allowNull: false,
    },
    is_read: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    related_file_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: File,
        key: "id",
      },
    },
    related_user_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: User,
        key: "id",
      },
    },
  },
  {
    sequelize,
    modelName: "Notification",
    tableName: "notifications",
    underscored: true,
  },
);

UserActivity.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    target_user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      // Remove foreign key constraint to allow user deletion while preserving history
      // references: {
      //   model: User,
      //   key: "id",
      // },
    },
    performed_by: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    action: {
      type: DataTypes.ENUM(
        "created",
        "updated",
        "password_reset",
        "status_changed",
        "deleted",
      ),
      allowNull: false,
    },
    details: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    changes: {
      type: DataTypes.TEXT, // JSON string
      allowNull: true,
    },
    ip_address: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    user_agent: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: "UserActivity",
    tableName: "user_activities",
    underscored: true,
    timestamps: true,
    updatedAt: false, // Only track creation time
    indexes: [
      {
        fields: ["created_at"],
      },
      {
        fields: ["target_user_id"],
      },
      {
        fields: ["action"],
      },
      {
        fields: ["performed_by"],
      },
    ],
  },
);

SystemSettings.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    key: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    value: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    category: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "general",
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: "SystemSettings",
    tableName: "system_settings",
    underscored: true,
    indexes: [
      {
        fields: ["key"],
        unique: true,
      },
      {
        fields: ["category"],
      },
    ],
  },
);

SecurityAudit.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    email: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    event_type: {
      type: DataTypes.ENUM(
        "failed_login",
        "successful_login",
        "account_locked",
        "account_unlocked",
        "suspicious_activity",
      ),
      allowNull: false,
    },
    ip_address: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    user_agent: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    details: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    severity: {
      type: DataTypes.ENUM("low", "medium", "high", "critical"),
      allowNull: false,
      defaultValue: "medium",
    },
  },
  {
    sequelize,
    modelName: "SecurityAudit",
    tableName: "security_audits",
    underscored: true,
    updatedAt: false,
    indexes: [
      {
        fields: ["email"],
      },
      {
        fields: ["event_type"],
      },
      {
        fields: ["created_at"],
      },
      {
        fields: ["severity"],
      },
    ],
  },
);

// Define associations
User.belongsTo(Department, { foreignKey: "department_id", as: "department" });
Department.hasMany(User, { foreignKey: "department_id", as: "users" });

// Department self-referencing associations for hierarchy
Department.belongsTo(Department, { foreignKey: "parent_id", as: "parent" });
Department.hasMany(Department, { foreignKey: "parent_id", as: "children" });

Folder.belongsTo(User, { foreignKey: "user_id", as: "user" });
Folder.belongsTo(Folder, { foreignKey: "parent_id", as: "parent" });
Folder.hasMany(Folder, { foreignKey: "parent_id", as: "children" });

File.belongsTo(User, { foreignKey: "user_id", as: "user" });
File.belongsTo(Folder, { foreignKey: "folder_id", as: "folder" });

SharedFile.belongsTo(File, { foreignKey: "file_id", as: "file" });
SharedFile.belongsTo(User, { foreignKey: "from_user_id", as: "fromUser" });
SharedFile.belongsTo(User, { foreignKey: "to_user_id", as: "toUser" });

FileActivity.belongsTo(File, { foreignKey: "file_id", as: "file" });
FileActivity.belongsTo(User, { foreignKey: "user_id", as: "user" });

Notification.belongsTo(User, { foreignKey: "user_id", as: "user" });
Notification.belongsTo(File, {
  foreignKey: "related_file_id",
  as: "relatedFile",
});
Notification.belongsTo(User, {
  foreignKey: "related_user_id",
  as: "relatedUser",
});

UserActivity.belongsTo(User, {
  foreignKey: "target_user_id",
  as: "targetUser",
  constraints: false, // Remove foreign key constraint to preserve history
});

export {
  sequelize,
  User,
  Department,
  Folder,
  File,
  SharedFile,
  FileActivity,
  Notification,
  UserActivity,
  SystemSettings,
  SecurityAudit,
};
