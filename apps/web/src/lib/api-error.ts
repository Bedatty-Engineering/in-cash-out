export const CLOSED_COMPETENCE_CODE = 'competence_closed';
export const CLOSED_COMPETENCE_MESSAGE = 'This competence is closed. An administrator must reopen it before changes can be made.';

export async function localizedMutationError(
  response: Response,
  translate: (message: string) => string,
  fallback: string,
): Promise<string> {
  try {
    const problem: unknown = await response.clone().json();
    if (typeof problem === 'object' && problem !== null && 'code' in problem && problem.code === CLOSED_COMPETENCE_CODE) {
      return translate(CLOSED_COMPETENCE_MESSAGE);
    }
  } catch {
    return translate(fallback);
  }
  return translate(fallback);
}
