/** What the app shows when one of the server's functions refuses. */
export async function messageIn(error: { message: string; context?: unknown }): Promise<string> {
  if (!(error.context instanceof Response)) return error.message;
  return (await error.context.json()).message;
}
