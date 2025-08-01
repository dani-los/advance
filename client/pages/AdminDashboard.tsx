import React, { useState, useEffect } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { AdminLayout } from "@/components/admin/AdminLayout";

// Import admin components
import { UserManagement } from "@/components/admin/UserManagement";
import { ActivityLogs } from "@/components/admin/ActivityLogs";
import { DepartmentManagement } from "@/components/admin/DepartmentManagement";
import { StorageMonitoring } from "@/components/admin/StorageMonitoring";
import { GlobalSettings } from "@/components/admin/GlobalSettings";
import { PermissionsControl } from "@/components/admin/PermissionsControl";
import { NotificationsCenter } from "@/components/admin/NotificationsCenter";
import { StatisticsOverview } from "@/components/admin/StatisticsOverview";
import { AuditTrail } from "@/components/admin/AuditTrail";
import { SecurityMonitoring } from "@/components/admin/SecurityMonitoring";
import { AdminAccessHelper } from "@/components/admin/AdminAccessHelper";
import { SecurityAuditLogs } from "@/components/admin/SecurityAuditLogs";
import { SystemMaintenance } from "@/components/admin/SystemMaintenance";

import { FileManagementChart } from "@/components/admin/FileManagementChart";
import { SecurityDashboard } from "@/components/admin/SecurityDashboard";

export default function AdminDashboard() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState("overview");

  // Handle URL parameters for direct navigation
  useEffect(() => {
    const tab = searchParams.get("tab");
    if (
      tab &&
      [
        "overview",
        "charts",
        "users",
        "departments",
        "activity",
        "audit",
        "security",
        "audit-logs",
        "storage",
        "permissions",
        "notifications",
        "settings",
        "maintenance",
      ].includes(tab)
    ) {
      setActiveTab(tab);
    }
  }, [searchParams]);

  // Check if user is admin
  if (!user || user.role !== "admin") {
    // Instead of redirecting, show troubleshooting helper
    return (
      <AdminLayout activeTab={activeTab} onTabChange={setActiveTab}>
        <div className="p-6">
          <AdminAccessHelper />
          <div className="text-center mt-6">
            <p className="text-lg font-medium text-red-600 mb-2">
              Admin Access Required
            </p>
            <p className="text-muted-foreground">
              You need admin privileges to access this dashboard. Use the
              troubleshooting tools above to fix authentication issues.
            </p>
          </div>
        </div>
      </AdminLayout>
    );
  }

  const renderActiveTabContent = () => {
    switch (activeTab) {
      case "overview":
        return <StatisticsOverview />;

      case "charts":
        return <FileManagementChart />;
      case "users":
        return <UserManagement />;
      case "departments":
        return <DepartmentManagement />;
      case "activity":
        return <ActivityLogs />;
      case "audit":
        return <AuditTrail />;
      case "security":
        return <SecurityDashboard />;
      case "audit-logs":
        return <SecurityAuditLogs />;
      case "storage":
        return <StorageMonitoring />;
      case "permissions":
        return <PermissionsControl />;
      case "notifications":
        return <NotificationsCenter />;
      case "settings":
        return <GlobalSettings />;
      case "maintenance":
        return <SystemMaintenance />;
      default:
        return <StatisticsOverview />;
    }
  };

  return (
    <AdminLayout activeTab={activeTab} onTabChange={setActiveTab}>
      <div className="p-6 space-y-6">{renderActiveTabContent()}</div>
    </AdminLayout>
  );
}
