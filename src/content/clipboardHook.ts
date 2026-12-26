// Runs in the page MAIN world so X clipboard writes can be observed.
// Isolated content scripts cannot patch the page's navigator.clipboard.

(() => {
  const flag = "__xRoutineClipboardHookInstalled";
  const win = window as Window & { [flag]?: boolean };
  if (win[flag]) return;
  win[flag] = true;

  const notify = (text: unknown) => {
    const value = String(text ?? "").trim();
    if (!value) return;
    window.postMessage({
      source: "x-routine-automation",
      type: "CLIPBOARD_WRITE",
      text: value,
    }, "*");
  };

  let allowLeave = false;
  window.addEventListener("message", (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as { source?: string; type?: string } | null;
    if (data?.source === "x-routine-automation" && data?.type === "ALLOW_LEAVE") {
      allowLeave = true;
    }
  });

  window.addEventListener("beforeunload", (event) => {
    if (!allowLeave) return;
    event.stopImmediatePropagation();
    try {
      Object.defineProperty(event, "returnValue", {
        configurable: true,
        get: () => undefined,
        set: () => undefined,
      });
    } catch {
      // ignore
    }
  }, true);

  const originalAddEventListener = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function(type, listener, options) {
    if (allowLeave && String(type) === "beforeunload") return;
    return originalAddEventListener.call(this, type, listener, options);
  };

    const clipboard = navigator.clipboard;
    const patchWriteText = (target: Clipboard | typeof Clipboard.prototype) => {
      if (!target || typeof target.writeText !== "function") return;
      const originalWriteText = target.writeText;
      target.writeText = async function(text: string) {
        const result = await originalWriteText.call(this, text);
        notify(text);
        return result;
      };
    };
    const patchWrite = (target: Clipboard | typeof Clipboard.prototype) => {
      if (!target || typeof target.write !== "function") return;
      const originalWrite = target.write;
      target.write = async function(items: ClipboardItem[]) {
        const result = await originalWrite.call(this, items);
        try {
          for (const item of items) {
            if (item.types.includes("text/plain")) {
              const blob = await item.getType("text/plain");
              notify(await blob.text());
            }
          }
        } catch {
          // ignore read failures after a successful write
        }
        return result;
      };
    };

    if (clipboard) {
      patchWriteText(clipboard);
      patchWrite(clipboard);
    }
    if (typeof Clipboard !== "undefined") {
      patchWriteText(Clipboard.prototype);
      patchWrite(Clipboard.prototype);
    }
})();
