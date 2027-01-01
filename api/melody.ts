import { readFileSync, writeFileSync } from 'node:fs'

const FILE = 'public/data/melodies.json'

export async function POST(req: Request): Promise<Response> {
  try {
    const { id, melody } = await req.json() as { id?: string; melody?: string }
    if (typeof id !== 'string' || !id) return new Response('bad id', { status: 400 })
    let data: Record<string, string> = {}
    try { data = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, string> } catch { data = {} }
    if (typeof melody === 'string' && melody.trim()) data[id] = melody
    else delete data[id]
    writeFileSync(FILE, JSON.stringify(data, null, 2) + '\n')
    return Response.json({ ok: true })
  } catch (e) {
    return new Response(String(e), { status: 500 })
  }
}
