export function draftProviderEnabled(environ=process.env) {
  // An explicit configuration, never implied by the presence of credentials.
  return environ.AI_ENABLE_DRAFT_PROVIDER === "1";
}

export function requireDraftProvider(environ=process.env) {
  if (!draftProviderEnabled(environ)) {
    const error = new Error("Draft provider execution is disabled");
    error.code = "DRAFT_PROVIDER_DISABLED";
    error.status = 503;
    throw error;
  }
}
