type AuthErrorShape = {
  message?: string;
  code?: string;
};

type AuthResult = {
  error?: AuthErrorShape | null;
};

export function getAuthErrorMessage(
  result: AuthResult | undefined,
  fallback = "Authentication failed",
): string | null {
  const error = result?.error;
  if (!error) return null;

  if (error.code === "INVALID_EMAIL_OR_PASSWORD") {
    return "Invalid email or password.";
  }

  return error.message ?? fallback;
}

export function getThrownErrorMessage(
  error: unknown,
  fallback = "An unexpected error occurred",
): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
