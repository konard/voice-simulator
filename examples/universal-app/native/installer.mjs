const marker = '// Voice Simulator head scan';

function permission(plist, key, value) {
  if (plist.includes(`<key>${key}</key>`)) {
    return plist;
  }
  if (!/<\/dict>\s*<\/plist>\s*$/.test(plist)) {
    throw new Error('Unexpected Info.plist');
  }
  return plist.replace(
    /<\/dict>\s*<\/plist>\s*$/,
    `\t<key>${key}</key>\n\t<string>${value}</string>\n</dict>\n</plist>\n`
  );
}

// The Capacitor template already compiles AppDelegate.swift. Keep generated
// Xcode project UUIDs and build settings intact across CocoaPods and SPM.
export function integrate({ delegate, storyboard, plist }, plugin) {
  const controller = 'customClass="HeadScanViewController"';
  const main = storyboard.replace(
    /customClass="CAPBridgeViewController"(?: customModule="Capacitor")?/,
    controller
  );
  if (!main.includes(controller)) {
    throw new Error('Expected a Capacitor bridge in Main.storyboard');
  }
  const start = delegate.indexOf(`${marker} begin`);
  const end = delegate.indexOf(`${marker} end`);
  if ((start >= 0 || end >= 0) && (start < 0 || end < start)) {
    throw new Error('Broken scan plugin markers');
  }
  const block = `${marker} begin\n${plugin}\n${marker} end`;
  return {
    delegate:
      start < 0
        ? `${delegate}\n${block}\n`
        : delegate.slice(0, start) +
          block +
          delegate.slice(end + marker.length + 4),
    storyboard: main,
    plist: permission(
      permission(
        plist,
        'NSCameraUsageDescription',
        'Capture depth maps for a local head scan.'
      ),
      'NSMicrophoneUsageDescription',
      'Record voice samples for local calibration.'
    ),
  };
}
