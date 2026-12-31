import {ACTIVE_USERNAME_KEY, ALL_USERNAMES_KEY, SOURCE_TWEET_URLS_KEY} from "./keys.ts";
import type {RootState} from "../store";
import {AutomatedTaskStatusEnum} from "../utils/automatedTasks.ts";
import type {Following} from "../utils/following.ts";
import {
  emptyUserInput,
  followingThresholdDuration as commonFollowingThresholdDuration,
  likeRtThresholdDuration as commonLikeRtThresholdDuration,
  minWaitingTimeForFollowing,
  minWaitingTimeForTweet,
  sourceToTargetThresholdDuration as commonSourceToTargetThresholdDuration,
  dedupeSourceTweetURLs
} from "./common.ts";

export const saveAppStateToStorage = async (appState: RootState): Promise<void> => {
  const userState = appState.user;
  const automatedTasksState = appState.automatedTasks;
  await chrome.storage.local.set({[ACTIVE_USERNAME_KEY]: userState.activeUsername});
  await chrome.storage.local.set({[ALL_USERNAMES_KEY]: userState.usernames});
  await chrome.storage.local.set({[SOURCE_TWEET_URLS_KEY]: automatedTasksState.sourceTweetURLs});
  if (userState.activeUsername) {
    await chrome.storage.local.set({[`${userState.activeUsername}:followings`]: userState.followings});
    await chrome.storage.local.set({[`${userState.activeUsername}:fundraiserURLs`]: userState.fundraiserURLs});
    await chrome.storage.local.set({[`${userState.activeUsername}:fundraiserExcludedURLs`]: userState.fundraiserExcludedURLs});
    await chrome.storage.local.set({[`${userState.activeUsername}:sourceReplies`]: automatedTasksState.sourceReplies});
    await chrome.storage.local.set({[`${userState.activeUsername}:sourceToTargetReplies`]: automatedTasksState.sourceToTargetReplies});
    await chrome.storage.local.set({[`${userState.activeUsername}:likeRtThresholdDuration`]: automatedTasksState.likeRtThresholdDuration});
    await chrome.storage.local.set({[`${userState.activeUsername}:sourceToTargetThresholdDuration`]: automatedTasksState.sourceToTargetThresholdDuration});
    await chrome.storage.local.set({[`${userState.activeUsername}:followingThresholdDuration`]: automatedTasksState.followingThresholdDuration});
    await chrome.storage.local.set({[`${userState.activeUsername}:userInput`]: automatedTasksState.userInput});
    await chrome.storage.local.set({[`${userState.activeUsername}:minWaitingTimeForFollowing`]: automatedTasksState.minWaitingTimeForFollowing});
    await chrome.storage.local.set({[`${userState.activeUsername}:minWaitingTimeForTweet`]: automatedTasksState.minWaitingTimeForTweet});
    await chrome.storage.local.set({[`${userState.activeUsername}:sourceTweetURLs`]: automatedTasksState.sourceTweetURLs});
  }
}

export const getAppStateFromStorage = async (): Promise<{
  automatedTasks: RootState["automatedTasks"],
  user: RootState["user"]
}> => {
  let activeUsername =
    (await chrome.storage.local.get([ACTIVE_USERNAME_KEY]))[ACTIVE_USERNAME_KEY];
  const usernames: string[] =
    (await chrome.storage.local.get([ALL_USERNAMES_KEY]))[ALL_USERNAMES_KEY] ?? [];

  if (!activeUsername && usernames.length > 0) {
    activeUsername = usernames[0];
    await chrome.storage.local.set({[ACTIVE_USERNAME_KEY]: activeUsername});
  }

  const globalSourceTweetURLs = dedupeSourceTweetURLs(
    (await chrome.storage.local.get([SOURCE_TWEET_URLS_KEY]))[SOURCE_TWEET_URLS_KEY] ?? []
  );

  if (!activeUsername) {
    return {
      user: {
        fundraiserExcludedURLs: [],
        activeUsername: '',
        usernames,
        fundraiserURLs: [],
        followings: [],
      },
      automatedTasks: {
        collectingFollowingsTask: AutomatedTaskStatusEnum.Idle,
        likeRtQuoteReplyStatus: AutomatedTaskStatusEnum.Idle,
        sourceTweetURLs: globalSourceTweetURLs,
        sourceReplies: {},
        sourceToTargetReplies: {},
        likeRtThresholdDuration: commonLikeRtThresholdDuration,
        sourceToTargetThresholdDuration: commonSourceToTargetThresholdDuration,
        followingThresholdDuration: commonFollowingThresholdDuration,
        targetTweetURLs: [],
        minWaitingTimeForFollowing,
        minWaitingTimeForTweet,
        userInput: emptyUserInput,
        verifiedByRadioWaterMelonState: {
          data: [],
          state: "idle",
        }
      },
    } as { automatedTasks: RootState["automatedTasks"], user: RootState["user"] };
  }

  const fundraiserURLs =
    (await chrome.storage.local.get([`${activeUsername}:fundraiserURLs`]))[
      `${activeUsername}:fundraiserURLs`
      ] ?? [];
  const fundraiserExcludedURLs =
    (await chrome.storage.local.get([`${activeUsername}:fundraiserExcludedURLs`]))[
      `${activeUsername}:fundraiserExcludedURLs`
      ] ?? [];
  const followings =
    ((await chrome.storage.local.get([`${activeUsername}:followings`]))[
      `${activeUsername}:followings`
      ] ?? []) as Following[];

  const sourceReplies =
    (await chrome.storage.local.get([`${activeUsername}:sourceReplies`]))[
      `${activeUsername}:sourceReplies`
      ] ?? {};

  const sourceToTargetReplies =
    (await chrome.storage.local.get([`${activeUsername}:sourceToTargetReplies`]))[
      `${activeUsername}:sourceToTargetReplies`
      ] ?? {};

  const likeRtThresholdDuration =
    (await chrome.storage.local.get([`${activeUsername}:likeRtThresholdDuration`]))[
      `${activeUsername}:likeRtThresholdDuration`
      ] ?? commonLikeRtThresholdDuration;

  const sourceToTargetThresholdDuration =
    (await chrome.storage.local.get([`${activeUsername}:sourceToTargetThresholdDuration`]))[
      `${activeUsername}:sourceToTargetThresholdDuration`
      ] ?? commonSourceToTargetThresholdDuration;

  const followingThresholdDuration =
    (await chrome.storage.local.get([`${activeUsername}:followingThresholdDuration`]))[
      `${activeUsername}:followingThresholdDuration`
      ] ?? commonFollowingThresholdDuration;

  const derivedMinWaitingTimeForFollowing =
    (await chrome.storage.local.get([`${activeUsername}:minWaitingTimeForFollowing`]))[
      `${activeUsername}:minWaitingTimeForFollowing`
      ] ?? minWaitingTimeForFollowing;

  const derivedMinWaitingTimeForTweet =
    (await chrome.storage.local.get([`${activeUsername}:minWaitingTimeForTweet`]))[
      `${activeUsername}:minWaitingTimeForTweet`
      ] ?? minWaitingTimeForTweet;

  const userInput =
    (await chrome.storage.local.get([`${activeUsername}:userInput`]))[
      `${activeUsername}:userInput`
      ] ?? emptyUserInput;
    const perUserSourceTweetURLs =
      (await chrome.storage.local.get([`${activeUsername}:sourceTweetURLs`]))[
        `${activeUsername}:sourceTweetURLs`
      ];
    const sourceTweetURLs = dedupeSourceTweetURLs(
      Array.isArray(perUserSourceTweetURLs) ? perUserSourceTweetURLs : globalSourceTweetURLs
    );


  return {
    user: {
      fundraiserExcludedURLs,
      activeUsername,
      usernames,
      fundraiserURLs,
      followings,
    },
    automatedTasks: {
      sourceReplies,
      sourceToTargetReplies,
      likeRtThresholdDuration: likeRtThresholdDuration,
      sourceToTargetThresholdDuration: sourceToTargetThresholdDuration,
      followingThresholdDuration: followingThresholdDuration,
      collectingFollowingsTask: AutomatedTaskStatusEnum.Idle,
      likeRtQuoteReplyStatus: AutomatedTaskStatusEnum.Idle,
      sourceTweetURLs,
      targetTweetURLs: [],
      minWaitingTimeForFollowing: derivedMinWaitingTimeForFollowing,
      minWaitingTimeForTweet: derivedMinWaitingTimeForTweet,
      userInput,
      verifiedByRadioWaterMelonState: {
        data: [],
        state: "idle",
      }
    },
  } as { automatedTasks: RootState["automatedTasks"], user: RootState["user"] };
};
