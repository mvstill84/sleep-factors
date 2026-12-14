// node fixtures/build-sample-zip.mjs → fixtures/sample-garmin-export.zip + fixtures/sample-activities.csv
import { strToU8, zipSync } from 'fflate';
import { writeFileSync } from 'node:fs';
import { SAMPLE_ACTIVITIES_CSV, sampleEntries } from './garmin-sample.mjs';

const files = Object.fromEntries(sampleEntries().map((e) => [e.name, strToU8(e.text)]));
files['DI_CONNECT/DI-Connect-Uploaded-Files/UploadedFiles_0-_Part1.zip'] = new Uint8Array([80, 75, 5, 6, ...new Array(18).fill(0)]);
files['DI_CONNECT/DI-Connect-Uploaded-Files/123_HRV_STATUS.fit'] = new Uint8Array(64);
const dir = new URL('.', import.meta.url);
writeFileSync(new URL('sample-garmin-export.zip', dir), zipSync(files));
writeFileSync(new URL('sample-activities.csv', dir), SAMPLE_ACTIVITIES_CSV);
console.log('wrote fixtures/sample-garmin-export.zip and fixtures/sample-activities.csv');
