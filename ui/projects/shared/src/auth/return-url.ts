/** A `returnUrl` from the query string, used only when it is a path of this app; anything else gives `fallback`. */
export function safeReturnUrl(value: string | null, fallback: string): string {
  return value &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !/[\\\r\n]/u.test(value)
    ? value
    : fallback;
}
