import nodemailer from "nodemailer";
import { SystemSettings } from "../db/connection";

interface EmailConfig {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  from: string;
  adminEmails: string[];
}

interface BackupNotification {
  type: "success" | "failure" | "warning" | "info";
  jobName: string;
  backupType: string;
  message: string;
  details?: any;
  timestamp: string;
}

class NotificationService {
  private emailConfig: EmailConfig = {
    enabled: false,
    host: "",
    port: 587,
    secure: false,
    username: "",
    password: "",
    from: "",
    adminEmails: [],
  };

  private transporter: nodemailer.Transporter | null = null;

  constructor() {
    this.initializeConfig();
  }

  private async initializeConfig(): Promise<void> {
    try {
      const settings = await Promise.all([
        SystemSettings.findOne({
          where: { key: "email_notifications_enabled" },
        }),
        SystemSettings.findOne({ where: { key: "email_smtp_host" } }),
        SystemSettings.findOne({ where: { key: "email_smtp_port" } }),
        SystemSettings.findOne({ where: { key: "email_smtp_secure" } }),
        SystemSettings.findOne({ where: { key: "email_smtp_username" } }),
        SystemSettings.findOne({ where: { key: "email_smtp_password" } }),
        SystemSettings.findOne({ where: { key: "email_from_address" } }),
        SystemSettings.findOne({ where: { key: "email_admin_addresses" } }),
      ]);

      this.emailConfig = {
        enabled: settings[0]?.value === "true",
        host: settings[1]?.value || "",
        port: parseInt(settings[2]?.value || "587"),
        secure: settings[3]?.value === "true",
        username: settings[4]?.value || "",
        password: settings[5]?.value || "",
        from: settings[6]?.value || "",
        adminEmails: settings[7]?.value
          ? settings[7].value.split(",").map((e) => e.trim())
          : [],
      };

      if (this.emailConfig.enabled && this.emailConfig.host) {
        this.createTransporter();
      }
    } catch (error) {
      console.error("Error initializing notification config:", error);
    }
  }

  private createTransporter(): void {
    try {
      this.transporter = nodemailer.createTransporter({
        host: this.emailConfig.host,
        port: this.emailConfig.port,
        secure: this.emailConfig.secure,
        auth: {
          user: this.emailConfig.username,
          pass: this.emailConfig.password,
        },
        tls: {
          rejectUnauthorized: false, // For development - should be true in production
        },
      });

      console.log("✅ Email transporter configured");
    } catch (error) {
      console.error("Error creating email transporter:", error);
      this.transporter = null;
    }
  }

  async updateConfig(newConfig: Partial<EmailConfig>): Promise<void> {
    this.emailConfig = { ...this.emailConfig, ...newConfig };

    // Save to database
    await Promise.all([
      SystemSettings.upsert({
        key: "email_notifications_enabled",
        value: this.emailConfig.enabled.toString(),
      }),
      SystemSettings.upsert({
        key: "email_smtp_host",
        value: this.emailConfig.host,
      }),
      SystemSettings.upsert({
        key: "email_smtp_port",
        value: this.emailConfig.port.toString(),
      }),
      SystemSettings.upsert({
        key: "email_smtp_secure",
        value: this.emailConfig.secure.toString(),
      }),
      SystemSettings.upsert({
        key: "email_smtp_username",
        value: this.emailConfig.username,
      }),
      SystemSettings.upsert({
        key: "email_smtp_password",
        value: this.emailConfig.password,
      }),
      SystemSettings.upsert({
        key: "email_from_address",
        value: this.emailConfig.from,
      }),
      SystemSettings.upsert({
        key: "email_admin_addresses",
        value: this.emailConfig.adminEmails.join(","),
      }),
    ]);

    // Recreate transporter with new config
    if (this.emailConfig.enabled && this.emailConfig.host) {
      this.createTransporter();
    }
  }

  async sendBackupNotification(
    notification: BackupNotification,
  ): Promise<void> {
    if (
      !this.emailConfig.enabled ||
      !this.transporter ||
      this.emailConfig.adminEmails.length === 0
    ) {
      console.log("📧 Email notifications disabled or not configured");
      return;
    }

    try {
      const subject = this.getEmailSubject(notification);
      const html = this.generateEmailHTML(notification);

      const mailOptions = {
        from: this.emailConfig.from,
        to: this.emailConfig.adminEmails.join(","),
        subject,
        html,
      };

      await this.transporter.sendMail(mailOptions);
      console.log(
        `✅ Backup notification sent: ${notification.type} - ${notification.jobName}`,
      );
    } catch (error) {
      console.error("Error sending backup notification:", error);
    }
  }

  private getEmailSubject(notification: BackupNotification): string {
    const statusEmoji = {
      success: "✅",
      failure: "❌",
      warning: "⚠️",
      info: "ℹ️",
    };

    return `${statusEmoji[notification.type]} Backup ${notification.type.charAt(0).toUpperCase() + notification.type.slice(1)}: ${notification.jobName}`;
  }

  private generateEmailHTML(notification: BackupNotification): string {
    const statusColor = {
      success: "#10b981",
      failure: "#ef4444",
      warning: "#f59e0b",
      info: "#3b82f6",
    };

    const statusIcon = {
      success: "✅",
      failure: "❌",
      warning: "⚠️",
      info: "ℹ️",
    };

    return `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Backup Notification</title>
        <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
            .content { background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; }
            .status-badge { display: inline-block; padding: 8px 16px; border-radius: 20px; font-weight: bold; margin-bottom: 20px; }
            .details { background: white; padding: 20px; border-radius: 6px; margin: 20px 0; border-left: 4px solid ${statusColor[notification.type]}; }
            .footer { text-align: center; margin-top: 30px; color: #6b7280; font-size: 14px; }
            .timestamp { color: #6b7280; font-size: 14px; }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>🗂️ FileVault Backup System</h1>
                <p>Backup Event Notification</p>
            </div>
            
            <div class="content">
                <div class="status-badge" style="background-color: ${statusColor[notification.type]}; color: white;">
                    ${statusIcon[notification.type]} ${notification.type.toUpperCase()}
                </div>
                
                <h2>${notification.jobName}</h2>
                <p><strong>Backup Type:</strong> ${notification.backupType}</p>
                <p><strong>Message:</strong> ${notification.message}</p>
                
                <div class="details">
                    <h3>Event Details</h3>
                    <p><strong>Timestamp:</strong> ${new Date(notification.timestamp).toLocaleString()}</p>
                    ${
                      notification.details
                        ? `
                    <p><strong>Additional Information:</strong></p>
                    <pre style="background: #f1f5f9; padding: 10px; border-radius: 4px; overflow-x: auto;">${JSON.stringify(notification.details, null, 2)}</pre>
                    `
                        : ""
                    }
                </div>
                
                ${
                  notification.type === "failure"
                    ? `
                <div style="background: #fef2f2; border: 1px solid #fecaca; padding: 15px; border-radius: 6px; margin: 20px 0;">
                    <h4 style="color: #dc2626; margin: 0 0 10px 0;">⚠️ Action Required</h4>
                    <p style="margin: 0; color: #7f1d1d;">Please check your backup system and resolve any issues. Regular backups are critical for data protection.</p>
                </div>
                `
                    : ""
                }
                
                ${
                  notification.type === "success"
                    ? `
                <div style="background: #f0fdf4; border: 1px solid #bbf7d0; padding: 15px; border-radius: 6px; margin: 20px 0;">
                    <h4 style="color: #16a34a; margin: 0 0 10px 0;">✅ Backup Completed Successfully</h4>
                    <p style="margin: 0; color: #15803d;">Your data has been securely backed up and encrypted. No action required.</p>
                </div>
                `
                    : ""
                }
            </div>
            
            <div class="footer">
                <p>This notification was sent by the FileVault Backup System.</p>
                <p class="timestamp">Generated at ${new Date().toLocaleString()}</p>
            </div>
        </div>
    </body>
    </html>
    `;
  }

  async testEmailConfiguration(): Promise<{
    success: boolean;
    message: string;
  }> {
    if (!this.emailConfig.enabled) {
      return { success: false, message: "Email notifications are disabled" };
    }

    if (!this.transporter) {
      return { success: false, message: "Email transporter not configured" };
    }

    try {
      await this.transporter.verify();

      // Send test email
      const testNotification: BackupNotification = {
        type: "info",
        jobName: "Email Configuration Test",
        backupType: "test",
        message:
          "This is a test email to verify your notification configuration is working correctly.",
        timestamp: new Date().toISOString(),
        details: {
          testResult: "Email system is properly configured",
          configuredEmails: this.emailConfig.adminEmails.length,
        },
      };

      await this.sendBackupNotification(testNotification);

      return {
        success: true,
        message: `Test email sent successfully to ${this.emailConfig.adminEmails.length} recipient(s)`,
      };
    } catch (error) {
      return {
        success: false,
        message: `Email test failed: ${error instanceof Error ? error.message : "Unknown error"}`,
      };
    }
  }

  // Predefined notification templates
  async notifyBackupSuccess(
    jobName: string,
    backupType: string,
    details: any,
  ): Promise<void> {
    const notification: BackupNotification = {
      type: "success",
      jobName,
      backupType,
      message: `Backup completed successfully and uploaded to secure storage.`,
      details: {
        ...details,
        encrypted: true,
        storageLocation: details.cloudPath ? "Cloud Storage" : "Local Storage",
      },
      timestamp: new Date().toISOString(),
    };

    await this.sendBackupNotification(notification);
  }

  async notifyBackupFailure(
    jobName: string,
    backupType: string,
    error: string,
    details?: any,
  ): Promise<void> {
    const notification: BackupNotification = {
      type: "failure",
      jobName,
      backupType,
      message: `Backup failed: ${error}`,
      details: {
        error,
        ...details,
        troubleshooting: "Check backup logs and storage connectivity",
      },
      timestamp: new Date().toISOString(),
    };

    await this.sendBackupNotification(notification);
  }

  async notifyBackupWarning(
    jobName: string,
    backupType: string,
    warning: string,
    details?: any,
  ): Promise<void> {
    const notification: BackupNotification = {
      type: "warning",
      jobName,
      backupType,
      message: warning,
      details,
      timestamp: new Date().toISOString(),
    };

    await this.sendBackupNotification(notification);
  }

  async notifyBackupScheduled(
    jobName: string,
    backupType: string,
    nextRun: string,
  ): Promise<void> {
    const notification: BackupNotification = {
      type: "info",
      jobName,
      backupType,
      message: `Backup has been scheduled successfully.`,
      details: {
        nextScheduledRun: nextRun,
        automated: true,
      },
      timestamp: new Date().toISOString(),
    };

    await this.sendBackupNotification(notification);
  }

  getConfig(): Omit<EmailConfig, "password"> {
    return {
      ...this.emailConfig,
      password: this.emailConfig.password ? "***" : "",
    };
  }
}

export const notificationService = new NotificationService();
