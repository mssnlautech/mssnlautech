// Small typed wrapper around fetch for the browser's calls to /api/* (proxied to the backend by
// proxy.ts). It never throws: every outcome, network failure included, comes back as a result.
//
// Users only ever see the friendly messages below, never a raw code or server text. The one
// exception is per-field validation messages, which the backend documents as safe to show.

export type FieldErrors = Partial<Record<string, string[]>>;

export type ErrorDetails = Record<string, string | number | boolean | null>;

export type ApiFailure = {
  /** HTTP status, or 0 when the request never got an answer. */
  status: number;
  /** The backend's stable code ("rate_limited", ...), or "network_error" / "unexpected_response". */
  code: string;
  /** Safe to show. */
  message: string;
  fieldErrors?: FieldErrors;
  /** Flat facts a few errors carry (when a ticket was used, say), for the page to show its own way. */
  details?: ErrorDetails;
  /** From Retry-After, on 429. */
  retryAfterSec?: number;
  /** Quote this when reporting a problem. */
  requestId?: string;
};

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; error: ApiFailure };

/** "in 45 seconds", "in about 3 minutes", or "in a little while" when unknown. */
export function retryText(seconds: number | undefined) {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return "in a little while";
  if (seconds < 60) return `in ${Math.ceil(seconds)} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? "in about a minute" : `in about ${minutes} minutes`;
}

const GENERIC = "Something went wrong on our side. Please try again later.";

const MESSAGES: Record<string, string> = {
  validation_error: "Please fix the highlighted fields.",
  bad_request: "Something went wrong with that request. Please refresh the page and try again.",
  captcha_failed: "We couldn't confirm you're human. Please complete the check and try again.",
  captcha_unavailable: "We couldn't run the security check just now. Please try again in a moment.",
  invalid_token: "This link is invalid or has expired.",
  invalid_password: "Your current password is incorrect.",
  unauthorized: "Please sign in to continue.",
  invalid_credentials: "Wrong email or password.",
  email_not_verified: "Please confirm your email address first. We can send you a new link.",
  invalid_origin: "This request was blocked. Please refresh the page and try again.",
  forbidden: "You don't have permission to do that.",
  invalid_setup_code: "The setup code is incorrect or setup is closed.",
  setup_closed: "First administrator setup has already been completed.",
  member_not_verified: "This is available once your membership has been verified.",
  not_found: "We couldn't find that.",
  payload_too_large: "That's too much to send at once.",
  newsletter_unavailable: "We couldn't sign you up just now. Please try again in a few minutes.",
  backend_unavailable: "This service isn't available right now. Please try again later.",
  network_error: "We couldn't reach the server. Check your connection and try again.",
  // Portal
  field_locked: "Your name and gender are confirmed. Contact the General Secretary to change them.",
  already_paid: "You've already paid this session's dues.",
  no_dues: "This session's dues haven't been set yet.",
  payment_provider_error: "We couldn't reach the payment service. Please try again in a moment.",
  payments_unavailable: "Online payment isn't available right now. Please try again later.",
  test_not_open: "This test isn't open yet.",
  test_closed: "This test has closed.",
  attempt_used: "You've already taken this test.",
  attempt_in_progress: "This test is already running in another tab.",
  test_not_ready: "This test isn't ready yet. Please try again later.",
  attempt_closed: "Time is up for this attempt.",
  event_full: "Sorry, this event is full.",
  registration_closed: "Registration for this event has closed.",
  capacity_below_tickets: "More tickets are already issued than that. Set the capacity at least as high as the tickets issued.",
  wrong_event: "This ticket is for another event.",
  already_checked_in: "This ticket has already been checked in.",
  ticket_cancelled: "This ticket was cancelled.",
  request_open: "You already have a request in progress. Welfare will be in touch about it.",
  too_many_open_threads: "You already have three conversations open. Please carry on in one of those.",
  // Golden Ink
  already_submitted: "An essay has already been submitted with this email address or matric number. Each person may enter once.",
  submissions_closed: "Submissions have closed.",
  golden_ink_unavailable: "Submissions are not open on the website yet. Please check back shortly.",
  upload_missing: "We did not receive your file. Please complete the security check and press Submit again.",
  file_too_large: "The file must be 5 MB or smaller.",
  // Dawrah
  dawrah_day_closed: "Attendance check-in for this day is not open right now.",
  invalid_checkin_code: "That check-in code is incorrect. Please confirm today's code at the venue.",
  dawrah_attendee_not_found: "We couldn't find any Dawrah attendance record for that Gmail address.",
  checkin_code_required: "Set a check-in code before opening attendance for this day.",
  empty_csv: "The CSV must have a header row and at least one attendee row.",
  invalid_csv_headers: "Could not find Official Name, Gmail/Email, and Phone Number columns in that CSV.",
  dawrah_exam_not_found: "The Dawrah exam hasn't been set up yet. Please check back later.",
  dawrah_exam_closed: "The Dawrah exam isn't open right now.",
  invalid_exam_code: "That exam code is incorrect. Please confirm the code announced in the hall.",
  invalid_exam_token: "Your exam was opened on another device or tab. Start again with your Gmail and exam code to continue.",
  dawrah_exam_time_up: "Time is up for your exam.",
  dawrah_exam_submitted: "You've already submitted this exam.",
  exam_code_required: "Set an exam code before opening the exam.",
  dawrah_exam_no_questions: "Upload the questions before opening the exam.",
  dawrah_exam_started: "Students have already started the exam, so questions can't be added, removed or replaced now. You can still edit a question or fix its answer.",
  invalid_exam_csv: "Could not find the Question, Option A, Option B and Answer columns in that CSV. Start from the template, keep its header row, and save as CSV (UTF-8).",
  invalid_correct_option: "Mark which option is correct.",
  dawrah_exam_too_many_questions: "The exam can have at most 200 questions.",
  dawrah_exam_options_locked: "Students have already started the exam, so the number of options can't change. You can still edit the wording or the correct answer.",
  // Materials library
  library_unavailable: "The library isn't available right now. Please try again later.",
  download_limit_reached: "You've used your downloads for now. Once an executive confirms your membership, downloads are unlimited.",
  file_type_mismatch: "That file isn't a real PDF, Word, PowerPoint or image file. Please upload the original.",
  not_pending: "That material has already been reviewed.",
  // CBT staff
  slug_taken: "Another test already uses that web address. Choose a different one.",
  invalid_window: "The closing time must be after the opening time.",
  bank_too_small: "A published test needs at least as many questions as each attempt draws. Add questions, draw fewer, or unpublish it first.",
  has_repeat_attempts: "Some members have already taken this test more than once, so it can't be limited to one attempt now.",
  question_in_use: "Members have already answered this question, so it can't be deleted. Edit it instead.",
};

/** The message to show for an error code. */
export function friendlyMessage(code: string, retryAfterSec?: number) {
  if (code === "rate_limited") return `Too many attempts. Please try again ${retryText(retryAfterSec)}.`;
  return MESSAGES[code] ?? GENERIC;
}

/** Retry-After is seconds, or (rarely) an HTTP date. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  if (/^\d+$/.test(value.trim())) return Number(value.trim());
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, Math.round((at - now) / 1000));
}

type ErrorBody = { error?: { code?: unknown; issues?: unknown; details?: unknown }; requestId?: unknown };

/** Only flat values, and no long text: details are facts to show, not messages. */
function detailsFrom(details: unknown): ErrorDetails | undefined {
  if (!details || typeof details !== "object" || Array.isArray(details)) return undefined;
  const out: ErrorDetails = {};
  for (const [key, value] of Object.entries(details)) {
    if (value === null || typeof value === "number" || typeof value === "boolean" || (typeof value === "string" && value.length <= 300)) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function fieldErrorsFrom(issues: unknown): FieldErrors | undefined {
  if (!Array.isArray(issues)) return undefined;
  const out: FieldErrors = {};
  for (const issue of issues) {
    const { path, message } = (issue ?? {}) as { path?: unknown; message?: unknown };
    if (typeof path !== "string" || path === "" || typeof message !== "string" || message.length > 300) continue;
    (out[path] ??= []).push(message);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Turns any response into a result. Exported for tests. */
export async function parseResponse<T>(res: Response): Promise<ApiResult<T>> {
  const body: unknown = await res.json().catch(() => null);
  if (res.ok) return { ok: true, status: res.status, data: (body ?? {}) as T };

  const { error, requestId } = (body ?? {}) as ErrorBody;
  const code = typeof error?.code === "string" && /^[a-z_]{1,64}$/.test(error.code) ? error.code : "unexpected_response";
  const retryAfterSec = res.status === 429 ? parseRetryAfter(res.headers.get("retry-after")) : undefined;
  return {
    ok: false,
    error: {
      status: res.status,
      code,
      message: friendlyMessage(code, retryAfterSec),
      fieldErrors: code === "validation_error" ? fieldErrorsFrom(error?.issues) : undefined,
      details: detailsFrom(error?.details),
      retryAfterSec,
      requestId: typeof requestId === "string" ? requestId : (res.headers.get("x-request-id") ?? undefined),
    },
  };
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** JSON body. POST, PUT and PATCH always send one ({} when omitted), as the backend requires. */
  body?: unknown;
  /** Sent in X-Turnstile-Token (sign-up and password-reset requests). */
  turnstileToken?: string;
  signal?: AbortSignal;
  /** For tests. */
  fetchImpl?: typeof fetch;
};

/** Calls a same-origin /api path. Cookies travel automatically; nothing is stored in JS. */
export async function apiRequest<T = { status: string; message?: string }>(path: `/api/${string}`, options: RequestOptions = {}): Promise<ApiResult<T>> {
  const { method = "GET", body, turnstileToken, signal, fetchImpl = fetch } = options;
  const headers: Record<string, string> = { accept: "application/json" };
  const sendsBody = method === "POST" || method === "PUT" || method === "PATCH";
  if (sendsBody) headers["content-type"] = "application/json";
  if (turnstileToken) headers["x-turnstile-token"] = turnstileToken;

  let res: Response;
  try {
    res = await fetchImpl(path, {
      method,
      headers,
      body: sendsBody ? JSON.stringify(body ?? {}) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
  } catch {
    return { ok: false, error: { status: 0, code: "network_error", message: friendlyMessage("network_error") } };
  }
  return parseResponse<T>(res);
}
