// Explains why an admin cannot log in. Prints no personal data except what you typed.
//
// Usage (in the backend folder):
//   npm run check-admin -- --email name@example.com --nic 198012345678
require('dotenv').config();
const prisma = require('../src/config/db');
const { unencryptedClient: raw } = require('../src/config/db');
const personalData = require('../src/utils/personalData');
const { encryptExistingPersonalData } = require('../src/utils/encryptExistingPersonalData');

function readArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const option = argv[i].match(/^--(email|nic)$/);
    if (option) args[option[1]] = argv[++i];
  }
  return args;
}

async function main() {
  const { email = '', nic = '' } = readArgs(process.argv.slice(2));
  if (!email.trim() || !nic.trim()) {
    console.log('Usage: npm run check-admin -- --email name@example.com --nic 198012345678');
    process.exitCode = 1;
    return;
  }

  const dbName = (() => { try { return new URL(process.env.DATABASE_URL).pathname.slice(1); } catch { return '?'; } })();
  console.log(`Database: ${dbName}`);

  // Make sure older rows have their lookup hashes, the same as the backend does when it starts
  await encryptExistingPersonalData((line) => console.log(line));

  // Raw rows: the normal client hides the lookup hashes
  const admins = await raw.user.findMany({
    where: { role: 'SUPER_ADMIN' },
    select: { id: true, email: true, removedAt: true, emailHash: true, adminProfile: { select: { nicNumber: true, nicNumberHash: true, isPrimary: true, adminRole: true } } },
  });
  console.log(`Admin accounts in this database: ${admins.length} (${admins.filter((a) => !a.removedAt).length} active)`);

  const wantEmail = personalData.emailHash(email);
  const wantNic = personalData.nicHash(nic);
  const byEmail = await prisma.user.findFirst({ where: { emailHash: wantEmail }, select: { id: true, role: true, removedAt: true } });
  const byNic = await prisma.adminProfile.findFirst({ where: { nicNumberHash: wantNic }, select: { userId: true } });

  if (!byEmail) console.log(`- No account at all uses the email ${email}.`);
  else console.log(`- The email belongs to a ${byEmail.role} account${byEmail.removedAt ? ' that was REMOVED' : ''}.`);
  if (!byNic) console.log(`- No admin uses the NIC ${nic}.`);
  else console.log('- An admin uses this NIC.');
  if (byEmail && byNic && byEmail.id !== byNic.userId) console.log('- The email and the NIC belong to two DIFFERENT accounts.');

  for (const admin of admins) {
    const problems = [];
    if (!admin.adminProfile) problems.push('has no admin profile');
    if (!admin.emailHash && admin.email) problems.push('email lookup hash missing');
    if (admin.adminProfile && !admin.adminProfile.nicNumberHash) problems.push('NIC lookup hash missing');
    try { if (admin.email) personalData.decrypt(admin.email); } catch { problems.push('email cannot be decrypted (NIC_ENCRYPTION_KEY changed?)'); }
    if (problems.length) console.log(`- Admin ${admin.id.slice(0, 8)}: ${problems.join(', ')}`);
  }

  const ok = byEmail && byNic && byEmail.id === byNic.userId && byEmail.role === 'SUPER_ADMIN' && !byEmail.removedAt;
  console.log(ok
    ? 'RESULT: this email + NIC match an active admin. Login should work; restart the backend and try again.'
    : 'RESULT: this email + NIC do not match an active admin (see the lines above).');
}

main()
  .catch((error) => { console.error('check-admin failed:', error.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
