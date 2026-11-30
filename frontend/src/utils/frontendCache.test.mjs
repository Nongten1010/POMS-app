import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const config = readFileSync(new URL('../../public/web.config', import.meta.url), 'utf8')
const contentType = new RegExp(config.match(/input="\{RESPONSE_CONTENT_TYPE\}" pattern="([^"]+)"/)[1], 'i')
const excludedPath = new RegExp(config.match(/input="\{REQUEST_URI\}" pattern="([^"]+)" negate="true"/)[1], 'i')
const revalidates = (path, type) => contentType.test(type) && !excludedPath.test(path)

test('HTML revalidates on root, index and SPA routes without disabling storage', () => {
  for (const path of ['/', '/?v=1', '/index.html', '/connection-request']) {
    assert.equal(revalidates(path, 'text/html; charset=utf-8'), true)
  }
  assert.match(config, /serverVariable="RESPONSE_Cache_Control"/)
  assert.match(config, /value="no-cache, max-age=0, must-revalidate"/)
  assert.doesNotMatch(config, /no-store/)
})

test('API, uploads, integration and assets retain their cache policy', () => {
  for (const path of ['/api', '/api?x=1', '/api/v1/docs/', '/uploads/a.html', '/integrations/lasthour/a', '/assets/a.html']) {
    assert.equal(revalidates(path, 'text/html'), false)
  }
  for (const type of ['application/javascript', 'text/css', 'image/png', 'application/pdf', 'application/zip', 'application/json']) {
    assert.equal(revalidates('/file', type), false)
  }
})
