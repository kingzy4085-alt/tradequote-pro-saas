// Kept out of the quote builder so server pages can use them too
import { BatteryCharging, Droplets, Flame, Home, LayoutGrid, Lightbulb, PlugZap, Snowflake } from 'lucide-react';
import type { JobTemplate } from './job-templates';

export const TEMPLATE_ICONS: Record<JobTemplate['icon'], typeof PlugZap> = {
  plug: PlugZap,
  battery: BatteryCharging,
  home: Home,
  bulb: Lightbulb,
  panel: LayoutGrid,
  flame: Flame,
  snow: Snowflake,
  drop: Droplets,
};
