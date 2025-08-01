import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FiLock, FiAlertTriangle } from "react-icons/fi";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";

interface ForcePasswordChangeDialogProps {
  isOpen: boolean;
  onPasswordChanged: () => void;
}

export const ForcePasswordChangeDialog: React.FC<
  ForcePasswordChangeDialogProps
> = ({ isOpen, onPasswordChanged }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const { updateUser, user } = useAuth();

  const handleChangePassword = async () => {
    // Validation
    if (!passwordForm.currentPassword) {
      toast.error("Please enter your current password");
      return;
    }

    if (!passwordForm.newPassword) {
      toast.error("Please enter a new password");
      return;
    }

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error("New passwords don't match");
      return;
    }

    if (passwordForm.newPassword.length < 8) {
      toast.error("Password must be at least 8 characters long");
      return;
    }

    if (passwordForm.currentPassword === passwordForm.newPassword) {
      toast.error("New password must be different from current password");
      return;
    }

    setIsLoading(true);

    // Create abort controller for request timeout
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => {
      abortController.abort();
    }, 10000); // 10 second timeout

    try {
      const token = localStorage.getItem("authToken");
      const response = await fetch("/api/profile/change-password", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
          forceChange: true, // Flag to indicate this is a forced change
        }),
        signal: abortController.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        // Reset form
        setPasswordForm({
          currentPassword: "",
          newPassword: "",
          confirmPassword: "",
        });

        // Update user context to remove force_password_change flag
        if (user) {
          updateUser({
            ...user,
            force_password_change: false,
          });
        }

        toast.success("Password changed successfully!");
        onPasswordChanged();
      } else {
        // Safely handle error response
        let errorMessage = "Failed to change password";
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorMessage;
        } catch (jsonError) {
          // If JSON parsing fails, use status text or default message
          errorMessage = response.statusText || errorMessage;
        }
        toast.error(errorMessage);
      }
    } catch (error: any) {
      console.error("Error changing password:", error);

      if (error.name === "AbortError") {
        toast.error("Request timed out. Please try again.");
      } else {
        toast.error("Failed to change password. Please try again.");
      }
    } finally {
      clearTimeout(timeoutId);
      setIsLoading(false);
    }
  };

  const handleInputChange = (
    field: keyof typeof passwordForm,
    value: string,
  ) => {
    setPasswordForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        // Allow closing if password was successfully changed or not loading
        if (!open && !isLoading) {
          onPasswordChanged?.();
        }
      }}
    >
      <DialogContent
        className="sm:max-w-[425px]"
        onPointerDownOutside={(e) => {
          // Prevent outside clicks only while loading
          if (isLoading) {
            e.preventDefault();
          }
        }}
      >
        <DialogHeader className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 rounded-full bg-amber-100 dark:bg-amber-900/20 flex items-center justify-center">
            <FiAlertTriangle className="h-6 w-6 text-amber-600 dark:text-amber-400" />
          </div>
          <DialogTitle className="text-xl text-center">
            Password Change Required
          </DialogTitle>
          <DialogDescription className="text-center">
            You must change your password before continuing. This is required
            for security purposes.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-6">
          <div>
            <Label
              htmlFor="currentPassword"
              className="flex items-center gap-2"
            >
              <FiLock className="h-4 w-4" />
              Current Password
            </Label>
            <Input
              id="currentPassword"
              type="password"
              placeholder="Enter your current password"
              value={passwordForm.currentPassword}
              onChange={(e) =>
                handleInputChange("currentPassword", e.target.value)
              }
              disabled={isLoading}
              className="mt-1"
            />
          </div>

          <div>
            <Label htmlFor="newPassword">New Password</Label>
            <Input
              id="newPassword"
              type="password"
              placeholder="Enter your new password"
              value={passwordForm.newPassword}
              onChange={(e) => handleInputChange("newPassword", e.target.value)}
              disabled={isLoading}
              className="mt-1"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Password must be at least 8 characters long
            </p>
          </div>

          <div>
            <Label htmlFor="confirmPassword">Confirm New Password</Label>
            <Input
              id="confirmPassword"
              type="password"
              placeholder="Confirm your new password"
              value={passwordForm.confirmPassword}
              onChange={(e) =>
                handleInputChange("confirmPassword", e.target.value)
              }
              disabled={isLoading}
              className="mt-1"
            />
          </div>

          <div className="pt-4">
            <Button
              onClick={handleChangePassword}
              disabled={
                isLoading ||
                !passwordForm.currentPassword ||
                !passwordForm.newPassword ||
                !passwordForm.confirmPassword
              }
              className="w-full"
            >
              {isLoading ? "Changing Password..." : "Change Password"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
