/**
 * RED placeholder (plan 14-07 task 1): deliberately inert and fully replaced in the GREEN commit.
 */
export const dynamic = 'force-dynamic';
export async function GET(): Promise<Response> {
  return new Response(null, { status: 501 });
}
