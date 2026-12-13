// OpenAPI 3 description of the API, shown as interactive docs at /docs (Swagger UI).
// test/docs.test.js calls every path listed here, so a documented route that doesn't exist fails the tests.

const id = { name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } };
const json = (schema) => ({ "application/json": { schema } });
const data = (schema) => json({ type: "object", properties: { data: schema } });
const ok = (description, schema) => ({ description, content: data(schema) });
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const err = (description) => ({ description, content: json(ref("Error")) });
const auth = [{ bearerAuth: [] }];

const eventFields = {
  title: { type: "string", maxLength: 150, example: "Arijit Singh Live" },
  description: { type: "string", maxLength: 5000, nullable: true },
  venue: { type: "string", maxLength: 150, example: "JLN Stadium" },
  city: { type: "string", maxLength: 80, example: "Delhi" },
  starts_at: { type: "string", example: "2027-01-20 19:00:00", description: "Local time, must be in the future" },
  price: { type: "number", minimum: 0, example: 1499, description: "At most 2 decimals" },
};

export const openapi = {
  openapi: "3.0.3",
  info: {
    title: "TixCore API",
    version: "1.0.0",
    description:
      "Ticket booking backend. Log in with `POST /api/auth/login` (demo: `aarav@example.com` / `password123`, organizer: `rohan@example.com`), click **Authorize** and paste the token.\n\n" +
      "Every error looks like `{ \"error\": { \"code\", \"message\", \"details?\" } }`. Rate-limited requests get 429 `RATE_LIMITED` with a `Retry-After` header.",
  },
  servers: [{ url: "/" }],
  tags: [{ name: "Auth" }, { name: "Me" }, { name: "Events" }, { name: "Bookings" }, { name: "Payments" }, { name: "System" }],
  components: {
    securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
    schemas: {
      Error: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: {
              code: { type: "string", example: "VALIDATION_FAILED" },
              message: { type: "string" },
              details: {},
            },
          },
        },
      },
      User: {
        type: "object",
        properties: {
          id: { type: "integer" }, name: { type: "string" }, email: { type: "string" },
          role: { type: "string", enum: ["attendee", "organizer"] }, created_at: { type: "string" },
        },
      },
      Event: {
        type: "object",
        properties: {
          id: { type: "integer" }, organizer_id: { type: "integer" }, ...eventFields,
          price: { type: "string", example: "1499.00" }, total_seats: { type: "integer" },
          available_seats: { type: "integer", description: "Always live (never cached)" },
          poster_url: { type: "string", nullable: true }, created_at: { type: "string" }, updated_at: { type: "string" },
        },
      },
      Booking: {
        type: "object",
        properties: {
          id: { type: "integer" }, user_id: { type: "integer" },
          status: { type: "string", enum: ["pending", "confirmed", "cancelled", "expired"] },
          hold_seconds_left: { type: "integer", nullable: true, description: "Seconds left to pay a pending hold" },
          total_amount: { type: "string", example: "2998.00" }, created_at: { type: "string" },
          payment_status: { type: "string", enum: ["paid", "refunded"], nullable: true },
          ticket_code: { type: "string", nullable: true, example: "TIX-6-1d97240645cac0cad1570bba", description: "Signed code for the QR ticket (confirmed bookings only)" },
          checked_in_at: { type: "string", nullable: true, description: "When the ticket was scanned at the door" },
          event: { type: "object", properties: { id: { type: "integer" }, title: { type: "string" }, venue: { type: "string" }, city: { type: "string" }, starts_at: { type: "string" } } },
          seat_numbers: { type: "array", items: { type: "integer" } },
        },
      },
      Auth: { type: "object", properties: { user: ref("User"), token: { type: "string" } } },
    },
  },
  paths: {
    "/health": {
      get: { tags: ["System"], summary: "Server and database are up", responses: { 200: { description: "OK" } } },
    },
    "/api/auth/signup": {
      post: {
        tags: ["Auth"], summary: "Create an account",
        requestBody: { required: true, content: json({ type: "object", required: ["name", "email", "password"], properties: {
          name: { type: "string" }, email: { type: "string", format: "email" },
          password: { type: "string", minLength: 8, description: "8 to 72 bytes" },
          role: { type: "string", enum: ["attendee", "organizer"], default: "attendee" },
        } }) },
        responses: { 201: ok("Account created", ref("Auth")), 400: err("Invalid input"), 409: err("Email already registered"), 429: err("Too many attempts") },
      },
    },
    "/api/auth/forgot-password": {
      post: {
        tags: ["Auth"], summary: "Email a password reset link (works once, for 30 minutes)",
        description: "Always answers the same, whether or not the email has an account, so it can't be used to discover accounts. At most one email a minute per account.",
        requestBody: { required: true, content: json({ type: "object", required: ["email"], properties: { email: { type: "string", format: "email" } } }) },
        responses: { 200: { description: "Same message for every email" }, 400: err("Invalid email"), 429: err("Too many requests") },
      },
    },
    "/api/auth/reset-password": {
      post: {
        tags: ["Auth"], summary: "Set a new password with the token from the email; signs out every existing session",
        requestBody: { required: true, content: json({ type: "object", required: ["token", "password"], properties: {
          token: { type: "string", description: "From the link's #token=…" }, password: { type: "string", minLength: 8, description: "8 to 72 bytes" },
        } }) },
        responses: { 200: { description: "Password changed" }, 400: err("INVALID_RESET_TOKEN (wrong, used or expired) or a weak password"), 429: err("Too many requests") },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Auth"], summary: "Log in and get a JWT (valid 1 hour)",
        requestBody: { required: true, content: json({ type: "object", required: ["email", "password"], properties: {
          email: { type: "string", example: "aarav@example.com" }, password: { type: "string", example: "password123" },
        } }) },
        responses: { 200: ok("Logged in", ref("Auth")), 401: err("Wrong email or password"), 429: err("5 failed logins: locked for 15 minutes") },
      },
    },
    "/api/me": {
      get: { tags: ["Me"], summary: "The logged-in user", security: auth, responses: { 200: ok("You", ref("User")), 401: err("Login required") } },
    },
    "/api/me/events": {
      get: {
        tags: ["Me"], summary: "Organizer dashboard: your events with seats sold, held and revenue", security: auth,
        responses: {
          200: ok("Events with sales", { type: "array", items: { type: "object", properties: {
            id: { type: "integer" }, title: { type: "string" }, starts_at: { type: "string" }, total_seats: { type: "integer" },
            sold: { type: "integer" }, held: { type: "integer" }, bookings: { type: "integer" }, revenue: { type: "string", example: "2998.00" },
          } } }),
          401: err("Login required"), 403: err("Organizers only"),
        },
      },
    },
    "/api/me/bookings": {
      get: { tags: ["Me"], summary: "Your bookings, newest first", security: auth, responses: { 200: ok("Bookings", { type: "array", items: ref("Booking") }), 401: err("Login required") } },
    },
    "/api/events": {
      get: {
        tags: ["Events"], summary: "Search, filter, sort and page through events",
        parameters: [
          { name: "q", in: "query", schema: { type: "string" }, description: "Searches title and venue" },
          { name: "city", in: "query", schema: { type: "string" } },
          { name: "from", in: "query", schema: { type: "string", format: "date" } },
          { name: "to", in: "query", schema: { type: "string", format: "date" } },
          { name: "min_price", in: "query", schema: { type: "number" } },
          { name: "max_price", in: "query", schema: { type: "number" } },
          { name: "sort", in: "query", schema: { type: "string", enum: ["starts_at", "-starts_at", "price", "-price"], default: "starts_at" } },
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
        ],
        responses: {
          200: { description: "One page of events", content: json({ type: "object", properties: {
            data: { type: "array", items: ref("Event") },
            meta: { type: "object", properties: { page: { type: "integer" }, limit: { type: "integer" }, total: { type: "integer" }, total_pages: { type: "integer" } } },
          } }) },
          400: err("Invalid filter"),
        },
      },
      post: {
        tags: ["Events"], summary: "Create an event (organizer)", security: auth,
        requestBody: { required: true, content: json({ type: "object", required: ["title", "venue", "city", "starts_at", "total_seats"], properties: {
          ...eventFields, total_seats: { type: "integer", minimum: 1, maximum: 100000, example: 500 },
        } }) },
        responses: { 201: ok("Created, with its seats", ref("Event")), 400: err("Invalid input"), 401: err("Login required"), 403: err("Organizers only") },
      },
    },
    "/api/events/{id}": {
      get: { tags: ["Events"], summary: "One event", parameters: [id], responses: { 200: ok("The event", ref("Event")), 404: err("Not found") } },
      patch: {
        tags: ["Events"], summary: "Edit your event (organizer, owner)", security: auth, parameters: [id],
        requestBody: { required: true, content: json({ type: "object", properties: eventFields, description: "total_seats can't be changed" }) },
        responses: { 200: ok("Updated", ref("Event")), 400: err("Invalid input"), 403: err("Not your event"), 404: err("Not found") },
      },
      delete: {
        tags: ["Events"], summary: "Delete your event (organizer, owner)", security: auth, parameters: [id],
        responses: { 204: { description: "Deleted" }, 403: err("Not your event"), 404: err("Not found"), 409: err("Event has bookings") },
      },
    },
    "/api/events/{id}/seats": {
      get: {
        tags: ["Events"], summary: "Seat map", parameters: [id],
        responses: { 200: ok("Every seat and its status", { type: "object", properties: {
          event_id: { type: "integer" }, total_seats: { type: "integer" }, available_seats: { type: "integer" },
          seats: { type: "array", items: { type: "object", properties: {
            id: { type: "integer" }, seat_number: { type: "integer" }, status: { type: "string", enum: ["available", "held", "booked"] },
          } } },
        } }), 404: err("Not found") },
      },
    },
    "/api/events/{id}/attendees": {
      get: {
        tags: ["Events"], summary: "Who is coming: confirmed bookings with name, email and seats (the event's organizer only)", security: auth, parameters: [id],
        responses: {
          200: ok("Attendees", { type: "array", items: { type: "object", properties: {
            booking_id: { type: "integer" }, name: { type: "string" }, email: { type: "string" },
            seat_numbers: { type: "array", items: { type: "integer" } }, total_amount: { type: "string" }, created_at: { type: "string" },
          } } }),
          401: err("Login required"), 403: err("Not your event"), 404: err("Event not found"),
        },
      },
    },
    "/api/events/{id}/check-in": {
      post: {
        tags: ["Events"], summary: "Scan a ticket at the door (the event's organizer only). Each ticket gets in once.", security: auth, parameters: [id],
        requestBody: { required: true, content: json({ type: "object", required: ["code"], properties: { code: { type: "string", example: "TIX-6-1d97240645cac0cad1570bba" } } }) },
        responses: {
          200: ok("Admitted", { type: "object", properties: { booking_id: { type: "integer" }, name: { type: "string" }, seat_numbers: { type: "array", items: { type: "integer" } }, checked_in_at: { type: "string" } } }),
          400: err("INVALID_TICKET (forged or mistyped)"), 403: err("Not your event"),
          409: err("ALREADY_CHECKED_IN (details: who and seats), WRONG_EVENT or TICKET_NOT_VALID (cancelled)"),
        },
      },
    },
    "/api/events/{id}/poster": {
      put: {
        tags: ["Events"], summary: "Upload or replace the poster (organizer, owner)", security: auth, parameters: [id],
        requestBody: { required: true, content: { "multipart/form-data": { schema: { type: "object", properties: {
          poster: { type: "string", format: "binary", description: "JPEG, PNG or WebP, at most 2 MB" },
        } } } } },
        responses: { 200: ok("Event with poster_url", ref("Event")), 400: err("Not an image"), 403: err("Not your event"), 413: err("Larger than 2 MB") },
      },
    },
    "/api/events/{id}/bookings": {
      post: {
        tags: ["Bookings"], summary: "Hold seats for 10 minutes", security: auth,
        description: "Creates a **pending** booking. Pay with `/api/bookings/{id}/payment` (or `/confirm` if free) within 10 minutes or the seats are released. Retrying with the same `Idempotency-Key` returns the same booking (header `Idempotent-Replayed: true`).",
        parameters: [id, { name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", pattern: "^[A-Za-z0-9_-]{8,100}$" }, description: "A fresh random value (e.g. a UUID) per booking attempt" }],
        requestBody: { required: true, content: json({ type: "object", required: ["seat_numbers"], properties: {
          seat_numbers: { type: "array", items: { type: "integer" }, minItems: 1, maxItems: 10, uniqueItems: true, example: [12, 13] },
        } }) },
        responses: {
          201: ok("Seats held", ref("Booking")), 400: err("Invalid input, missing key, unknown seats or event started"),
          401: err("Login required"), 404: err("Event not found"), 409: err("SEAT_TAKEN"),
          422: err("Idempotency-Key reused for a different request"), 429: err("More than 20 bookings a minute"),
        },
      },
    },
    "/api/bookings/{id}/confirm": {
      post: {
        tags: ["Bookings"], summary: "Confirm a FREE hold (pending → confirmed); sends a confirmation email", security: auth, parameters: [id],
        responses: { 200: ok("Confirmed (confirming twice is harmless)", ref("Booking")), 402: err("PAYMENT_REQUIRED: the booking costs money"), 404: err("Not your booking"), 409: err("HOLD_EXPIRED or ALREADY_CANCELLED") },
      },
    },
    "/api/bookings/{id}/payment": {
      post: {
        tags: ["Payments"], summary: "Start paying: create (or reuse) the gateway order for this booking", security: auth, parameters: [id],
        description: "The amount comes from the database, never from the browser. With `provider: razorpay`, open Razorpay Checkout with `key_id` + `order_id`; with `provider: mock`, pay with `/api/mock-gateway/pay`.",
        responses: {
          201: ok("Order", { type: "object", properties: { provider: { type: "string", enum: ["mock", "razorpay"] }, key_id: { type: "string" }, order_id: { type: "string" }, amount_paise: { type: "integer", example: 99900 }, currency: { type: "string", example: "INR" } } }),
          400: err("NO_PAYMENT_NEEDED (free booking)"), 404: err("Not your booking"), 409: err("ALREADY_PAID, HOLD_EXPIRED or ALREADY_CANCELLED"), 502: err("PAYMENT_GATEWAY_ERROR"),
        },
      },
    },
    "/api/bookings/{id}/payment/verify": {
      post: {
        tags: ["Payments"], summary: "Finish paying: check the gateway's signature and confirm the booking", security: auth, parameters: [id],
        description: "Safe to retry. A second payment for the same booking, or one that arrives after the hold expired or the booking was cancelled, is refunded automatically.",
        requestBody: { required: true, content: json({ type: "object", required: ["order_id", "payment_id", "signature"], properties: {
          order_id: { type: "string" }, payment_id: { type: "string" }, signature: { type: "string", description: "HMAC-SHA256 hex of order_id|payment_id" },
        } }) },
        responses: {
          200: ok("Confirmed", ref("Booking")), 400: err("INVALID_SIGNATURE"), 404: err("Not your booking / order"),
          409: err("HOLD_EXPIRED or ALREADY_CANCELLED; details.refunded = true"),
        },
      },
    },
    "/api/mock-gateway/pay": {
      post: {
        tags: ["Payments"], summary: "Test gateway's card page (only when Razorpay keys are not set)", security: auth,
        description: "Test cards: `4111 1111 1111 1111` succeeds, `4000 0000 0000 0002` is declined. Any future expiry, any 3-digit CVC. Card data is never stored.",
        requestBody: { required: true, content: json({ type: "object", required: ["order_id", "card_number", "expiry", "cvc"], properties: {
          order_id: { type: "string" }, card_number: { type: "string", example: "4111 1111 1111 1111" }, expiry: { type: "string", example: "12/30" }, cvc: { type: "string", example: "123" },
        } }) },
        responses: {
          200: ok("Paid: pass this to /verify", { type: "object", properties: { order_id: { type: "string" }, payment_id: { type: "string" }, signature: { type: "string" } } }),
          400: err("Invalid card details"), 402: err("CARD_DECLINED"), 404: err("Order not found"), 409: err("ORDER_ALREADY_PAID"),
        },
      },
    },
    "/api/payments/razorpay/webhook": {
      post: {
        tags: ["Payments"], summary: "Razorpay → server: payment.captured (signed with X-Razorpay-Signature)",
        description: "Confirms the booking even if the buyer closed the tab before /verify. Set the webhook secret as RAZORPAY_WEBHOOK_SECRET.",
        responses: { 200: { description: "Processed" }, 400: err("INVALID_SIGNATURE") },
      },
    },
    "/api/bookings/{id}/cancel": {
      post: {
        tags: ["Bookings"], summary: "Cancel a hold or booking; frees the seats", security: auth, parameters: [id],
        responses: { 200: ok("Cancelled", ref("Booking")), 400: err("Event already started"), 404: err("Not your booking"), 409: err("Already cancelled or expired") },
      },
    },
  },
};
