const mapScriptUrl = 'https://poms-map.diw.go.th/map2/'
let loading

export function loadLongdoMapScript() {
  if (window.longdo?.Map) return Promise.resolve(window.longdo)
  if (loading) return loading

  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.id = 'longdo-map-script'
    script.src = mapScriptUrl
    script.async = true
    const fail = () => {
      script.remove()
      loading = undefined
      reject(new Error('Longdo Box unavailable'))
    }
    script.onload = () => window.longdo?.Map ? resolve(window.longdo) : fail()
    script.onerror = fail
    document.head.appendChild(script)
  })
  return loading
}
