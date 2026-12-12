import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export async function inspectPublishedSite(baseUrl, fetchImpl = fetch) {
  const base = new URL(baseUrl.endsWith('/') ? baseUrl : baseUrl + '/');
  const get = async (url, options) => {
    const response = await fetchImpl(url, options);
    if (!response || !response.ok) throw new Error('HTTP ' + (response ? response.status : 'sem resposta') + ' em ' + url);
    return response;
  };

  const manifest = await (await get(new URL('version.json', base), {
    cache: 'no-store',
    headers: { Accept: 'application/json' }
  })).json();
  if (!manifest || typeof manifest.gameVersion !== 'string' ||
      !/^[a-f0-9]{8}$/.test(manifest.buildId || '') ||
      !Number.isInteger(manifest.saveFormatVersion) || manifest.saveFormatVersion < 1) {
    throw new Error('version.json inválido');
  }

  const html = await (await get(new URL('index.html', base), {
    cache: 'no-store',
    headers: { Accept: 'text/html' }
  })).text();
  const build = html.match(/<meta\s+name=["']miniblocos-build-id["']\s+content=["']([a-f0-9]{8})["']/i);
  const format = html.match(/<meta\s+name=["']miniblocos-save-format["']\s+content=["'](\d+)["']/i);
  const css = html.match(/<link\b[^>]*href=["'](game\.[a-f0-9]{8}\.css)["']/i);
  const js = html.match(/\bu:["'](game\.[a-f0-9]{8}\.js)["']/i);
  if (!build || !format || !css || !js) throw new Error('HTML publicado não contém metadados ou bundles versionados válidos');
  if (build[1] !== manifest.buildId || Number(format[1]) !== manifest.saveFormatVersion) {
    throw new Error('version.json e index.html identificam versões diferentes');
  }

  const assets = [css[1], js[1]];
  const responses = await Promise.all(assets.map(asset =>
    get(new URL(asset, base), { method: 'HEAD', cache: 'no-store' })
  ));
  if (responses.length !== 2) throw new Error('Não foi possível confirmar os bundles');
  return { buildId: manifest.buildId, gameVersion: manifest.gameVersion,
    saveFormatVersion: manifest.saveFormatVersion, assets };
}

async function main() {
  const baseUrl = process.env.PAGES_URL || process.argv[2];
  if (!baseUrl) throw new Error('Informe PAGES_URL com a URL publicada');
  let lastError;
  for (let attempt = 1; attempt <= 12; attempt++) {
    try {
      const result = await inspectPublishedSite(baseUrl);
      console.log('[MiniBlocos] publicação verificada:', JSON.stringify(result));
      return;
    } catch (error) {
      lastError = error;
      console.log('[MiniBlocos] aguardando propagação (' + attempt + '/12): ' + error.message);
      if (attempt < 12) await sleep(10000);
    }
  }
  throw lastError;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error('[MiniBlocos] smoke test falhou:', error); process.exitCode = 1; });
}
