import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  FiShield,
  FiLock,
  FiUnlock,
  FiAlertTriangle,
  FiEye,
  FiRefreshCw,
  FiSearch,
  FiClock,
  FiUser,
} from "react-icons/fi";
import { toast } from "sonner";
import axios from "axios";

interface LockedAccount {
  id: string;
  name: string;
  email: string;
  department: string;
  failed_attempts: number;
  locked_at: string;
  locked_until: string;
  last_failed_login: string;
  time_remaining_ms: number;
  time_remaining_minutes: number;
  can_auto_unlock: boolean;
}

interface SecurityStats {
  total_locked_accounts: number;
  failed_attempts_today: number;
  security_alerts_today: number;
  most_targeted_accounts: Array<{
    email: string;
    attempts: number;
  }>;
}

export const SecurityDashboard: React.FC = () => {
  const [lockedAccounts, setLockedAccounts] = useState<LockedAccount[]>([]);
  const [securityStats, setSecurityStats] = useState<SecurityStats>({
    total_locked_accounts: 0,
    failed_attempts_today: 0,
    security_alerts_today: 0,
    most_targeted_accounts: [],
  });

  const [loading, setLoading] = useState(true);
  const [unlockingUser, setUnlockingUser] = useState<string | null>(null);

  useEffect(() => {
    loadSecurityData();

    // Auto-refresh every 30 seconds
    const interval = setInterval(loadSecurityData, 30000);
    return () => clearInterval(interval);
  }, []);

  const loadSecurityData = async () => {
    try {
      setLoading(true);
      await loadLockedAccounts();
    } catch (error) {
      console.error("Failed to load security data:", error);
      toast.error("Failed to load security data");
    } finally {
      setLoading(false);
    }
  };

  const loadLockedAccounts = async () => {
    try {
      const token = localStorage.getItem("authToken");
      const response = await axios.get("/api/admin/security/locked-accounts", {
        headers: { Authorization: `Bearer ${token}` },
      });

      const accounts = response.data.locked_accounts || [];
      setLockedAccounts(accounts);
      // Recalculate stats after locked accounts are updated
      calculateSecurityStats(accounts);
    } catch (error: any) {
      console.error("Failed to load locked accounts:", error);
      if (error.response?.status !== 404) {
        toast.error("Failed to load locked accounts");
      }
    }
  };

  const calculateSecurityStats = (accounts = lockedAccounts) => {
    // Calculate stats based on locked accounts data
    const today = new Date().toDateString();

    // Count accounts locked today
    const accountsLockedToday = accounts.filter((account) => {
      if (!account.locked_at) return false;
      try {
        return new Date(account.locked_at).toDateString() === today;
      } catch {
        return false;
      }
    }).length;

    // Calculate most targeted accounts from locked accounts
    const mostTargeted = accounts
      .filter((account) => account.failed_attempts > 0)
      .sort((a, b) => b.failed_attempts - a.failed_attempts)
      .slice(0, 5)
      .map((account) => ({
        email: account.email,
        attempts: account.failed_attempts,
      }));

    const stats = {
      total_locked_accounts: accounts.length,
      failed_attempts_today: accountsLockedToday,
      security_alerts_today: accountsLockedToday,
      most_targeted_accounts: mostTargeted,
    };

    setSecurityStats(stats);
  };

  const unlockAccount = async (user: LockedAccount) => {
    try {
      setUnlockingUser(user.id);
      const token = localStorage.getItem("authToken");

      await axios.post(
        `/api/admin/security/unlock-account/${user.id}`,
        {},
        { headers: { Authorization: `Bearer ${token}` } },
      );

      toast.success(`Account unlocked successfully for ${user.name}`);
      await loadLockedAccounts();
    } catch (error: any) {
      console.error("Failed to unlock account:", error);
      toast.error(error.response?.data?.error || "Failed to unlock account");
    } finally {
      setUnlockingUser(null);
    }
  };

  const resetFailedAttempts = async (user: LockedAccount) => {
    try {
      const token = localStorage.getItem("authToken");

      await axios.post(
        `/api/admin/security/reset-attempts/${user.id}`,
        {},
        { headers: { Authorization: `Bearer ${token}` } },
      );

      toast.success(`Failed attempts reset for ${user.name}`);
      await loadLockedAccounts();
    } catch (error: any) {
      console.error("Failed to reset attempts:", error);
      toast.error(error.response?.data?.error || "Failed to reset attempts");
    }
  };

  const formatTimeRemaining = (minutes: number) => {
    if (minutes <= 0) return "Can unlock now";
    if (minutes < 60) return `${minutes}m remaining`;
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${hours}h ${mins}m remaining`;
  };

  const getRelativeTime = (dateString: string | null | undefined) => {
    if (!dateString) return "";

    try {
      const date = new Date(dateString);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffMins = Math.floor(diffMs / (1000 * 60));
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

      if (diffMins < 1) return "Now";
      if (diffMins < 60) return `${diffMins}m ago`;
      if (diffHours < 24) return `${diffHours}h ago`;
      if (diffDays < 7) return `${diffDays}d ago`;
      return "";
    } catch {
      return "";
    }
  };

  const formatDate = (dateString: string | null | undefined) => {
    if (
      !dateString ||
      dateString === "" ||
      dateString === "null" ||
      dateString === "undefined"
    ) {
      return "Unknown";
    }

    try {
      // Handle different date formats
      let date: Date;

      if (typeof dateString === "string") {
        // If it's a timestamp in milliseconds (string of numbers)
        if (/^\d+$/.test(dateString)) {
          date = new Date(parseInt(dateString));
        }
        // If it's a Unix timestamp (10 digits)
        else if (/^\d{10}$/.test(dateString)) {
          date = new Date(parseInt(dateString) * 1000);
        }
        // Standard date string
        else {
          date = new Date(dateString);
        }
      } else {
        date = new Date(dateString as any);
      }

      if (isNaN(date.getTime())) {
        return "Unknown time";
      }

      return date.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch (error) {
      console.error("Date formatting error:", error, "for value:", dateString);
      return "Date Error";
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Security Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Locked Accounts
                </p>
                <p className="text-2xl font-bold text-red-600">
                  {securityStats.total_locked_accounts}
                </p>
              </div>
              <FiLock className="h-8 w-8 text-red-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Failed Attempts Today
                </p>
                <p className="text-2xl font-bold text-orange-600">
                  {securityStats.failed_attempts_today}
                </p>
              </div>
              <FiAlertTriangle className="h-8 w-8 text-orange-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  Security Alerts
                </p>
                <p className="text-2xl font-bold text-red-600">
                  {securityStats.security_alerts_today}
                </p>
              </div>
              <FiShield className="h-8 w-8 text-red-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  System Status
                </p>
                <p className="text-2xl font-bold text-green-600">Secure</p>
              </div>
              <FiShield className="h-8 w-8 text-green-600" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Locked Accounts */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center">
              <FiLock className="h-5 w-5 mr-2" />
              Locked Accounts ({lockedAccounts.length})
            </div>
            <Button variant="outline" size="sm" onClick={loadLockedAccounts}>
              <FiRefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </Button>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {lockedAccounts.length === 0 ? (
            <div className="text-center py-8">
              <FiUnlock className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">No locked accounts</p>
            </div>
          ) : (
            <div className="space-y-4">
              {lockedAccounts.map((account) => (
                <div
                  key={account.id}
                  className="flex items-center justify-between p-4 border rounded-lg"
                >
                  <div className="flex-1">
                    <div className="flex items-center space-x-2">
                      <FiUser className="h-4 w-4" />
                      <span className="font-medium">{account.name}</span>
                      <span className="text-muted-foreground">
                        ({account.email})
                      </span>
                    </div>
                    <div className="text-sm text-muted-foreground mt-1">
                      <span>Department: {account.department}</span>
                      <span className="mx-2">•</span>
                      <span>Failed attempts: {account.failed_attempts}</span>
                      <span className="mx-2">•</span>
                      <span>Locked: {formatDate(account.locked_at)}</span>
                    </div>
                    <div className="flex items-center mt-2">
                      <FiClock className="h-4 w-4 mr-1" />
                      <span className="text-sm">
                        {formatTimeRemaining(account.time_remaining_minutes)}
                      </span>
                    </div>
                  </div>
                  <div className="flex space-x-2">
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="outline" size="sm">
                          <FiUnlock className="h-4 w-4 mr-1" />
                          Unlock
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Unlock Account</AlertDialogTitle>
                          <AlertDialogDescription>
                            Are you sure you want to unlock the account for{" "}
                            {account.name} ({account.email})? This will
                            immediately restore their access to the system.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => unlockAccount(account)}
                            disabled={unlockingUser === account.id}
                          >
                            {unlockingUser === account.id
                              ? "Unlocking..."
                              : "Unlock Account"}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
