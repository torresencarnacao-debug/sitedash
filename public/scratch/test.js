async function run() {
  const RAILWAY_API_URL = 'https://fpsbn-auth-production.up.railway.app';
  const RAILWAY_SECRET = 'Fpbsnlua095';

  async function req(endpoint, method, body) {
    const url = `${RAILWAY_API_URL}${endpoint}`;
    const options = {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, secret: RAILWAY_SECRET })
    };
    const res = await fetch(url, options);
    console.log(`${method} ${endpoint} Status:`, res.status);
    const data = await res.json();
    return data;
  }

  try {
    console.log('Testing generate key with 1 day...');
    const genRes = await req('/generate', 'POST', { count: 1, duration_days: 1 });
    console.log('Generate with int data:', genRes);
    
    if (genRes.codes && genRes.codes[0]) {
      const code = genRes.codes[0];
      const statusRes = await fetch(`${RAILWAY_API_URL}/status?secret=${encodeURIComponent(RAILWAY_SECRET)}`);
      const statusData = await statusRes.json();
      console.log('Key expiration info on Railway:', statusData.codes[code]);

      // Clean up
      console.log('Cleaning up...');
      await req('/delete', 'POST', { code });
    }
  } catch (err) {
    console.error('Error:', err);
  }
}

run();
