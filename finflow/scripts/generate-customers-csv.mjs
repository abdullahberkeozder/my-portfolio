#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let totalRows = 10500;
let outPath = path.resolve(process.cwd(), 'samples', 'customers-onboarding-10k.csv');

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--rows' && args[i + 1]) {
    totalRows = Math.max(1, Number.parseInt(args[i + 1], 10) || 10500);
    i++;
  } else if (args[i] === '--out' && args[i + 1]) {
    outPath = path.resolve(process.cwd(), args[i + 1]);
    i++;
  }
}

const FIRST_NAMES = [
  'Deniz', 'Ece', 'Kaan', 'Zeynep', 'Emre', 'Selin', 'Mert', 'Defne',
  'Arda', 'Buse', 'Can', 'Elif', 'Burak', 'Irem', 'Kerem', 'Yagmur',
  'Ozan', 'Asli', 'Tolga', 'Melis',
];
const LAST_NAMES = [
  'Kaya', 'Demir', 'Yilmaz', 'Sahin', 'Celik', 'Yildiz', 'Ozturk', 'Aydin',
  'Ozdemir', 'Arslan', 'Dogan', 'Kilic', 'Aslan', 'Cetin', 'Kara', 'Koc',
];

function validNationalId(seedIndex) {
  // Deterministic 9-digit prefix starting with 1..9
  const base = 100_000_000 + ((seedIndex * 7919) % 899_999_999);
  const d = String(base).split('').map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const d10 = ((7 * odd - even) % 10 + 10) % 10;
  const d11 = (odd + even + d10) % 10;
  return `${base}${d10}${d11}`;
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
const stream = fs.createWriteStream(outPath, { encoding: 'utf8', highWaterMark: 1 << 16 });

async function writeChunk(chunk) {
  if (!stream.write(chunk)) {
    await new Promise((resolve) => stream.once('drain', resolve));
  }
}

const header = 'Customer ID,First Name,Last Name,National ID,Email,Phone,Birth Date,Created Date\n';
await writeChunk(header);

const BATCH = 2000;
let buffer = '';

for (let i = 1; i <= totalRows; i++) {
  const fn = FIRST_NAMES[i % FIRST_NAMES.length];
  const ln = LAST_NAMES[(i * 3) % LAST_NAMES.length];
  let custId = `CUST-${String(i).padStart(7, '0')}`;
  let natId = validNationalId(i);
  let email = `${fn.toLowerCase()}.${ln.toLowerCase()}.${i}@finflow-corp.example`;
  let phone = `+9053${String(10000000 + (i % 89_999_999)).padStart(8, '0')}`;
  let birthYear = 1968 + (i % 34);
  let birthMonth = String((i % 12) + 1).padStart(2, '0');
  let birthDay = String((i % 27) + 1).padStart(2, '0');
  let birthDate = `${birthYear}-${birthMonth}-${birthDay}`;
  let createdDate = `2026-0${(i % 9) + 1}-${String((i % 27) + 1).padStart(2, '0')}T10:15:00Z`;
  let lastNameOut = ln;

  // Inject ~2% duplicate records and ~3% realistic validation errors
  if (i > 10 && i % 50 === 0) {
    // Repeat Customer ID, National ID, or Email from an earlier valid row
    const prev = i - 7;
    if (i % 150 === 0) {
      email = `${FIRST_NAMES[prev % FIRST_NAMES.length].toLowerCase()}.${LAST_NAMES[(prev * 3) % LAST_NAMES.length].toLowerCase()}.${prev}@finflow-corp.example`;
    } else if (i % 100 === 0) {
      natId = validNationalId(prev);
    } else {
      custId = `CUST-${String(prev).padStart(7, '0')}`;
    }
  } else if (i % 33 === 0) {
    const kind = i % 5;
    if (kind === 0) natId = '12345678900'; // bad TCKN checksum
    else if (kind === 1) natId = '01234567890'; // leading zero TCKN
    else if (kind === 2) email = 'invalid-email-format';
    else if (kind === 3) lastNameOut = ''; // missing mandatory Last Name
    else birthDate = '2099-05-12'; // future birth date
  }

  buffer += `${custId},${fn},${lastNameOut},${natId},${email},${phone},${birthDate},${createdDate}\n`;

  if (i % BATCH === 0) {
    await writeChunk(buffer);
    buffer = '';
  }
}

if (buffer.length > 0) {
  await writeChunk(buffer);
}

await new Promise((resolve) => stream.end(resolve));
const stats = fs.statSync(outPath);
console.log(`Generated ${totalRows} rows -> ${outPath} (${(stats.size / (1024 * 1024)).toFixed(2)} MB)`);
