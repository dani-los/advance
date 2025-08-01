import { useReducer, useRef, useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

// State management types
interface LoginState {
  email: string;
  password: string;
  rememberMe: boolean;
  isLoading: boolean;
  showForgotPassword: boolean;
  showMaintenanceDialog: boolean;
  maintenanceMessage: string;
  recaptchaToken: string | null;
  errors: Record<string, string>;
  attempts: number;
  lastAttempt: number | null;
  accountLocked: boolean;
  attemptsRemaining?: number;
  lockoutDuration?: number;
}

type LoginAction =
  | { type: "SET_FIELD"; field: keyof LoginState; value: any }
  | { type: "SET_LOADING"; loading: boolean }
  | { type: "SET_ERROR"; field: string; error: string }
  | { type: "CLEAR_ERRORS" }
  | { type: "RESET_FORM" }
  | { type: "SHOW_MAINTENANCE"; message: string }
  | { type: "INCREMENT_ATTEMPTS" }
  | { type: "RESET_ATTEMPTS" };

const initialState: LoginState = {
  email: "",
  password: "",
  rememberMe: false,
  isLoading: false,
  showForgotPassword: false,
  showMaintenanceDialog: false,
  maintenanceMessage: "",
  recaptchaToken: null,
  errors: {},
  attempts: 0,
  lastAttempt: null,
  accountLocked: false,
  attemptsRemaining: undefined,
  lockoutDuration: undefined,
};

const loginReducer = (state: LoginState, action: LoginAction): LoginState => {
  switch (action.type) {
    case "SET_FIELD":
      return { ...state, [action.field]: action.value };
    case "SET_LOADING":
      return { ...state, isLoading: action.loading };
    case "SET_ERROR":
      return {
        ...state,
        errors: { ...state.errors, [action.field]: action.error },
      };
    case "CLEAR_ERRORS":
      return { ...state, errors: {} };
    case "RESET_FORM":
      return { ...initialState, attempts: state.attempts };
    case "SHOW_MAINTENANCE":
      return {
        ...state,
        showMaintenanceDialog: true,
        maintenanceMessage: action.message,
        isLoading: false,
      };
    case "INCREMENT_ATTEMPTS":
      return {
        ...state,
        attempts: state.attempts + 1,
        lastAttempt: Date.now(),
      };
    case "RESET_ATTEMPTS":
      return { ...state, attempts: 0, lastAttempt: null };
    default:
      return state;
  }
};

export function useLogin(isAdminMode: boolean = false) {
  const [state, dispatch] = useReducer(loginReducer, initialState);
  const abortControllerRef = useRef<AbortController | null>(null);
  const { login } = useAuth();
  const navigate = useNavigate();

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Rate limiting - block if too many attempts
  const isRateLimited = useCallback(() => {
    const MAX_ATTEMPTS = 5;
    const RATE_LIMIT_WINDOW = 15 * 60 * 1000; // 15 minutes

    if (state.attempts >= MAX_ATTEMPTS) {
      const timeSinceLastAttempt = state.lastAttempt
        ? Date.now() - state.lastAttempt
        : 0;
      if (timeSinceLastAttempt < RATE_LIMIT_WINDOW) {
        const remainingTime = Math.ceil(
          (RATE_LIMIT_WINDOW - timeSinceLastAttempt) / 1000 / 60,
        );
        toast.error(
          `Too many login attempts. Please try again in ${remainingTime} minutes.`,
        );
        return true;
      } else {
        dispatch({ type: "RESET_ATTEMPTS" });
      }
    }
    return false;
  }, [state.attempts, state.lastAttempt]);

  // Form validation with advanced patterns
  const validateForm = useCallback(() => {
    dispatch({ type: "CLEAR_ERRORS" });

    const errors: Record<string, string> = {};

    // Email validation
    if (!state.email) {
      errors.email = "Email is required";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email)) {
      errors.email = "Invalid email format";
    } else if (state.email.length > 254) {
      errors.email = "Email is too long";
    }

    // Password validation
    if (!state.password) {
      errors.password = "Password is required";
    } else if (state.password.length < 6) {
      errors.password = "Password must be at least 6 characters";
    } else if (state.password.length > 128) {
      errors.password = "Password is too long";
    }

    // reCAPTCHA validation
    if (!state.recaptchaToken) {
      errors.recaptcha = "Please complete reCAPTCHA verification";
    }

    // Check for suspicious patterns
    if (state.email && state.password) {
      const suspiciousPatterns = [
        /script/i,
        /select.*from/i,
        /union.*select/i,
        /<script/i,
        /javascript:/i,
      ];

      const isSuspicious = suspiciousPatterns.some(
        (pattern) => pattern.test(state.email) || pattern.test(state.password),
      );

      if (isSuspicious) {
        errors.general = "Invalid input detected";
      }
    }

    Object.entries(errors).forEach(([field, error]) => {
      dispatch({ type: "SET_ERROR", field, error });
    });

    return Object.keys(errors).length === 0;
  }, [state.email, state.password, state.recaptchaToken]);

  // Advanced form submission with comprehensive error handling
  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();

      // Rate limiting check
      if (isRateLimited()) {
        return;
      }

      // Form validation
      if (!validateForm()) {
        return;
      }

      // Start loading
      dispatch({ type: "SET_LOADING", loading: true });
      dispatch({ type: "INCREMENT_ATTEMPTS" });

      // Abort any previous requests
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      try {
        // Maintenance mode demo
        if (state.email === "test@maintenance.com") {
          dispatch({
            type: "SHOW_MAINTENANCE",
            message:
              "System is currently under maintenance for scheduled updates. We apologize for any inconvenience and appreciate your patience.",
          });
          return;
        }

        // Attempt login with timeout
        const loginPromise = login(
          state.email,
          state.password,
          state.recaptchaToken!,
          state.rememberMe,
        );
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("Login timeout")), 15000);
        });

        const result = await Promise.race([loginPromise, timeoutPromise]);

        if (result.success) {
          // Admin mode validation
          if (isAdminMode && result.user?.role !== "admin") {
            toast.error("Access denied. Admin privileges required.");
            dispatch({ type: "SET_FIELD", field: "email", value: "" });
            dispatch({ type: "SET_FIELD", field: "password", value: "" });
            return;
          }

          // Success feedback
          toast.success("Login successful!");
          dispatch({ type: "RESET_ATTEMPTS" });

          // Navigate
          if (result.user?.role === "admin") {
            navigate("/admin", { replace: true });
          } else {
            navigate("/", { replace: true });
          }
        } else {
          // Handle specific error types
          if (result.error?.includes("maintenance")) {
            dispatch({
              type: "SHOW_MAINTENANCE",
              message:
                result.error ||
                "System is currently under maintenance. Please check back later.",
            });
          } else if (result.error?.includes("credentials")) {
            dispatch({
              type: "SET_ERROR",
              field: "password",
              error: "Invalid email or password",
            });
          } else if (result.error?.includes("disabled")) {
            dispatch({
              type: "SET_ERROR",
              field: "email",
              error: "Account is disabled. Contact administrator.",
            });
          } else if (result.accountLocked) {
            // Handle account lockout
            dispatch({
              type: "SET_FIELD",
              field: "accountLocked",
              value: true,
            });
            dispatch({
              type: "SET_FIELD",
              field: "lockoutDuration",
              value: result.lockoutDuration,
            });
            const minutes = result.lockoutDuration
              ? Math.ceil(result.lockoutDuration / 60000)
              : 30;
            toast.error(
              `🔒 Account temporarily locked due to multiple failed attempts. Please try again in ${minutes} minutes or contact your administrator.`,
              { duration: 8000 },
            );
            dispatch({
              type: "SET_ERROR",
              field: "general",
              error: `Account is temporarily locked. Try again in ${minutes} minutes.`,
            });
          } else if (result.attemptsRemaining !== undefined) {
            // Show remaining attempts warning
            dispatch({
              type: "SET_FIELD",
              field: "attemptsRemaining",
              value: result.attemptsRemaining,
            });
            const warningMessage = `Invalid credentials. ${result.attemptsRemaining} attempt${result.attemptsRemaining !== 1 ? "s" : ""} remaining before account lockout.`;
            toast.error(warningMessage, { duration: 6000 });
            dispatch({
              type: "SET_ERROR",
              field: "password",
              error: warningMessage,
            });
          } else {
            toast.error(result.error || "Login failed. Please try again.");
          }
        }
      } catch (error: any) {
        console.error("Login error:", error);

        // Handle different error types
        if (error.name === "AbortError") {
          return; // User cancelled, don't show error
        } else if (error.message === "Login timeout") {
          toast.error(
            "Login request timed out. Please check your connection and try again.",
          );
        } else if (
          error?.response?.data?.maintenance ||
          error?.message?.includes("maintenance")
        ) {
          const message =
            error?.response?.data?.message ||
            "System is currently under maintenance. Please check back later.";
          dispatch({ type: "SHOW_MAINTENANCE", message });
        } else if (error?.code === "NETWORK_ERROR" || !navigator.onLine) {
          toast.error("Network error. Please check your internet connection.");
        } else {
          toast.error("Unexpected error occurred. Please try again.");
        }
      } finally {
        dispatch({ type: "SET_LOADING", loading: false });
        abortControllerRef.current = null;
      }
    },
    [
      state.email,
      state.password,
      state.recaptchaToken,
      isAdminMode,
      login,
      navigate,
      validateForm,
      isRateLimited,
    ],
  );

  return {
    state,
    dispatch,
    handleSubmit,
    validateForm,
    isRateLimited: state.attempts >= 5,
  };
}
