export async function fetchEbookResource(url: string, signal: AbortSignal) {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Response("Standard Ebooks unavailable", { status: 502 });
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new Response(`Standard Ebooks returned ${response.status}`, { status: 502 });
  }
  return response;
}
