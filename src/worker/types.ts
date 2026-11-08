export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  FILES: R2Bucket;
  TEAM_ROOM: DurableObjectNamespace;
  GUEST_RATE_LIMIT: RateLimit;
  UPLOAD_RATE_LIMIT: RateLimit;
  AI: Ai;
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  OWNER_EMAIL: string;
  GUEST_EMAIL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  TALLY_API_KEY?: string;
  TALLY_FORM_ID?: string;
  LLM_API_URL?: string;
  LLM_API_KEY?: string;
  LLM_SYSTEMONE_URL?: string;
};

export type Variables = {
  user: import("../shared/tasks").SessionUser;
};

export type App = {
  Bindings: Bindings;
  Variables: Variables;
};
