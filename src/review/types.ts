/** Review-queue and clerk-reply types (spec F09, F13, 5.4, 9.6). */

export interface User {
  id: string;
  role: "reviewer" | "clerk" | "admin";
  /** Clerks only: the bodies this account has been verified to speak for. */
  verifiedForBodyIds?: string[];
}

export type Decision =
  | { kind: "approve" }
  | { kind: "reject"; reason: string }
  | { kind: "cant_tell"; reason: string }
  | { kind: "edit_wording"; publicText: string };

/** Thrown when a caller is not allowed to act or the input is invalid. */
export class ReviewError extends Error {
  constructor(
    public readonly code: "forbidden" | "not_found" | "invalid_state" | "invalid_input",
    message: string,
  ) {
    super(message);
    this.name = "ReviewError";
  }
}
