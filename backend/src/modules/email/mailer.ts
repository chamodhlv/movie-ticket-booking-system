import type { ErrorResponse } from "resend";
import { env } from "../../config/env";
import { resend } from "../../config/resend";

// Thrown when Resend says no. `retryable` tells the worker whether trying again can help.
export class EmailSendError extends Error {
  constructor(
    message: string,
    public retryable: boolean,
  ) {
    super(message);
  }
}

// Which Resend failures are worth retrying?
//   no status code      -> we never got an answer (network down, timeout): retry
//   429                 -> "slow down" / quota: retry later
//   409                 -> the same send is still in flight: retry
//   5xx                 -> Resend itself is having trouble: retry
//   any other 4xx       -> OUR request is wrong (bad API key, forbidden recipient, invalid
//                          address). Sending it again identically will fail identically.
function isRetryable(error: ErrorResponse): boolean {
  const code = error.statusCode;
  return code === null || code === 429 || code === 409 || code >= 500;
}

type Mail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: {
    filename: string;
    content: Buffer;
    contentType: string;
    contentId?: string;
  }[];
  // Protects against "sent, but we crashed before we could record it": a retry with the SAME
  // key gets Resend's original answer (for 24 hours) instead of a second e-mail.
  idempotencyKey: string;
};

// The ONE place that talks to Resend. HARD PART: Resend does NOT throw when sending fails. It
// RETURNS { data, error }. If we ignored `error`, the worker would think everything worked and the
// e-mail would be lost silently. So we convert it into a real exception, which makes BullMQ
// retry (or give up for good, see EmailSendError.retryable).
export async function sendMail({ idempotencyKey, ...mail }: Mail) {
  const { error } = await resend.emails.send(
    { from: env.EMAIL_FROM, ...mail },
    { idempotencyKey },
  );
  if (error) throw new EmailSendError(error.message, isRetryable(error));
}
