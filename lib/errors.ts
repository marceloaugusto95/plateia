export type ErrorCode =
  | "invalid_request"
  | "cookie_required"
  | "wrong_origin"
  | "room_not_found"
  | "rooms_full"
  | "sales_closed"
  | "open_order"
  | "seats_taken"
  | "order_not_found"
  | "order_closed"
  | "not_creator"
  | "simulation_running"
  | "simulation_cooldown";

export type ErrorDetails = {
  seatIds?: string[];
  retryAfterSeconds?: number;
};

/** A rule of the box office said no. Anything else that is thrown is a bug or an outage. */
export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly details: ErrorDetails;

  constructor(code: ErrorCode, details: ErrorDetails = {}) {
    super(code);
    this.name = "DomainError";
    this.code = code;
    this.details = details;
  }
}
