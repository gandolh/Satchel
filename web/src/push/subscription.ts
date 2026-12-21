import { appBase } from "../base";
import { pushRegistration as registrationFor } from "../../vendor/push/push.js";

export {
  base64UrlToBytes,
  isIos,
  pushSupport,
  readEnvironment,
  sameKey,
  subscribeWith,
  subscriptionBody,
} from "../../vendor/push/push.js";
export type { PushEnvironment } from "../../vendor/push/push.js";

export function pushRegistration(): Promise<ServiceWorkerRegistration | null> {
  return registrationFor(appBase());
}
