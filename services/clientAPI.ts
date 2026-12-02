export const postAPI = (route: string, body?: unknown, signal?: AbortSignal) => fetch(`/api/${route}`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-Daytrade-Request': '1' },
    body: body === undefined ? undefined : JSON.stringify(body)
});
