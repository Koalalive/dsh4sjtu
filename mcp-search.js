#!/usr/bin/env node
/**
 * Minimal stdio MCP server exposing one tool: `search`.
 *
 * Why this exists: dsh ships only a DeepSeek-backed web search provider, which
 * cannot authenticate against the SJTU gateway. MCP is a supported extension
 * point, so search is added here instead of patching the harness.
 *
 * Bing first (stable through the proxy), Mojeek as fallback. No dependencies.
 * Env: uses HTTP_PROXY/HTTPS_PROXY via NODE_USE_ENV_PROXY, same as dsh.
 */
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function search(query, limit) {
  const q = encodeURIComponent(query);
  const url = `https://www.bing.com/search?q=${q}&format=rss&setlang=en`;
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9,zh-CN;q=0.8' },
    signal: AbortSignal.timeout(20000),
    redirect: 'follow',
  });
  if (!r.ok) throw new Error(`bing rss HTTP ${r.status}`);
  const xml = await r.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)];
  const strip = (s) =>
    s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
  const hits = [];
  for (const m of items) {
    if (hits.length >= limit) break;
    const b = m[1];
    const title = strip((b.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const link = strip((b.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
    if (title && /^https?:/.test(link)) hits.push({ title, url: link });
  }
  if (!hits.length) throw new Error('bing rss returned 0 parseable items');
  return { engine: 'bing-rss', hits };
}
const TOOL = {
  name: 'search',
  description:
    'Search the public web. Returns ranked result titles with URLs. Use it to discover pages when you do not already know the URL, then read a result with web_fetch.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search query' },
      limit: { type: 'integer', description: 'Max results (default 8)', minimum: 1, maximum: 20 },
    },
    required: ['query'],
  },
};

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', async (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let req;
    try {
      req = JSON.parse(line);
    } catch {
      continue;
    }
    if (req.id === undefined) continue; // notification
    try {
      if (req.method === 'initialize') {
        send({
          jsonrpc: '2.0',
          id: req.id,
          result: {
            protocolVersion: req.params?.protocolVersion || '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'dsh-mcp-search', version: '1.0.0' },
          },
        });
      } else if (req.method === 'tools/list') {
        send({ jsonrpc: '2.0', id: req.id, result: { tools: [TOOL] } });
      } else if (req.method === 'tools/call') {
        const { name, arguments: args = {} } = req.params || {};
        if (name !== 'search') throw new Error('unknown tool: ' + name);
        const limit = Math.min(Math.max(parseInt(args.limit ?? 8, 10) || 8, 1), 20);
        const { engine, hits } = await search(String(args.query || ''), limit);
        const text =
          `engine: ${engine}\n` +
          hits.map((h, n) => `${n + 1}. ${h.title}\n   ${h.url}`).join('\n');
        send({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text }] } });
      } else if (req.method === 'ping') {
        send({ jsonrpc: '2.0', id: req.id, result: {} });
      } else {
        send({ jsonrpc: '2.0', id: req.id, error: { code: -32601, message: 'unknown method ' + req.method } });
      }
    } catch (e) {
      send({
        jsonrpc: '2.0',
        id: req.id,
        result: { content: [{ type: 'text', text: 'search failed: ' + e.message }], isError: true },
      });
    }
  }
});

process.stderr.write('dsh-mcp-search ready\n');

// stdio hygiene: when the host closes our stdin, exit immediately. Without this
// the child keeps the parent's event loop alive and `dsh headless` never returns.
process.stdin.on('end', () => process.exit(0));
process.stdin.on('close', () => process.exit(0));