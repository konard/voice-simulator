import { readFileSync, writeFileSync } from 'node:fs';
import { integrate } from './installer.mjs';

const paths = {
  delegate: 'ios/App/App/AppDelegate.swift',
  storyboard: 'ios/App/App/Base.lproj/Main.storyboard',
  plist: 'ios/App/App/Info.plist',
};
const content = {};
for (const [key, path] of Object.entries(paths)) {
  content[key] = readFileSync(path, 'utf8');
}
const source = ['ScanData', 'HeadScan']
  .map((name) => readFileSync(`native/${name}.swift`, 'utf8'))
  .join('\n');
const updated = integrate(content, source);
for (const [key, path] of Object.entries(paths)) {
  if (content[key] !== updated[key]) {
    writeFileSync(path, updated[key]);
  }
}
