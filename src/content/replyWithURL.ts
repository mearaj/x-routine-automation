import {PING_REQUEST, PONG_RESPONSE, REQUEST_REPLY_WITH_URL, RESPONSE_REPLY_WITH_URL} from "../utils";
import {sameXTarget, wait} from "../utils/common.ts";
import type {ControllerToReplyWithURLRequest, ReplyWithURLToControllerResponse} from "../utils/automatedTasks.ts";
import {
  findComposerRoot,
  findPrimaryTweet,
  findReplyComposer,
  setComposerText,
  waitFor,
  waitForPrimaryTweet,
  waitForSubmitButton,
} from "./xDom.ts";

export function registerReplyWithURL() {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === REQUEST_REPLY_WITH_URL) {
      replyWithURL(message, sendResponse);
      return true;
    }
    if (message.type === PING_REQUEST) {
      sendResponse({type: PONG_RESPONSE});
      return true
    }
    return false;
  });
}

async function replyWithURL(message: ControllerToReplyWithURLRequest, sendResponse: (response: ReplyWithURLToControllerResponse) => void): Promise<void> {
  const response: ReplyWithURLToControllerResponse = {
    type: RESPONSE_REPLY_WITH_URL,
    sourceURL: message.sourceURL,
    targetURL: message.targetURL,
    timestamp: message.timestamp
  };
  if (!sameXTarget(window.location.href, message.targetURL)) {
    console.warn(`Url mismatch, provided target url is ${message.targetURL}, current is ${window.location.href}`);
    sendResponse(response);
    return;
  }
  if (!location.href.startsWith("https://x.com") && !location.href.startsWith("https://twitter.com")) {
    console.warn("Invalid current location", location.href);
    sendResponse(response);
    return;
  }

  if (!message.sourceURL) {
    console.warn(`No sourceURL found for ${message.sourceURL}`);
    sendResponse(response);
    return;
  }
  if (!/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i.test(message.sourceURL)) {
    sendResponse(response);
    return;
  }

  const errorMessage = document.body.textContent?.includes(
    'Something went wrong. Try reloading.'
  );

  if (errorMessage) {
    console.warn('Error detected — delaying...');
    await wait(1000 * 120);
    sendResponse(response);
    return;
  }

  const tweet = await waitForPrimaryTweet();
  if (!tweet && !findPrimaryTweet()) {
    console.warn(`Tweet not found`);
    sendResponse(response);
    return;
  }

  const replyBox = await waitFor(() => findReplyComposer(), 10000);

  if (!replyBox) {
    console.warn("❌ Reply input not found.");
    sendResponse(response);
    return;
  }

  if (replyBox instanceof HTMLTextAreaElement) {
    await setComposerText(replyBox, "");
  } else {
    const innerSpan = replyBox.querySelector('span[data-text="true"]');
    if (innerSpan) {
      innerSpan.textContent = '';
      replyBox.dispatchEvent(new InputEvent('input', {bubbles: true}));
    }
  }
  await wait(700);

  const box = replyBox.getBoundingClientRect();
  window.scrollTo({top: box.top + window.scrollY - 100, behavior: 'smooth'});
  replyBox.click();
  await wait(500);
  await setComposerText(replyBox, message.sourceURL);
  response.timestamp = Date.now();
  await wait(1500);
  const root = findComposerRoot(replyBox);
  const postReplyBtn = await waitForSubmitButton(root, "inline-reply", 8000);
  if (postReplyBtn) {
    postReplyBtn.scrollIntoView({behavior: "smooth", block: "center"});
    await wait(500);
    postReplyBtn.click();
  } else {
    console.warn("❌ Reply post button not found or disabled.");
  }
  await wait(2000);
  const newReplyBox = await waitFor(() => findReplyComposer(), 4000);
  if (newReplyBox) {
    if (newReplyBox instanceof HTMLTextAreaElement) {
      await setComposerText(newReplyBox, "");
    } else {
      const innerSpan = newReplyBox.querySelector('span[data-text="true"]');
      if (innerSpan) {
        innerSpan.textContent = '';
        newReplyBox.dispatchEvent(new InputEvent('input', {bubbles: true}));
      }
    }
    await wait(500);
    console.log("🧹 Cleared reply input box.");
  }
  sendResponse(response);
}
