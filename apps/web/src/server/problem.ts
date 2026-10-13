export interface ProblemOptions {
  readonly code?: string;
  readonly detail?: string;
  readonly status: number;
  readonly title: string;
}

export function problemResponse({ code, detail, status, title }: ProblemOptions): Response {
  return Response.json(
    {
      ...(code === undefined ? {} : { code }),
      ...(detail === undefined ? {} : { detail }),
      status,
      title,
      type: `https://www.rfc-editor.org/rfc/rfc9110#status.${status}`,
    },
    {
      headers: { 'content-type': 'application/problem+json' },
      status,
    },
  );
}
