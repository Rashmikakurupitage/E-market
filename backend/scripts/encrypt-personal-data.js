// Encrypts personal data that was saved before encryption was added (the backend also does this when it starts).
// Usage (from the backend folder): npm run encrypt-personal-data
require('dotenv').config();
const prisma = require('../src/config/db');
const { encryptExistingPersonalData } = require('../src/utils/encryptExistingPersonalData');

encryptExistingPersonalData()
  .then((summary) => {
    console.log('Done:', JSON.stringify(summary));
  })
  .catch((error) => {
    console.error('Could not encrypt personal data:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.unencryptedClient.$disconnect());
