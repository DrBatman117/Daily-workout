const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const p = (n: number) => String(n).padStart(2, '0');
const fmt = (d: Date) => `${String(d.getUTCFullYear()).slice(2)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`;
const toText = (h: string) => h
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
  .replace(/<\/(p|div|li|h\d|tr)>|<br\s*\/?>/gi, '\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'")
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const q = new URL(req.url).searchParams.get('date') || '';
  let d = /^\d{6}$/.test(q) ? new Date(Date.UTC(2000 + +q.slice(0, 2), +q.slice(2, 4) - 1, +q.slice(4, 6))) : new Date();
  for (let i = 0; i < 4; i++) { // step back past rest days
    const code = fmt(d);
    const r = await fetch(`https://www.crossfit.com/${code}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (r.ok) {
      const t = toText(await r.text());
      const re = new RegExp(`(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day ${code}\\s*([\\s\\S]*)`, 'g');
      for (const m of t.matchAll(re)) {
        const body = m[1].split(/\n(?:Post |Compare to|Stimulus and Strategy|Resources:|Find a gym)/)[0].trim();
        if (body && !/^Rest Day/i.test(body)) return json({ date: code, text: body });
      }
    }
    d = new Date(d.getTime() - 864e5);
  }
  return json({ error: 'No workout found' }, 404);
});
