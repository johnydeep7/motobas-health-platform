/**
 * The password rule, in the words the admin and the clinic read. The API holds the same number in
 * apps/api/src/auth/password-policy.ts; the two are checked against each other in the tests, so the screen can never
 * promise a length the server refuses.
 */
export const MIN_PASSWORD_LENGTH = 12;

export const PASSWORD_RULE_AR = `كلمة المرور لازم تكون ${MIN_PASSWORD_LENGTH} حرف على الأقل.`;

/** The reason the screen gives before calling the API, so a short password is refused before it travels. */
export function typedPasswordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `${PASSWORD_RULE_AR} المكتوب ${password.length} حرف بس.`;
  return null;
}
