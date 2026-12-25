import fs from 'fs';
import path from 'path';
import { LowSync } from 'lowdb';

const createDefaults = () => ({
  windowState: {
    height: 800,
    useContentSize: true,
    width: 600,
    show: false,
    minWidth: 600,
    x: undefined,
    y: undefined
  }
});

// Unlike JSONFileSync of lowdb, accepts a blank file, and writes in place: this file is saved
// at each move of the window, and Windows sometimes refuses to replace a file that is in use.
const jsonFile = (filePath) => ({
  read: () => {
    const text = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8').trim() : '';
    return text ? JSON.parse(text) : null;
  },
  write: (data) => fs.writeFileSync(filePath, JSON.stringify(data, null, 2))
});

export default function windowRepository(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const db = new LowSync(jsonFile(filePath), {});
  db.read();
  db.data = { ...createDefaults(), ...db.data };
  db.write();

  return {
    getWindowState () {
      return structuredClone(db.data.windowState);
    },
    updateWindowState (updateProp) {
      Object.assign(db.data.windowState, updateProp);
      db.write();
    }
  };
}
