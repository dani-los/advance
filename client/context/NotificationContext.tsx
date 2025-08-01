import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
  useCallback,
  useRef,
} from "react";
import { useAuth } from "./AuthContext";

export interface Notification {
  id: string;
  title: string;
  message: string;
  type:
    | "share"
    | "upload"
    | "download"
    | "error"
    | "info"
    | "success"
    | "folder_created"
    | "storage_full"
    | "system"
    | "security"
    | "user_activity";
  severity?: "low" | "medium" | "high" | "critical";
  isRead: boolean;
  createdAt: Date;
  relatedFile?: {
    id: string;
    name: string;
  };
  relatedUser?: {
    id: string;
    name: string;
  };
  urgent?: boolean;
  autoExpire?: number; // milliseconds until auto-dismiss
  actions?: NotificationAction[];
}

export interface NotificationAction {
  label: string;
  action: () => void;
  variant?: "default" | "destructive" | "outline";
}

export interface TopbarAlert {
  id: string;
  message: string;
  type: "info" | "warning" | "error" | "success";
  urgent: boolean;
  autoExpire?: number;
  actions?: NotificationAction[];
}

interface NotificationContextType {
  notifications: Notification[];
  topbarAlerts: TopbarAlert[];
  unreadCount: number;
  isLoading: boolean;
  addNotification: (
    notification: Omit<Notification, "id" | "createdAt">,
  ) => void;
  addTopbarAlert: (alert: Omit<TopbarAlert, "id">) => void;
  markAsRead: (notificationIds: string[]) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  clearAll: () => Promise<void>;
  dismissTopbarAlert: (alertId: string) => void;
  refreshNotifications: () => Promise<void>;
  isConnected: boolean;
}

const NotificationContext = createContext<NotificationContextType | undefined>(
  undefined,
);

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error(
      "useNotifications must be used within a NotificationProvider",
    );
  }
  return context;
};

interface NotificationProviderProps {
  children: ReactNode;
}

const NotificationProviderInternal: React.FC<NotificationProviderProps> = ({
  children,
}) => {
  const { user, isAuthenticated } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [topbarAlerts, setTopbarAlerts] = useState<TopbarAlert[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isConnected, setIsConnected] = useState(true);

  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastFetchTimeRef = useRef<number>(0);
  const componentControllerRef = useRef<AbortController | null>(null);
  const isRequestInProgressRef = useRef<boolean>(false);

  // Enhanced polling with backoff for real-time updates
  const startPolling = useCallback(() => {
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
    }

    // Poll every 60 seconds for real-time updates (reduced frequency)
    pollingIntervalRef.current = setInterval(() => {
      if (isAuthenticated && user) {
        fetchNotifications(false); // Silent fetch for polling
      }
    }, 60000);
  }, [isAuthenticated, user]);

  const stopPolling = useCallback(() => {
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }
  }, []);

  // Check if notifications API is available
  const checkNotificationsAPI = useCallback(async () => {
    try {
      const token = localStorage.getItem("authToken");
      if (!token) return false;

      const response = await fetch("/api/notifications?limit=1", {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(5000), // 5 second timeout
      });

      return response.status !== 404;
    } catch (error) {
      console.log(
        "[Notifications] API not available:",
        error instanceof Error ? error.message : "Unknown error",
      );
      return false;
    }
  }, []);

  // Fetch notifications with retry logic
  const fetchNotifications = useCallback(
    async (showLoading = true) => {
      if (!isAuthenticated || !user) {
        setNotifications([]);
        setUnreadCount(0);
        return;
      }

      // Quick check if we're in a valid environment for API calls
      if (typeof window === "undefined" || !window.location) return;

      // Prevent concurrent requests
      if (isRequestInProgressRef.current) {
        console.log("[Notifications] Request already in progress, skipping...");
        return;
      }

      try {
        isRequestInProgressRef.current = true;
        if (showLoading) setIsLoading(true);

        const token = localStorage.getItem("authToken");
        if (!token) {
          setIsConnected(false);
          return;
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => {
          if (!controller.signal.aborted) {
            console.log(
              "[Notifications] Request timeout after 15s, aborting...",
            );
            controller.abort();
          }
        }, 15000);

        try {
          const response = await fetch("/api/notifications?limit=50", {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          });

          // Always clear timeout on successful response
          clearTimeout(timeoutId);

          if (response.ok) {
            const data = await response.json();
            const fetchedNotifications = (data.notifications || []).map(
              (n: any) => {
                // Parse timestamp with validation
                const timestamp = n.createdAt || n.created_at;
                let createdAt: Date;

                if (timestamp) {
                  createdAt = new Date(timestamp);
                  // If invalid, use current time as fallback
                  if (isNaN(createdAt.getTime())) {
                    console.warn(
                      "Invalid notification timestamp:",
                      timestamp,
                      "for notification:",
                      n.id,
                    );
                    createdAt = new Date();
                  }
                } else {
                  console.warn("Missing timestamp for notification:", n.id);
                  createdAt = new Date();
                }

                return {
                  ...n,
                  createdAt,
                };
              },
            );

            setNotifications(fetchedNotifications);
            setUnreadCount(data.unreadCount || 0);
            setIsConnected(true);
            lastFetchTimeRef.current = Date.now();

            // Check for urgent notifications and show as topbar alerts
            const urgentNotifications = fetchedNotifications.filter(
              (n: Notification) => n.urgent && !n.isRead,
            );

            urgentNotifications.forEach((notification: Notification) => {
              addTopbarAlert({
                message: `${notification.title}: ${notification.message}`,
                type:
                  notification.severity === "critical" ? "error" : "warning",
                urgent: true,
                autoExpire: notification.autoExpire || 10000,
              });
            });
          } else {
            setIsConnected(false);
          }
        } catch (fetchError) {
          // Handle AbortError silently - don't throw or log
          if (
            fetchError instanceof Error &&
            (fetchError.name === "AbortError" ||
              fetchError.message.includes("signal is aborted"))
          ) {
            console.log(
              "[Notifications] Request was aborted (timeout or cleanup)",
            );
            return;
          }

          // Handle fetch failures gracefully
          if (
            fetchError instanceof Error &&
            (fetchError.message.includes("Failed to fetch") ||
              fetchError.message.includes("NetworkError") ||
              fetchError.name === "TypeError")
          ) {
            console.log("[Notifications] Network error, setting offline mode");
            setIsConnected(false);
            setNotifications([]);
            setUnreadCount(0);
            return;
          }

          setIsConnected(false);
          // Continue to the main catch block for other errors
          throw fetchError;
        } finally {
          // Always clear timeout to prevent memory leaks
          clearTimeout(timeoutId);
        }
      } catch (error) {
        // Handle AbortError silently - don't log errors for aborted requests
        if (
          error instanceof Error &&
          (error.name === "AbortError" ||
            error.message.includes("signal is aborted"))
        ) {
          console.log("[Notifications] Outer catch: Request was aborted");
          return;
        }
        setIsConnected(false);

        // Handle specific network errors more gracefully
        if (
          error instanceof Error &&
          (error.message.includes("Failed to fetch") ||
            error.message.includes("NetworkError") ||
            error.name === "TypeError")
        ) {
          // Network error - fail silently, don't spam console
          console.log(
            "[Notifications] Network error, disabling notifications polling",
          );
          setNotifications([]);
          setUnreadCount(0);
          // Stop polling on network errors to prevent spam
          stopPolling();
          return;
        }

        // Silent error handling for polling requests
        if (showLoading) {
          console.warn("Failed to fetch notifications:", error);
        }
      } finally {
        if (showLoading) setIsLoading(false);
        isRequestInProgressRef.current = false;
      }
    },
    [isAuthenticated, user],
  );

  // Add local notification (for real-time updates)
  const addNotification = useCallback(
    (notificationData: Omit<Notification, "id" | "createdAt">) => {
      const newNotification: Notification = {
        ...notificationData,
        id: crypto.randomUUID(),
        createdAt: new Date(),
      };

      setNotifications((prev) => [newNotification, ...prev]);
      if (!newNotification.isRead) {
        setUnreadCount((prev) => prev + 1);
      }

      // Show urgent notifications as topbar alerts
      if (newNotification.urgent) {
        addTopbarAlert({
          message: `${newNotification.title}: ${newNotification.message}`,
          type: newNotification.severity === "critical" ? "error" : "warning",
          urgent: true,
          autoExpire: newNotification.autoExpire || 8000,
        });
      }
    },
    [],
  );

  // Add topbar alert
  const addTopbarAlert = useCallback((alertData: Omit<TopbarAlert, "id">) => {
    const newAlert: TopbarAlert = {
      ...alertData,
      id: crypto.randomUUID(),
    };

    setTopbarAlerts((prev) => [newAlert, ...prev.slice(0, 2)]); // Max 3 alerts

    // Auto-dismiss after specified time
    if (newAlert.autoExpire) {
      setTimeout(() => {
        dismissTopbarAlert(newAlert.id);
      }, newAlert.autoExpire);
    }
  }, []);

  // Dismiss topbar alert
  const dismissTopbarAlert = useCallback((alertId: string) => {
    setTopbarAlerts((prev) => prev.filter((alert) => alert.id !== alertId));
  }, []);

  // Mark notifications as read
  const markAsRead = useCallback(async (notificationIds: string[]) => {
    try {
      const token = localStorage.getItem("authToken");
      if (!token) return;

      const response = await fetch("/api/notifications/mark-read", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ notificationIds }),
      });

      if (response.ok) {
        const data = await response.json();
        setUnreadCount(data.unreadCount || 0);
        setNotifications((prev) =>
          prev.map((n) =>
            notificationIds.includes(n.id) ? { ...n, isRead: true } : n,
          ),
        );
      }
    } catch (error) {
      console.warn("Failed to mark notifications as read:", error);
    }
  }, []);

  // Mark all notifications as read
  const markAllAsRead = useCallback(async () => {
    try {
      const token = localStorage.getItem("authToken");
      if (!token) return;

      const response = await fetch("/api/notifications/mark-all-read", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        setUnreadCount(0);
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      }
    } catch (error) {
      console.warn("Failed to mark all notifications as read:", error);
    }
  }, []);

  // Clear all notifications
  const clearAll = useCallback(async () => {
    try {
      const token = localStorage.getItem("authToken");
      if (!token) return;

      const response = await fetch("/api/notifications/clear-all", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        setNotifications([]);
        setUnreadCount(0);
      }
    } catch (error) {
      console.warn("Failed to clear notifications:", error);
    }
  }, []);

  // Refresh notifications manually
  const refreshNotifications = useCallback(async () => {
    await fetchNotifications(true);
  }, [fetchNotifications]);

  // Initialize and start polling when user is authenticated
  useEffect(() => {
    // Create component-level AbortController
    componentControllerRef.current = new AbortController();

    if (isAuthenticated && user) {
      // Add delay to prevent race conditions with auth and check API availability
      const timeoutId = setTimeout(async () => {
        console.log(
          "[Notifications] Checking API availability for user:",
          user.id,
        );

        // Check if notifications API is available
        const apiAvailable = await checkNotificationsAPI();

        if (apiAvailable) {
          console.log(
            "[Notifications] API available, starting notification system",
          );
          fetchNotifications(true);
          startPolling();
        } else {
          console.log(
            "[Notifications] API not available, running in offline mode",
          );
          setIsConnected(false);
          setNotifications([]);
          setUnreadCount(0);
        }
      }, 5000); // Increased delay to 5 seconds to allow backend to fully start

      return () => {
        clearTimeout(timeoutId);
        stopPolling();
        componentControllerRef.current?.abort();
      };
    } else {
      stopPolling();
      setNotifications([]);
      setUnreadCount(0);
      setTopbarAlerts([]);

      return () => {
        stopPolling();
        // Abort any ongoing requests when component unmounts
        if (componentControllerRef.current) {
          componentControllerRef.current.abort();
        }
      };
    }
  }, [
    isAuthenticated,
    user,
    fetchNotifications,
    startPolling,
    stopPolling,
    checkNotificationsAPI,
  ]);

  // Handle page visibility for efficient polling
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else if (isAuthenticated && user) {
        // Refresh when page becomes visible if it's been a while
        const timeSinceLastFetch = Date.now() - lastFetchTimeRef.current;
        if (timeSinceLastFetch > 60000) {
          // 60 seconds
          fetchNotifications(false);
        }
        startPolling();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isAuthenticated, user, fetchNotifications, startPolling, stopPolling]);

  const value = {
    notifications,
    topbarAlerts,
    unreadCount,
    isLoading,
    addNotification,
    addTopbarAlert,
    markAsRead,
    markAllAsRead,
    clearAll,
    dismissTopbarAlert,
    refreshNotifications,
    isConnected,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

// Error boundary wrapper to prevent notification issues from crashing the app
export const NotificationProvider: React.FC<NotificationProviderProps> = ({
  children,
}) => {
  try {
    return (
      <NotificationProviderInternal>{children}</NotificationProviderInternal>
    );
  } catch (error) {
    console.warn(
      "[Notifications] Provider error, running without notifications:",
      error,
    );
    return <>{children}</>;
  }
};
