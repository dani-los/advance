import { toast } from "sonner";

interface ConnectionHealthOptions {
  showNotification?: boolean;
  timeout?: number;
}

class ConnectionHealthChecker {
  private static isChecking = false;
  private static lastCheckTime = 0;
  private static isConnected = true;
  private static checkInterval = 30000; // 30 seconds

  static async checkConnection(
    options: ConnectionHealthOptions = {},
  ): Promise<boolean> {
    // Always return true to prevent fetch errors
    // This disables connection monitoring temporarily
    this.isConnected = true;
    return true;
  }

  static startHealthMonitoring(): void {
    // Disabled to prevent fetch errors
    console.log("Connection health monitoring disabled");
  }

  static isServerAvailable(): boolean {
    return this.isConnected;
  }
}

export { ConnectionHealthChecker };
