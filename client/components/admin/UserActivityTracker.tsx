import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  FiUser,
  FiEdit2,
  FiUserPlus,
  FiKey,
  FiToggleLeft,
  FiToggleRight,
  FiClock,
  FiRefreshCw,
  FiWifi,
} from "react-icons/fi";
import axios from "axios";
import { toast } from "sonner";
import { formatRelativeTimeShort } from "@/utils/dateUtils";

interface UserActivity {
  id: string;
  action:
    | "created"
    | "updated"
    | "password_reset"
    | "status_changed"
    | "deleted";
  user_name: string;
  user_email: string;
  performed_by: string;
  details?: string;
  changes?: any;
  timestamp: string;
  ip_address?: string;
  user_agent?: string;
}

interface UserActivityTrackerProps {
  className?: string;
}

export const UserActivityTracker: React.FC<UserActivityTrackerProps> = ({
  className,
}) => {
  const [activities, setActivities] = useState<UserActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);

  const fetchActivities = async () => {
    try {
      setLoading(true);
      setError(null);

      const token = localStorage.getItem("authToken");
      if (!token) {
        throw new Error("Authentication required");
      }

      const response = await axios.get("/api/admin/user-activities", {
        headers: { Authorization: `Bearer ${token}` },
        params: { limit: 15 }, // Get latest 15 activities
        timeout: 5000,
      });

      const activitiesData = response.data.activities || [];
      setActivities(activitiesData);
      setLastUpdate(new Date());
    } catch (err: any) {
      console.error("Failed to fetch user activities:", err);
      const errorMessage =
        err.response?.status === 401
          ? "Authentication expired"
          : "Failed to load activities";
      setError(errorMessage);

      // Don't show error toast for auth issues (handled elsewhere)
      if (err.response?.status !== 401) {
        toast.error(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  // Initial load and auto-refresh every 30 seconds
  useEffect(() => {
    fetchActivities();

    const interval = setInterval(() => {
      fetchActivities();
    }, 30000); // 30 seconds

    return () => clearInterval(interval);
  }, []);

  const getActivityIcon = (action: string) => {
    switch (action) {
      case "created":
        return <FiUserPlus className="h-4 w-4 text-green-600" />;
      case "updated":
        return <FiEdit2 className="h-4 w-4 text-blue-600" />;
      case "password_reset":
        return <FiKey className="h-4 w-4 text-orange-600" />;
      case "status_changed":
        return <FiToggleRight className="h-4 w-4 text-purple-600" />;
      default:
        return <FiUser className="h-4 w-4 text-gray-600" />;
    }
  };

  const getActivityLabel = (action: string) => {
    switch (action) {
      case "created":
        return "User Created";
      case "updated":
        return "User Updated";
      case "password_reset":
        return "Password Reset";
      case "status_changed":
        return "Status Changed";
      default:
        return "User Action";
    }
  };

  const getActivityColor = (action: string) => {
    switch (action) {
      case "created":
        return "bg-green-100 text-green-800 border-green-200";
      case "updated":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "password_reset":
        return "bg-orange-100 text-orange-800 border-orange-200";
      case "status_changed":
        return "bg-purple-100 text-purple-800 border-purple-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  return (
    <Card className={className}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center space-x-2 text-base">
              <FiClock className="h-4 w-4" />
              <span>Recent User Activity</span>
              {!error && (
                <FiWifi
                  className="h-3 w-3 text-green-500"
                  title="Auto-refreshing every 30s"
                />
              )}
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Latest user management actions
              {lastUpdate && !loading && (
                <span className="ml-2">
                  • Last updated: {lastUpdate.toLocaleTimeString()}
                </span>
              )}
            </p>
          </div>
          <button
            onClick={fetchActivities}
            disabled={loading}
            className="p-1 hover:bg-muted rounded"
            title="Refresh activities"
          >
            <FiRefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-80">
          <div className="space-y-3">
            {loading && activities.length === 0 && (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="flex items-start space-x-3 p-3 border rounded-lg"
                  >
                    <div className="h-4 w-4 bg-muted rounded animate-pulse" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-muted rounded animate-pulse w-3/4" />
                      <div className="h-3 bg-muted rounded animate-pulse w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {error && (
              <div className="text-center py-8">
                <FiClock className="h-12 w-12 text-red-500 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-red-700">
                  Connection Error
                </h3>
                <p className="text-red-600 mb-4">{error}</p>
                <button
                  onClick={fetchActivities}
                  className="px-4 py-2 bg-red-100 text-red-700 rounded hover:bg-red-200"
                >
                  Try Again
                </button>
              </div>
            )}

            {!loading &&
              !error &&
              activities.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-start space-x-3 p-3 border rounded-lg bg-card hover:bg-muted/50 transition-colors"
                >
                  <div className="flex-shrink-0 mt-0.5">
                    {getActivityIcon(activity.action)}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center space-x-2">
                      <Badge
                        variant="outline"
                        className={`text-xs ${getActivityColor(activity.action)}`}
                      >
                        {getActivityLabel(activity.action)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatRelativeTimeShort(activity.timestamp)}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <p className="text-sm font-medium text-foreground">
                        {activity.user_name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {activity.user_email}
                      </p>
                      {activity.details && (
                        <p className="text-xs text-muted-foreground">
                          {activity.details}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center space-x-1 text-xs text-muted-foreground">
                      <FiUser className="h-3 w-3" />
                      <span>by {activity.performed_by}</span>
                    </div>
                  </div>
                </div>
              ))}

            {!loading && !error && activities.length === 0 && (
              <div className="text-center py-8">
                <FiClock className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="text-lg font-medium">No Recent Activity</h3>
                <p className="text-muted-foreground">
                  User management activities will appear here.
                </p>
              </div>
            )}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
};
