# The one-click demo

`/demo` signs a visitor in to their own copy of Brightside Home Services, a made-up company. Link to it directly, for
example from a CV: it starts by itself.

- **Private:** every visitor gets a separate account and business. What they change, nobody else sees.
- **Always fresh:** all dates are counted back from today (`backend/app/domain/services/demo_data.py`).
- **Temporary:** after `DEMO_HOURS` the account stops working, and everything in it is deleted. The worker does this every
  hour. Each new demo also deletes up to three old ones, so it works without a worker too.
- **Closed off:** no emails, invitations, bank or card connections, file uploads, server controls or account settings such
  as MFA. The list is in `backend/app/core/demo.py` and is checked on every request.

| Setting | Meaning |
| --- | --- |
| `DEMO_ENABLED` | `true` switches the demo on. Off unless set. |
| `DEMO_HOURS` | How long one demo lives. |
| `DEMO_MAX_ACTIVE` | Most demos at the same time. After that visitors are asked to come back later. |
| `DEMO_STARTS_PER_VISITOR` | New demos per visitor per day. There is also a limit of 5 per minute. |
| `AI_DAILY_QUESTIONS_PER_USER` | Also counts per visitor, so a new demo does not give more questions. |
| `AI_DAILY_QUESTIONS_TOTAL` | AI answers and summaries for everyone together. Each new demo uses one for its summary. |

## Before going live

- Visitors are told apart by a hash of their address; the address itself is not kept with the demo. Behind a host's proxy
  the API sees only the proxy's address until you set `FORWARDED_ALLOW_IPS` (a uvicorn setting) to the proxy. Use `*` only
  when nobody can reach the API except through that proxy, or visitors could make up an address.
- Set `NEXT_PUBLIC_SITE_URL` to the public address when building the website, or link previews have no picture.
- Weekly reports in the demo need the worker and file storage, like everywhere else.
