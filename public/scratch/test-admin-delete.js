async function run() {
  const LOCAL_URL = 'http://localhost:3000';

  async function apiFetch(endpoint, method, body, token = null) {
    const url = `${LOCAL_URL}${endpoint}`;
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const options = {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    };
    const res = await fetch(url, options);
    console.log(`${method} ${endpoint} Status:`, res.status);
    const data = await res.json();
    return { status: res.status, data };
  }

  try {
    // 1. Login as Admin
    console.log('Logging in as admin...');
    const loginRes = await apiFetch('/api/login', 'POST', {
      username: 'admin',
      password: 'Admin@1234'
    });
    
    if (loginRes.status !== 200 || !loginRes.data.token) {
      console.error('Failed to log in as admin:', loginRes.data);
      return;
    }
    const token = loginRes.data.token;
    console.log('Login successful! Token obtained.');

    // 2. Fetch active keys before
    console.log('Fetching Railway status...');
    const statusRes = await apiFetch('/api/admin/railway/status', 'GET', null, token);
    const initialKeysCount = Object.keys(statusRes.data.codes || {}).length;
    console.log(`Initial keys count on Railway: ${initialKeysCount}`);

    // 3. Generate two temp keys
    console.log('Generating two temporary keys...');
    const genRes = await apiFetch('/api/admin/railway/generate', 'POST', {
      count: 2,
      duration_days: 1
    }, token);

    if (genRes.status !== 200 || !genRes.data.codes) {
      console.error('Failed to generate keys:', genRes.data);
      return;
    }
    const tempCodes = genRes.data.codes;
    console.log('Temporary keys generated:', tempCodes);

    // 4. Verify they exist
    const statusRes2 = await apiFetch('/api/admin/railway/status', 'GET', null, token);
    console.log('Keys on Railway after generation:', Object.keys(statusRes2.data.codes || {}));

    // 5. Delete multiple keys
    console.log('Calling delete-multiple for the temp keys:', tempCodes);
    const deleteRes = await apiFetch('/api/admin/railway/delete-multiple', 'POST', {
      codes: tempCodes
    }, token);

    console.log('Delete Multiple response body:', deleteRes.data);

    // 6. Verify they are gone
    const statusRes3 = await apiFetch('/api/admin/railway/status', 'GET', null, token);
    const finalKeys = Object.keys(statusRes3.data.codes || {});
    console.log('Keys on Railway after deletion:', finalKeys);

    const stillExists = tempCodes.filter(c => finalKeys.includes(c));
    if (stillExists.length > 0) {
      console.error('FAILED! The following keys were NOT deleted:', stillExists);
    } else {
      console.log('SUCCESS! Both keys were successfully deleted via delete-multiple.');
    }

  } catch (err) {
    console.error('Uncaught error in script:', err);
  }
}

run();
