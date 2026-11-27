/**
 * Workspace icon marks.
 *
 * DSH's workspace row has no icon slot: the leading 16px cell is the host's
 * own folder glyph (the local class `folder`, marked here as the
 * `workspace-folder` part). A plugin cannot replace that React-owned node, so
 * the skin appends one Lucide glyph to the cell and hides the native folder
 * with CSS while the row carries `data-islands-workspace-icon`. Each pass is
 * idempotent, and a MutationObserver re-applies it when React re-renders the
 * row (the className is rewritten every time; children can be replaced when
 * the group expands or collapses).
 *
 * The choice is per workspace and lives in local storage — it belongs to the
 * skin, not to the Harness registry, so it never touches DSH's workspace
 * records. The pure storage helpers are unit tested from Node; the DOM
 * controller is installed only while the skin chrome is mounted.
 */
import { LUCIDE_BY_NAME } from './lucide-icons.js';

export const WORKSPACE_ICON_STORAGE_KEY = 'dsh-islands-ui:workspace-icons';
/** Workspace ids that have been offered the automatic defaults already. */
export const WORKSPACE_ICON_SEEN_KEY = 'dsh-islands-ui:workspace-icons-seen';
/**
 * The one default glyph. Every Workspace — the first-use one included — starts
 * as `folder`; nothing special-cases the default Workspace, because DSH does
 * not expose which row that is and users do not all keep it at its canonical
 * path.
 */
export const DEFAULT_WORKSPACE_ICON = 'folder';
/** Row marker: the workspace id's chosen glyph name, read by the stylesheet. */
export const WORKSPACE_ICON_ATTR = 'data-islands-workspace-icon';
/** The skin-owned glyph appended to the host folder cell. */
export const WORKSPACE_ICON_GLYPH_ATTR = 'data-islands-workspace-icon-glyph';

const WORKSPACE_ROW = '[data-row-key^="workspace:"]';
const WORKSPACE_FOLDER = '[data-islands-part~="workspace-folder"]';
const ROW_PREFIX = 'workspace:';
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Read a stored map, dropping anything this build cannot draw. The storage
 * key is a plain map of workspace id to Lucide name.
 * @param {string | null | undefined} raw - stored JSON, possibly absent.
 * @returns {Record<string, string>} the valid subset.
 */
export function parseWorkspaceIcons(raw) {
  if (typeof raw !== 'string' || raw === '') return {};
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  const icons = {};
  for (const [workspaceId, name] of Object.entries(value)) {
    if (workspaceId === '') continue;
    if (typeof name !== 'string' || !LUCIDE_BY_NAME.has(name)) continue;
    icons[workspaceId] = name;
  }
  return icons;
}

/**
 * Pull the workspace id out of a row key (`workspace:<id>`).
 * @param {string | null | undefined} rowKey - the host row's data-row-key.
 * @returns {string | null} the id, or null for any other row.
 */
export function workspaceIdOfRowKey(rowKey) {
  if (typeof rowKey !== 'string' || !rowKey.startsWith(ROW_PREFIX)) return null;
  const workspaceId = rowKey.slice(ROW_PREFIX.length);
  return workspaceId === '' ? null : workspaceId;
}

/**
 * Read the "already seen" id set. `null` means this profile has never run the
 * defaulting pass, in which case a fresh install seeds every existing row.
 * @returns {string[] | null} stored ids, or null when absent/corrupt.
 */
export function readWorkspaceIconSeen() {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(WORKSPACE_ICON_SEEN_KEY);
    if (raw === null) return null;
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return null;
    return value.filter((id) => typeof id === 'string' && id !== '');
  } catch {
    return null;
  }
}

function writeWorkspaceIconSeen(ids) {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(WORKSPACE_ICON_SEEN_KEY, JSON.stringify(ids));
    }
  } catch {
    /* private mode: the in-memory set still prevents duplicate seeding. */
  }
}

/**
 * Decide which workspaces receive the automatic default. Pure so the policy is
 * testable without a browser:
 *
 * - the first pass (when `seen` is null — a fresh install) seeds every
 *   existing Workspace with `folder`;
 * - later frames seed only ids the plugin has never seen, also `folder`;
 * - an explicit choice (`hasIcon`) always wins, and a seen Workspace is never
 *   re-seeded after "restore default".
 * @param {readonly { workspaceId?: string }[]} items - Workspace rows.
 * @param {readonly string[] | null} seen - ids from a previous pass.
 * @param {(workspaceId: string) => boolean} hasIcon - whether a choice is stored.
 * @returns {{ seen: string[], assignments: { workspaceId: string, icon: string }[] }} next state.
 */
export function workspaceIconDefaults(items, seen, hasIcon) {
  const known = seen === null ? null : new Set(seen);
  const next = new Set(seen ?? []);
  const assignments = [];
  for (const item of items ?? []) {
    const workspaceId = item?.workspaceId;
    if (typeof workspaceId !== 'string' || workspaceId === '') continue;
    next.add(workspaceId);
    if (known !== null && known.has(workspaceId)) continue;
    if (typeof hasIcon === 'function' && hasIcon(workspaceId)) continue;
    assignments.push({ workspaceId, icon: DEFAULT_WORKSPACE_ICON });
  }
  return { seen: [...next], assignments };
}

/** @returns {Record<string, string>} the current page's stored choices. */
export function readWorkspaceIcons() {
  try {
    if (typeof window === 'undefined') return {};
    return parseWorkspaceIcons(window.localStorage.getItem(WORKSPACE_ICON_STORAGE_KEY));
  } catch {
    return {};
  }
}

/** Lazily read storage once so tests can import the module without a window. */
let icons = null;
function allIcons() {
  if (icons === null) icons = readWorkspaceIcons();
  return icons;
}

const iconListeners = new Set();

/**
 * @param {string} workspaceId - the workspace row's id.
 * @returns {string | null} its chosen Lucide name, or null for the native folder.
 */
export function storedWorkspaceIcon(workspaceId) {
  return allIcons()[workspaceId] ?? null;
}

/**
 * Subscribe to local changes (a save from this page or another window).
 * @param {() => void} listener - called after the map changes.
 * @returns {() => void} unsubscribe.
 */
export function subscribeWorkspaceIcons(listener) {
  iconListeners.add(listener);
  return () => iconListeners.delete(listener);
}

function notifyIcons() {
  for (const listener of iconListeners) listener();
}

/**
 * Persist one workspace's glyph and repaint the rows immediately.
 * @param {string} workspaceId - the workspace row's id.
 * @param {string | null} name - a Lucide name, or null to restore the folder.
 * @returns {boolean} whether the value was accepted and written.
 */
export function applyWorkspaceIcon(workspaceId, name) {
  if (typeof workspaceId !== 'string' || workspaceId === '') return false;
  const next = { ...allIcons() };
  if (name === null || name === '') delete next[workspaceId];
  else if (LUCIDE_BY_NAME.has(name)) next[workspaceId] = name;
  else return false;
  icons = next;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(WORKSPACE_ICON_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    /* private mode: the choice still applies for this page. */
  }
  syncWorkspaceIconMarks();
  notifyIcons();
  return true;
}

/**
 * Keep the automatic icon defaults in step with the Workspace list.
 *
 * The first ready list seeds every current Workspace with `folder` and records
 * every id as seen. Later list frames seed `folder` for ids the plugin has
 * never seen; a row with an explicit choice is left alone. The seen set is
 * persisted, so a workspace created while DSH was closed still gets the default
 * on the next launch, and "restore default" is not undone by a later frame.
 * @param {{ getSnapshot: () => { phase?: string, items?: readonly unknown[] } | null, subscribe?: (listener: () => void) => () => void }} source - workspaces.list.
 * @returns {() => void} teardown.
 */
export function installWorkspaceIconDefaults(source) {
  if (typeof window === 'undefined' || source === null || source === undefined
    || typeof source.getSnapshot !== 'function') return () => {};
  let seen = readWorkspaceIconSeen();
  let disposed = false;

  const reconcile = () => {
    if (disposed) return;
    let snapshot;
    try {
      snapshot = source.getSnapshot();
    } catch {
      return;
    }
    if (snapshot?.phase !== 'ready') return;
    const items = Array.isArray(snapshot.items) ? snapshot.items : [];
    const result = workspaceIconDefaults(
      items,
      seen,
      (workspaceId) => storedWorkspaceIcon(workspaceId) !== null,
    );
    for (const assignment of result.assignments) applyWorkspaceIcon(assignment.workspaceId, assignment.icon);
    if (JSON.stringify(result.seen) !== JSON.stringify(seen)) {
      seen = result.seen;
      writeWorkspaceIconSeen(seen);
    }
  };

  let unsubscribe = () => {};
  try {
    if (typeof source.subscribe === 'function') unsubscribe = source.subscribe(reconcile) ?? (() => {});
  } catch {
    unsubscribe = () => {};
  }
  reconcile();
  return () => {
    disposed = true;
    unsubscribe();
  };
}

/**
 * Draw one Lucide glyph for the row cell.
 * @param {{ name: string, viewBox: string, body: string }} icon - a palette entry.
 * @returns {SVGSVGElement} the skin-owned glyph.
 */
function createGlyph(icon) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('viewBox', icon.viewBox);
  // Lucide icon nodes are geometry only; the stroke lives on the wrapper.
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('data-icon', `lucide-${icon.name}`);
  svg.setAttribute(WORKSPACE_ICON_GLYPH_ATTR, '');
  // Static, build-time Lucide path data; no user input reaches this string.
  svg.innerHTML = icon.body;
  return svg;
}

/**
 * Reconcile one workspace row with the stored map. The row marker drives the
 * stylesheet that hides the native folder, so it is removed the moment a
 * workspace has no custom icon or the folder cell is not marked yet.
 * @param {Element} row - a `[data-row-key^="workspace:"]` element.
 */
function decorateRow(row) {
  const workspaceId = workspaceIdOfRowKey(row.getAttribute('data-row-key'));
  const name = workspaceId === null ? null : allIcons()[workspaceId] ?? null;
  const folder = row.querySelector(WORKSPACE_FOLDER);
  if (folder === null) {
    row.removeAttribute(WORKSPACE_ICON_ATTR);
    return;
  }
  if (name === null) {
    row.removeAttribute(WORKSPACE_ICON_ATTR);
    for (const glyph of folder.querySelectorAll(`[${WORKSPACE_ICON_GLYPH_ATTR}]`)) glyph.remove();
    return;
  }
  if (row.getAttribute(WORKSPACE_ICON_ATTR) !== name) row.setAttribute(WORKSPACE_ICON_ATTR, name);
  let glyph = folder.querySelector(`:scope > [${WORKSPACE_ICON_GLYPH_ATTR}]`);
  if (glyph !== null && glyph.getAttribute('data-icon') !== `lucide-${name}`) {
    glyph.remove();
    glyph = null;
  }
  if (glyph === null) {
    const icon = LUCIDE_BY_NAME.get(name);
    if (icon === undefined) return;
    folder.appendChild(createGlyph(icon));
  }
}

/** Reconcile every mounted workspace row. */
export function syncWorkspaceIconMarks() {
  if (typeof document === 'undefined') return;
  for (const row of document.querySelectorAll(WORKSPACE_ROW)) decorateRow(row);
}

function clearWorkspaceIconMarks() {
  if (typeof document === 'undefined') return;
  for (const row of document.querySelectorAll(WORKSPACE_ROW)) {
    row.removeAttribute(WORKSPACE_ICON_ATTR);
    for (const glyph of row.querySelectorAll(`[${WORKSPACE_ICON_GLYPH_ATTR}]`)) glyph.remove();
  }
}

/**
 * Install the repaint loop: one pass now, then a frame-batched pass whenever
 * the sidebar re-renders, a row is replaced, the part walker marks a folder
 * cell, or another window writes the same storage key.
 * @returns {() => void} teardown that also removes every injected glyph.
 */
export function installWorkspaceIconMarks() {
  if (typeof document === 'undefined' || document.body === null) return () => {};
  let disposed = false;
  let frame = null;

  const paint = () => {
    frame = null;
    if (!disposed) syncWorkspaceIconMarks();
  };
  const schedule = () => {
    if (disposed || frame !== null) return;
    frame = requestAnimationFrame(paint);
  };

  const observer = new MutationObserver(schedule);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'data-row-key', 'data-islands-part'],
  });
  const offIcons = subscribeWorkspaceIcons(schedule);
  const onStorage = (event) => {
    if (event.key !== WORKSPACE_ICON_STORAGE_KEY) return;
    icons = readWorkspaceIcons();
    schedule();
    notifyIcons();
  };
  window.addEventListener('storage', onStorage);
  syncWorkspaceIconMarks();

  return () => {
    disposed = true;
    if (frame !== null) cancelAnimationFrame(frame);
    observer.disconnect();
    offIcons();
    window.removeEventListener('storage', onStorage);
    clearWorkspaceIconMarks();
  };
}
