import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  FiUsers,
  FiFile,
  FiShare2,
  FiFolderPlus,
  FiActivity,
  FiTrendingUp,
  FiDownload,
  FiUserPlus,
  FiClock,
  FiBarChart2,
  FiPieChart,
  FiTarget,
  FiZap,
  FiCalendar,
  FiStar,
  FiTrendingDown,
  FiHardDrive,
} from "react-icons/fi";
import axios from "axios";
import { toast } from "sonner";
import { formatDate } from "@/utils/dateUtils";
import { AdminSetupNotice } from "./AdminSetupNotice";
import { DepartmentStorageAnalytics } from "./DepartmentStorageAnalytics";
import { StorageSummaryCard } from "./StorageSummaryCard";
import { ComprehensiveAnalytics } from "./ComprehensiveAnalytics";

interface SystemStats {
  totalUsers: number;
  activeUsers: number;
  newUsersThisWeek: number;
  newUsersThisMonth: number;
  totalFiles: number;
  totalFolders: number;
  sharedFiles: number;
  sharedFolders: number;
  todayUploads: number;
  todayDownloads: number;
  todayShares: number;
  totalDownloads: number;
  averageFileSize: number;
  mostActiveUsers: Array<{
    name: string;
    email: string;
    activityCount: number;
    lastActive: string;
  }>;
  fileTypeDistribution: Array<{
    type: string;
    count: number;
    percentage: number;
  }>;
  monthlyGrowth: Array<{
    month: string;
    users: number;
    files: number;
    activities: number;
  }>;
  topDepartments: Array<{
    name: string;
    userCount: number;
    fileCount: number;
    activityCount: number;
    avgFileSize: number;
  }>;
  systemHealth: {
    uptime: number;
    responseTime: number;
    errorRate: number;
    activeConnections: number;
  };
}

export const StatisticsOverview: React.FC = () => {
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);

  const fetchStats = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("authToken");

      if (!token) {
        console.warn("No auth token available");
        setStats(null);
        return;
      }

      const response = await axios.get("/api/admin/statistics", {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 15000, // Increased to 15 seconds
      });

      console.log("Statistics loaded successfully:", response.data);
      setStats(response.data);
      setLastUpdate(new Date());
    } catch (error: any) {
      console.error("Error fetching statistics:", error);

      if (error.code === "ECONNABORTED" || error.message?.includes("timeout")) {
        toast.error("Statistics loading timeout - server may be busy", {
          description: "Using fallback data",
        });
      } else if (error.response?.status === 403) {
        toast.error("Admin access required");
      } else if (error.response?.status === 401) {
        toast.error("Authentication expired - please login again");
      } else {
        console.warn("Statistics API not available, using mock data");
        // Provide minimal mock data as fallback
        setStats({
          totalUsers: 0,
          activeUsers: 0,
          newUsersThisWeek: 0,
          newUsersThisMonth: 0,
          totalFiles: 0,
          totalFolders: 0,
          sharedFiles: 0,
          sharedFolders: 0,
          todayUploads: 0,
          todayDownloads: 0,
          todayShares: 0,
          totalDownloads: 0,
          averageFileSize: 0,
          mostActiveUsers: [],
          fileTypeDistribution: [],
          monthlyGrowth: [],
          topDepartments: [],
          systemHealth: {
            uptime: 0,
            responseTime: 0,
            errorRate: 0,
            activeConnections: 0,
          },
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <div className="animate-pulse space-y-2">
                <div className="h-3 bg-muted rounded w-3/4"></div>
                <div className="h-6 bg-muted rounded w-1/2"></div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!stats) {
    return (
      <AdminSetupNotice
        title="System Statistics"
        description="System statistics and analytics require server-side admin API endpoints to display real data."
        features={[
          "User and department analytics",
          "Storage usage monitoring",
          "Activity trends and patterns",
          "Real-time system metrics",
          "Performance dashboards",
        ]}
      />
    );
  }

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const formatNumber = (num: number) => {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + "M";
    if (num >= 1000) return (num / 1000).toFixed(1) + "K";
    return num.toString();
  };

  return (
    <div className="space-y-4">
      {/* Enhanced Key Performance Indicators */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardTitle className="text-sm font-medium">Total Users</CardTitle>
            <FiUsers className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="pb-3">
            <div className="text-2xl font-bold">
              {formatNumber(stats.totalUsers || 0)}
            </div>
            <div className="flex items-center space-x-2 text-xs">
              <span className="text-muted-foreground">
                {stats.activeUsers || 0} active
              </span>
              <Badge variant="outline" className="text-xs">
                <FiUserPlus className="h-3 w-3 mr-1" />+
                {stats.newUsersThisWeek || 0} this week
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardTitle className="text-sm font-medium">
              Content Library
            </CardTitle>
            <FiFile className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="pb-3">
            <div className="text-2xl font-bold">
              {formatNumber(stats.totalFiles || 0)}
            </div>
            <div className="flex items-center space-x-2 text-xs">
              <span className="text-muted-foreground">
                {stats.totalFolders || 0} folders
              </span>
              <span className="text-blue-600">
                Avg: {formatBytes(stats.averageFileSize || 0)}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardTitle className="text-sm font-medium">Activity</CardTitle>
            <FiActivity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="pb-3">
            <div className="text-2xl font-bold text-green-600">
              {stats.todayUploads || 0}
            </div>
            <div className="flex items-center space-x-2 text-xs">
              <span className="text-muted-foreground">
                {stats.todayDownloads || 0} downloads
              </span>
              <span className="text-purple-600">
                {stats.todayShares || 0} shares
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
            <CardTitle className="text-sm font-medium">Collaboration</CardTitle>
            <FiShare2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="pb-3">
            <div className="text-2xl font-bold text-purple-600">
              {formatNumber(stats.sharedFiles || 0)}
            </div>
            <div className="flex items-center space-x-2 text-xs">
              <span className="text-muted-foreground">
                {stats.totalDownloads || 0} total downloads
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Comprehensive Analytics Dashboard */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold">
          📊 All-in-One Analytics Dashboard
        </h3>
        <ComprehensiveAnalytics stats={stats} />
      </div>

      {/* Enhanced Analytics Dashboard */}
      <div className="grid gap-4 md:grid-cols-1 lg:grid-cols-2">
        {/* System Health */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center text-base">
              <FiZap className="h-4 w-4 mr-2" />
              System Health
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm">Uptime</span>
                <div className="flex items-center space-x-2">
                  <div className="h-2 w-2 bg-green-500 rounded-full"></div>
                  <span className="text-sm font-medium text-green-600">
                    {Math.floor((stats.systemHealth?.uptime || 0) / 3600)}h
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm">Response Time</span>
                <span className="text-sm font-medium">
                  {stats.systemHealth?.responseTime || 0}ms
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm">Error Rate</span>
                <span
                  className={`text-sm font-medium ${(stats.systemHealth?.errorRate || 0) < 1 ? "text-green-600" : "text-red-600"}`}
                >
                  {stats.systemHealth?.errorRate || 0}%
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm">Active Connections</span>
                <span className="text-sm font-medium">
                  {stats.systemHealth?.activeConnections || 0}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Most Active Users */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center text-base">
              <FiStar className="h-4 w-4 mr-2" />
              Most Active Users
            </CardTitle>
          </CardHeader>
          <CardContent className="pb-4">
            <div className="space-y-3">
              {(stats.mostActiveUsers || []).slice(0, 5).map((user, index) => (
                <div key={index} className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">
                      <span className="text-xs font-medium">#{index + 1}</span>
                    </div>
                    <div>
                      <p className="text-sm font-medium">{user.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {user.email}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium">
                      {user.activityCount} actions
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(user.lastActive)}
                    </p>
                  </div>
                </div>
              ))}
              {(stats.mostActiveUsers || []).length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No user activity data available
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Department Performance */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between text-base">
            <div className="flex items-center">
              <FiTrendingUp className="h-4 w-4 mr-2" />
              Department Performance Analytics
            </div>
            <div className="flex items-center space-x-2">
              {lastUpdate && (
                <span className="text-xs text-muted-foreground">
                  Last updated: {lastUpdate.toLocaleTimeString()}
                </span>
              )}
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent className="pb-4">
          <div className="space-y-4">
            {(stats.topDepartments || []).map((dept, index) => (
              <div
                key={index}
                className="flex items-center justify-between p-3 rounded-lg bg-muted/50"
              >
                <div className="flex items-center space-x-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                    <span className="text-sm font-medium">#{index + 1}</span>
                  </div>
                  <div>
                    <p className="font-medium">{dept.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {dept.userCount} users • {dept.fileCount} files
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-medium">{dept.activityCount} activities</p>
                  <p className="text-sm text-muted-foreground">
                    Avg: {formatBytes(dept.avgFileSize)}
                  </p>
                </div>
              </div>
            ))}
            {(stats.topDepartments || []).length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">
                No department data available
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Department Storage Analytics Section */}
      <DepartmentStorageAnalytics />
    </div>
  );
};
