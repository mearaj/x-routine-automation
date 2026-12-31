import {Store} from "webext-redux";

export const store = new Store();

export function resyncControllerStore(): Promise<void> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(
      {type: "webext.fetch_state", channelName: "webext.channel"},
      (message: {payload?: unknown} | undefined) => {
        if (message?.payload) {
          store.replaceState(message.payload as never);
        }
        resolve();
      }
    );
  });
}
