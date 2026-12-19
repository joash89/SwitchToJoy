# Switch To Joy

Christmas Carnival queue site, hosted on GitHub Pages with Supabase.

## Setup

1. Open your Supabase project, go to SQL Editor, paste the entire `supabase.sql` file and run it.
2. In this GitHub repository, open Settings → Pages. Select Deploy from a branch, choose `supabase` and `/docs`, then save.
3. Open the Pages URL once deployment finishes. The staff dashboard is at `staff.html` under that URL.

The site uses the Supabase project configured in `docs/adapter.js`. The SQL creates the queue and preserves existing data when rerun. The reset button clears the queue and totals. Five-minute timers start when staff calls a ticket. The static site also refreshes periodically to keep timers and queues current.

The older Node server files remain for local development. GitHub Pages serves only `docs` and needs no Render service.
