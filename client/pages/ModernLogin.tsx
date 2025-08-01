import React, {
  useRef,
  useMemo,
  useCallback,
  lazy,
  Suspense,
  memo,
} from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { FiMail, FiLock, FiShield, FiEye, FiEyeOff } from "react-icons/fi";
import ReCAPTCHA from "react-google-recaptcha";
import { useLogin } from "@/hooks/useLogin";
import { LoginErrorBoundary } from "@/components/auth/LoginErrorBoundary";

// Lazy load heavy components for better performance
const ForgotPasswordDialog = lazy(() =>
  import("@/components/auth/ForgotPasswordDialog").then((module) => ({
    default: module.ForgotPasswordDialog,
  })),
);

const MaintenanceNotificationDialog = lazy(() =>
  import("@/components/ui/MaintenanceNotificationDialog").then((module) => ({
    default: module.MaintenanceNotificationDialog,
  })),
);

// Memoized loading spinner component
const LoadingSpinner = memo(() => (
  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2" />
));

LoadingSpinner.displayName = "LoadingSpinner";

// Memoized logo component with optimized loading
const LogoComponent = memo(() => (
  <img
    src="https://cdn.builder.io/api/v1/image/assets%2F616b42c7fd664d10b7d156780dc4ebd2%2Ff5373fef9ea44fc6a09da40250468370?format=webp&width=200"
    alt="Addis Ababa City Admin Logo"
    className="h-20 w-20 object-contain"
    loading="lazy"
    decoding="async"
    onError={(e) => {
      // Fallback to a placeholder if image fails to load
      (e.target as HTMLImageElement).style.display = "none";
    }}
  />
));

LogoComponent.displayName = "LogoComponent";

// Main Login component
const ModernLoginComponent: React.FC = () => {
  const [searchParams] = useSearchParams();
  const isAdminMode = useMemo(
    () => searchParams.get("admin") === "true",
    [searchParams],
  );

  const { state, dispatch, handleSubmit } = useLogin(isAdminMode);
  const [showPassword, setShowPassword] = React.useState(false);
  const recaptchaRef = useRef<ReCAPTCHA>(null);

  // Memoized style classes to prevent recalculation
  const containerClassName = useMemo(
    () =>
      `min-h-screen flex items-center justify-center p-4 ${
        isAdminMode
          ? "bg-gradient-to-br from-orange-50 via-background to-red-50"
          : "bg-gradient-to-br from-primary/5 via-background to-accent/5"
      }`,
    [isAdminMode],
  );

  const cardClassName = useMemo(
    () => `border-0 shadow-2xl ${isAdminMode ? "border-orange-200" : ""}`,
    [isAdminMode],
  );

  const titleClassName = useMemo(
    () =>
      `text-2xl font-bold text-center ${isAdminMode ? "text-orange-800" : ""}`,
    [isAdminMode],
  );

  const subtitleClassName = useMemo(
    () =>
      `text-center ${
        isAdminMode ? "text-orange-600" : "text-muted-foreground"
      }`,
    [isAdminMode],
  );

  // Memoized reCAPTCHA handlers
  const handleRecaptchaChange = useCallback(
    (token: string | null) => {
      dispatch({ type: "SET_FIELD", field: "recaptchaToken", value: token });
      if (token && state.errors.recaptcha) {
        dispatch({ type: "SET_ERROR", field: "recaptcha", error: "" });
      }
    },
    [dispatch, state.errors.recaptcha],
  );

  const handleRecaptchaExpired = useCallback(() => {
    dispatch({ type: "SET_FIELD", field: "recaptchaToken", value: null });
  }, [dispatch]);

  const handleRecaptchaError = useCallback(() => {
    dispatch({ type: "SET_FIELD", field: "recaptchaToken", value: null });
    dispatch({
      type: "SET_ERROR",
      field: "recaptcha",
      error: "reCAPTCHA failed to load",
    });
  }, [dispatch]);

  // Memoized input handlers
  const handleEmailChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      dispatch({ type: "SET_FIELD", field: "email", value: e.target.value });
      if (state.errors.email) {
        dispatch({ type: "SET_ERROR", field: "email", error: "" });
      }
    },
    [dispatch, state.errors.email],
  );

  const handlePasswordChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      dispatch({ type: "SET_FIELD", field: "password", value: e.target.value });
      if (state.errors.password) {
        dispatch({ type: "SET_ERROR", field: "password", error: "" });
      }
    },
    [dispatch, state.errors.password],
  );

  const handleRememberMeChange = useCallback(
    (checked: boolean) => {
      dispatch({ type: "SET_FIELD", field: "rememberMe", value: checked });
    },
    [dispatch],
  );

  const handleForgotPasswordClick = useCallback(() => {
    dispatch({ type: "SET_FIELD", field: "showForgotPassword", value: true });
  }, [dispatch]);

  return (
    <div className={containerClassName}>
      <div className="w-full max-w-md">
        {/* Logo and Brand */}
        <div className="flex flex-col items-center mb-8">
          <div className="flex h-20 w-20 items-center justify-center mb-4">
            <LogoComponent />
          </div>
          <h1 className="text-2xl font-bold bg-gradient-to-r from-primary to-blue-600 bg-clip-text text-transparent text-center leading-tight">
            Addis Ababa City Admin
            <br />
            Landholding Registration and Information Agency
          </h1>
          <p className="text-muted-foreground text-center mt-3 text-sm">
            Digital Landholding Registration System
          </p>
        </div>

        <Card className={cardClassName}>
          <CardHeader className="space-y-1 pb-6">
            {isAdminMode && (
              <div className="flex items-center justify-center mb-2">
                <div className="bg-orange-100 p-3 rounded-full">
                  <FiShield className="h-8 w-8 text-orange-600" />
                </div>
              </div>
            )}
            <CardTitle className={titleClassName}>
              {isAdminMode ? "Admin Access" : "Welcome Back"}
            </CardTitle>
            <p className={subtitleClassName}>
              {isAdminMode
                ? "System is under maintenance. Admin access only."
                : "Sign in to your account to continue"}
            </p>
            {isAdminMode && (
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 mt-4">
                <div className="flex items-center">
                  <FiShield className="h-4 w-4 text-orange-600 mr-2" />
                  <span className="text-sm text-orange-700 font-medium">
                    Maintenance Mode Active
                  </span>
                </div>
                <p className="text-xs text-orange-600 mt-1">
                  Only administrators can access the system during maintenance.
                </p>
              </div>
            )}
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Email Field */}
              <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <div className="relative">
                  <FiMail className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="Enter your email"
                    value={state.email}
                    onChange={handleEmailChange}
                    required
                    className={`pl-10 ${
                      state.errors.email ? "border-red-500" : ""
                    }`}
                    disabled={state.isLoading}
                  />
                </div>
                {state.errors.email && (
                  <p className="text-sm text-red-500 mt-1">
                    {state.errors.email}
                  </p>
                )}
              </div>

              {/* Password Field */}
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <FiLock className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={state.password}
                    onChange={handlePasswordChange}
                    required
                    className={`pl-10 pr-10 ${
                      state.errors.password ? "border-red-500" : ""
                    }`}
                    disabled={state.isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    disabled={state.isLoading}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showPassword ? (
                      <FiEyeOff className="h-4 w-4" />
                    ) : (
                      <FiEye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {state.errors.password && (
                  <p className="text-sm text-red-500 mt-1">
                    {state.errors.password}
                  </p>
                )}
              </div>

              {/* Remember Me and Forgot Password */}
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="remember"
                    checked={state.rememberMe}
                    onCheckedChange={handleRememberMeChange}
                    disabled={state.isLoading}
                  />
                  <Label htmlFor="remember" className="text-sm">
                    Remember me
                  </Label>
                </div>
                <Button
                  type="button"
                  variant="link"
                  className="px-0 h-auto text-sm"
                  onClick={handleForgotPasswordClick}
                  disabled={state.isLoading}
                >
                  Forgot password?
                </Button>
              </div>

              {/* reCAPTCHA */}
              <div className="flex items-center justify-center flex-col">
                <ReCAPTCHA
                  ref={recaptchaRef}
                  sitekey="6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI"
                  onChange={handleRecaptchaChange}
                  onExpired={handleRecaptchaExpired}
                  onError={handleRecaptchaError}
                  theme="light"
                />
                {state.errors.recaptcha && (
                  <p className="text-sm text-red-500 mt-2">
                    {state.errors.recaptcha}
                  </p>
                )}
              </div>

              {/* Submit Button */}
              <Button
                type="submit"
                className="w-full"
                disabled={state.isLoading || !state.recaptchaToken}
              >
                {state.isLoading ? (
                  <>
                    <LoadingSpinner />
                    Signing in...
                  </>
                ) : (
                  "Sign In"
                )}
              </Button>

              {/* General Errors */}
              {state.errors.general && (
                <p className="text-sm text-red-500 text-center">
                  {state.errors.general}
                </p>
              )}
            </form>

            <div className="mt-6 text-center">
              <p className="text-xs text-muted-foreground">
                Contact your administrator for account access
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="mt-8 text-center">
          <p className="text-xs text-muted-foreground">
            © 2025 Addis Ababa City Admin Landholding Registration and
            Information Agency • All rights reserved
          </p>
        </div>

        {/* Lazy-loaded dialogs */}
        <Suspense fallback={null}>
          <ForgotPasswordDialog
            open={state.showForgotPassword}
            onOpenChange={(open) =>
              dispatch({
                type: "SET_FIELD",
                field: "showForgotPassword",
                value: open,
              })
            }
          />
        </Suspense>

        <Suspense fallback={null}>
          <MaintenanceNotificationDialog
            open={state.showMaintenanceDialog}
            onOpenChange={(open) =>
              dispatch({
                type: "SET_FIELD",
                field: "showMaintenanceDialog",
                value: open,
              })
            }
            message={state.maintenanceMessage}
          />
        </Suspense>
      </div>
    </div>
  );
};

// Export wrapped with error boundary
export const ModernLogin: React.FC = () => (
  <LoginErrorBoundary>
    <ModernLoginComponent />
  </LoginErrorBoundary>
);

export default ModernLogin;
