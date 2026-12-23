import * as vscode from "vscode";
import { getShelfySetting } from "./config";
import {
  GroupNodeData,
  NodeData,
  NodePersonalization,
  ProjectNodeData,
  ProjectScriptData
} from "./model";
import {
  formatPersonalizationIcon,
  getFontAwesomeIcon,
  hasNodePersonalization
} from "./personalization";
import { readProjectColor } from "./projectColor";
import { ProjectStore } from "./store";
import {
  AdjacentMoveTargets,
  getAdjacentMoveTargets,
  getAdjacentScriptMoveTargets,
  DropZone,
  getDropZones,
  getShelfyTreeMimeTypes,
  getProjectRowCommandDefinition,
  NodePlacement,
  SHELFY_TREE_MIME
} from "./treeBehavior";
import { filterTreeNodes, hasActiveTreeFilter, normalizeTreeFilterText } from "./treeFilter";
import * as crypto from "crypto";
import * as fs from "fs/promises";
import * as path from "path";

type DragPayload = {
  nodeId: string;
  nodeKind: "group" | "project";
};

export type SortMode = "none" | "asc" | "desc";

const EXPANDED_GROUPS_KEY = "shelfy.expandedGroups";
const LEGACY_EXPANDED_GROUPS_KEY = "globalProjects.expandedGroups";
const SORT_MODE_KEY = "shelfy.sortMode";
const LEGACY_SORT_MODE_KEY = "globalProjects.sortMode";
const FILTER_TEXT_KEY = "shelfy.filterText";
const LEGACY_FILTER_TEXT_KEY = "globalProjects.filterText";

export class GroupItem extends vscode.TreeItem {
  constructor(
    public readonly group: GroupNodeData,
    iconPath: vscode.ThemeIcon | vscode.Uri,
    contextValue = "group"
  ) {
    super(group.name, vscode.TreeItemCollapsibleState.Collapsed);
    this.id = group.id;
    this.contextValue = contextValue;
    this.tooltip = buildGroupTooltip(group);
    this.iconPath = iconPath;
  }
}

export class ProjectItem extends vscode.TreeItem {
  constructor(
    public readonly project: ProjectNodeData,
    iconPath: vscode.ThemeIcon | vscode.Uri,
    projectColor?: string,
    projectIcon?: string,
    showPath = true,
    editMode = false,
    expandScripts = editMode,
    contextValue = "project",
    projectPathExists = true
  ) {
    const scriptCount = project.scripts?.length ?? 0;

    super(
      project.name,
      scriptCount > 0
        ? expandScripts
          ? vscode.TreeItemCollapsibleState.Expanded
          : vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.None
    );

    this.id = project.id;
    this.contextValue = contextValue;
    this.description = projectPathExists
      ? showPath
        ? project.projectPath
        : undefined
      : showPath
        ? `Missing: ${project.projectPath}`
        : "Missing path";
    const scriptSummary = scriptCount > 0 ? `\nScripts: ${scriptCount}` : "";
    const colorSummary = projectColor ? `\nColor: ${projectColor}` : "";
    const iconSummary = projectIcon ? `\nIcon: ${projectIcon}` : "";
    const pathSummary = projectPathExists
      ? project.projectPath
      : `Missing path\n${project.projectPath}`;
    this.tooltip = `${pathSummary}${colorSummary}${iconSummary}${scriptSummary}`;

    const command = getProjectRowCommandDefinition(editMode);
    if (command && projectPathExists) {
      this.command = {
        ...command,
        arguments: [this]
      };
    }

    this.iconPath = iconPath;
  }
}

export class ScriptItem extends vscode.TreeItem {
  constructor(
    public readonly project: ProjectNodeData,
    public readonly script: ProjectScriptData,
    editMode: boolean,
    contextValue = "script"
  ) {
    super(
      script.kind === "package" ? script.scriptName : script.name,
      vscode.TreeItemCollapsibleState.None
    );

    this.id = script.id;
    this.contextValue = contextValue;
    this.description = script.kind === "package" ? "package.json" : script.command;
    this.tooltip =
      script.kind === "package"
        ? `Runs package.json script "${script.scriptName}"\n${project.projectPath}`
        : `${script.command}\n${project.projectPath}`;

    if (!editMode) {
      this.command = {
        command: "shelfy.runProjectScript",
        title: "Run Script",
        arguments: [this]
      };
    }

    this.iconPath = new vscode.ThemeIcon("terminal");
  }
}

/**
 * An explicit insertion point rendered between rows while reordering is
 * possible. VS Code never reports *where* inside a row a drop happened, so these
 * rows make the positions reachable that dropping onto a row cannot express.
 */
export class DropZoneItem extends vscode.TreeItem {
  constructor(
    public readonly parentGroupId: string | undefined,
    public readonly placement: NodePlacement,
    label: string
  ) {
    super(label, vscode.TreeItemCollapsibleState.None);

    this.id = `shelfy.dropZone:${
      placement.position === "inside" ? "end" : `${placement.position}:${placement.anchorId}`
    }`;
    this.contextValue = "dropZone";
    this.tooltip = "Drop an item here to move it to this position.";
    this.iconPath = new vscode.ThemeIcon("arrow-small-right");
  }
}

export type ShelfyTreeItem = GroupItem | ProjectItem | ScriptItem | DropZoneItem;

export class ShelfyProvider
  implements
    vscode.TreeDataProvider<ShelfyTreeItem>,
    vscode.TreeDragAndDropController<ShelfyTreeItem>
{
  private readonly emitter = new vscode.EventEmitter<ShelfyTreeItem | undefined | void>();
  readonly onDidChangeTreeData = this.emitter.event;

  private readonly dropEmitter = new vscode.EventEmitter<string>();
  /** Fires with the id of a node after a drop has moved it. */
  readonly onDidDropNode = this.dropEmitter.event;

  get dropMimeTypes(): readonly string[] {
    return getShelfyTreeMimeTypes(this.reorderEnabled);
  }

  get dragMimeTypes(): readonly string[] {
    return getShelfyTreeMimeTypes(this.reorderEnabled);
  }

  private readonly colorCache = new Map<string, string | undefined>();
  private readonly watchers = new Map<string, vscode.FileSystemWatcher>();
  private readonly expandedGroupIds = new Set<string>();
  private editMode = false;
  private reorderEnabled = false;
  private sortMode: SortMode = "none";
  private filterText: string | undefined;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly store: ProjectStore
  ) {
    const saved = this.context.workspaceState.get<string[]>(
      EXPANDED_GROUPS_KEY,
      this.context.workspaceState.get<string[]>(LEGACY_EXPANDED_GROUPS_KEY, [])
    );
    for (const id of saved) {
      this.expandedGroupIds.add(id);
    }

    this.sortMode = this.context.workspaceState.get<SortMode>(
      SORT_MODE_KEY,
      this.context.workspaceState.get<SortMode>(LEGACY_SORT_MODE_KEY, "none")
    );
    this.filterText = normalizeTreeFilterText(
      this.context.workspaceState.get<string>(FILTER_TEXT_KEY) ??
        this.context.workspaceState.get<string>(LEGACY_FILTER_TEXT_KEY)
    );
  }

  async initialize(): Promise<void> {
    await this.syncWatchers();
  }

  refresh(): void {
    void this.syncWatchers();
    this.emitter.fire();
  }

  setEditMode(enabled: boolean): void {
    this.editMode = enabled;
    this.emitter.fire();
  }

  setReorderEnabled(enabled: boolean): void {
    this.reorderEnabled = enabled;
    this.emitter.fire();
  }

  isReorderEnabled(): boolean {
    return this.reorderEnabled;
  }

  getSortMode(): SortMode {
    return this.sortMode;
  }

  getFilterText(): string | undefined {
    return this.filterText;
  }

  hasFilter(): boolean {
    return hasActiveTreeFilter(this.filterText);
  }

  async setSortMode(mode: SortMode): Promise<void> {
    this.sortMode = mode;
    await this.context.workspaceState.update(SORT_MODE_KEY, mode);
    this.emitter.fire();
  }

  async setFilterText(filterText: string | undefined): Promise<void> {
    const normalized = normalizeTreeFilterText(filterText);
    if (normalized === this.filterText) {
      return;
    }

    this.filterText = normalized;
    await this.context.workspaceState.update(FILTER_TEXT_KEY, normalized);
    this.emitter.fire();
  }

  async getProjectConfigurationColor(projectPath: string): Promise<string | undefined> {
    return this.ensureColor(projectPath);
  }

  getTreeItem(element: ShelfyTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: ShelfyTreeItem): Promise<ShelfyTreeItem[]> {
    if (!element) {
      return this.toItems(filterTreeNodes(this.store.read().children, this.filterText), undefined);
    }

    if (element instanceof GroupItem) {
      return this.toItems(element.group.children, element.group);
    }

    if (element instanceof ProjectItem) {
      return this.toScriptItems(element.project);
    }

    return [];
  }

  /** Required by `TreeView.reveal`. */
  async getParent(element: ShelfyTreeItem): Promise<ShelfyTreeItem | undefined> {
    if (element instanceof ScriptItem) {
      return this.getNodeItem(element.project.id);
    }

    const parentGroupId =
      element instanceof DropZoneItem
        ? element.parentGroupId
        : this.store.getParentGroupId(element instanceof GroupItem ? element.group.id : element.project.id);
    return parentGroupId === undefined ? undefined : this.getNodeItem(parentGroupId);
  }

  async getNodeItem(nodeId: string): Promise<GroupItem | ProjectItem | undefined> {
    const node = this.store.getNode(nodeId);
    return node && this.createNodeItem(node);
  }

  async markExpanded(groupId: string): Promise<void> {
    this.expandedGroupIds.add(groupId);
    await this.persistExpandedState();
  }

  async markCollapsed(groupId: string): Promise<void> {
    this.expandedGroupIds.delete(groupId);
    await this.persistExpandedState();
  }

  getExpandedGroupIds(): string[] {
    return [...this.expandedGroupIds];
  }

  private async persistExpandedState(): Promise<void> {
    await this.context.workspaceState.update(
      EXPANDED_GROUPS_KEY,
      [...this.expandedGroupIds]
    );
  }

  private async toItems(
    nodes: NodeData[],
    parent: GroupNodeData | undefined
  ): Promise<Array<GroupItem | ProjectItem | DropZoneItem>> {
    const items: Array<GroupItem | ProjectItem | DropZoneItem> = [];
    const nodesToRender = this.sortNodes(nodes);
    const dropZones = new Map(
      (this.reorderEnabled ? getDropZones(nodesToRender, parent === undefined) : []).map((zone) => [
        zone.rowIndex,
        zone
      ])
    );

    for (const [index, node] of nodesToRender.entries()) {
      const dropZone = dropZones.get(index);
      if (dropZone) {
        items.push(createDropZoneItem(dropZone, parent));
      }

      items.push(await this.createNodeItem(node));
    }

    const endDropZone = dropZones.get(nodesToRender.length);
    if (endDropZone) {
      items.push(createDropZoneItem(endDropZone, parent));
    }

    return items;
  }

  private async createNodeItem(node: NodeData): Promise<GroupItem | ProjectItem> {
    const expandForFilter = this.hasFilter();
    const adjacentMoveTargets = getAdjacentMoveTargets(this.store.read().children, node.id);

    if (node.kind === "group") {
      const iconPath = await this.resolveGroupIconPath(node);
      const item = new GroupItem(
        node,
        iconPath,
        getMoveContextValue("group", adjacentMoveTargets, hasNodePersonalization(node.personalization))
      );
      item.collapsibleState = expandForFilter || this.expandedGroupIds.has(node.id)
        ? vscode.TreeItemCollapsibleState.Expanded
        : vscode.TreeItemCollapsibleState.Collapsed;
      return item;
    }

    const projectPathExists = await isDirectory(node.projectPath);
    const color = await this.resolveProjectDisplayColor(node);
    const iconPath = await this.resolveProjectIconPath(node, color, projectPathExists);
    const showPath = getShelfySetting<boolean>("showProjectPath", false);

    return new ProjectItem(
      node,
      iconPath,
      color,
      formatPersonalizationIcon(node.personalization?.icon),
      showPath,
      this.editMode,
      this.editMode || expandForFilter,
      getMoveContextValue(
        "project",
        adjacentMoveTargets,
        hasNodePersonalization(node.personalization),
        projectPathExists ? [] : ["missingPath"]
      ),
      projectPathExists
    );
  }

  private toScriptItems(project: ProjectNodeData): ScriptItem[] {
    return (project.scripts ?? []).map((script) => {
      const adjacentMoveTargets = getAdjacentScriptMoveTargets(project.scripts, script.id);
      return new ScriptItem(
        project,
        script,
        this.editMode,
        getMoveContextValue("script", adjacentMoveTargets)
      );
    });
  }

  private sortNodes(nodes: NodeData[]): NodeData[] {
    if (this.sortMode === "none") {
      return nodes;
    }

    const direction = this.sortMode === "asc" ? 1 : -1;

    return [...nodes].sort((a, b) => {
      if (a.kind !== b.kind) {
        return a.kind === "group" ? -1 : 1;
      }

      const nameCompare = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      if (nameCompare !== 0) {
        return nameCompare * direction;
      }

      return a.id.localeCompare(b.id) * direction;
    });
  }

  async handleDrag(
    source: readonly ShelfyTreeItem[],
    dataTransfer: vscode.DataTransfer
  ): Promise<void> {
    if (!this.reorderEnabled) {
      return;
    }

    if (source.length !== 1) {
      return;
    }

    const item = source[0];
    if (item instanceof ScriptItem || item instanceof DropZoneItem) {
      return;
    }

    const payload: DragPayload =
      item instanceof GroupItem
        ? { nodeId: item.group.id, nodeKind: "group" }
        : { nodeId: item.project.id, nodeKind: "project" };

    dataTransfer.set(
      SHELFY_TREE_MIME,
      new vscode.DataTransferItem(JSON.stringify(payload))
    );
  }

  async handleDrop(
    target: ShelfyTreeItem | undefined,
    dataTransfer: vscode.DataTransfer
  ): Promise<void> {
    if (!this.reorderEnabled) {
      return;
    }

    const item = dataTransfer.get(SHELFY_TREE_MIME);
    if (!item) {
      return;
    }

    const payload = parseDragPayload(await item.asString());
    if (!payload) {
      return;
    }

    let moved: boolean;
    try {
      moved = await this.store.placeNode(payload.nodeId, getDropPlacement(target));
    } catch (error) {
      // A refused move leaves the tree untouched, so tell the user why instead
      // of failing silently.
      await vscode.window.showErrorMessage(
        error instanceof Error ? error.message : "That item could not be moved."
      );
      return;
    }

    this.refresh();
    if (moved) {
      this.dropEmitter.fire(payload.nodeId);
    }
  }

  async ensureColor(projectPath: string): Promise<string | undefined> {
    if (this.colorCache.has(projectPath)) {
      return this.colorCache.get(projectPath);
    }

    const color = await readProjectColor(projectPath);
    this.colorCache.set(projectPath, color);
    return color;
  }

  async invalidateProjectColor(projectPath: string): Promise<void> {
    this.colorCache.delete(projectPath);
    const color = await readProjectColor(projectPath);
    this.colorCache.set(projectPath, color);
    this.emitter.fire();
  }

  private async resolveProjectDisplayColor(
    project: ProjectNodeData
  ): Promise<string | undefined> {
    return project.personalization?.color ?? this.ensureColor(project.projectPath);
  }

  private async resolveProjectIconPath(
    project: ProjectNodeData,
    color: string | undefined,
    projectPathExists: boolean
  ): Promise<vscode.ThemeIcon | vscode.Uri> {
    if (!projectPathExists) {
      return new vscode.ThemeIcon("warning", new vscode.ThemeColor("problemsWarningIcon.foreground"));
    }

    const personalizedIcon = await getOrCreatePersonalizedIcon(
      this.context,
      project.personalization,
      color
    );

    if (personalizedIcon) {
      return personalizedIcon;
    }

    return color ? getOrCreateColorIcon(this.context, color) : new vscode.ThemeIcon("folder");
  }

  private async resolveGroupIconPath(group: GroupNodeData): Promise<vscode.ThemeIcon | vscode.Uri> {
    const personalizedIcon = await getOrCreatePersonalizedIcon(
      this.context,
      group.personalization,
      group.personalization?.color
    );

    if (personalizedIcon) {
      return personalizedIcon;
    }

    return group.personalization?.color
      ? getOrCreateColorIcon(this.context, group.personalization.color)
      : new vscode.ThemeIcon("folder-library");
  }

  private async syncWatchers(): Promise<void> {
    const projects = collectProjects(this.store.read().children);
    const activePaths = new Set(projects.map((p) => p.projectPath));

    for (const project of projects) {
      if (this.watchers.has(project.projectPath)) {
        continue;
      }

      const settingsUri = vscode.Uri.file(path.join(project.projectPath, ".vscode", "settings.json"));
      const watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(path.dirname(settingsUri.fsPath), path.basename(settingsUri.fsPath))
      );

      const onChange = () => {
        void this.invalidateProjectColor(project.projectPath);
      };

      watcher.onDidChange(onChange);
      watcher.onDidCreate(onChange);
      watcher.onDidDelete(onChange);

      this.watchers.set(project.projectPath, watcher);
      this.context.subscriptions.push(watcher);
    }

    for (const [projectPath, watcher] of [...this.watchers.entries()]) {
      if (!activePaths.has(projectPath)) {
        watcher.dispose();
        this.watchers.delete(projectPath);
        this.colorCache.delete(projectPath);
      }
    }
  }
}

function createDropZoneItem(zone: DropZone, parent: GroupNodeData | undefined): DropZoneItem {
  return new DropZoneItem(parent?.id, zone.placement, zone.label);
}

function getDropPlacement(target: ShelfyTreeItem | undefined): NodePlacement {
  if (target instanceof DropZoneItem) {
    return target.placement;
  }

  // A script row stands for the project it belongs to.
  if (target instanceof ProjectItem || target instanceof ScriptItem) {
    return { position: "beside", anchorId: target.project.id };
  }

  return { position: "inside", groupId: target?.group.id };
}

function parseDragPayload(raw: string): DragPayload | undefined {
  try {
    const parsed = JSON.parse(raw) as Partial<DragPayload>;
    if (typeof parsed?.nodeId !== "string") {
      return undefined;
    }

    return {
      nodeId: parsed.nodeId,
      nodeKind: parsed.nodeKind === "group" ? "group" : "project"
    };
  } catch {
    return undefined;
  }
}

function getMoveContextValue(
  kind: "group" | "project" | "script",
  adjacentMoveTargets: AdjacentMoveTargets,
  hasPersonalization = false,
  extraContextValues: string[] = []
): string {
  const contextValues: string[] = [kind];

  if (adjacentMoveTargets.up) {
    contextValues.push("canMoveUp");
  }

  if (adjacentMoveTargets.down) {
    contextValues.push("canMoveDown");
  }

  if (hasPersonalization) {
    contextValues.push("hasPersonalization");
  }

  contextValues.push(...extraContextValues);

  return contextValues.join(":");
}

function buildGroupTooltip(group: GroupNodeData): string {
  const colorSummary = group.personalization?.color ? `\nColor: ${group.personalization.color}` : "";
  const iconLabel = formatPersonalizationIcon(group.personalization?.icon);
  const iconSummary = iconLabel ? `\nIcon: ${iconLabel}` : "";

  return `${group.name}${colorSummary}${iconSummary}`;
}

export function collectProjects(nodes: NodeData[]): ProjectNodeData[] {
  const result: ProjectNodeData[] = [];

  for (const node of nodes) {
    if (node.kind === "project") {
      result.push(node);
    } else {
      result.push(...collectProjects(node.children));
    }
  }

  return result;
}

async function isDirectory(projectPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(projectPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

async function getOrCreateColorIcon(
  context: vscode.ExtensionContext,
  color: string
): Promise<vscode.Uri> {
  const normalized = color.toLowerCase();
  const hash = crypto.createHash("sha1").update(normalized).digest("hex").slice(0, 12);
  const iconDir = path.join(context.globalStorageUri.fsPath, "icons");
  const iconFile = path.join(iconDir, `${hash}.svg`);

  await fs.mkdir(iconDir, { recursive: true });

  try {
    await fs.access(iconFile);
  } catch {
    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
  <rect x="2" y="2" width="12" height="12" rx="3" ry="3" fill="${normalized}" stroke="#888888" stroke-width="1"/>
</svg>`.trim();

    await fs.writeFile(iconFile, svg, "utf8");
  }

  return vscode.Uri.file(iconFile);
}

async function getOrCreatePersonalizedIcon(
  context: vscode.ExtensionContext,
  personalization: NodePersonalization | undefined,
  fallbackColor: string | undefined
): Promise<vscode.Uri | undefined> {
  if (!personalization?.icon) {
    return undefined;
  }

  const icon = getFontAwesomeIcon(personalization.icon);
  if (!icon) {
    return undefined;
  }

  const fill = (personalization.color ?? fallbackColor ?? "#888888").toLowerCase();
  const hash = crypto
    .createHash("sha1")
    .update(`${icon.iconName}:${fill}`)
    .digest("hex")
    .slice(0, 12);
  const iconDir = path.join(context.globalStorageUri.fsPath, "icons");
  const iconFile = path.join(iconDir, `fa-${hash}.svg`);

  await fs.mkdir(iconDir, { recursive: true });

  try {
    await fs.access(iconFile);
  } catch {
    const [width, height, , , svgPathData] = icon.icon;
    const paths = (Array.isArray(svgPathData) ? svgPathData : [svgPathData])
      .map((pathData) => `<path d="${pathData}" fill="${fill}"/>`)
      .join("");
    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 ${width} ${height}">
  ${paths}
</svg>`.trim();

    await fs.writeFile(iconFile, svg, "utf8");
  }

  return vscode.Uri.file(iconFile);
}
