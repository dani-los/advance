import React, { useState, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { ForcePasswordChangeDialog } from "./ForcePasswordChangeDialog";

interface PasswordChangeControllerProps {
  children: React.ReactNode;
}

export const PasswordChangeController: React.FC<PasswordChangeControllerProps> = ({
  children,
}) => {
  const { user, refreshAuth } = useAuth();
  const [showPasswordChangeDialog, setShowPasswordChangeDialog] = useState(false);

  useEffect(() => {
    // Check if user needs to change password
    if (user && user.force_password_change === true) {
      setShowPasswordChangeDialog(true);
    } else {
      setShowPasswordChangeDialog(false);
    }
  }, [user]);

  const handlePasswordChanged = async () => {
    setShowPasswordChangeDialog(false);
    // Refresh auth to get updated user data
    await refreshAuth();
  };

  // If password change is required, don't render children until password is changed
  if (user && user.force_password_change === true) {
    return (
      <>
        <ForcePasswordChangeDialog
          isOpen={showPasswordChangeDialog}
          onPasswordChanged={handlePasswordChanged}
        />
        {/* Optional: Show a minimal loading/waiting state */}
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="text-center">
            <h2 className="text-xl font-semibold mb-2">Password Change Required</h2>
            <p className="text-muted-foreground">
              Please change your password to continue using the system.
            </p>
          </div>
        </div>
      </>
    );
  }

  // Normal flow - render children
  return <>{children}</>;
};
