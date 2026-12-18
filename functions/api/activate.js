/**
 * Direct /api/activate alias for EdgeOne Pages / Cloudflare Pages Functions.
 * Delegates cleanly to the unified license handler with subpath = 'activate'.
 */
import { onRequest as licenseHandler } from './license/[[route]].js'

export async function onRequest(context) {
  const origUrl = new URL(context.request.url)
  origUrl.pathname = '/api/license/activate'
  const rewrittenReq = new Request(origUrl.toString(), context.request)
  return licenseHandler({ ...context, request: rewrittenReq })
}
