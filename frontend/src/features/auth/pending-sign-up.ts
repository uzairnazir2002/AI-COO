/** The password just typed, kept only in memory until the code is entered. Never stored or put in an address. */
let pending: { email: string; password: string } | null = null;

export function rememberSignUp(email: string, password: string) {
  pending = { email: email.trim().toLowerCase(), password };
}

export function pendingPassword(email: string) {
  return pending?.email === email.trim().toLowerCase() ? pending.password : undefined;
}

export function forgetSignUp() {
  pending = null;
}
