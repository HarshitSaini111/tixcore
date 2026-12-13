// Every error response has the same shape, so a frontend can handle them all in one place:
//   { "error": { "code": "VALIDATION_FAILED", "message": "...", "details": [{ "field": "title", "message": "..." }] } }
// `code` is stable and meant for code (if/switch); `message` is for humans and may change.

const CODE_FOR_STATUS = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  402: "PAYMENT_REQUIRED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  422: "UNPROCESSABLE",
  413: "PAYLOAD_TOO_LARGE",
  429: "RATE_LIMITED",
  500: "INTERNAL_ERROR",
  502: "BAD_GATEWAY",
};

// An error we throw on purpose, with the HTTP status it should become.
export class AppError extends Error {
  constructor(status, message, details, code = CODE_FOR_STATUS[status]) {
    super(message);
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

const send = (res, { status, code, message, details }) =>
  res.status(status).json({ error: { code, message, ...(details && { details }) } });

export function notFound(req, res) {
  send(res, { status: 404, code: "ROUTE_NOT_FOUND", message: `Route ${req.method} ${req.originalUrl} not found` });
}

// Express 5 forwards errors from async handlers here automatically.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  // Errors raised by express.json() while reading the body
  if (err.type === "entity.parse.failed") {
    return send(res, { status: 400, code: "INVALID_JSON", message: "Request body is not valid JSON" });
  }
  if (err.type === "entity.too.large") {
    return send(res, { status: 413, code: "PAYLOAD_TOO_LARGE", message: "Request body is too large (limit 100kb)" });
  }
  if (err instanceof AppError) return send(res, err);

  console.error(err); // unexpected: log the real cause, but never leak it to the client
  send(res, { status: 500, code: "INTERNAL_ERROR", message: "Something went wrong" });
}
