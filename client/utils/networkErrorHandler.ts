import { toast } from "sonner";
import { ConnectionHealthChecker } from "./connectionHealth";

interface NetworkErrorOptions {
  showToast?: boolean;
  fallbackMessage?: string;
  operation?: string;
}

export class NetworkErrorHandler {
  private static retryAttempts = new Map<string, number>();
  private static maxRetries = 2;

  static async handleFetch(
    url: string,
    options: RequestInit = {},
    errorOptions: NetworkErrorOptions = {},
  ): Promise<Response | null> {
    // Wrap everything in a top-level try-catch to prevent any errors from escaping
    try {
      const {
        showToast = false,
        fallbackMessage = "Network request failed",
        operation = "request",
      } = errorOptions;

      const retryKey = `${options.method || "GET"}_${url}`;
      const currentRetries = this.retryAttempts.get(retryKey) || 0;

      // Quick connection check for non-critical requests
      if (!showToast && !ConnectionHealthChecker.isServerAvailable()) {
        console.warn(`Skipping request to ${url} - server unavailable`);
        return null;
      }

      // Add timeout and abort controller (disabled for background requests to prevent AbortError)
      const controller = showToast ? new AbortController() : null;
      let timeoutId: NodeJS.Timeout | null = null;

      try {
        // Set a more reasonable timeout for background requests
        const timeoutDuration = showToast ? 20000 : 15000; // 20s for user actions, 15s for background

        timeoutId = setTimeout(() => {
          if (controller && !controller.signal.aborted) {
            console.warn(
              `Request timeout for ${url} after ${timeoutDuration}ms`,
            );
            try {
              controller.abort();
            } catch (abortError) {
              console.warn(`Error aborting request for ${url}:`, abortError);
            }
          }
        }, timeoutDuration);

        // Safer fetch with comprehensive error handling
        try {
          const response = await fetch(url, {
            ...options,
            signal: controller?.signal,
          });

          // Clear timeout on success
          if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
          }

          return response;
        } catch (fetchError: any) {
          // Clear timeout on error
          if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
          }

          // For non-critical requests, completely suppress all fetch errors
          if (!showToast) {
            // Silent failure - don't even log to prevent console spam
            return null;
          }

          // For user-initiated requests, try once more but suppress retry errors too
          try {
            await new Promise((resolve) => setTimeout(resolve, 500));
            const retryResponse = await fetch(url, {
              ...options,
              signal: undefined,
            }); // No signal for retry
            return retryResponse;
          } catch (retryError) {
            // Even retry errors are suppressed - just return null
            return null;
          }
        }

        // Clear timeout on successful response
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }

        // Reset retry count on success
        this.retryAttempts.delete(retryKey);

        return response;
      } catch (error: any) {
        // Ensure timeout is cleared even on error
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }

        try {
          console.warn(
            `Network error for ${operation}:`,
            error?.message || "Unknown error",
          );

          // Handle different error types
          if (
            error?.name === "AbortError" ||
            error?.name === "TimeoutError" ||
            error?.message?.includes("timed out") ||
            error?.message?.includes("signal timed out")
          ) {
            console.log(`Request timeout for ${url}:`, error?.message);
            // Don't show toast for non-critical requests that are timed out
            if (
              showToast &&
              operation !== "loading notifications" &&
              operation !== "loading dashboard stats"
            ) {
              toast.error("Request timed out. Please try again.");
            }
            return null;
          } else if (
            error?.message?.includes("Failed to fetch") ||
            error?.name === "TypeError"
          ) {
            console.warn(
              `Network connectivity issue for ${url}:`,
              error?.message,
            );

            // Retry logic for critical requests
            if (currentRetries < this.maxRetries && showToast) {
              this.retryAttempts.set(retryKey, currentRetries + 1);
              toast.error(
                `${fallbackMessage}. Retrying... (${currentRetries + 1}/${this.maxRetries})`,
              );

              // Retry after a delay
              await new Promise((resolve) =>
                setTimeout(resolve, 1000 * (currentRetries + 1)),
              );

              // Use recursive call with error containment
              try {
                return await this.handleFetch(url, options, errorOptions);
              } catch (retryError) {
                console.warn(`Retry failed for ${url}:`, retryError);
                return null;
              }
            } else if (showToast) {
              toast.error(`${fallbackMessage}. Please check your connection.`);
            }
          } else if (showToast) {
            toast.error(fallbackMessage);
          }

          return null;
        } catch (handlerError) {
          // Even the error handler failed - log and return null
          console.warn(`Error handler failed for ${url}:`, handlerError);
          return null;
        }
      }
    } catch (topLevelError: any) {
      // Final safety net - no errors should ever escape this function
      console.warn(
        `Top-level error in handleFetch for ${url}:`,
        topLevelError?.message || "Unknown error",
      );
      return null;
    }
  }

  static async safeApiCall<T>(
    fetcher: () => Promise<T>,
    fallbackValue: T,
    errorOptions: NetworkErrorOptions = {},
  ): Promise<T> {
    try {
      return await fetcher();
    } catch (error: any) {
      const { operation = "API call" } = errorOptions;
      console.warn(`Safe API call failed for ${operation}:`, error.message);
      return fallbackValue;
    }
  }

  static clearRetryCache(): void {
    this.retryAttempts.clear();
  }
}

// Enhanced fetch wrapper that prevents UI breaking
export const safeFetch = async (
  url: string,
  options: RequestInit = {},
  errorOptions: NetworkErrorOptions = {},
): Promise<Response | null> => {
  try {
    const result = await NetworkErrorHandler.handleFetch(
      url,
      options,
      errorOptions,
    );
    return result;
  } catch (error: any) {
    // Extra safety net to prevent any errors from bubbling up
    console.warn(`SafeFetch failed for ${url}:`, error);

    // Ensure we never throw - always return null
    if (errorOptions.showToast) {
      try {
        const { toast } = await import("sonner");
        toast.error(errorOptions.fallbackMessage || "Network request failed");
      } catch (toastError) {
        console.warn("Could not show toast:", toastError);
      }
    }

    return null;
  }
};

// Safe JSON parsing
export const safeJsonParse = <T>(
  response: Response,
  fallback: T,
): Promise<T> => {
  return response.json().catch(() => fallback);
};
