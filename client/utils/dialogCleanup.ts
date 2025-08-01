/**
 * Utility functions to clean up stuck dialog overlays and restore UI interaction
 */

export const cleanupDialogOverlays = () => {
  // Remove any stuck Radix dialog overlays
  const overlays = document.querySelectorAll("[data-radix-dialog-overlay]");
  overlays.forEach((overlay) => {
    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
  });

  // Remove any stuck dialog content
  const contents = document.querySelectorAll("[data-radix-dialog-content]");
  contents.forEach((content) => {
    if (content.parentNode) {
      content.parentNode.removeChild(content);
    }
  });
};

export const restoreBodyInteraction = () => {
  // Restore body pointer events and overflow
  document.body.style.pointerEvents = "";
  document.body.style.overflow = "";

  // Remove any stuck data attributes
  document.body.removeAttribute("data-scroll-locked");
  document.body.removeAttribute("style");
};

export const forceCleanupDialogs = () => {
  cleanupDialogOverlays();
  restoreBodyInteraction();

  // Log for debugging
  console.log("Force cleaned up dialog overlays");
};

// Emergency cleanup that can be called from browser console
if (typeof window !== "undefined") {
  (window as any).forceCleanupDialogs = forceCleanupDialogs;
}
