import {PING_REQUEST, PONG_RESPONSE, REQUEST_PREPARE_NAVIGATION, RESPONSE_PREPARE_NAVIGATION} from "../utils/keys";
import {discardOpenComposer} from "./xDom.ts";

export function registerPrepareNavigation() {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === REQUEST_PREPARE_NAVIGATION) {
      discardOpenComposer()
        .then(() => sendResponse({type: RESPONSE_PREPARE_NAVIGATION, ok: true}))
        .catch((error) => {
          console.warn("[content/prepareNavigation] failed", error);
          sendResponse({type: RESPONSE_PREPARE_NAVIGATION, ok: false});
        });
      return true;
    }
    if (message?.type === PING_REQUEST) {
      sendResponse({type: PONG_RESPONSE});
      return true;
    }
    return false;
  });
}
