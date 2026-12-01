import type { ErrorCode } from "@satchel/shared";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | null;

  constructor(status: number, code: ErrorCode | null, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export class Unavailable extends ApiError {
  constructor(status = 503, message = "Satchel can't reach sign-in right now.") {
    super(status, "unavailable", message);
    this.name = "Unavailable";
  }
}

export class SignedOut extends Error {
  constructor() {
    super("Signed out. Taking you to sign in.");
    this.name = "SignedOut";
  }
}

export class NetworkError extends Error {
  constructor(cause: unknown) {
    super("Satchel can't be reached. Check your connection.", { cause });
    this.name = "NetworkError";
  }
}
