class WakeLockManager {
  private sentinel: WakeLockSentinel | null = null;

  async request(): Promise<void> {
    if ("wakeLock" in navigator) {
      try {
        this.sentinel = await navigator.wakeLock.request("screen");
        this.sentinel.addEventListener("release", () => {
          this.sentinel = null;
        });
      } catch {
        // Wake lock may be denied in background or unsupported browsers
      }
    }
  }

  async release(): Promise<void> {
    if (this.sentinel) {
      try {
        await this.sentinel.release();
      } catch {
        // Ignore release errors
      }
      this.sentinel = null;
    }
  }
}

export const wakeLockManager = new WakeLockManager();
