// Workers supports manual redirects. Reject them before the SDK sees the response.
export async function fetchWithoutRedirects(fetcher, url, init) {
  const response = await fetcher(url, { ...init, redirect: "manual" });
  if ([301, 302, 303, 307, 308].includes(response.status))
    throw Error("Unexpected upstream redirect");
  return response;
}
