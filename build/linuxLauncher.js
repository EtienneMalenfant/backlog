// Run by electron-builder once the app is packed (afterPack in electron-builder.yml).
//
// On Wayland, an app cannot put its window back where it was. So on Linux the app runs on X11,
// unless it is built with BACKLOG_LINUX_DISPLAY=wayland. Electron chooses between them before
// our code runs, and only its command line can change that: a script takes the place of the
// executable to add the option.

const fs = require('fs');
const path = require('path');

const launcher = (name) => `#!/bin/sh
folder=$(dirname "$(readlink -f "$0")")
# without an X11 display, the app could not start on X11
if [ -n "$DISPLAY" ]; then
  set -- --ozone-platform=x11 "$@"
fi
exec "$folder/${name}" "$@"
`;

module.exports = ({ appOutDir, electronPlatformName, packager }) => {
  if (electronPlatformName !== 'linux') return;
  const display = process.env.BACKLOG_LINUX_DISPLAY || 'x11';
  if (!['x11', 'wayland'].includes(display)) {
    throw new Error(`BACKLOG_LINUX_DISPLAY must be x11 or wayland, not ${display}`);
  }
  if (display === 'wayland') return;

  const executable = path.join(appOutDir, packager.executableName);
  const renamed = `${packager.executableName}-bin`;
  fs.renameSync(executable, path.join(appOutDir, renamed));
  fs.writeFileSync(executable, launcher(renamed), { mode: 0o755 });
};
