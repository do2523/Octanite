// A stand-in for Google's token and Calendar endpoints, used only by tests.
export function fakeGoogle() {
  const state = {
    calendars: [
      { id: 'me@example.com', summary: 'me@example.com', primary: true, selected: true },
      { id: 'asg', summary: 'Assignments', selected: true },
    ],
    events: { 'me@example.com': [], asg: [] },
    revoked: false,
    down: false,
    requests: [],
  };

  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  async function fetchImpl(input, options = {}) {
    const url = new URL(input);
    state.requests.push(url);
    if (state.down) return reply({ error: { message: 'down' } }, 503);
    if (url.pathname === '/token') {
      const params = new URLSearchParams(options.body);
      if (state.revoked && params.get('grant_type') === 'refresh_token') return reply({ error: 'invalid_grant' }, 400);
      return reply({
        access_token: 'access', refresh_token: 'refresh', expires_in: 3600,
        scope: 'https://www.googleapis.com/auth/calendar.readonly',
      });
    }
    if (url.pathname === '/revoke') return reply({});
    if (url.pathname.endsWith('/calendarList')) return reply({ items: state.calendars });
    const match = url.pathname.match(/\/calendars\/([^/]+)\/events$/);
    if (match) {
      const items = state.events[decodeURIComponent(match[1])];
      return items ? reply({ items }) : reply({}, 404);
    }
    return reply({}, 404);
  }

  return { state, fetchImpl };
}
