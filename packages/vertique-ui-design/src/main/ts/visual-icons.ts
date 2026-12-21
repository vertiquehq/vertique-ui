// Icons: a closed set of cherry-picked Lucide icons, drawn as inline SVG.
//
// Only the names in the table below resolve; an unknown name draws a plain circle so layout never
// shifts. Elements are created with createElementNS from icon data, never from markup strings, and
// only allowlisted presentation attributes are set, so no inline style, script or link reaches the
// page. Directional icons carry data-flip and mirror in right-to-left. Nothing touches the DOM at
// import time.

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
const SVG_NS = 'http://www.w3.org/2000/svg';

/** The shapes an icon may draw, each with the attributes copied from icon data. */
const shapeAttributes: Readonly<Record<string, readonly string[]>> = {
  path: ['d'],
  circle: ['cx', 'cy', 'r', 'fill'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  polyline: ['points'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
};

type Shape = ReadonlyArray<readonly [name: string, value: string]>;

/** Validated shapes per icon name, computed on first use and shared as plain data (never as nodes). */
const shapeCache = new Map<string, ReadonlyArray<readonly [tag: string, attributes: Shape]>>();

function shapesOf(key: string): ReadonlyArray<readonly [string, Shape]> {
  const cached = shapeCache.get(key);
  if (cached) return cached;
  const shapes: Array<readonly [string, Shape]> = [];
  for (const [tag, attrs] of registry[key] ?? []) {
    if (!Object.hasOwn(shapeAttributes, tag)) continue;
    const attributes: Array<readonly [string, string]> = [];
    for (const name of shapeAttributes[tag] ?? []) {
      const value = attrs[name];
      if (value === undefined) continue;
      // A fill is only ever the inherited colour or none; any other paint is dropped.
      if (name === 'fill' && value !== 'currentColor' && value !== 'none') continue;
      attributes.push([name, String(value)]);
    }
    shapes.push([tag, attributes]);
  }
  shapeCache.set(key, shapes);
  return shapes;
}

/**
 * A decorative icon by Lucide name (`arrow-left`, `refresh-cw`, ...), as a new `<svg>` element on
 * every call. It is hidden from assistive technology: pair it with visible text or give the control
 * an accessible name. Returns `null` when there is no document to build in (server-side rendering);
 * pass `doc` to build in another document.
 */
export function icon(name: string, doc: Document | undefined = globalThis.document): SVGSVGElement | null {
  if (!doc) return null;
  const key = Object.hasOwn(registry, name) ? name : FALLBACK;
  const root = doc.createElementNS(SVG_NS, 'svg');
  root.setAttribute('class', 'icon');
  root.setAttribute('viewBox', '0 0 24 24');
  root.setAttribute('fill', 'none');
  root.setAttribute('stroke', 'currentColor');
  root.setAttribute('stroke-linecap', 'round');
  root.setAttribute('stroke-linejoin', 'round');
  root.setAttribute('aria-hidden', 'true');
  root.setAttribute('focusable', 'false');
  if (directional.has(key)) root.setAttribute('data-flip', '');
  for (const [tag, attributes] of shapesOf(key)) {
    const shape = doc.createElementNS(SVG_NS, tag);
    for (const [attribute, value] of attributes) shape.setAttribute(attribute, value);
    root.append(shape);
  }
  return root;
}
