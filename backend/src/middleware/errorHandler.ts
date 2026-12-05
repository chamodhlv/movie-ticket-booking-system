import { NextFunction, Request, Response } from "express";
import { HttpError } from "../utils/httpError";
import { logger } from "../config/logger";
import { ZodError } from "zod";

// Express recognises an error handler by its 4 parameters, so keep `_next`
// even though we don't use it.
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof ZodError) {
    res.status(400).json({
      message: "Validation failed",
      errors: err.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({ message: err.message });
    return;
  }

  // 11000 = MongoDB duplicate key. This catches the race where two people register
  // the same email at the same moment (the unique index is the final guard).
  if (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: number }).code === 11000
  ) {
    res.status(409).json({ message: "Already exists" });
    return;
  }

  // Errors from express.json() (body-parser) are the CLIENT's mistake, not ours: broken JSON
  // (400) or a body over the 100 kb limit (413). They carry a numeric `status` and
  // `expose: true`, which means "safe to show". We answer with our OWN short message instead of
  // the library's, so no internal detail can ever leak.
  if (typeof err === "object" && err !== null) {
    const { status, expose } = err as { status?: unknown; expose?: unknown };
    if (
      typeof status === "number" &&
      status >= 400 &&
      status < 500 &&
      expose === true
    ) {
      const message =
        status === 413
          ? "Request body too large"
          : status === 400
            ? "Invalid request body"
            : "Bad request";
      res.status(status).json({ message });
      return;
    }
  }

  // Unknown error: log the details, but never leak them to the client.
  logger.error(err);
  res.status(500).json({ message: "Internal server error" });
}
