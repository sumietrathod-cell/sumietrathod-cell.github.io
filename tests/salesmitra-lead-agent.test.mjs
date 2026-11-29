import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const sales = read('salesmitra.html');
const crm = read('campaign-manager.html');
const section = (page, start, end) => {
  const offset = page.indexOf(start);
  assert.notEqual(offset, -1);
  return page.slice(offset, page.indexOf(end, offset));
};

test('foreign lead research retains country and official evidence and excludes India and duplicates', () => {
  const input = [
    { name: 'Demo UK', city: 'London', country: 'United Kingdom', website: 'https://uk.example', source: 'https://uk.example/contact' },
    { name: 'demo uk ', city: ' london', country: 'United Kingdom' },
    { name: 'Demo India', city: 'Ahmedabad', country: 'India' },
    { name: 'Unknown country', city: 'Missing' },
    { name: 'Demo US', city: 'Boston', country: 'United States', source: 'javascript:unexpected' },
  ];
  const elements = { '#paste': { value: JSON.stringify(input) }, '#impMsg': {} };
  const state = { profile: { sell: 'CRM automation', n: 5, foreignOnly: true }, leads: [] };
  const sandbox = vm.createContext({ S: state, URL, $: (id) => elements[id], now: () => '2026-11-29', log() {}, save() {} });
  vm.runInContext(section(sales, 'function leadPrompt()', 'function vRun()'), sandbox);
  vm.runInContext(section(sales, 'function countryKey(', '// ---------- dashboard views'), sandbox);
  assert.match(sandbox.leadPrompt(), /DISCOVER 5.*Exclude India/);
  sandbox.importLeads();
  assert.equal(state.leads.length, 2);
  assert.match(elements['#impMsg'].innerHTML, /1 duplicates skipped, 2 excluded/);
  assert.equal(state.leads.find((lead) => lead.city === 'Boston').source, '');
  assert.equal(state.leads.find((lead) => lead.city.toLowerCase() === 'london').country, 'United Kingdom');
  elements['#paste'].value = JSON.stringify([input[0]]);
  sandbox.importLeads();
  assert.equal(state.leads.length, 2);
});

test('SalesMitra CRM export parses through the real CRM importer and preserves source, country and phone', () => {
  const sandbox = vm.createContext({ URL });
  vm.runInContext(section(sales, 'function countryKey(', 'function parseLeads('), sandbox);
  vm.runInContext(section(sales, 'function csvCell(', 'function downloadCSV('), sandbox);
  const fields = crm.match(/const leadFieldLimits = [^;]+;/)?.[0];
  const aliases = crm.match(/const aliases = [^;]+;/)?.[0];
  assert.ok(fields && aliases);
  vm.runInContext(fields + aliases + section(crm, 'function validateLead(', 'function resetImport('), sandbox);
  const csv = sandbox.buildCrmCsv([
    { name: 'Sample Clinic, Ltd.', country: 'United Kingdom', source: 'https://clinic.example/contact', email: 'team@clinic.example', phone: '+44 7700.900000' },
    { name: 'Clinic B', country: 'Singapore', website: 'https://singapore.example', email: 'unverified address', phone: 'unknown' },
  ]);
  const [uk, sg] = sandbox.parseLeadCsv(csv);
  assert.equal(uk.company, 'Sample Clinic, Ltd.');
  assert.equal(uk.country, 'United Kingdom');
  assert.equal(uk.source, 'https://clinic.example/contact');
  assert.equal(uk.phone, '+447700900000');
  assert.equal(uk.status, 'New');
  assert.equal(sg.source, 'https://singapore.example/');
  assert.equal(sg.email, '');
  assert.equal(sg.phone, '');
});

test('the same-tab handoff requires Admin and only opens the import preview', () => {
  const csv = 'Name,Country\nSample UK,United Kingdom';
  const data = new Map();
  const sessionStorage = {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
  const importDetails = {};
  let review, preview, destination;
  const browser = vm.createContext({
    S: { profile: { foreignOnly: true }, leads: [{ name: 'Sample UK', country: 'United Kingdom' }] },
    isForeignLead: () => true, buildCrmCsv: () => csv, sessionStorage,
    location: { hash: '#salesmitra-import', assign(url) { destination = url; } },
    document: { querySelector(id) {
      if (id === '#salesmitra-import') return importDetails;
      return { addEventListener(_type, click) { review = click; } };
    } },
    accessToken: 'partner', adminSession: false, savingLeads: false, leadTools: { hidden: true },
    leadFile: { value: 'old.csv' }, leadFeedback: {}, resetImport() {},
    showImportPreview(raw) { preview = raw; },
  });
  vm.runInContext(section(sales, 'function prepareCrmLeads(', 'function downloadCSV('), browser);
  vm.runInContext(section(crm, "document.querySelector('#salesmitra-import').open", 'async function saveLeadBatch('), browser);
  browser.prepareCrmLeads(true);
  assert.equal(destination, 'campaign-manager.html#salesmitra-import');
  assert.equal(importDetails.open, true);
  review();
  assert.equal(preview, undefined);
  assert.equal(data.size, 1);
  browser.adminSession = true;
  browser.accessToken = 'admin';
  browser.leadTools.hidden = false;
  review();
  assert.equal(preview, csv);
  assert.equal(browser.leadFile.value, '');
  assert.equal(data.size, 0);
  assert.match(browser.leadFeedback.textContent, /select Import leads/);
});
