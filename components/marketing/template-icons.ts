// Kept out of the quote builder so server pages can use them too
import { BatteryCharging, Hammer, Home, LayoutGrid, Lightbulb, PlugZap } from 'lucide-react';
import type { JobTemplate } from './job-templates';

export const TEMPLATE_ICONS: Record<JobTemplate['icon'], typeof PlugZap> = {
  plug: PlugZap,
  battery: BatteryCharging,
  home: Home,
  bulb: Lightbulb,
  panel: LayoutGrid,
  roof: Hammer,
};
