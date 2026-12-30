const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const script = fs.readFileSync(
  path.join(__dirname, 'station-comparator.js'),
  'utf8'
);

function run(action, text, output) {
  vm.runInNewContext(script, {
    ACTION: action,
    maestro: { copiedText: text },
    output
  });
}

const cases = [
  ['Posto Alfa', 'Posto Alfa', true],
  ['Posto Alfa', ' ALFA ', true],
  ['Posto Alfa', 'Posto Beta', false],
  ['', 'Alfa', false],
  ['Alfa', '', false],
  ['Posto', 'Posto ', false],
  ['  ', '  ', false],
  ['Posto Alfa', 'Posto Alfa Teste', false]
];

for (const [expected, actual, matches] of cases) {
  test(JSON.stringify([expected, actual]), () => {
    const output = {};

    run('capture', expected, output);
    run('compare', actual, output);

    assert.equal(output.stationMatch, matches);
    assert.equal(output.expectedStationName, expected);

    run('compare', '', output);
    assert.equal(output.stationMatch, false);
  });
}
