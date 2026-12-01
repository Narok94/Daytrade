export const postAPI = (route: string, body?: unknown) => fetch(`/api/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Daytrade-Request': '1' },
    body: body === undefined ? undefined : JSON.stringify(body)
});
