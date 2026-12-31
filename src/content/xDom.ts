import {canonicalizeXUrl, extractStatusId, wait} from "../utils/common.ts";

const EMBEDDED_QUOTE = '[data-slot="embedded-tweet-frame"]';

export function isVisible(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !el.isConnected) return false;
  if (el.closest("[hidden], [inert], [aria-hidden='true']")) return false;
  const style = window.getComputedStyle(el);
  if (style.visibility === "hidden" || style.display === "none") return false;
  return el.offsetParent !== null || el.getClientRects().length > 0;
}

export async function waitFor<T>(finder: () => T | null, timeoutInMs = 10000): Promise<T | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutInMs) {
    const found = finder();
    if (found) return found;
    await wait(150);
  }
  return finder();
}

function isTopLevelTweet(article: HTMLElement): boolean {
  if (article.parentElement?.closest("article")) return false;
  if (article.closest(EMBEDDED_QUOTE) && article.closest(EMBEDDED_QUOTE) !== article) return false;
  return true;
}

export function getTopLevelTweets(): HTMLElement[] {
  const legacy = Array.from(document.querySelectorAll<HTMLElement>("article[data-testid='tweet']"));
  if (legacy.length) return legacy;
  return Array.from(document.querySelectorAll<HTMLElement>("article")).filter(isTopLevelTweet);
}

function tweetMatchesStatusId(tweet: HTMLElement, statusId: string): boolean {
  return extractStatusId(getTweetUrl(tweet)) === statusId;
}

export function findPrimaryTweet(): HTMLElement | null {
  const tweets = getTopLevelTweets();
  const pageStatusId = extractStatusId(location.href);
  if (pageStatusId) {
    return tweets.find((tweet) => tweetMatchesStatusId(tweet, pageStatusId)) ?? null;
  }
  return tweets[0] ?? null;
}

export async function waitForPrimaryTweet(timeoutInMs = 12000): Promise<HTMLElement | null> {
  return waitFor(findPrimaryTweet, timeoutInMs);
}

function toAbsoluteXUrl(href: string): string {
  try {
    return canonicalizeXUrl(new URL(href, "https://x.com").toString());
  } catch {
    return canonicalizeXUrl(href);
  }
}

function authorHandleFromTweet(tweet: HTMLElement): string | null {
  const avatar = tweet.querySelector<HTMLImageElement>('[data-post-avatar="true"] img[alt^="@"], img[alt^="@"]');
  const alt = avatar?.getAttribute("alt")?.replace(/^@/, "").trim();
  if (alt) return alt;
  const handleLink = Array.from(tweet.querySelectorAll<HTMLAnchorElement>("a[href^='/']")).find((a) => {
    const text = (a.textContent || "").trim();
    return /^@[A-Za-z0-9_]{1,15}$/.test(text);
  });
  return handleLink?.textContent?.trim().replace(/^@/, "") || null;
}

export function getTweetUrl(tweet: HTMLElement): string {
  const wrapper = tweet.closest<HTMLElement>("[data-href*='/status/']");
  const wrapperHref = wrapper?.getAttribute("data-href");
  if (wrapperHref) return toAbsoluteXUrl(wrapperHref);

  const statusLinks = Array.from(tweet.querySelectorAll<HTMLAnchorElement>("a[href*='/status/']")).filter((a) => {
    if (a.closest(EMBEDDED_QUOTE) || a.closest("article article")) return false;
    const href = a.getAttribute("href") || "";
    return /\/status\/\d+(?:$|[/?#])/.test(href) && !/\/status\/\d+\/(?:photo|video)\//.test(href);
  });
  const pageStatusId = extractStatusId(location.href);
  const matchingPageLink = pageStatusId
    ? statusLinks.find((a) => extractStatusId(a.getAttribute("href") || a.href) === pageStatusId)
    : null;
  const statusLink = matchingPageLink || statusLinks[0];
  if (statusLink?.href) return toAbsoluteXUrl(statusLink.href);

  const statusId = extractStatusId(location.href);
  if (statusId) {
    const handle = authorHandleFromTweet(tweet);
    if (handle) return `https://x.com/${handle}/status/${statusId}`;
    return canonicalizeXUrl(location.href);
  }
  return "";
}

export function getTweetText(tweet: HTMLElement): string {
  const legacy = tweet.querySelector("[data-testid='tweetText']")?.textContent;
  if (legacy) return legacy;
  const modern = Array.from(tweet.querySelectorAll<HTMLElement>("div[dir='auto']")).find((el) => {
    if (el.closest(EMBEDDED_QUOTE) || el.closest("article article")) return false;
    return el.className.includes("whitespace-pre-wrap") || el.className.includes("letterforms-chirp");
  });
  return modern?.textContent || tweet.textContent || "";
}

export function getProfileDescriptionText(): string {
  const legacy = document.querySelector("div[data-testid='UserDescription']")?.textContent;
  if (legacy) return legacy;
  return Array.from(document.querySelectorAll<HTMLElement>("div[dir='auto']"))
    .filter((el) => !el.closest("article") && (el.className.includes("whitespace-pre-wrap") || el.className.includes("wrap-anywhere")))
    .map((el) => el.textContent || "")
    .join(" ");
}

export function getProfileNameText(): string {
  const legacy = document.querySelector("div[data-testid='User-Name']")?.textContent;
  if (legacy) return legacy;
  const namedHeading = Array.from(document.querySelectorAll("h1")).map((el) => (el.textContent || "").trim()).find(Boolean);
  return namedHeading || "";
}

export function getProfileUrlText(): string {
  const legacy = document.querySelector("a[data-testid='UserUrl']")?.textContent;
  if (legacy) return legacy;
  const external = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]")).find((a) => {
    if (a.closest("article")) return false;
    try {
      const host = new URL(a.href).hostname.replace(/^www\./, "");
      return host !== "x.com" && host !== "twitter.com" && !host.endsWith(".x.com");
    } catch {
      return false;
    }
  });
  return `${external?.textContent || ""} ${external?.href || ""}`.trim();
}

export function scrollProfileTimelineIntoView(): void {
  const nav = document.querySelector('nav[aria-label="Profile timelines"]')
    || document.querySelector('[role="tablist"]');
  const target = (nav?.closest("div") || nav) as HTMLElement | null;
  target?.scrollIntoView({behavior: "smooth", block: "start"});
}

function engagementButton(tweet: HTMLElement, action: string): HTMLButtonElement | null {
  return tweet.querySelector<HTMLButtonElement>(`[data-engagement-action="${action}"] button, button[data-engagement-action="${action}"]`);
}

function isPressed(btn: HTMLElement | null): boolean {
  return btn?.getAttribute("aria-pressed") === "true";
}

export function findLikeButton(tweet: HTMLElement): HTMLElement | null {
  const legacy = tweet.querySelector<HTMLElement>("button[data-testid='like']");
  if (legacy) return legacy;
  const btn = engagementButton(tweet, "like");
  if (!btn || isPressed(btn)) return null;
  return btn;
}

export function findRetweetButton(tweet: HTMLElement): HTMLElement | null {
  const legacy = tweet.querySelector<HTMLElement>("button[data-testid='retweet']");
  if (legacy) return legacy;
  const btn = engagementButton(tweet, "retweet");
  if (!btn || isPressed(btn)) return null;
  return btn;
}

export function findUnretweetButton(tweet: HTMLElement): HTMLElement | null {
  const legacy = tweet.querySelector<HTMLElement>("button[data-testid='unretweet']");
  if (legacy) return legacy;
  const btn = engagementButton(tweet, "retweet");
  if (!btn || !isPressed(btn)) return null;
  return btn;
}

export function findReplyButton(tweet: HTMLElement): HTMLElement | null {
  return tweet.querySelector<HTMLElement>("button[data-testid='reply']")
    || engagementButton(tweet, "reply");
}

export function findMenuItem(predicates: Array<(text: string, el: HTMLElement) => boolean>): HTMLElement | null {
  const items = Array.from(document.querySelectorAll<HTMLElement>("[role='menuitem']"));
  return items.find((el) => {
    const label = (el.textContent || "").trim().toLowerCase();
    return predicates.some((predicate) => predicate(label, el));
  }) ?? null;
}

function menuItemHasIcon(item: Element, icon: string): boolean {
  return !!item.querySelector(`use[href*="${icon}"], [href*="${icon}"]`);
}

function retweetMenu(): HTMLElement | null {
  const menus = Array.from(document.querySelectorAll<HTMLElement>("[role='menu']")).filter((menu) => isVisible(menu));
  return menus.find((menu) => menu.querySelector("use[href*='icon-repost'], [href*='icon-repost']")) ?? null;
}

export function findRepostConfirmItem(): HTMLElement | null {
  const legacy = document.querySelector<HTMLElement>("div[role='menuitem'][data-testid='retweetConfirm']");
  if (legacy) return legacy;
  const menu = retweetMenu();
  if (!menu) return null;
  return Array.from(menu.querySelectorAll<HTMLElement>("[role='menuitem']")).find((item) => menuItemHasIcon(item, "icon-repost")) ?? null;
}

export function findQuoteMenuItem(): HTMLElement | null {
  const legacy = document.querySelector<HTMLElement>('a[role="menuitem"][href="/compose/post"]');
  if (legacy) return legacy;
  const menu = retweetMenu();
  if (!menu) return null;
  const items = Array.from(menu.querySelectorAll<HTMLElement>("[role='menuitem']"));
  return items.find((item) => menuItemHasIcon(item, "icon-edit-line"))
    ?? items.find((item) => !menuItemHasIcon(item, "icon-repost") && !menuItemHasIcon(item, "icon-video-sparkle"))
    ?? null;
}

export function findVisibleDialog(): HTMLElement | null {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>(
    'div[aria-labelledby="modal-header"][aria-modal="true"][role="dialog"], div[data-testid="sheetDialog"], [role="dialog"]'
  )).filter((el) => isVisible(el));
  return dialogs.find((el) => dialogHasComposer(el)) ?? dialogs[0] ?? null;
}

export function findComposerDialog(): HTMLElement | null {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>("[role='dialog']")).filter((el) => isVisible(el) && dialogHasComposer(el));
  return dialogs[dialogs.length - 1] ?? null;
}

export async function closeNonComposerDialogs(): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const blocker = Array.from(document.querySelectorAll<HTMLElement>("[role='dialog']"))
      .filter((el) => isVisible(el) && !dialogHasComposer(el))
      .pop();
    if (!blocker) return;
    const closeBtn = findDialogCloseButton(blocker);
    closeBtn?.click();
    await wait(300);
  }
}

function dialogHasComposer(dialog: HTMLElement): boolean {
  return !!dialog.querySelector("textarea, [data-composer], [data-testid='tweetTextarea_0'], [contenteditable='true']");
}

export function findQuoteDialog(): HTMLElement | null {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>("[role='dialog']")).filter((el) => isVisible(el) && dialogHasComposer(el));
  const quoteId = new URL(location.href).searchParams.get("quote_tweet_id");
  if (quoteId) {
    const byQuote = dialogs.find((dialog) => dialog.querySelector(`a[href*="/status/${quoteId}"]`) || dialog.querySelector("[data-composer], textarea"));
    if (byQuote) return byQuote;
  }
  return dialogs.find((dialog) => !!dialog.querySelector("a[href*='/status/']")) ?? null;
}

export function findReplyComposer(): HTMLElement | null {
  const quoteDialog = findQuoteDialog();
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>("[role='dialog']")).filter((el) => isVisible(el) && el !== quoteDialog);
  for (const dialog of dialogs) {
    const composer = dialog.querySelector<HTMLElement>("textarea, [data-testid='tweetTextarea_0'], [contenteditable='true']");
    if (composer && isVisible(composer)) return composer;
  }

  const inline = Array.from(document.querySelectorAll<HTMLElement>("textarea, [data-testid='tweetTextarea_0']")).find((el) => {
    if (!isVisible(el)) return false;
    if (el.closest("[role='dialog'], [role='search']")) return false;
    return !!el.closest("form, [data-composer], article");
  });
  return inline ?? null;
}

export function findQuoteComposer(): HTMLElement | null {
  const dialog = findQuoteDialog();
  if (!dialog) return null;
  const textarea = Array.from(dialog.querySelectorAll<HTMLTextAreaElement>("textarea")).find((el) => {
    if (!isVisible(el) || el.disabled || el.readOnly) return false;
    return true;
  });
  if (textarea) return textarea;
  return findComposer(dialog);
}

export function findComposer(root: ParentNode = document): HTMLElement | null {
  const legacy = root.querySelector<HTMLElement>('div[data-testid="tweetTextarea_0"]');
  if (legacy && isVisible(legacy)) return legacy;

  const textareas = Array.from(root.querySelectorAll<HTMLTextAreaElement>("textarea")).filter((el) => {
    if (!isVisible(el) || el.disabled || el.readOnly) return false;
    if (el.closest("[role='search']")) return false;
    return true;
  });
  const labeled = textareas.find((el) => {
    const label = `${el.getAttribute("aria-label") || ""} ${el.getAttribute("placeholder") || ""}`.toLowerCase();
    return /reply|happening|post|tweet|comment/.test(label);
  });
  if (labeled) return labeled;
  if (textareas[0]) return textareas[0];

  const editable = Array.from(root.querySelectorAll<HTMLElement>(
    'div.public-DraftEditor-content[contenteditable="true"], [contenteditable="true"]'
  )).find((el) => isVisible(el) && !el.closest("[role='search']"));
  return editable ?? null;
}

export function findComposerRoot(composer: HTMLElement | null): HTMLElement {
  return composer?.closest<HTMLElement>("[role='dialog'], form, [data-composer]")
    || findComposerDialog()
    || document.body;
}

function isMediaFileInput(input: HTMLInputElement): boolean {
  const accept = (input.getAttribute("accept") || "").toLowerCase();
  if (!accept) return true;
  if (accept.includes("srt") || accept.includes("subtitle") || accept.includes("text/")) return false;
  return accept.includes("image") || accept.includes("video") || accept.includes("gif") || accept.includes("*");
}

export function findFileInput(root: ParentNode): HTMLInputElement | null {
  const scopes: ParentNode[] = [root, findComposerDialog() || document];
  for (const scope of scopes) {
    const inputs = Array.from(scope.querySelectorAll<HTMLInputElement>('input[type="file"]')).filter(isMediaFileInput);
    const preferred = inputs.find((input) => {
      const accept = (input.getAttribute("accept") || "").toLowerCase();
      return accept.includes("image") || accept.includes("video");
    });
    if (preferred) return preferred;
    if (inputs[0]) return inputs[0];
  }
  return null;
}

function isEnabledButton(btn: HTMLElement): boolean {
  if (btn.hasAttribute("disabled")) return false;
  if (btn.getAttribute("aria-disabled") === "true") return false;
  return true;
}

export function findSubmitButton(root: ParentNode, kind: "reply" | "post" | "inline-reply"): HTMLElement | null {
  const legacySelector = kind === "inline-reply"
    ? 'button[data-testid="tweetButtonInline"]'
    : 'button[data-testid="tweetButton"]';
  const legacy = Array.from(root.querySelectorAll<HTMLElement>(legacySelector)).find((btn) => isVisible(btn) && isEnabledButton(btn));
  if (legacy) return legacy;

  const composerDialog = findComposerDialog();
  const scope = composerDialog
    || (root instanceof Element || root instanceof Document ? root : document);
  const buttons = Array.from(scope.querySelectorAll<HTMLElement>("button, [role='button']")).filter((btn) => {
    if (!isVisible(btn) || !isEnabledButton(btn)) return false;
    if (btn.closest("[role='menu'], [data-engagement-action]")) return false;
    if (btn.getAttribute("data-slot") === "xds-menu-trigger") return false;
    const ownerDialog = btn.closest<HTMLElement>("[role='dialog']");
    if (ownerDialog && !dialogHasComposer(ownerDialog)) return false;
    if (kind === "post" && !btn.closest("[role='dialog']")) return false;
    if (kind !== "post" && !btn.closest("[role='dialog'], form, [data-composer], article")) return false;
    const text = (btn.textContent || "").trim();
    if (!text || text.includes("@")) return false;
    return true;
  });
  return buttons[buttons.length - 1] ?? null;
}

export async function waitForSubmitButton(
  root: ParentNode,
  kind: "reply" | "post" | "inline-reply",
  timeoutInMs = 10000
): Promise<HTMLElement | null> {
  return waitFor(() => findSubmitButton(root, kind), timeoutInMs);
}

export async function setComposerText(editor: HTMLElement, text: string): Promise<void> {
  editor.focus();
  editor.click();
  await wait(200);

  if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
    const proto = editor instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    setter?.call(editor, text);
    editor.dispatchEvent(new InputEvent("input", {bubbles: true, data: text, inputType: "insertText"}));
    editor.dispatchEvent(new Event("change", {bubbles: true}));
    if (editor.value !== text) {
      editor.select();
      document.execCommand("insertText", false, text);
    }
    return;
  }

  const data = new DataTransfer();
  data.setData("text/plain", text);
  editor.dispatchEvent(new ClipboardEvent("paste", {
    clipboardData: data,
    bubbles: true,
    cancelable: true,
  }));
  if (!(editor.textContent || "").includes(text.slice(0, Math.min(12, text.length)))) {
    document.execCommand("insertText", false, text);
  }
}

export function findRestrictedProfileButton(): HTMLButtonElement | null {
  const legacy = document.querySelector<HTMLButtonElement>("button[data-testid='empty_state_button_text']");
  if (legacy) return legacy;
  return Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
    /view profile/i.test(btn.textContent || "")
  ) ?? null;
}

export function findDialogCloseButton(dialog: HTMLElement): HTMLElement | null {
  const legacy = dialog.querySelector<HTMLElement>("button[data-testid='app-bar-close']");
  if (legacy) return legacy;
  const buttons = Array.from(dialog.querySelectorAll<HTMLElement>("button")).filter((btn) => isVisible(btn) && !btn.closest("[role='menu']"));
  return buttons.find((btn) => !(btn.textContent || "").trim()) ?? buttons[0] ?? null;
}

export function findLeaveOrDiscardButton(): HTMLElement | null {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>("[role='dialog']")).filter((el) => isVisible(el));
  for (const dialog of dialogs) {
    if (dialogHasComposer(dialog)) continue;
    const textButtons = Array.from(dialog.querySelectorAll<HTMLElement>("button")).filter((btn) => isVisible(btn) && (btn.textContent || "").trim());
    if (textButtons.length === 2) return textButtons[0];
  }
  return null;
}

export async function discardOpenComposer(): Promise<void> {
  window.postMessage({source: "x-routine-automation", type: "ALLOW_LEAVE"}, "*");
  await closeNonComposerDialogs();

  const clickLeaveOrDiscard = () => {
    const btn = findLeaveOrDiscardButton();
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  };

  if (clickLeaveOrDiscard()) {
    await wait(300);
  }

  const composers = Array.from(document.querySelectorAll<HTMLElement>(
    'textarea, div[data-testid="tweetTextarea_0"], div.public-DraftEditor-content[contenteditable="true"]'
  )).filter((el) => isVisible(el) && !el.closest("[role='search']"));

  for (const composer of composers) {
    await setComposerText(composer, "");
  }

  const dialogs = Array.from(document.querySelectorAll<HTMLElement>("[role='dialog']")).filter((el) => isVisible(el));
  for (const dialog of dialogs) {
    const textButtons = Array.from(dialog.querySelectorAll("button")).filter((btn) => (btn.textContent || "").trim());
    if (textButtons.length === 2 && !dialogHasComposer(dialog)) {
      clickLeaveOrDiscard();
      await wait(250);
      continue;
    }
    const closeBtn = findDialogCloseButton(dialog);
    if (closeBtn && (dialog.querySelector("textarea") || dialog.querySelector("[contenteditable='true']"))) {
      closeBtn.click();
      await wait(350);
    }
  }

  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (!clickLeaveOrDiscard()) break;
    await wait(250);
  }
}
