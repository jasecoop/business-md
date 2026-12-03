import providers from "../shared/official-providers.json" with { type: "json" };
export async function searchRegistry(request) {
  const url = new URL(request.url),
    query = url.searchParams.get("q")?.trim() ?? "";
  if (request.method !== "GET" || query.length < 2 || query.length > 100)
    return Response.json(
      { error: "Enter 2–100 search characters." },
      { status: 400 },
    );
  return Response.json(
    providers
      .filter((item) => item.label.toLowerCase().includes(query.toLowerCase()))
      .map((item) => ({ ...item, namespace: item.provider })),
  );
}
