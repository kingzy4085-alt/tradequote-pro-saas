import { getModule, type ModuleDef } from '../modules';
import { getModuleTools, type ModuleTools } from './index';

/** A module and its tools by slug, or null for one that has none. */
export function moduleWithTools(slug: string): { mod: ModuleDef; tools: ModuleTools } | null {
  const mod = getModule(slug);
  const tools = getModuleTools(slug);
  return mod && tools ? { mod, tools } : null;
}
