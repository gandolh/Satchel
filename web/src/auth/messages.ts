import { authMessages } from "../../vendor/ward/ward-auth-react.js";

const messages = authMessages("Satchel");

export const { loginMessage, wardSignInMessage, sessionReasonMessage } = messages;
export const settingsMessage = messages.accountMessage;
