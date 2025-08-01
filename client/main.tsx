import "./global.css";

import React, { startTransition } from "react";
import { createRoot } from "react-dom/client";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { ConnectionHealthChecker } from "@/utils/connectionHealth";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

// Context Providers
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { NotificationProvider } from "./context/NotificationContext";
import { StorageProvider } from "./context/StorageContext";
import { AdminDataProvider } from "./context/AdminDataContext";

// Lazy load pages for better performance
const Dashboard = React.lazy(() => import("./pages/Dashboard"));
const EnhancedDashboard = React.lazy(() => import("./pages/EnhancedDashboard"));
const AdminDashboard = React.lazy(() => import("./pages/AdminDashboard"));
const ModernLogin = React.lazy(() => import("./pages/ModernLogin"));
const AdminLogin = React.lazy(() => import("./pages/AdminLogin"));
const Register = React.lazy(() => import("./pages/Register"));
const Profile = React.lazy(() => import("./pages/Profile"));
const Settings = React.lazy(() => import("./pages/Settings"));
const SharedFiles = React.lazy(() => import("./pages/SharedFiles"));
const RecentFiles = React.lazy(() => import("./pages/RecentFiles"));
const SharedByMe = React.lazy(() => import("./pages/SharedByMe"));
const NotFound = React.lazy(() => import("./pages/NotFound"));

// Permission-based route protection
import PermissionProtectedRoute from "./components/auth/ProtectedRoute";
import { PasswordChangeController } from "./components/auth/PasswordChangeController";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      gcTime: 10 * 60 * 1000, // 10 minutes (formerly cacheTime)
      retry: (failureCount, error: any) => {
        // Don't retry on 401/403 errors
        if (error?.status === 401 || error?.status === 403) {
          return false;
        }
        return failureCount < 3;
      },
      refetchOnWindowFocus: false, // Prevent unnecessary refetches
    },
  },
});

// Memoized Protected Route Component
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = React.memo(
  ({ children }) => {
    const { isAuthenticated, isLoading } = useAuth();

    // Force reset after 3 seconds if stuck
    React.useEffect(() => {
      if (isLoading) {
        const forceReset = setTimeout(() => {
          console.warn("Force resetting loading state from ProtectedRoute");
          if (
            typeof window !== "undefined" &&
            (window as any).resetAuthLoading
          ) {
            (window as any).resetAuthLoading();
          }
        }, 3000);
        return () => clearTimeout(forceReset);
      }
    }, [isLoading]);

    const handleLoadingClick = React.useCallback(() => {
      console.warn("Manual loading reset triggered");
      if (typeof window !== "undefined" && (window as any).resetAuthLoading) {
        (window as any).resetAuthLoading();
      }
    }, []);

    if (isLoading) {
      return (
        <div className="min-h-screen flex items-center justify-center flex-col space-y-4">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
          <p className="text-muted-foreground">Loading...</p>
          <button
            onClick={handleLoadingClick}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
          >
            Click here if stuck
          </button>
        </div>
      );
    }

    return isAuthenticated ? (
      <PasswordChangeController>{children}</PasswordChangeController>
    ) : (
      <Navigate to="/login" />
    );
  },
);

// Memoized Public Route Component (redirect to dashboard if authenticated)
const PublicRoute: React.FC<{ children: React.ReactNode }> = React.memo(
  ({ children }) => {
    const { isAuthenticated, isLoading, user } = useAuth();

    // Force reset after 3 seconds if stuck
    React.useEffect(() => {
      if (isLoading) {
        const forceReset = setTimeout(() => {
          console.warn("Force resetting loading state from PublicRoute");
          if (
            typeof window !== "undefined" &&
            (window as any).resetAuthLoading
          ) {
            (window as any).resetAuthLoading();
          }
        }, 3000);
        return () => clearTimeout(forceReset);
      }
    }, [isLoading]);

    const handleLoadingClick = React.useCallback(() => {
      console.warn("Manual loading reset triggered");
      if (typeof window !== "undefined" && (window as any).resetAuthLoading) {
        (window as any).resetAuthLoading();
      }
    }, []);

    if (isLoading) {
      return (
        <div className="min-h-screen flex items-center justify-center flex-col space-y-4">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
          <p className="text-muted-foreground">Loading...</p>
          <button
            onClick={handleLoadingClick}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
          >
            Click here if stuck
          </button>
        </div>
      );
    }

    // Role-based redirect for authenticated users
    if (isAuthenticated) {
      return user?.role === "admin" ? (
        <Navigate to="/admin" />
      ) : (
        <Navigate to="/" />
      );
    }

    return <>{children}</>;
  },
);

// Loading fallback component
const LoadingFallback = () => (
  <div className="min-h-screen flex items-center justify-center">
    <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
  </div>
);

const AppRoutes = () => (
  <Routes>
    {/* Public Routes */}
    <Route
      path="/login"
      element={
        <PublicRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <ModernLogin />
          </React.Suspense>
        </PublicRoute>
      }
    />

    <Route
      path="/register"
      element={
        <PublicRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <Register />
          </React.Suspense>
        </PublicRoute>
      }
    />

    <Route
      path="/admin-access"
      element={
        <PublicRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <AdminLogin />
          </React.Suspense>
        </PublicRoute>
      }
    />

    <Route
      path="/admin-login"
      element={
        <PublicRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <AdminLogin />
          </React.Suspense>
        </PublicRoute>
      }
    />

    {/* Protected Routes */}
    <Route
      path="/"
      element={
        <ProtectedRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <Dashboard />
          </React.Suspense>
        </ProtectedRoute>
      }
    />
    <Route
      path="/dashboard"
      element={
        <ProtectedRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <Dashboard />
          </React.Suspense>
        </ProtectedRoute>
      }
    />
    <Route
      path="/enhanced"
      element={
        <ProtectedRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <EnhancedDashboard />
          </React.Suspense>
        </ProtectedRoute>
      }
    />
    <Route
      path="/folder/:folderId"
      element={
        <ProtectedRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <Dashboard />
          </React.Suspense>
        </ProtectedRoute>
      }
    />
    <Route
      path="/profile"
      element={
        <ProtectedRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <Profile />
          </React.Suspense>
        </ProtectedRoute>
      }
    />
    <Route
      path="/settings"
      element={
        <ProtectedRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <Settings />
          </React.Suspense>
        </ProtectedRoute>
      }
    />
    <Route
      path="/shared"
      element={
        <ProtectedRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <SharedFiles />
          </React.Suspense>
        </ProtectedRoute>
      }
    />
    <Route
      path="/recent"
      element={
        <ProtectedRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <RecentFiles />
          </React.Suspense>
        </ProtectedRoute>
      }
    />
    <Route
      path="/shared-by-me"
      element={
        <ProtectedRoute>
          <React.Suspense fallback={<LoadingFallback />}>
            <SharedByMe />
          </React.Suspense>
        </ProtectedRoute>
      }
    />
    <Route
      path="/admin"
      element={
        <PermissionProtectedRoute
          adminOnly={true}
          requiredPermission="system.analytics"
        >
          <React.Suspense fallback={<LoadingFallback />}>
            <AdminDashboard />
          </React.Suspense>
        </PermissionProtectedRoute>
      }
    />

    {/* Catch all route */}
    <Route
      path="*"
      element={
        <React.Suspense fallback={<LoadingFallback />}>
          <NotFound />
        </React.Suspense>
      }
    />
  </Routes>
);

const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <AdminDataProvider>
            <NotificationProvider>
              <StorageProvider>
                <TooltipProvider>
                  <Sonner />
                  <BrowserRouter>
                    <React.Suspense fallback={<LoadingFallback />}>
                      <AppRoutes />
                    </React.Suspense>
                  </BrowserRouter>
                </TooltipProvider>
              </StorageProvider>
            </NotificationProvider>
          </AdminDataProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

// Global error handlers for better error recovery
window.addEventListener("unhandledrejection", (event) => {
  console.warn("Unhandled promise rejection:", event.reason);
  // Don't prevent default for Suspense-related errors
  if (
    event.reason?.message?.includes(
      "suspended while responding to synchronous input",
    )
  ) {
    event.preventDefault();
  }
});

window.addEventListener("error", (event) => {
  if (
    event.error?.message?.includes(
      "suspended while responding to synchronous input",
    )
  ) {
    console.warn("Suspense error caught, attempting recovery");
    event.preventDefault();
  }
});

// Start connection health monitoring
ConnectionHealthChecker.startHealthMonitoring();

createRoot(document.getElementById("root")!).render(<App />);
