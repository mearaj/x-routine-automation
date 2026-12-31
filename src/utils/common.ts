import type {ControllerToLikeAndRtInput} from "./automatedTasks.ts";

export const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const matchesProfile = (url: string): boolean => {
  return /^https:\/\/x\.com\/[^/]+\/?$/.test(url);
}
export const matchesStatus = (url: string): boolean => {
  return /^https:\/\/x\.com\/[^/]+\/status\/\d+\/?$/.test(url);
}

/** Strip tracking query/hash so the same X status is compared as one URL. */
export function normalizeXUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "x.com" || host === "twitter.com") {
      const path = u.pathname.replace(/\/+$/, "") || "/";
      return `https://x.com${path}`.toLowerCase();
    }
    return `${u.origin}${u.pathname}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

export function sameXUrl(a: string, b: string): boolean {
  return normalizeXUrl(a) === normalizeXUrl(b);
}

export function extractStatusId(url: string): string | null {
  try {
    const u = new URL(url, "https://x.com");
    const match = u.pathname.match(/\/status\/(\d+)/);
    if (match) return match[1];
    const replyTo = u.searchParams.get("in_reply_to");
    if (replyTo && /^\d+$/.test(replyTo)) return replyTo;
    const quoteId = u.searchParams.get("quote_tweet_id");
    if (quoteId && /^\d+$/.test(quoteId)) return quoteId;
    return null;
  } catch {
    const match = url.match(/\/status\/(\d+)/) || url.match(/[?&](?:in_reply_to|quote_tweet_id)=(\d+)/);
    return match ? match[1] : null;
  }
}

/** Compare tweet URLs by status id when both are statuses, including /i/status/ redirects. */
export function sameXTarget(a: string, b: string): boolean {
  const idA = extractStatusId(a);
  const idB = extractStatusId(b);
  if (idA && idB) return idA === idB;
  return sameXUrl(a, b);
}

/** Stable identity for a source/target URL: same tweet id or same canonical path. */
export function sourceUrlKey(url: string): string {
  const statusId = extractStatusId(url);
  if (statusId) return `status:${statusId}`;
  return canonicalizeXUrl(url).toLowerCase();
}

export function sameSourceUrl(a: string, b: string): boolean {
  return sourceUrlKey(a) === sourceUrlKey(b);
}

export function dedupeSourceTweetURLs(entries: {url: string; isGaza: boolean}[]): {url: string; isGaza: boolean}[] {
  const seen = new Map<string, {url: string; isGaza: boolean}>();
  for (const entry of entries) {
    if (!entry?.url) continue;
    const url = canonicalizeXUrl(entry.url);
    const key = sourceUrlKey(url);
    if (!seen.has(key)) {
      seen.set(key, {url, isGaza: !!entry.isGaza});
    }
  }
  return Array.from(seen.values());
}

export function canonicalizeXUrl(url: string): string {
  try {
    const withProtocol = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    const u = new URL(withProtocol);
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "x.com" || host === "twitter.com") {
      const path = u.pathname.replace(/\/+$/, "") || "/";
      const status = path.match(/^\/([^/]+)\/status\/(\d+)/i);
      if (status && status[1].toLowerCase() !== "i") {
        return `https://x.com/${status[1]}/status/${status[2]}`;
      }
      const iStatus = path.match(/^\/i(?:\/web)?\/status\/(\d+)/i);
      if (iStatus) {
        return `https://x.com/i/status/${iStatus[1]}`;
      }
      return `https://x.com${path}`;
    }
    return url.trim();
  } catch {
    return url.trim();
  }
}

export function extractXUrlFromText(text: string): string | null {
  const trimmed = text.trim();
  const match = trimmed.match(/https?:\/\/(?:www\.)?(?:x|twitter)\.com\/[^\s]+/i);
  if (match) {
    return canonicalizeXUrl(match[0].replace(/[),.;]+$/, ""));
  }
  if (/^(?:www\.)?(?:x|twitter)\.com\//i.test(trimmed)) {
    return canonicalizeXUrl(trimmed.replace(/[),.;]+$/, ""));
  }
  return null;
}

export const RW_VIEW_URL = "https://view-awesome-table.com/-OU0D03DRAjPaOypjQCa/view";

export function getCurrentUsernameFromUrl(): string | null {
  const match = window.location.pathname.match(/^\/([a-zA-Z0-9_]+)/);
  return match ? match[1] : null;
}

export const extractUsername = (input: string): string | null => {
  const s = input.trim();
  // If it starts with @, validate strictly
  const mAt = s.match(/^@([A-Za-z0-9_]{1,15})$/);
  if (mAt) return mAt[1].toLowerCase();

  // Plain handle
  if (/^[A-Za-z0-9_]{1,15}$/.test(s)) return s.toLowerCase();

  // URL form
  const mUrl = s.match(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:\/|$)/i);
  return mUrl ? mUrl[1].toLowerCase() : null;
};

export const likeRtThresholdDuration = 1000 * 60 * 60 * 24;
export const sourceToTargetThresholdDuration = 1000 * 60 * 60 * 24;
export const followingThresholdDuration = 1000 * 60 * 60 * 24;
export const minWaitingTimeForFollowing = 1000 * 108;
export const minWaitingTimeForTweet = 1000 * 108;
export const emptyUserInput: ControllerToLikeAndRtInput = {
  rtText: '',
  rtImage: null,
  quoteText: '',
  gazaRtText: '',
  gazaRtImage: null,
  gazaQuoteText: ''
}

export function extractUsernameFromXUrl(url: string) {
  try {
    const u = new URL(url);
    const pathSegments = u.pathname.split("/").filter(Boolean);
    if (pathSegments[0] === "i") return null;
    return pathSegments[0] || null;
  } catch (e) {
    console.warn("Error extracting username from url", url, e);
    return null;
  }
}
