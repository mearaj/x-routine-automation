import {
  REQUEST_START_SCRAPE_FOLLOWINGS,
  REQUEST_STOP_SCRAPE_FOLLOWINGS,
  RESPONSE_START_SCRAPE_FOLLOWINGS
} from "../utils";
import type {Following} from "../utils/following.ts";
import {wait} from "../utils/common.ts";
import type {ControllerToFollowingRequest, FollowingToControllerResponse} from "../utils/automatedTasks.ts";

let shouldStop = false;

export function registerFollowingScraper() {
  chrome.runtime.onMessage.addListener((message: ControllerToFollowingRequest, _, sendResponse) => {
    if (message.type === REQUEST_START_SCRAPE_FOLLOWINGS && message.activeUsername) {
      shouldStop = false;
      scrapeFollowings(message, sendResponse);
      return true;
    }
    if (message.type === REQUEST_STOP_SCRAPE_FOLLOWINGS) {
      shouldStop = true;
      return true;
    }
    return false;
  });
}

function followingCells(): HTMLElement[] {
  const legacy = Array.from(document.querySelectorAll<HTMLElement>('button[data-testid="UserCell"], [data-testid="UserCell"]'));
  if (legacy.length) return legacy;
  return Array.from(document.querySelectorAll<HTMLElement>('div[role="link"][data-href^="/"]')).filter((el) => {
    const href = el.getAttribute("data-href") || "";
    return /^\/[A-Za-z0-9_]{1,15}\/?$/.test(href);
  });
}

function usernameFromCell(cell: HTMLElement): string | null {
  const href = cell.getAttribute("data-href") || cell.querySelector<HTMLAnchorElement>("a[href^='/']")?.getAttribute("href") || "";
  const hrefMatch = href.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
  if (hrefMatch) return hrefMatch[1];

  const avatarAlt = cell.querySelector<HTMLImageElement>('img[alt^="@"]')?.getAttribute("alt");
  if (avatarAlt?.startsWith("@")) return avatarAlt.slice(1);

  const spans = cell.querySelectorAll("span");
  for (const span of spans) {
    const text = span.textContent?.trim();
    if (text?.startsWith("@")) return text.slice(1);
  }
  return null;
}

function cellIsMutual(cell: HTMLElement): boolean {
  if (cell.querySelector('[data-testid="userFollowIndicator"]')) return true;
  return /follows you/i.test(cell.textContent || "");
}

async function scrapeFollowings(
  message: ControllerToFollowingRequest,
  sendResponse: (response: FollowingToControllerResponse) => void
): Promise<void> {
  const seen = new Set<string>(message.followings.map(e => e.username));
  const results: Following[] = [...message.followings];

  const waitForInitialLoad = async (): Promise<void> => {
    const start = Date.now();
    while (Date.now() - start < 20000) {
      if (followingCells().length > 0) return;
      await wait(200);
    }
  };

  const scrollAndCollect = async () => {
    let lastCount = 0;
    let idleTries = 0;
    const maxIdle = 10;

    while (idleTries < maxIdle) {
      if (shouldStop) {
        console.log("🛑 Scrape stopped by external message.");
        break;
      }

      const users = followingCells();

      users.forEach((user) => {
        const username = usernameFromCell(user);
        const isFollower = cellIsMutual(user);
        if (!username) return;

        if (seen.has(username)) {
          const existing = results.find(u => u.username === username);
          if (existing) {
            existing.mutual = isFollower;
          }
          return;
        }

        seen.add(username);
        const newEntry = {username, mutual: isFollower, timestamp: 0};
        results.push(newEntry);
      });

      if (users.length === lastCount) {
        idleTries++;
      } else {
        idleTries = 0;
        lastCount = users.length;
      }

      window.scrollBy({top: window.innerHeight, behavior: 'smooth'});
      await wait(1000);
    }
  };

  try {
    await waitForInitialLoad();
    await scrollAndCollect();
    sendResponse({
      type: RESPONSE_START_SCRAPE_FOLLOWINGS,
      followings: results,
      activeUsername: message.activeUsername,
      error: undefined
    });
    console.log(`✅ Saved ${results.length} followings for @${message.activeUsername}`);
  } catch (error) {
    console.error(error);
    sendResponse({
      type: RESPONSE_START_SCRAPE_FOLLOWINGS,
      followings: results,
      activeUsername: message.activeUsername,
      error: error?.toString() ?? "Error occurred",
    });
  }
}
