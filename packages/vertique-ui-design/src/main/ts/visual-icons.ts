// Icons: a closed set of cherry-picked Lucide icons, drawn as inline SVG.
//
// Only the names in the table below resolve; an unknown name draws a plain circle so layout never
// shifts. Elements are built per tag from icon data and never from markup strings, and the result
// carries presentation attributes only, so no inline style reaches the page. Directional icons
// carry data-flip and mirror in right-to-left.

import { svg, type SVGTemplateResult, type TemplateResult } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import {
  Activity,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Ban,
  Bell,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleAlert,
  CircleCheck,
  CirclePause,
  CirclePlay,
  CircleX,
  Clock,
  Copy,
  Database,
  Download,
  Ellipsis,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Funnel,
  GitBranch,
  Globe,
  Hash,
  History,
  Hourglass,
  Inbox,
  Info,
  Key,
  Layers,
  List,
  ListChecks,
  LoaderCircle,
  Lock,
  Menu,
  Minus,
  Package,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  Server,
  Settings,
  ShieldCheck,
  Timer,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
  User,
  Users,
  Workflow,
  X,
  Zap,
} from 'lucide';

type IconNode = ReadonlyArray<readonly [tag: string, attrs: Readonly<Record<string, string | number | undefined>>]>;

const registry: Readonly<Record<string, IconNode>> = {
  activity: Activity,
  archive: Archive,
  'arrow-down': ArrowDown,
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  'arrow-up': ArrowUp,
  'arrow-up-right': ArrowUpRight,
  ban: Ban,
  bell: Bell,
  calendar: Calendar,
  'calendar-clock': CalendarClock,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevron-up': ChevronUp,
  circle: Circle,
  'circle-alert': CircleAlert,
  'circle-check': CircleCheck,
  'circle-pause': CirclePause,
  'circle-play': CirclePlay,
  'circle-x': CircleX,
  clock: Clock,
  copy: Copy,
  database: Database,
  download: Download,
  ellipsis: Ellipsis,
  'external-link': ExternalLink,
  eye: Eye,
  'eye-off': EyeOff,
  'file-text': FileText,
  funnel: Funnel,
  'git-branch': GitBranch,
  globe: Globe,
  hash: Hash,
  history: History,
  hourglass: Hourglass,
  inbox: Inbox,
  info: Info,
  key: Key,
  layers: Layers,
  list: List,
  'list-checks': ListChecks,
  'loader-circle': LoaderCircle,
  lock: Lock,
  menu: Menu,
  minus: Minus,
  package: Package,
  pause: Pause,
  pencil: Pencil,
  play: Play,
  plus: Plus,
  repeat: Repeat,
  'refresh-cw': RefreshCw,
  'rotate-ccw': RotateCcw,
  'rotate-cw': RotateCw,
  search: Search,
  send: Send,
  server: Server,
  settings: Settings,
  'shield-check': ShieldCheck,
  timer: Timer,
  'trash-2': Trash2,
  'triangle-alert': TriangleAlert,
  'undo-2': Undo2,
  upload: Upload,
  user: User,
  users: Users,
  workflow: Workflow,
  x: X,
  zap: Zap,
};

/** Names that mirror in right-to-left, because they point along the reading direction. */
const directional: ReadonlySet<string> = new Set([
  'arrow-left',
  'arrow-right',
  'arrow-up-right',
  'chevron-left',
  'chevron-right',
  'external-link',
  'undo-2',
  'send',
]);

/** Every name `icon()` resolves. */
export const iconNames: readonly string[] = Object.keys(registry);

const FALLBACK = 'circle';

function fill(value: string | number | undefined): string | undefined {
  return value === 'currentColor' || value === 'none' ? value : undefined;
}

function shape([tag, a]: IconNode[number]): SVGTemplateResult | undefined {
  const n = (value: string | number | undefined): string | undefined =>
    value === undefined ? undefined : String(value);
  switch (tag) {
    case 'path':
      return svg`<path d=${ifDefined(n(a['d']))}></path>`;
    case 'circle':
      return svg`<circle cx=${ifDefined(n(a['cx']))} cy=${ifDefined(n(a['cy']))} r=${ifDefined(n(a['r']))} fill=${ifDefined(fill(a['fill']))}></circle>`;
    case 'ellipse':
      return svg`<ellipse cx=${ifDefined(n(a['cx']))} cy=${ifDefined(n(a['cy']))} rx=${ifDefined(n(a['rx']))} ry=${ifDefined(n(a['ry']))}></ellipse>`;
    case 'line':
      return svg`<line x1=${ifDefined(n(a['x1']))} y1=${ifDefined(n(a['y1']))} x2=${ifDefined(n(a['x2']))} y2=${ifDefined(n(a['y2']))}></line>`;
    case 'polyline':
      return svg`<polyline points=${ifDefined(n(a['points']))}></polyline>`;
    case 'rect':
      return svg`<rect x=${ifDefined(n(a['x']))} y=${ifDefined(n(a['y']))} width=${ifDefined(n(a['width']))} height=${ifDefined(n(a['height']))} rx=${ifDefined(n(a['rx']))} ry=${ifDefined(n(a['ry']))}></rect>`;
    default:
      return undefined;
  }
}

/**
 * A decorative icon by Lucide name (`arrow-left`, `refresh-cw`, ...). It is hidden from assistive
 * technology: pair it with visible text or give the control an accessible name.
 */
export function icon(name: string): TemplateResult | SVGTemplateResult {
  const known = Object.hasOwn(registry, name);
  const key = known ? name : FALLBACK;
  const node = registry[key] ?? [];
  return svg`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" data-flip=${ifDefined(directional.has(key) ? '' : undefined)}>${node.map(shape)}</svg>`;
}
