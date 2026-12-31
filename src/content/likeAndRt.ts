// content/likeAndRt.ts
import {PING_REQUEST, PONG_RESPONSE, REQUEST_LIKE_AND_RT, RESPONSE_LIKE_AND_RT,} from "../utils/keys";
import {extractUsernameFromXUrl, sameXTarget, sameXUrl, wait} from "../utils/common.ts";
import type {
  ControllerToLikeAndRtInput,
  ControllerToLikeAndRtRequest,
  LikeAndRtToControllerResponse,
  SourceReplies,
} from "../utils/automatedTasks.ts";
import {
  discardOpenComposer,
  closeNonComposerDialogs,
  findComposerRoot,
  findDialogCloseButton,
  findFileInput,
  findQuoteComposer,
  findQuoteDialog,
  findReplyComposer,
  findLikeButton,
  findPrimaryTweet,
  findQuoteMenuItem,
  findReplyButton,
  findRepostConfirmItem,
  findRestrictedProfileButton,
  findRetweetButton,
  findUnretweetButton,
  findVisibleDialog,
  getProfileDescriptionText,
  getProfileNameText,
  getProfileUrlText,
  getTweetText,
  getTweetUrl,
  scrollProfileTimelineIntoView,
  setComposerText,
  waitFor,
  waitForPrimaryTweet,
  waitForSubmitButton,
} from "./xDom.ts";

export function registerLikeAndRtProcessor() {
  chrome.runtime.onMessage.addListener((message: ControllerToLikeAndRtRequest, _sender, sendResponse) => {
    if (message.type === REQUEST_LIKE_AND_RT) {
      likeAndRtProcessor(message, sendResponse);
      return true;
    }
    if (message.type === PING_REQUEST) {
      sendResponse({type: PONG_RESPONSE});
      return true
    }
    return false;
  });
}

async function likeAndRtProcessor(message: ControllerToLikeAndRtRequest, sendResponse: (response: LikeAndRtToControllerResponse) => void): Promise<void> {
  let response: LikeAndRtToControllerResponse = {
    type: RESPONSE_LIKE_AND_RT,
    url: message.url,
    timestamp: message.timestamp,
    error: null,
  };
  if (!sameXTarget(location.href, message.url)) {
    const error = `expected ${message.url} and found ${location.href}`;
    console.error(error);
    response.error = error;
    sendResponse(response);
    return;
  }

  let errorMessage = document.body.textContent?.includes(
    'Something went wrong. Try reloading.'
  );

  if (errorMessage) {
    response.error = "Something went wrong. Try reloading.";
    console.error(response.error);
    await wait(1000 * 120);
    sendResponse(response);
    return;
  }

  errorMessage = document.body.textContent?.toLowerCase().includes(('Verify you are human').toLowerCase());
  if (errorMessage) {
    response.error = 'Verify you are human';
    console.error(response.error);
    sendResponse(response);
    return;
  }
  errorMessage = document.body.textContent?.includes('Caution: This account is temporarily restricted');
  if (errorMessage) {
    console.warn('account is temporarily restricted');
    const viewProfileButton = findRestrictedProfileButton();
    if (!viewProfileButton) {
      sendResponse(response);
      return;
    }
    viewProfileButton.click();
    await wait(1000 * 2);
  }

  scrollProfileTimelineIntoView();
  await wait(500);
  await waitForPrimaryTweet();

  const {
    isFundraiser,
    tweet,
    tweetUrl,
    isGaza
  } = getMatchingFundraiserUrl(message.fundraiserURLs, message.fundraiserExcludedURLs, message.verifiedRadioWaterMelonUsers);
  if (!tweet || !tweetUrl || (!isFundraiser && !message.isFundraiser)) {
    response.timestamp = Date.now();
    response.error = "Tweets not found";
    sendResponse(response);
    return;
  }
  console.log("isFundraiser", isFundraiser);
  console.log("tweet", tweet);
  console.log("tweetUrl", tweetUrl);
  console.log("isGaza", isGaza);
  const isReallyGaza = isGaza || !!message.isGaza;
  console.log("isReallyGaza", isReallyGaza);
  console.log("message", message);
  try {
    response.url = tweetUrl;
    response = await likeAndRtPinnedPostOnProfile(response, tweet, isReallyGaza, message.sourceReplies, message.threshold, message.userInput, message.verifiedRadioWaterMelonUsers, message.rwScreenshot);
    console.log("response", response);
  } catch (e) {
    console.error(e);
  }
  sendResponse(response);
}


function getMatchingFundraiserUrl(urlsToMatch: string[], urlsToExclude: string[], verifiedRadioWaterMelonUsers: string[]): {
  tweetUrl: string,
  tweet: HTMLElement | null,
  isFundraiser: boolean,
  isGaza: boolean,
} {
  const tweet = findPrimaryTweet();
  const tweetUrl = tweet ? getTweetUrl(tweet) : "";

  if (!tweet || !tweetUrl) return {tweetUrl, tweet, isFundraiser: false, isGaza: false};

  const descriptionText = getProfileDescriptionText();
  const userName = getProfileNameText();
  const userUrlText = getProfileUrlText();
  const tweetText = tweet.textContent ?? "";
  const tweetAltText = getTweetText(tweet);

  const donateRegex = /donat(e|ion)/i;
  const gazaTestRegex = /gaza|palestine|🇵🇸/i;
  const verifiedArr = (Array.isArray(verifiedRadioWaterMelonUsers) ? verifiedRadioWaterMelonUsers : Array.from(verifiedRadioWaterMelonUsers ?? []))
  .map(u => String(u ?? '').replace(/^@/, '').toLowerCase())
  .filter(Boolean);
  const usernameFromTweet = extractUsernameFromXUrl(tweetUrl)?.replace(/^@/, '').toLowerCase() ?? "";
  const isVerifiedRM = usernameFromTweet !== "" && verifiedArr.includes(usernameFromTweet);
  let matched = false;
  const excluded = urlsToExclude.some((url) => {
    const lowercaseUrl = url.toLowerCase();
    return (
      descriptionText.toLowerCase().includes(lowercaseUrl) ||
      tweetText.toLowerCase().includes(lowercaseUrl) ||
      tweetUrl.toLowerCase().includes(lowercaseUrl) ||
      userUrlText.toLowerCase().includes(lowercaseUrl) ||
      sameXUrl(location.href, url) || location.href.toLowerCase().startsWith(url.toLowerCase())
    );
  })
  if (!excluded) {
    matched = urlsToMatch.some(url => {
      const truncatedUrl = url.replace("https://", "").toLowerCase();

      return (
        descriptionText.toLowerCase().includes(truncatedUrl) ||
        tweetText.toLowerCase().includes(truncatedUrl) ||
        tweetUrl.toLowerCase().includes(truncatedUrl) ||
        userUrlText.toLowerCase().includes(truncatedUrl) ||
        donateRegex.test(descriptionText) ||
        donateRegex.test(tweetText) ||
        donateRegex.test(tweetUrl) ||
        donateRegex.test(userUrlText)
      );
    });
  }
  const isGaza = gazaTestRegex.test(descriptionText) ||
    gazaTestRegex.test(tweetText) ||
    gazaTestRegex.test(tweetAltText) ||
    gazaTestRegex.test(tweetUrl) ||
    gazaTestRegex.test(userUrlText) ||
    gazaTestRegex.test(userName)

  const isFundraiser = matched || isVerifiedRM;
  return {tweetUrl: tweetUrl, tweet: tweet, isFundraiser, isGaza: isGaza};
}

async function attachMedia(root: ParentNode, media: {base64?: string; name?: string; type?: string} | null | undefined): Promise<void> {
  if (!media || typeof media !== "object" || !media.base64?.startsWith("data:")) return;
  try {
    const blob = await (await fetch(media.base64)).blob();
    const filename = media.name || `media.${(blob.type || "").split("/")[1] || "bin"}`;
    const fileType = media.type || blob.type || "application/octet-stream";
    const file = new window.File([blob], filename, {type: fileType});
    const dt = new DataTransfer();
    dt.items.add(file);
    const fileInput = findFileInput(root);
    if (!fileInput) {
      console.warn("❌ File input not found in composer.");
      return;
    }
    fileInput.files = dt.files;
    fileInput.dispatchEvent(new Event("input", {bubbles: true}));
    fileInput.dispatchEvent(new Event("change", {bubbles: true}));
    await wait(3000);
    await closeNonComposerDialogs();
    const progressEl = (root instanceof Element ? root : document).querySelector('div[aria-live="polite"][role="status"]') as HTMLElement | null;
    if (progressEl) {
      const timeoutMs = 20000;
      const intervalMs = 200;
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const txt = (progressEl.textContent || "").trim();
        if (txt.includes("100%")) break;
        await wait(intervalMs);
      }
    }
    console.log("✅ Media injected (image/video).");
  } catch (e) {
    console.error("⚠️ Failed to inject media:", e);
  }
}

async function openReplyComposer(tweet: HTMLElement): Promise<{root: HTMLElement; composer: HTMLElement | null; replyDisabled: boolean}> {
  const commentButton = findReplyButton(tweet);
  if (commentButton) {
    commentButton.click();
  }

  const dialog = await waitFor(() => findVisibleDialog(), 4000);
  if (dialog) {
    const composerReady = await waitFor(() => findReplyComposer(), 2500);
    if (!composerReady && !dialog.querySelector("textarea, [data-composer], [data-testid='tweetTextarea_0']")) {
      const closeBtn = findDialogCloseButton(dialog);
      closeBtn?.click();
      await wait(500);
      return {root: dialog, composer: null, replyDisabled: true};
    }
    const composer = await waitFor(() => findReplyComposer(), 6000);
    return {root: dialog, composer, replyDisabled: false};
  }

  const composer = await waitFor(() => findReplyComposer(), 6000);
  const root = composer?.closest<HTMLElement>("[role='dialog'], form, [data-composer], article")
    || findComposerRoot(composer);
  return {root, composer, replyDisabled: false};
}

async function likeAndRtPinnedPostOnProfile(response: LikeAndRtToControllerResponse, tweet: HTMLElement, isGaza: boolean, sourceReplies: SourceReplies, threshold: number, userInput: ControllerToLikeAndRtInput, verifiedRadioWaterMelonUsers: string[], rwScreenshot?: string): Promise<LikeAndRtToControllerResponse> {
  const like = findLikeButton(tweet);
  const retweet = findRetweetButton(tweet);
  await wait(500);

  if (like) {
    like.click();
    await wait(1500);
  }

  if (retweet) {
    retweet.click();
    await wait(1000);
  }

  const repostMenuItem = findRepostConfirmItem();
  if (repostMenuItem) {
    repostMenuItem.click();
    await wait(1500);
  }

  if (sourceReplies[response.url] && sourceReplies[response.url].timestamp && threshold != 0) {
    const sourceTimestamp = sourceReplies[response.url].timestamp;
    const timeDifference = Date.now() - sourceTimestamp;
    if (timeDifference < threshold) {
      response.error = "Time difference is less than threshold";
      return response;
    }
  }
  response.timestamp = Date.now();
  const usernameExtracted = extractUsernameFromXUrl(response.url);
  console.log("usernameExtracted", usernameExtracted);
  const verifiedArrForProfile = (Array.isArray(verifiedRadioWaterMelonUsers) ? verifiedRadioWaterMelonUsers : Array.from(verifiedRadioWaterMelonUsers ?? []))
  .map(u => String(u ?? '').replace(/^@/, '').toLowerCase())
  .filter(Boolean);

  let isWaterMelonVerified = false;
  if (usernameExtracted) {
    const handle = usernameExtracted.replace(/^@/, '').toLowerCase();
    isWaterMelonVerified = verifiedArrForProfile.includes(handle);
  }
  isGaza = isGaza || isWaterMelonVerified;
  let commentText = userInput.gazaRtText;
  let quoteText = userInput.gazaQuoteText;
  if (!isGaza) {
    commentText = userInput.rtText;
    quoteText = userInput.quoteText;
  }
  if (isWaterMelonVerified) {
    quoteText = "#VerifiedByRadioWaterMelon " + quoteText;
  }

  const commentButton = findReplyButton(tweet);
  if (!commentButton) {
    response.error = "comment button not found for reply"
    console.log(response.error);
    return response;
  }

  const {root, composer, replyDisabled} = await openReplyComposer(tweet);
  if (!composer && !replyDisabled) {
    response.error = "❌ Reply input not found."
    console.warn(response.error);
    return response;
  }

  await wait(200);
  if (composer && !replyDisabled) {
    const box = composer.getBoundingClientRect();
    window.scrollTo({top: box.top + window.scrollY - 100, behavior: 'smooth'});
    await setComposerText(composer, commentText);
    await wait(1500);
    const imageToInsert = isGaza ? userInput.gazaRtImage : userInput.rtImage;
    console.log("imageToInsert", imageToInsert);
    await attachMedia(root, imageToInsert);
    await closeNonComposerDialogs();
    const replyComposer = findReplyComposer() || composer;
    if (commentText && replyComposer instanceof HTMLTextAreaElement && !replyComposer.value.includes(commentText.slice(0, Math.min(12, commentText.length)))) {
      await setComposerText(replyComposer, commentText);
      await wait(800);
    }

    const postReplyBtn = await waitForSubmitButton(findComposerRoot(replyComposer), "inline-reply", 10000);
    if (postReplyBtn) {
      postReplyBtn.click();
      await wait(6000);
      console.log("✅ Replied with text and GIF.");
    } else {
      console.warn("❌ Reply post button not found or disabled.");
    }
  }

  await discardOpenComposer();
  if (!sameXTarget(location.href, response.url) || location.pathname.startsWith("/compose/")) {
    history.back();
    await wait(1500);
  }
  const tweetAfterReply = await waitForPrimaryTweet() || tweet;
  const retweetAfterReply = findRetweetButton(tweetAfterReply) || findUnretweetButton(tweetAfterReply);
  if (!retweetAfterReply) {
    return response;
  }
  retweetAfterReply.click();
  await wait(500);

  const quoteMenuItem = await waitFor(() => findQuoteMenuItem(), 4000);
  if (!quoteMenuItem) {
    response.error = "❌ Quote menu item not found.";
    console.warn(response.error);
    return response;
  }

  quoteMenuItem.click();
  await wait(2500);

  const quoteComposer = await waitFor(() => findQuoteComposer(), 10000);
  if (!quoteComposer) {
    response.error = "❌ Quote editor not found."
    console.warn(response.error);
    return response;
  }

  await setComposerText(quoteComposer, quoteText);
  const quoteRoot = findQuoteDialog() || quoteComposer.closest<HTMLElement>("[role='dialog']") || findComposerRoot(quoteComposer);

  if (isWaterMelonVerified && rwScreenshot && rwScreenshot.startsWith('data:image/')) {
    try {
      if (usernameExtracted) {
        const handleForUrl = usernameExtracted.startsWith('@') ? usernameExtracted : `@${usernameExtracted}`;
        const rwLink = quoteText + `\nhttps://radiowatermelon.com/tools/verified-accounts?filterAB=${handleForUrl}`
        await setComposerText(quoteComposer, rwLink);
        await wait(300);
      }
      await attachMedia(quoteRoot, {base64: rwScreenshot, name: "rw-certificate.png", type: "image/png"});
    } catch (e) {
      console.error('⚠️ Failed to inject RW screenshot into QUOTE:', e);
    }
  }

  await wait(2500);
  const postBtn = await waitForSubmitButton(quoteRoot, "post", 8000);
  if (postBtn) {
    postBtn.click();
    await wait(2000);
    console.log("✅ Quote tweet posted.");
  } else {
    console.warn("❌ Post button not found or still disabled.");
  }

  await discardOpenComposer();
  await wait(1000);
  return response;
}
