import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  FiPieChart,
  FiTrendingUp,
  FiUsers,
  FiFile,
  FiAlertTriangle,
  FiClock,
  FiHardDrive,
  FiActivity,
  FiBarChart2,
} from "react-icons/fi";

interface AnalyticsProps {
  stats: any;
}

export const ComprehensiveAnalytics: React.FC<AnalyticsProps> = ({ stats }) => {
  // Calculate storage breakdown
  const totalStorage = stats?.totalStorage || 100 * 1024 * 1024 * 1024;
  const usedStorage = stats?.usedStorage || 0;
  const freeStorage = totalStorage - usedStorage;
  const usedPercentage = (usedStorage / totalStorage) * 100;

  // Use real data from API with fallbacks
  const weeklyTrends = stats?.weeklyTrends || [
    { day: "Mon", uploads: 0, downloads: 0 },
    { day: "Tue", uploads: 0, downloads: 0 },
    { day: "Wed", uploads: 0, downloads: 0 },
    { day: "Thu", uploads: 0, downloads: 0 },
    { day: "Fri", uploads: 0, downloads: 0 },
    { day: "Sat", uploads: 0, downloads: 0 },
    { day: "Sun", uploads: 0, downloads: 0 },
  ];

  // Convert mostActiveUsers to the format expected by the component
  const topUsers = (stats?.mostActiveUsers || [])
    .slice(0, 5)
    .map((user: any) => ({
      name: user.name,
      uploads: Math.floor(user.activityCount * 0.6), // Estimate uploads as 60% of total activity
      downloads: Math.floor(user.activityCount * 0.4), // Estimate downloads as 40% of total activity
    }));

  const fileGrowth = stats?.monthlyGrowth || [];

  const errorStats = stats?.errorStats || [
    { type: "No recent errors", count: 0, status: "success" },
  ];

  // Convert activity heatmap data
  const activityHeatmap = stats?.activityHeatmap || [];

  // Create a complete 7x24 grid for the heatmap
  const completeHeatmap = [];
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  for (let day = 0; day < 7; day++) {
    for (let hour = 0; hour < 24; hour++) {
      const existing = activityHeatmap.find(
        (item: any) => item.dayOfWeek === day && item.hour === hour,
      );
      completeHeatmap.push({
        day: dayNames[day],
        hour,
        activity: existing ? existing.count : 0,
      });
    }
  }

  const maxActivity = Math.max(...completeHeatmap.map((d) => d.activity), 1);
  const maxTrend = Math.max(
    ...weeklyTrends.map((d) => Math.max(d.uploads, d.downloads)),
  );
  const maxUser = Math.max(
    ...topUsers.map((u) => Math.max(u.uploads, u.downloads)),
  );

  return (
    <div className="space-y-6">
      {/* Top Row - Storage & Trends */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* 1. Storage Usage Breakdown - Donut Chart */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center text-base">
              <FiPieChart className="h-4 w-4 mr-2" />
              📊 Storage Usage Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-center mb-4">
              <div className="relative w-32 h-32">
                {/* Donut Chart */}
                <svg
                  className="w-32 h-32 transform -rotate-90"
                  viewBox="0 0 100 100"
                >
                  <circle
                    cx="50"
                    cy="50"
                    r="35"
                    stroke="currentColor"
                    strokeWidth="10"
                    fill="transparent"
                    className="text-muted"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="35"
                    stroke="currentColor"
                    strokeWidth="10"
                    fill="transparent"
                    strokeDasharray={`${usedPercentage * 2.2} ${220 - usedPercentage * 2.2}`}
                    className="text-blue-500 transition-all duration-1000"
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="text-center">
                    <div className="text-lg font-bold">
                      {Math.round(usedPercentage)}%
                    </div>
                    <div className="text-xs text-muted-foreground">Used</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-sm">Used Storage</span>
                <span className="text-sm font-medium">
                  {(usedStorage / (1024 * 1024 * 1024)).toFixed(2)} GB
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm">Free Storage</span>
                <span className="text-sm font-medium">
                  {(freeStorage / (1024 * 1024 * 1024)).toFixed(2)} GB
                </span>
              </div>
              {/* File type breakdown */}
              <div className="pt-2 border-t space-y-1">
                {(stats?.fileTypeDistribution || [])
                  .slice(0, 3)
                  .map((type, index) => (
                    <div
                      key={index}
                      className="flex justify-between items-center text-xs"
                    >
                      <span>{type.type}</span>
                      <span>{type.count} files</span>
                    </div>
                  ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 2. File Upload/Download Trends - Line Chart */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center text-base">
              <FiTrendingUp className="h-4 w-4 mr-2" />
              📈 File Upload/Download Trends
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* Legend */}
              <div className="flex items-center justify-center space-x-4 text-xs">
                <div className="flex items-center space-x-1">
                  <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
                  <span>Uploads</span>
                </div>
                <div className="flex items-center space-x-1">
                  <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                  <span>Downloads</span>
                </div>
              </div>

              {/* Line Chart */}
              <div className="h-32 relative">
                <svg className="w-full h-full">
                  {/* Upload Line */}
                  <polyline
                    fill="none"
                    stroke="rgb(59 130 246)"
                    strokeWidth="2"
                    points={weeklyTrends
                      .map(
                        (d, i) =>
                          `${(i / (weeklyTrends.length - 1)) * 100},${100 - (d.uploads / maxTrend) * 100}`,
                      )
                      .join(" ")}
                    className="animate-pulse"
                  />
                  {/* Download Line */}
                  <polyline
                    fill="none"
                    stroke="rgb(34 197 94)"
                    strokeWidth="2"
                    points={weeklyTrends
                      .map(
                        (d, i) =>
                          `${(i / (weeklyTrends.length - 1)) * 100},${100 - (d.downloads / maxTrend) * 100}`,
                      )
                      .join(" ")}
                    className="animate-pulse"
                  />
                </svg>
              </div>

              {/* Data Points */}
              <div className="flex justify-between text-xs">
                {weeklyTrends.map((day, index) => (
                  <div key={index} className="text-center">
                    <div className="font-medium">{day.day}</div>
                    <div className="text-blue-500">↑{day.uploads}</div>
                    <div className="text-green-500">↓{day.downloads}</div>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row - File Types & Activity */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* File Type Distribution - Stacked Bar Chart */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center text-base">
              <FiFile className="h-4 w-4 mr-2" />
              🗂️ File Type Distribution
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {(
                stats?.fileTypeDistribution || [
                  { type: "PDF", count: 245, percentage: 35 },
                  { type: "DOCX", count: 189, percentage: 27 },
                  { type: "XLSX", count: 134, percentage: 19 },
                  { type: "JPG", count: 89, percentage: 13 },
                  { type: "PNG", count: 43, percentage: 6 },
                ]
              )
                .slice(0, 5)
                .map((type, index) => {
                  const colors = [
                    "bg-red-500",
                    "bg-blue-500",
                    "bg-green-500",
                    "bg-yellow-500",
                    "bg-purple-500",
                  ];
                  return (
                    <div key={index} className="space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-medium">{type.type}</span>
                        <div className="flex items-center space-x-2">
                          <span className="text-sm">{type.count}</span>
                          <Badge variant="outline" className="text-xs">
                            {type.percentage}%
                          </Badge>
                        </div>
                      </div>
                      <div className="w-full bg-muted rounded-full h-2">
                        <div
                          className={`${colors[index]} h-2 rounded-full transition-all duration-1000`}
                          style={{ width: `${type.percentage}%` }}
                        ></div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </CardContent>
        </Card>

        {/* Most Active Time of Day - Heatmap */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center text-base">
              <FiClock className="h-4 w-4 mr-2" />
              🕒 Activity Heatmap
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                (day, dayIndex) => (
                  <div key={day} className="flex items-center space-x-1">
                    <span className="text-xs w-8">{day}</span>
                    <div className="flex space-x-0.5">
                      {Array.from({ length: 24 }, (_, hour) => {
                        const activity =
                          completeHeatmap.find(
                            (d) => d.day === day && d.hour === hour,
                          )?.activity || 0;
                        const intensity = activity / maxActivity;
                        return (
                          <div
                            key={hour}
                            className="w-1 h-3 rounded-sm transition-all duration-300"
                            style={{
                              backgroundColor: `rgba(59, 130, 246, ${intensity})`,
                              border: "1px solid rgba(59, 130, 246, 0.1)",
                            }}
                            title={`${hour}:00 - ${activity} activities`}
                          ></div>
                        );
                      })}
                    </div>
                  </div>
                ),
              )}
              <div className="flex justify-between text-xs text-muted-foreground mt-2">
                <span>12AM</span>
                <span>12PM</span>
                <span>11PM</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
