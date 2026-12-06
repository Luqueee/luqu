import { portLike } from '../facts';
import type { Detector, PortSetting } from '../facts';

const envFile = /(?:^|\/)\.env(?:\.[\w.-]+)?$/;
const template = /\.(?:example|sample|dist|template)$/;

/**
 * `.env` files: variable names only. A template (`.env.example`) may also give the default of a
 * port variable; the values of a real `.env` are never returned.
 */
export const envFiles: Detector = async (files) => {
  const found = files.paths.filter((path) => envFile.test(path));
  const names = new Set<string>();
  const ports: PortSetting[] = [];
  for (const file of found) {
    const text = (await files.read(file)) ?? '';
    for (const line of text.matchAll(
      /^[ \t]*(?:export[ \t]+)?([A-Z_][A-Z0-9_]*)[ \t]*=[ \t]*(.*)$/gm,
    )) {
      const name = line[1] ?? '';
      names.add(name);
      const value = /^["']?(\d{2,5})["']?\s*$/.exec(line[2] ?? '')?.[1];
      if (template.test(file) && portLike(name) && value !== undefined)
        ports.push({ name, default: Number(value), file });
    }
  }
  return { found, requiredEnv: [...names].toSorted(), portSettings: ports };
};
