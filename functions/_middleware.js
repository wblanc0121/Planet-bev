import { inject } from "./record.js";

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.pathname !== "/" && url.pathname !== "/index.html") return context.next();
  const response = await context.next();
  const type = response.headers.get("content-type") || "";
  if (!response.ok || !type.includes("text/html")) return response;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(inject(await response.text()), { status: response.status, headers });
}
