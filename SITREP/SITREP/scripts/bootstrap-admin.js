/**
 * XN Academy - Administrator Bootstrap Script
 *
 * Usage:
 * node scripts/bootstrap-admin.js <baseUrl> <bootstrapSecret> <username> <password> [email]
 *
 * Example:
 * node scripts/bootstrap-admin.js http://localhost:3000 my-secret boss password123 admin@example.com
 */

const [baseUrl, secret, username, password, email] = process.argv.slice(2);

if (!baseUrl || !secret || !username || !password) {
  console.log(`
XN Academy Admin Bootstrap Helper
---------------------------------
Usage:
  node scripts/bootstrap-admin.js <baseUrl> <bootstrapSecret> <username> <password> [email]

Example:
  node scripts/bootstrap-admin.js http://localhost:3000 my-bootstrap-secret root SuperPassword123 admin@example.com
  `);
  process.exit(1);
}

const targetUrl = `${baseUrl.replace(/\/+$/, '')}/api/admin/setup`;

console.log(`Connecting to ${targetUrl}...`);

fetch(targetUrl, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-setup-secret': secret,
  },
  body: JSON.stringify({ username, password, email: email || `${username}@xn-academy.local` }),
})
  .then(async (res) => {
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      console.log('Success! Root administrator account created successfully.');
      console.log(`Username: ${username}`);
      console.log('You can now log in at your web app dashboard under #/admin.');
    } else {
      console.error(`Bootstrap Failed (${res.status}):`, data.error || res.statusText);
      process.exit(1);
    }
  })
  .catch((err) => {
    console.error('Network Error:', err.message);
    process.exit(1);
  });
