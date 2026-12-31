import {ON_CLIPBOARD_COPY} from "../utils";
import {extractXUrlFromText} from "../utils/common.ts";
import {findPrimaryTweet, getTweetUrl} from "./xDom.ts";

const CLIPBOARD_EVENT_SOURCE = "x-routine-automation";

export function registerClipboardCapture(): void {
  if ((window as Window & { __extClipboardRegistered?: boolean }).__extClipboardRegistered) return;
  (window as Window & { __extClipboardRegistered?: boolean }).__extClipboardRegistered = true;

  let lastSent = "";
  let lastSentAt = 0;

  async function sendClipboardText(raw: string): Promise<void> {
    const trimmed = raw.trim();
    const text = extractXUrlFromText(trimmed) || trimmed;
    if (!text) return;
    const now = Date.now();
    if (text === lastSent && now - lastSentAt < 1200) return;
    lastSent = text;
    lastSentAt = now;
    try {
      if (chrome?.runtime?.sendMessage) {
        await chrome.runtime.sendMessage({type: ON_CLIPBOARD_COPY, text});
      }
    } catch (err) {
      console.warn("[content/clipboard] failed to send clipboard text", err);
    }
  }

  async function readClipboardViaAPI(): Promise<string> {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === "function") {
        const txt = await navigator.clipboard.readText();
        return (txt ?? "").trim();
      }
    } catch {
      // permission or focus can block clipboard reads
    }
    return "";
  }

  function extractFromTarget(target: EventTarget | null): string {
    if (!target) return "";
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      return (target.value || "").trim();
    }
    if (target instanceof HTMLElement) {
      return (target.textContent || "").trim();
    }
    return "";
  }

  function getSelectionText(): string {
    return (window.getSelection?.()?.toString() ?? "").trim();
  }

  let lastShareButton: HTMLElement | null = null;

  function findOpenShareButton(): HTMLElement | null {
    return document.querySelector<HTMLElement>(
      '[data-engagement-action="share"][aria-expanded="true"], [data-engagement-action="share"][data-popup-open], button[data-engagement-action="share"][aria-expanded="true"]'
    ) || lastShareButton;
  }

  function tweetUrlFromShareContext(): string {
    const expandedShare = findOpenShareButton();
    const tweet = expandedShare?.closest("article")
      || document.querySelector<HTMLElement>("[data-href*='/status/'][data-popup-open], [data-href*='/status/'][aria-expanded='true']")
      || findPrimaryTweet();
    if (tweet) {
      const url = getTweetUrl(tweet);
      if (url) return url;
    }
    return extractXUrlFromText(location.href) || "";
  }

  function watchCopiedToast(): void {
    let lastToastAt = 0;
    const observer = new MutationObserver(() => {
      const copied = /copied to clipboard/i.test(document.body?.innerText || "");
      if (!copied) return;
      const now = Date.now();
      if (now - lastToastAt < 1500) return;
      lastToastAt = now;
      const url = tweetUrlFromShareContext() || extractXUrlFromText(location.href) || "";
      if (url) void sendClipboardText(url);
    });
    observer.observe(document.documentElement, {childList: true, subtree: true, characterData: true});
  }

  async function onCopy(ev: ClipboardEvent) {
    try {
      const fromEvent = ev.clipboardData?.getData("text/plain") ?? "";
      if (fromEvent.trim()) {
        await sendClipboardText(fromEvent);
        return;
      }

      const apiText = await readClipboardViaAPI();
      if (apiText) {
        await sendClipboardText(apiText);
        return;
      }

      const sel = getSelectionText();
      if (sel) {
        await sendClipboardText(sel);
        return;
      }

      const tgt = extractFromTarget(ev.target);
      if (tgt) {
        await sendClipboardText(tgt);
      }
    } catch (err) {
      console.warn("[content/clipboard] capture failed", err);
    }
  }

  window.addEventListener("copy", onCopy, true);

  window.addEventListener("message", (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as { source?: string; type?: string; text?: string } | null;
    if (!data || data.source !== CLIPBOARD_EVENT_SOURCE || data.type !== "CLIPBOARD_WRITE") return;
    if (typeof data.text === "string") {
      void sendClipboardText(data.text);
    }
  });

  document.addEventListener("pointerdown", (event) => {
    const target = event.target as HTMLElement | null;
    const shareButton = target?.closest<HTMLElement>('[data-engagement-action="share"]');
    if (shareButton) lastShareButton = shareButton;
  }, true);

  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    const item = target?.closest<HTMLElement>("[role='menuitem']");
    if (!item) return;
    const shareMenu = item.closest("[data-share-menu], [role='menu']");
    if (!shareMenu) return;
    if (!findOpenShareButton() && !shareMenu.hasAttribute("data-share-menu")) return;
    const items = Array.from(shareMenu.querySelectorAll("[role='menuitem']"));
    if (items.indexOf(item) < 1) return;
    window.setTimeout(() => {
      const url = tweetUrlFromShareContext();
      if (url) void sendClipboardText(url);
    }, 50);
  }, true);

  watchCopiedToast();
}
