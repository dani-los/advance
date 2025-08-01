import React, { useState, useEffect, useRef } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  TooltipItem,
} from "chart.js";
import { Bar, getElementAtEvent } from "react-chartjs-2";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  FiBarChart2,
  FiDownload,
  FiRefreshCw,
  FiFileText,
  FiUsers,
  FiActivity,
  FiHardDrive,
  FiCalendar,
  FiTrendingUp,
} from "react-icons/fi";
import { toast } from "sonner";
import axios from "axios";

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
);

interface FileManagementData {
  fileTypes: {
    labels: string[];
    data: number[];
    colors: string[];
  };
  departments: {
    labels: string[];
    data: number[];
    colors: string[];
  };
  users: {
    labels: string[];
    files: number[];
    storage: number[];
    activity: number[];
    colors: string[];
  };
  monthlyActivity: {
    labels: string[];
    uploads: number[];
    downloads: number[];
    deletions: number[];
  };
  storageUsage: {
    labels: string[];
    used: number[];
    available: number[];
  };
}

export const FileManagementChart: React.FC = () => {
  const chartRef = useRef<ChartJS<"bar", number[], string>>(null);
  const [activeTab, setActiveTab] = useState("fileTypes");
  const [userMetric, setUserMetric] = useState("files"); // files, storage, activity
  const [timeRange, setTimeRange] = useState("thisMonth");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<FileManagementData>({
    fileTypes: { labels: [], data: [], colors: [] },
    departments: { labels: [], data: [], colors: [] },
    users: { labels: [], files: [], storage: [], activity: [], colors: [] },
    monthlyActivity: { labels: [], uploads: [], downloads: [], deletions: [] },
    storageUsage: { labels: [], used: [], available: [] },
  });

  // Fetch real data from API
  const fetchData = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("authToken");

      if (token) {
        // Fetch real data from analytics endpoints
        const [
          fileTypesResponse,
          departmentUsersResponse,
          usersResponse,
          monthlyActivityResponse,
          storageResponse,
        ] = await Promise.allSettled([
          axios.get("/api/admin/analytics/file-types", {
            headers: { Authorization: `Bearer ${token}` },
            timeout: 10000,
          }),
          axios.get("/api/admin/analytics/department-users", {
            headers: { Authorization: `Bearer ${token}` },
            timeout: 10000,
          }),
          axios.get("/api/admin/analytics/users", {
            headers: { Authorization: `Bearer ${token}` },
            timeout: 10000,
          }),
          axios.get("/api/admin/analytics/monthly-activity", {
            headers: { Authorization: `Bearer ${token}` },
            timeout: 10000,
          }),
          axios.get("/api/admin/analytics/storage", {
            headers: { Authorization: `Bearer ${token}` },
            timeout: 10000,
          }),
        ]);

        // Process real data if available
        const fileTypesData =
          fileTypesResponse.status === "fulfilled"
            ? fileTypesResponse.value.data
            : generateMockFileTypes();

        const departmentsData =
          departmentUsersResponse.status === "fulfilled"
            ? departmentUsersResponse.value.data
            : generateMockDepartments();

        const usersData =
          usersResponse.status === "fulfilled"
            ? usersResponse.value.data
            : generateMockUsers();

        const monthlyActivityData =
          monthlyActivityResponse.status === "fulfilled"
            ? monthlyActivityResponse.value.data
            : generateMockMonthlyActivity();

        const storageUsageData =
          storageResponse.status === "fulfilled"
            ? storageResponse.value.data
            : generateMockStorage();

        setData({
          fileTypes: fileTypesData,
          departments: departmentsData,
          users: usersData,
          monthlyActivity: monthlyActivityData,
          storageUsage: storageUsageData,
        });
      } else {
        generateChartData(); // Fallback to mock data if no token
      }
    } catch (error) {
      console.error("Error fetching chart data:", error);
      generateChartData(); // Fallback to mock data
    } finally {
      setLoading(false);
    }
  };

  // Generate mock data functions for fallbacks
  const generateMockFileTypes = () => {
    return {
      labels: [
        "PDF",
        "DOCX",
        "XLSX",
        "PPTX",
        "Images",
        "Videos",
        "Archives",
        "Others",
      ],
      data: [1245, 987, 756, 432, 2341, 567, 345, 234],
      colors: [
        "#ef4444", // red
        "#3b82f6", // blue
        "#10b981", // emerald
        "#f59e0b", // amber
        "#8b5cf6", // violet
        "#ec4899", // pink
        "#06b6d4", // cyan
        "#84cc16", // lime
      ],
    };
  };

  const generateMockDepartments = () => {
    return {
      labels: [
        "IT",
        "HR",
        "Finance",
        "Marketing",
        "Operations",
        "Legal",
        "R&D",
        "Sales",
      ],
      data: [145, 89, 234, 67, 156, 43, 98, 187],
      colors: [
        "#3b82f6", // blue
        "#10b981", // emerald
        "#f59e0b", // amber
        "#ef4444", // red
        "#8b5cf6", // violet
        "#06b6d4", // cyan
        "#84cc16", // lime
        "#f97316", // orange
      ],
    };
  };

  const generateMockUsers = () => {
    return {
      labels: [
        "Alice Johnson",
        "Bob Smith",
        "Carol Davis",
        "David Wilson",
        "Emma Brown",
        "Frank Miller",
        "Grace Lee",
        "Henry Clark",
        "Isabel Rodriguez",
        "Jack Thompson",
      ],
      files: [234, 189, 156, 298, 145, 167, 203, 134, 178, 156],
      storage: [12.4, 8.9, 15.6, 22.1, 9.8, 11.2, 18.7, 7.3, 14.5, 10.8],
      activity: [45, 67, 34, 78, 23, 56, 89, 12, 67, 43],
      colors: [
        "#3b82f6", // blue
        "#10b981", // emerald
        "#f59e0b", // amber
        "#ef4444", // red
        "#8b5cf6", // violet
        "#06b6d4", // cyan
        "#84cc16", // lime
        "#f97316", // orange
        "#ec4899", // pink
        "#14b8a6", // teal
      ],
    };
  };

  const generateMockMonthlyActivity = () => {
    return {
      labels: [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ],
      uploads: [65, 78, 90, 81, 95, 102, 88, 75, 89, 93, 87, 95],
      downloads: [120, 135, 142, 156, 163, 178, 165, 142, 158, 171, 159, 167],
      deletions: [12, 8, 15, 9, 6, 11, 7, 14, 10, 8, 13, 9],
    };
  };

  const generateMockStorage = () => {
    return {
      labels: ["Used Storage", "Available Storage"],
      used: [756.8],
      available: [243.2],
    };
  };

  // Generate comprehensive mock data for demonstration
  const generateChartData = () => {
    setData({
      fileTypes: generateMockFileTypes(),
      departments: generateMockDepartments(),
      users: generateMockUsers(),
      monthlyActivity: generateMockMonthlyActivity(),
      storageUsage: generateMockStorage(),
    });
  };

  useEffect(() => {
    fetchData();
  }, [timeRange]);

  // Chart.js options with Chart.js styling
  const getChartOptions = (title: string) => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: "top" as const,
        labels: {
          usePointStyle: true,
          padding: 20,
          font: {
            size: 12,
            family: "'Inter', sans-serif",
          },
        },
      },
      title: {
        display: true,
        text: title,
        font: {
          size: 16,
          weight: "bold" as const,
          family: "'Inter', sans-serif",
        },
        padding: {
          top: 10,
          bottom: 30,
        },
      },
      tooltip: {
        backgroundColor: "rgba(0, 0, 0, 0.8)",
        titleColor: "#ffffff",
        bodyColor: "#ffffff",
        borderColor: "#374151",
        borderWidth: 1,
        cornerRadius: 8,
        displayColors: true,
        callbacks: {
          label: function (context: TooltipItem<"bar">) {
            const label = context.dataset.label || "";
            const value = context.parsed.y;
            return `${label}: ${value.toLocaleString()}`;
          },
          afterBody: function (tooltipItems: TooltipItem<"bar">[]) {
            if (tooltipItems.length > 0) {
              const total = tooltipItems.reduce(
                (sum, item) => sum + item.parsed.y,
                0,
              );
              return [`Total: ${total.toLocaleString()}`];
            }
            return [];
          },
        },
      },
    },
    scales: {
      x: {
        grid: {
          display: false,
        },
        ticks: {
          font: {
            size: 11,
            family: "'Inter', sans-serif",
          },
        },
      },
      y: {
        beginAtZero: true,
        grid: {
          color: "rgba(0, 0, 0, 0.1)",
          drawBorder: false,
        },
        ticks: {
          font: {
            size: 11,
            family: "'Inter', sans-serif",
          },
          callback: function (value: any) {
            return value.toLocaleString();
          },
        },
      },
    },
    animation: {
      duration: 1000,
      easing: "easeInOutQuart" as const,
    },
    interaction: {
      intersect: false,
      mode: "index" as const,
    },
  });

  // Chart data configurations
  const getFileTypesChart = () => ({
    labels: data.fileTypes.labels,
    datasets: [
      {
        label: "File Count",
        data: data.fileTypes.data,
        backgroundColor: data.fileTypes.colors.map((color) => `${color}80`), // 50% opacity
        borderColor: data.fileTypes.colors,
        borderWidth: 2,
        borderRadius: 4,
        borderSkipped: false,
      },
    ],
  });

  const getDepartmentsChart = () => ({
    labels: data.departments.labels,
    datasets: [
      {
        label: "Active Users",
        data: data.departments.data,
        backgroundColor: data.departments.colors.map((color) => `${color}80`),
        borderColor: data.departments.colors,
        borderWidth: 2,
        borderRadius: 4,
        borderSkipped: false,
      },
    ],
  });

  const getUsersFilesChart = () => ({
    labels: data.users.labels,
    datasets: [
      {
        label: "Files Uploaded",
        data: data.users.files,
        backgroundColor: data.users.colors.map((color) => `${color}80`),
        borderColor: data.users.colors,
        borderWidth: 2,
        borderRadius: 4,
        borderSkipped: false,
      },
    ],
  });

  const getUsersStorageChart = () => ({
    labels: data.users.labels,
    datasets: [
      {
        label: "Storage Used (GB)",
        data: data.users.storage,
        backgroundColor: data.users.colors.map((color) => `${color}80`),
        borderColor: data.users.colors,
        borderWidth: 2,
        borderRadius: 4,
        borderSkipped: false,
      },
    ],
  });

  const getUsersActivityChart = () => ({
    labels: data.users.labels,
    datasets: [
      {
        label: "Daily Activity Score",
        data: data.users.activity,
        backgroundColor: data.users.colors.map((color) => `${color}80`),
        borderColor: data.users.colors,
        borderWidth: 2,
        borderRadius: 4,
        borderSkipped: false,
      },
    ],
  });

  const getActivityChart = () => ({
    labels: data.monthlyActivity.labels,
    datasets: [
      {
        label: "Uploads",
        data: data.monthlyActivity.uploads,
        backgroundColor: "#10b98180",
        borderColor: "#10b981",
        borderWidth: 2,
        borderRadius: 4,
        borderSkipped: false,
      },
      {
        label: "Downloads",
        data: data.monthlyActivity.downloads,
        backgroundColor: "#3b82f680",
        borderColor: "#3b82f6",
        borderWidth: 2,
        borderRadius: 4,
        borderSkipped: false,
      },
      {
        label: "Deletions",
        data: data.monthlyActivity.deletions,
        backgroundColor: "#ef444480",
        borderColor: "#ef4444",
        borderWidth: 2,
        borderRadius: 4,
        borderSkipped: false,
      },
    ],
  });

  const getStorageChart = () => ({
    labels: data.storageUsage.labels,
    datasets: [
      {
        label: "Storage (GB)",
        data: [...data.storageUsage.used, ...data.storageUsage.available],
        backgroundColor: ["#ef444480", "#10b98180"],
        borderColor: ["#ef4444", "#10b981"],
        borderWidth: 2,
        borderRadius: 4,
        borderSkipped: false,
      },
    ],
  });

  // Handle chart click events
  const handleChartClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const chart = chartRef.current;
    if (chart) {
      const elements = getElementAtEvent(chart, event);
      if (elements.length > 0) {
        const elementIndex = elements[0].index;
        const datasetIndex = elements[0].datasetIndex;

        let clickedData;
        switch (activeTab) {
          case "fileTypes":
            clickedData = {
              label: data.fileTypes.labels[elementIndex],
              value: data.fileTypes.data[elementIndex],
              type: "File Type",
            };
            break;
          case "departments":
            clickedData = {
              label: data.departments.labels[elementIndex],
              value: data.departments.data[elementIndex],
              type: "Department",
            };
            break;
          case "users":
            const userMetrics = {
              files: data.users.files,
              storage: data.users.storage,
              activity: data.users.activity,
            };
            clickedData = {
              label: data.users.labels[elementIndex],
              value:
                userMetrics[userMetric as keyof typeof userMetrics][
                  elementIndex
                ],
              type: `User ${userMetric}`,
            };
            break;
          case "activity":
            const datasets = ["Uploads", "Downloads", "Deletions"];
            clickedData = {
              label: data.monthlyActivity.labels[elementIndex],
              value: [
                data.monthlyActivity.uploads[elementIndex],
                data.monthlyActivity.downloads[elementIndex],
                data.monthlyActivity.deletions[elementIndex],
              ][datasetIndex],
              type: datasets[datasetIndex],
            };
            break;
          default:
            return;
        }

        toast.info(
          `Selected: ${clickedData.label} - ${clickedData.type}: ${clickedData.value}`,
        );
      }
    }
  };

  // Export chart data
  const handleExport = () => {
    const exportData = {
      timeRange,
      activeTab,
      data,
      exportedAt: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `file-management-analytics-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Chart data exported successfully!");
  };

  if (loading) {
    return (
      <Card className="w-full">
        <CardContent className="p-6">
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            <span className="ml-3 text-muted-foreground">
              Loading analytics...
            </span>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">
            File Management Analytics
          </h2>
          <p className="text-muted-foreground">
            Chart.js powered interactive analytics for your file management
            system
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Select value={timeRange} onValueChange={setTimeRange}>
            <SelectTrigger className="w-[140px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="thisWeek">This Week</SelectItem>
              <SelectItem value="thisMonth">This Month</SelectItem>
              <SelectItem value="thisQuarter">This Quarter</SelectItem>
              <SelectItem value="thisYear">This Year</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={() => fetchData()}>
            <FiRefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={handleExport}>
            <FiDownload className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>
      </div>

      {/* Chart Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger
            value="fileTypes"
            className="flex items-center space-x-2"
          >
            <FiFileText className="h-4 w-4" />
            <span>File Types</span>
          </TabsTrigger>
          <TabsTrigger
            value="departments"
            className="flex items-center space-x-2"
          >
            <FiUsers className="h-4 w-4" />
            <span>Departments</span>
          </TabsTrigger>
          <TabsTrigger value="users" className="flex items-center space-x-2">
            <FiUsers className="h-4 w-4" />
            <span>Users</span>
          </TabsTrigger>
          <TabsTrigger value="activity" className="flex items-center space-x-2">
            <FiActivity className="h-4 w-4" />
            <span>Activity</span>
          </TabsTrigger>
          <TabsTrigger value="storage" className="flex items-center space-x-2">
            <FiHardDrive className="h-4 w-4" />
            <span>Storage</span>
          </TabsTrigger>
        </TabsList>

        {/* File Types Chart */}
        <TabsContent value="fileTypes">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <FiBarChart2 className="h-5 w-5" />
                <span>File Types Distribution</span>
                <Badge variant="secondary">
                  {data.fileTypes.data
                    .reduce((sum, val) => sum + val, 0)
                    .toLocaleString()}{" "}
                  files
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div style={{ height: "400px" }}>
                <Bar
                  ref={chartRef}
                  data={getFileTypesChart()}
                  options={getChartOptions("File Types by Count")}
                  onClick={handleChartClick}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Departments Chart */}
        <TabsContent value="departments">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <FiUsers className="h-5 w-5" />
                <span>Department User Distribution</span>
                <Badge variant="secondary">
                  {data.departments.data.reduce((sum, val) => sum + val, 0)}{" "}
                  users
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div style={{ height: "400px" }}>
                <Bar
                  ref={chartRef}
                  data={getDepartmentsChart()}
                  options={getChartOptions("Active Users by Department")}
                  onClick={handleChartClick}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Users Chart */}
        <TabsContent value="users">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <FiUsers className="h-5 w-5" />
                <span>Individual User Analytics</span>
                <Badge variant="secondary">
                  {data.users.labels.length} users
                </Badge>
              </CardTitle>
              <div className="flex items-center space-x-2 mt-4">
                <Select value={userMetric} onValueChange={setUserMetric}>
                  <SelectTrigger className="w-[180px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="files">Files Uploaded</SelectItem>
                    <SelectItem value="storage">Storage Used (GB)</SelectItem>
                    <SelectItem value="activity">Activity Score</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              <div style={{ height: "400px" }}>
                <Bar
                  ref={chartRef}
                  data={
                    userMetric === "files"
                      ? getUsersFilesChart()
                      : userMetric === "storage"
                        ? getUsersStorageChart()
                        : getUsersActivityChart()
                  }
                  options={getChartOptions(
                    `User ${userMetric === "files" ? "Files" : userMetric === "storage" ? "Storage Usage" : "Activity Scores"}`,
                  )}
                  onClick={handleChartClick}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Activity Chart */}
        <TabsContent value="activity">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <FiActivity className="h-5 w-5" />
                <span>Monthly File Activity</span>
                <Badge variant="secondary">
                  {timeRange === "thisYear" ? "12 months" : "Last 30 days"}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div style={{ height: "400px" }}>
                <Bar
                  ref={chartRef}
                  data={getActivityChart()}
                  options={getChartOptions("File Operations by Month")}
                  onClick={handleChartClick}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Storage Chart */}
        <TabsContent value="storage">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <FiHardDrive className="h-5 w-5" />
                <span>Storage Usage Overview</span>
                <Badge variant="secondary">
                  {(
                    data.storageUsage.used[0] + data.storageUsage.available[0]
                  ).toFixed(1)}{" "}
                  GB total
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div style={{ height: "400px" }}>
                <Bar
                  ref={chartRef}
                  data={getStorageChart()}
                  options={getChartOptions("Storage Usage Distribution")}
                  onClick={handleChartClick}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Summary Statistics */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Files</CardTitle>
            <FiFileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.fileTypes.data
                .reduce((sum, val) => sum + val, 0)
                .toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground">
              Across {data.fileTypes.labels.length} file types
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Users</CardTitle>
            <FiUsers className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.departments.data.reduce((sum, val) => sum + val, 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              Across {data.departments.labels.length} departments
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Top User Files
            </CardTitle>
            <FiUsers className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {Math.max(...data.users.files).toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground">
              Most files by single user
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Monthly Activity
            </CardTitle>
            <FiTrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {(
                data.monthlyActivity.uploads.reduce(
                  (sum, val) => sum + val,
                  0,
                ) +
                data.monthlyActivity.downloads.reduce(
                  (sum, val) => sum + val,
                  0,
                )
              ).toLocaleString()}
            </div>
            <p className="text-xs text-muted-foreground">
              Total operations this year
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Storage Used</CardTitle>
            <FiHardDrive className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {data.storageUsage.used[0]?.toFixed(1) || "0"} GB
            </div>
            <p className="text-xs text-muted-foreground">
              {(
                (data.storageUsage.used[0] /
                  (data.storageUsage.used[0] +
                    data.storageUsage.available[0])) *
                100
              ).toFixed(1)}
              % of total capacity
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default FileManagementChart;
