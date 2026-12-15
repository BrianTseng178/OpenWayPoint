export function workerUrl(output, name) {
  if (!/^owp-work-[a-f0-9]{12}$/.test(name)) throw Error('Unexpected Worker name');
  const urls = output.match(/https:\/\/[a-z0-9.-]+\.workers\.dev\b/g) ?? [];
  const matches = [...new Set(urls)].filter(url => {
    const labels = new URL(url).hostname.split('.');
    return labels.length === 4 && labels[0] === name;
  });
  if (matches.length !== 1) throw Error('Could not identify the deployed Workers URL');
  return matches[0];
}

export async function checkDeployment(base, request = fetch) {
  const endpoint = base + '/mcp';
  const get = async (path, method = 'GET') => request(base + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  const discovery = await get('/.well-known/oauth-protected-resource/mcp');
  const issuer = await get('/.well-known/oauth-authorization-server');
  const anonymous = await get('/mcp', 'POST');
  if (!discovery.ok || !issuer.ok || anonymous.status !== 401) throw Error('Deployment readiness check failed');
  const resource = await discovery.json();
  const auth = await issuer.json();
  if (resource.resource !== endpoint || resource.authorization_servers?.length !== 1 ||
      resource.authorization_servers[0] !== base || auth.issuer !== base ||
      auth.authorization_endpoint !== base + '/authorize' ||
      auth.token_endpoint !== base + '/token' ||
      !anonymous.headers.get('www-authenticate')?.includes(base + '/.well-known/oauth-protected-resource/mcp')) {
    throw Error('OAuth endpoints do not match this deployment');
  }
  return endpoint;
}

// Workers DNS/edge activation can lag Wrangler's completed deployment.
// Fail closed if an endpoint answers with the wrong OAuth identity.
export async function waitForDeployment(base, request=fetch, delay=ms=>new Promise(r=>setTimeout(r,ms))) {
 let failure;
 for (let i=0;i<8;i++) {
  try { return await checkDeployment(base,request); }
  catch (e) {
   if (e.message==='OAuth endpoints do not match this deployment') throw e;
   failure=e;
   if(i<7) await delay(2000);
  }
 }
 throw failure;
}
